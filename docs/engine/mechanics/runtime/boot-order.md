# Boot order — from opening a folder to the first game frame

[Executable tests](../../../tests/runtime/boot-order.test.js) · [Specification](../index.md)

The question this spec answers (after r2281, owner report: _opening a game folder
did not start the game correctly and took the debug quickstart by default_): **in
what order does GemRB go from "process started" to "party standing in an area",
and how does every port entry — a picked folder, `?save=`, `?debug=1`, headless
tests, soak probes — map onto that one order?** Cites are relative to
`_blobs_/gemrb-master/gemrb/`. Area-level order (what happens inside `ChangeMap`)
lives in [area-activation.md](../world/area-activation.md); this spec stops where
that one starts.

## 1. Upstream order (the law)

1. **`main`** (`GemRB.cpp:36–52`): `LoadFromArgs` → logging → `Interface gemrb(cfg)`
   → `gemrb.Main()`. There is nothing between construction and the main loop.
2. **`Interface::Interface` = Init** (`core/Interface.cpp:281–643`): search paths,
   KEY, then — only `if (!config.UseAsLibrary)` — the GUI script engine and
   **`SetNextScript("Start")`** (`:404–413`, "Start is the first script executed");
   options, TLK, palettes, sounds, window manager (again `!UseAsLibrary`,
   `:561–566`), then unconditionally **`QuitFlag = QF_CHANGESCRIPT`** (`:568`); tables,
   keymaps (`!UseAsLibrary`, `:634`). Video/audio/fonts/cursors come from the
   helpers Init calls (`:1085–1284`). Init loads **no game, no area, no party**.
3. **`Interface::Main`** (`:995–1081`), every frame:
   `while (QuitFlag && QuitFlag != QF_KILL) HandleFlags();` → if `gamectrl`:
   `HandleEvents` + `HandleGUIBehaviour` → `GameLoop` on the tick →
   `DrawWindows`.
   The [chapter test](../../../tests/runtime/boot-order.test.js) pins this sequence —
   `EF_CONTROL` first, then detach + timer reset, `QF_LOADGAME`, `QF_ENTERGAME`,
   `QF_CHANGESCRIPT` — plus the queue-only `SetupLoadGame` and the disarmed-`Start` seam.
4. **`HandleFlags`** (`:816–894`), in this order: `EventFlag = EF_CONTROL`
   (clears queued events) → `QF_QUITGAME|QF_EXITGAME` → detach gamectrl →
   `QF_LOADGAME` (`LoadGame(gameToLoad)`, `:845–851`) → `QF_ENTERGAME`
   (`CloseAllWindows`, `Console.OnLoad`, `ConsolidateParty`, `StartGameControl`,
   `Game.EnterGame`, `gc->ChangeMap(first selected PC)`, zoom, game window
   visible, `:853–882`) → `QF_CHANGESCRIPT` (`LoadScript(nextScript)` +
   `RunFunction(nextScript, "OnLoad")`, `:889–893`).

So the **first frame always runs `Start.OnLoad`**, and **the only way into play
is through scripts that raise flags**:

| Entry                | Script chain (all upstream)                                                                                                                                                                    | Flags raised                                               |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| New game             | `Start` (game pack) → `Start2` → `NewSingle` (`bg2/Start2.py:124–132`): `LoadGame(None)` + `SetNextScript("CharGen")` → … `CharGenEnd` → `EnterGame()`                                         | `QF_LOADGAME`, later `QF_ENTERGAME`                        |
| Load a save          | `Start`/`Start2` → `GUILOAD.LoadGamePress` (`GUILOAD.py:135–150`): `LoadGame(save)` + `LoadScreen.StartLoadScreen` + `EnterGame()`                                                             | `QF_LOADGAME` + `QF_ENTERGAME` in one pass                 |
| Developer quickstart | GemRB's **demo pack**: `demo/Start.py` `NewGame()` = `LoadGame(None)` + `SetNextScript("SetupGame")`; `demo/SetupGame.py` creates `protagon`, sets `GS_PARTYAI`, `CHAPTER`, then `EnterGame()` | `QF_LOADGAME`, next pass `QF_CHANGESCRIPT`, `QF_ENTERGAME` |
| Library use (no GUI) | none — `UseAsLibrary` never arms `Start` (`:404`) and never runs `Main`                                                                                                                        | —                                                          |

`GemRB.LoadGame` is `SetupLoadGame` (`plugins/GUIScript/GUIScript.cpp:326–333` →
`Interface.cpp:2500–2505`): it only queues `gameToLoad` and raises `QF_LOADGAME`;
the load happens in the next `HandleFlags`. The demo's comment says why
`SetupGame` is a separate script: "so the game loop runs and the load happens
before other code (eg. CreatePlayer) depending on it".

## 2. What the port does today (r2281) and where it differs

The browser host's `boot()` (`apps/game/main.js`) is a host-ordered sequence:
`bootEngine` → `bootEntry` decides a branch → **the host** loads the game
(`loadSavedGame` / `loadCampaignTemplate`) and builds the party
(`createPartyMember`, `createRandomHero`) or runs a separate pre-game loop
(`runCharGenScreen`) that resolves a promise on `QF_ENTERGAME` → **the host**
composes and prefetches the area, calls `changeMap`/`getMap` → **then** starts
the frame loop.

| #   | Divergence                                                                                                                                                                | Upstream                                                                                                  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| D1  | `bootEngine` arms `Start` even with `config.UseAsLibrary` set (r2281)                                                                                                     | armed only `if (!config.UseAsLibrary)` (`:404–408`)                                                       |
| D2  | Dev entries (`?debug=1`, `?chargen=0`, `?hero=random`) build the game in host code and **erase** the armed script (`clearNextScript`, a non-upstream seam)                | a dev start is a GUI script (`demo/Start.py` + `SetupGame.py`) that raises the same flags as a real start |
| D3  | `?save=` loads the GAM from host code (`loadSavedGame`) before any frame runs                                                                                             | `SetupLoadGame` + `EnterGame` through `HandleFlags` (`GUILOAD.py:142–150`)                                |
| D4  | Two loops: `runCharGenScreen`'s pre-game loop, then the host's game frame loop; area load happens between them, in host code                                              | one `Main` loop; `QF_ENTERGAME` → `ChangeMap` inside `HandleFlags`                                        |
| D5  | Headless tests and soak probes that build a game by hand must remember `clearNextScript()` or the first `updateGameLoop` runs `Start.OnLoad` and clears their `EventFlag` | library users set `UseAsLibrary`; GUI tests enter through flags like the game                             |
| D6  | A game type whose `Start` is not ported (classic iwd/how) falls back to bg2's `Start`, which refuses → the pre-game loop waits forever                                    | every pack ships its own `Start.py`                                                                       |

D3 also carries a precondition the oracle does not have. The port's `loadSavedGame` refuses a
session that already holds a game — "Save loading requires a fresh game"
(`packages/engine/src/boot.js:8089–8090`) — and `pumpLoadGame` logs the refusal as `Unable to load
game.` and rethrows so the flag pump drops the queued follow-up actions (`boot.js:8219–8224`). In GemRB,
`LoadGame` swaps the running game's objects in place, all or none (`Interface.cpp:2507–2520`). The
browser host does that by restarting its session, so only the engine-only fallback — a quick-load
with no host hook — ever meets the refusal. Ledger BO-7.

The one genuine platform constraint is unchanged ([boot-plan.md](../../plans/boot-plan.md)
§ "The central wiring problem"): file reads are async, so area resources must be
prefetched before the synchronous `ChangeMap`. That is the **only** reason the
host may sit between `QF_ENTERGAME` and the map: it is a resource-readiness seam,
not a choice of what to enter.

## 3. Target order (design)

```
host main
  └─ mount folder → bootEngine(config)                 = Interface::Interface (Init)
        arms "Start" (unless UseAsLibrary) + QF_CHANGESCRIPT   (Interface.cpp:404–408, :568)
  └─ start the ONE frame loop now                      = Interface::Main
        frame: HandleFlags* → events/GUI behaviour → GameLoop tick → DrawWindows
           CHANGESCRIPT → Start.OnLoad → logo → menu → Start2 → NewSingle / GUILOAD
           LOADGAME     → LoadGame(gameToLoad)  (template or save)
           ENTERGAME    → Console.OnLoad, ConsolidateParty, Game.EnterGame,
                          enterGame hook: host prefetches the area (async seam),
                          then ChangeMap + zoom + game window visible
```

Rules for every entry:

1. **Folder open** — no host decision at all: the armed `Start` runs
   (r2281 already gets this right).
2. **Dev quickstart** (`?debug=1`, `?chargen=0`, `?hero=random`) — the host calls
   `eng.armDevStart(recipe)`, which is upstream's `SetNextScript("DevStart")` in place of
   the armed `Start` (never an erase). `GUIScripts/DevStart.js` + `DevSetup.js` are port
   GUIScripts modelled 1:1 on GemRB's demo pack: `DevStart.OnLoad` = `LoadGame(None)`
   (the port's async `prepareCampaign`) + `SetNextScript("DevSetup")`; `DevSetup.OnLoad`
   runs the host recipe (`apps/game/dev-entry.js`: debug party, provisional fighter),
   then `GameSetScreenFlags(GS_PARTYAI, OP_OR)` (`demo/SetupGame.py:18`) and
   `EnterGame()`. The random hero's recipe instead arms the real `CharGenEnd`, which
   raises `EnterGame` itself, so it keeps the GAM's ControlStatus like any chargen hero.
3. **`?save=`** — `DevStart` with a `saveSlot` recipe follows `GUILOAD.LoadGamePress`
   (`GUILOAD.py:135–150`): `GemRB.LoadGame(slot)` → `SetupLoadGame` (queued, the slot
   found among `GetSaveGames`), `StartLoadScreen`, `EnterGame()`. `HandleFlags` loads it
   in `QF_LOADGAME` (`Interface.cpp:845–851`). The port's load is async, so the pass
   stops there and resumes, `QF_ENTERGAME` included, once it settles. Meanwhile the
   frame only draws, like upstream's main loop blocked inside `LoadGame` (BO-6).
   Resuming starts at `:853` after the load. The timer sweep (`:1030–1039`) and
   detach/reset (`:831–837`) have already run in that iteration. Destroying
   the Interface abandons the pass and prevents the old load from publishing
   a game or world map (`:676–699,2607–2609`, ALF-1/2).
   Missing or invalid input rejects the pass and drops entry and script
   change. GemRB aborts on a load error (`:2614–2620`), while the hosted
   port logs it and leaves the process running (ALF-3).
   The pre-game host settles entry with that same error and releases its
   prepared windows. A missing dev-slot lookup reaches the same status
   before any load is queued (ALF-5).
   With a null holder, LoadGame instead reads the configured default GAM
   and WMPs (`:2539–2545`, ALF-4). An explicit GAM version only selects
   the output format with SaveAsOriginal enabled (`GAMImporter.cpp:70–81`).
4. **Library users** (CLI, data audits that never tick) — `config.UseAsLibrary = true`:
   no `Start` armed (`:404–408`). Library mode also changes gameplay paths
   (`Map.initActors` skipped, `Map.cpp:1718`; party gold pooling off, `Actor.cpp:1277`;
   area animations unstarted; item charges unsanitized), so **gameplay drivers are not
   library users**.
5. **Headless gameplay drivers** (unit-test harnesses, soak probes) that build a game by
   hand keep the marked seam `eng.clearNextScript()` (Interface.js) — the only remaining
   caller class. Hosts never use it.
6. **Unported `Start`** (D6) — `eng.hasStartFlow()` (the resolved `Start` module
   answers `servesGame`) lets the host refuse by name before waiting on a menu that
   never opens, pointing at `?chargen=0`. Removed per pack once its `Start` is ported.
7. **One loop** (D4) — `runCharGenScreen`'s loop and the game frame loop merge
   into one host frame driver calling `updateGameLoop`/`drawWindows` from the first
   frame. The host's `enterGame` hook only prepares area resources (compose +
   prefetch, async) and then lets `ChangeMap` run; it no longer decides which area
   or party. Re-boot (Open another folder) tears the loop down and starts again from
   `bootEngine`, as r2281 verified.

## 4. Migration slices (one round each, each with headless pins)

1. **Library mode honours `Interface.cpp:404`** — landed r2282 (`r2282-dev-start.test.js`).
2. **`DevStart`/`DevSetup` modules** — landed r2282: every host entry runs the one
   pre-game loop; dev entries arm `DevStart`; the host's party building moved into the
   recipes (`apps/game/dev-entry.js`, pinned on real BG2:EE data by
   `dev-entry.test.js`). `clearNextScript` stays only for headless gameplay drivers.
3. **`?save=` through `SetupLoadGame`** — landed r2287: the recipe names a slot, the
   engine queues it and `HandleFlags` reads it in `QF_LOADGAME`; the host's own save
   reader is gone. Pins: `r2287-async-loadgame.test.js` (the held pass) and the real
   BG2:EE save→fresh-boot→`?save=` round trip in `dev-entry.test.js`.
4. **One frame loop** — merge the pre-game and game loops; the `enterGame` hook
   becomes the async area-readiness seam only. Pin: frame 1 runs `Start.OnLoad`,
   and the area loads only after `QF_ENTERGAME`.
5. **Retire `hasStartFlow`** per pack as classic iwd `Start` lands.
