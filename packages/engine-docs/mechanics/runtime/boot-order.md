# Boot order — from opening a folder to the first game frame

[Executable tests](../../test/runtime/boot-order.test.js) · [Specification](../index.md)

The question this spec answers (after r2281, owner report: _opening a game folder
did not start the game correctly and took the debug quickstart by default_): **in
what order does GemRB go from "process started" to "party standing in an area",
and how does every port entry — a picked folder, `?save=`, `?debug=1`, headless
tests, soak probes — map onto that one order?** Cites are relative to
`_refs_/gemrb-master/gemrb/`. Area-level order (what happens inside `ChangeMap`)
lives in [area-activation.md](../world/area-activation.md); this spec stops where
that one starts.

## 1. Upstream order (the law)

1. **`main`** (`GemRB.cpp:36–52`): `LoadFromArgs` → logging → `SanityCheck()` (`:49`) →
   `Interface gemrb(cfg)` (`:51`) → `gemrb.Main()` (`:52`). There is nothing between
   construction and the main loop.
2. **`Interface::Interface` = Init** (`core/Interface.cpp:281–674`): search paths,
   KEY, then — only `if (!config.UseAsLibrary)` — the GUI script engine and
   **`SetNextScript("Start")`** (`:404–413`, "Start is the first script executed");
   options, TLK, palettes, sounds, window manager (again `!UseAsLibrary`,
   `:561–566`), then unconditionally **`QuitFlag = QF_CHANGESCRIPT`** (`:568`); tables,
   keymaps (`!UseAsLibrary`, `:634`). Video/audio/fonts/cursors come from the
   helpers Init calls (`:1086–1286`). Init loads **no game, no area, no party**.
3. **`Interface::Main`** (`:996–1082`), every frame:
   `while (QuitFlag && QuitFlag != QF_KILL) HandleFlags();` → if `gamectrl`:
   `HandleEvents` + `HandleGUIBehaviour` → `GameLoop` on the tick →
   `DrawWindows`.
   The [chapter test](../../test/runtime/boot-order.test.js) pins this sequence —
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
`Interface.cpp:2505–2510`): it only queues `gameToLoad` and raises `QF_LOADGAME`;
the load happens in the next `HandleFlags`. The demo's comment says why
`SetupGame` is a separate script: "so the game loop runs and the load happens
before other code (eg. CreatePlayer) depending on it".

The port's `GemRB.LoadGame` binding (`boot.js`, `guiScriptSvc().loadGame`) is that
queue too. A second request before the next frame replaces the first, so the last
request wins and two loads never run on the same `Game`. Until r2167 the binding was
the immediate loader. Two requests then raced, and the first slot's party survived
(PR57-7). The host's own `loadGame` in `apps/game` is still a page reload bound to
the slot (r1314). That is a platform seam, not this binding.

## 2. What the port does today and where it differs

### 2.1 The engine side — `bootEngine` (`packages/engine/src/boot.js`)

One function, and its order is upstream's. Bare names below are in `boot.js`:

1. **Release the previous Interface** — `destroyInterface()` and then the previous boot's
   resource cache. Upstream tears the same objects down in `~Interface`
   (`Interface.cpp:676–699`: `winmgr`, `worldmap`, the audio services, `gamedata`, the cache
   tree); the port needs the same release because hosts boot again in the same realm.
2. **The first plugin** — `registerPngPlugin({ compression })`: without it
   `IsAvailable(IE_PNG_CLASS_ID)` is false and no `.png` portrait can be decoded
   (`Interface.cpp:2281–2286`).
3. **Config and Interface statics** — `setConfig`, the dictionary reset,
   `QuitFlag = QF_CHANGESCRIPT` and `SetNextScript("Start")` only under `!UseAsLibrary`
   (`Interface.cpp:404–408,568`), empty gamectrl/worldmap and the worldmap name, the VFS config, `CachePath` and the `KeepCache` sweep.
4. **Game sources** — `createGameSources(filesystem, config, …)` mounts the
   override/unhardcoded sets and the game, resolves an unset or `auto` type against them
   (`detectGameType`, then `remountGameType`; [game profiles](game-profiles.md)) and indexes `chitin.key`. The boot logs the keyed resource count, or
   reports that the mount has no `chitin.key`.
5. **gemrb.ini** — `loadGemRBINI` → `loadGemRBFeatures` → `setGameFeatures`, plus the
   death-var format (`Interface.cpp:1498–1609`), i.e. the GFFlags set
   [game-features](game-features.md) documents. The ini is the `gemrb` resref read through the
   search path (`Interface.cpp:1500`), so a `gemrb.ini` in the game's `override/` beats the
   mounted `unhardcoded/<GameType>` copy, as a mod expects (UE-UA-3, r2171). The vendored map is
   read only when the search path has no copy, with a warning.
6. **Drivers** — audio (`setAudioDriver`; `NullSound` and a WARNING when the host has no
   device) and video (`Interface.cpp:1084–1152`).
7. **Tables** — the `gametime` table, or the vendored BG2 fallback with a warning
   (CLK-4 in [clocks](clocks.md)); then the TLK cache and the feedback
   seams.
8. **Registries that need only the cache** — the effect-opcode registry and the
   projectile services/server.
9. **`GameData`** — `new GameData(...)`, then the scalar half of gemrb.ini that
   needs it (`loadGemRBINIScalars`, `Interface.cpp:1534–1604`) and the class tables.
10. **`Game`** — `new Game({...})`, then every effect plugin's initializer
    (`Globals::Init`), the script runtime and the real-time tick.

Nothing in that order is a host decision. In particular detection (step 4) happens before any
table is read, which is why a wrong `GameType` shows up as the wrong `unhardcoded` set and not
as a missing file.

### 2.2 The host side — `open-game.js`, `boot-entry.js`, `dev-entry.js`

`openGame` (`apps/game/boot/open-game.js`) calls `bootEngine`, then `bootEntry`
(`apps/game/boot/boot-entry.js`) turns the URL params into one of five
entries, in this precedence: `?save=` → save, `?debug=1` → debug party, `?hero=random` → the
chargen shortcut (BG2-family games and BG1:EE), `?chargen=0` → the provisional fighter,
everything else → `pregame` (the game's own start flow). `apps/game/boot/boot-entry.test.js` pins
the precedence. `pregame` is the only branch the host can refuse: `if (pregame && !eng.hasStartFlow())`
throws by name (`enterFromMenus`, D6). Every other branch arms the dev recipe
(`eng.armDevStart`), and all five then run the **one** pre-game loop,
`runMenus` of `@gemrb-js/host`, which resolves when `QF_ENTERGAME` has been handled. Only
after it resolves does `enterGame` (`packages/host/src/game.js`) read the entered area and call
`changeMap`/`getMap`; `run` starts the game's frame loop. The party is built inside the DevSetup
recipe (`packages/scenarios/src/dev-entry.js:328–330`), not by the host boot.

Every way into a game goes through `apps/game/boot/choose-game.js`: a picked folder, the folder used
last, a browser copy or `?game=`. It refuses a place without `chitin.key` before the running
game is closed. The page around the game then moves through five phases (`setPhase` in
`apps/game/chrome/page-chrome.js`): `welcome`, `loading` from the start of `openGame`, `menu` from the
pre-game loop, `playing` once the area is on screen, and `error`. Quitting from the game's own
menu returns to `welcome`. The phases only show and hide host chrome; the engine never sees them.

So three of the six divergences this page first listed are fixed, one is still open, one is
open by design and one is gated:

| #   | Divergence                                                                                                     | Status today                                                                                                                                   |
| --- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | `bootEngine` armed `Start` even with `config.UseAsLibrary` set (r2281)                                         | **fixed r2282** — `if (!config.UseAsLibrary) interfaceSetNextScript("Start")` (`boot/effect-context.js:79`); `r2282-dev-start.test.js`         |
| D2  | Dev entries built the game in host code and **erased** the armed script (`clearNextScript`)                    | **fixed r2282** — the host arms `armDevStart` instead (`boot.js:5322–5325`), and `clearNextScript` survives only for headless drivers (D5)     |
| D3  | `?save=` loaded the GAM from host code before any frame ran                                                    | **fixed r2287** — the recipe names a slot, the engine queues it and `HandleFlags` reads it in `QF_LOADGAME` (`pumpLoadGame`, `boot.js:5408`)   |
| D4  | Two loops: `runMenus`'s pre-game loop, then the host's game frame loop; area load happens between them         | **open** — `packages/host/src/menus.js:63,69` then `packages/host/src/frame-loop.js`                                                           |
| D5  | Headless tests and soak probes must call `clearNextScript()` or the first `updateGameLoop` runs `Start.OnLoad` | **open by design** — `boot.js:5219` (`clearNextScript`, "hosts use armDevStart")                                                               |
| D6  | A game type whose `Start` is not ported falls back to bg2's `Start`, which refuses → the pre-game loop waits   | **open, gated** — `hasStartFlow()` (`ScriptModules.js`, exposed to the host at `boot.js:5309`) lets the host refuse by name instead of waiting |

A load into a running game replaces it, as `LoadGame` does in GemRB, all or none (`Interface.cpp:2512–2625`). The engine's
`loadSavedGame` (`boot.js:5335`) keeps the one `Game` object and empties it only after every file of the save has been read (RELOAD-1).
A failure is logged as `Unable to load game.` and thrown on, so that the flag pump drops the queued follow-up actions
(`Interface.js:4128–4129`). The page restarts its session for a load instead.

The one genuine platform constraint is unchanged ([older boot plan](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/plans/boot-plan.md)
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
   (r2281 got this right; D1's library-mode gap was fixed in r2282).
2. **Dev quickstart** (`?debug=1`, `?chargen=0`, `?hero=random`) — the host calls
   `eng.armDevStart(recipe)`, which is upstream's `SetNextScript("DevStart")` in place of
   the armed `Start` (never an erase). `GUIScripts/DevStart.js` + `DevSetup.js` are port
   GUIScripts modelled 1:1 on GemRB's demo pack: `DevStart.OnLoad` = `LoadGame(None)`
   (the port's async `prepareCampaign`) + `SetNextScript("DevSetup")`; `DevSetup.OnLoad`
   runs the host recipe (`packages/scenarios/src/dev-entry.js`: debug party, provisional fighter),
   then `GameSetScreenFlags(GS_PARTYAI, OP_OR)` (`demo/SetupGame.py:18`) and
   `EnterGame()`. The random hero's recipe instead arms the real `CharGenEnd`, which
   raises `EnterGame` itself, so it keeps the GAM's ControlStatus like any chargen hero.
3. **`?save=`** — `DevStart` with a `saveSlot` recipe follows `GUILOAD.LoadGamePress`
   (`GUILOAD.py:135–150`): `GemRB.LoadGame(slot)` → `SetupLoadGame` (queued, the slot
   found among `GetSaveGames`), `StartLoadScreen`, `EnterGame()`. `HandleFlags` loads it
   in `QF_LOADGAME` (`Interface.cpp:845–851`). The port's load is async, so the pass
   stops there and resumes, `QF_ENTERGAME` included, once it settles. Meanwhile the
   frame only draws, like upstream's main loop blocked inside `LoadGame` (BO-6).
   Resuming starts at `:853` after the load. The timer sweep (`:1031–1040`) and
   detach/reset (`:831–837`) have already run in that iteration. Destroying
   the Interface abandons the pass and prevents the old load from publishing
   a game or world map (`:676–699,2607–2609`, ALF-1/2).
   Missing or invalid input rejects the pass and drops entry and script
   change. GemRB aborts on a load error (`:2619–2625`), while the hosted
   port logs it and leaves the process running (ALF-3).
   The pre-game host settles entry with that same error and releases its
   prepared windows. A missing dev-slot lookup reaches the same status
   before any load is queued (ALF-5).
   With a null holder, LoadGame instead reads the configured default GAM
   and WMPs (`:2544–2550`, ALF-4). An explicit GAM version only selects
   the output format with SaveAsOriginal enabled (`GAMImporter.cpp:70–81`).
4. **Library users** (CLI, data audits that never tick) — `config.UseAsLibrary = true`:
   no `Start` armed (`:404–408`). Library mode also changes gameplay paths
   (`Map.initActors` skipped, `Map.cpp:1700`; party gold pooling off, `Actor.cpp:1279`;
   area animations unstarted; item charges unsanitized), so **gameplay drivers are not
   library users**.
5. **Headless gameplay drivers** (unit-test harnesses, soak probes) that build a game by
   hand keep the marked seam `eng.clearNextScript()` (Interface.js) — the only remaining
   caller class. Hosts never use it.
6. **Unported `Start`** (D6) — `eng.hasStartFlow()` (the resolved `Start` module
   answers `servesGame`) lets the host refuse by name before waiting on a menu that
   never opens, pointing at `?chargen=0`. Removed per pack once its `Start` is ported.
7. **One loop** (D4) — `runMenus`'s loop and the game frame loop merge
   into one host frame driver calling `updateGameLoop`/`drawWindows` from the first
   frame. The host's `enterGame` hook only prepares area resources (compose +
   prefetch, async) and then lets `ChangeMap` run; it no longer decides which area
   or party. Opening another folder starts again on a new page (ONEENGINE-1, below).

## 4. Migration slices (one round each, each with headless pins)

1. **Library mode honours `Interface.cpp:404`** — landed r2282 (`r2282-dev-start.test.js`).
2. **`DevStart`/`DevSetup` modules** — landed r2282: every host entry runs the one
   pre-game loop; dev entries arm `DevStart`; the host's party building moved into the
   recipes (`packages/scenarios/src/dev-entry.js`, pinned on real BG2:EE data by
   `entering-a-game.test.js`). `clearNextScript` stays only for headless gameplay drivers.
3. **`?save=` through `SetupLoadGame`** — landed r2287: the recipe names a slot, the
   engine queues it and `HandleFlags` reads it in `QF_LOADGAME`; the host's own save
   reader is gone. Pins: `r2287-async-loadgame.test.js` (the held pass) and the real
   BG2:EE save→fresh-boot→`?save=` round trip in `entering-a-game.test.js`.
4. **One frame loop** — merge the pre-game and game loops; the `enterGame` hook
   becomes the async area-readiness seam only. Pin: frame 1 runs `Start.OnLoad`,
   and the area loads only after `QF_ENTERGAME`.
5. **Retire `hasStartFlow`** per pack as classic iwd `Start` lands.

## In the browser, one page holds one engine (ONEENGINE-1)

The installed app starts at the site root. Its service worker serves the same cached page for the root and
`index.html`, preserving launch parameters in the address so the normal restart path runs offline. The site
build pins each launcher file by digest. An update waits for the last page to close before retiring the old
cache for that scope. Folder handles, copied games and saves keep their existing storage. The worker leaves
game requests and range reads alone. [Installation](../../../../docs/playing.md#install-the-app-and-play-offline)

Upstream ends the process when a player quits, and goes back to the Start script in the same process for the main menu.
The browser page does neither (host rule, owner request 2026-12-24): whatever ends a game replaces the page, and the next
one starts with a new engine, as on a first visit. Listeners, timers, the frame loop, sound and graphics memory go with
the old page, so nothing of an old game can act twice.

- `startOver` in `apps/game/boot/session.js` is the only way out: Quit in the main menu, Quit in a running game, "Try again" and
  opening another game. A save that is being written is finished first.
- In a running game `Interface::QuitGame` still runs in full. The host hears of it through `guiHooks.gameEnded` and
  replaces the page when the script `Start` is due. Other scripts after it, such as the list of saves after a death or the
  demo's last pictures, run as upstream.
- A save chosen in a running game or after a death opens on a new page as well (`guiHooks.loadGame`). The start menu loads
  into its own engine, which has held no game yet. The frame loop must run while the list is open, because the confirmed
  load waits for its next timer (`GUILOAD.py:113`; LOADFREEZE-1).
- `restart.js` keeps the settings in the address and drops what leads into the old moment (`save`, `area` and others). A note
  in the session's storage, read once, tells the new page to go into the game (a loaded save, another area) or to wait on the welcome screen for "Continue", and which films
  were seen: the studio's logo is not shown again after a quit.
- **A reload waits on the welcome screen** (owner, 2026-12-25; `opensItself`). "Continue" then goes where the reload used to go: to the save in
  the address, or to the main menu. Without a note, only an address that names a game and is opened, not reloaded, starts by itself. A folder
  from the last visit waits for "Continue" too. The reload after a rebuild on the development server counts as a reload.

## A re-boot returns every `Interface` member to its member initialiser (r2115)

Upstream's `Interface` is an object with member initialisers (`Interface.h:326–328`, `:360`, `:368`), so a
new one starts empty, without a movie player, and with `EventFlag = EF_CONTROL`. The port's boot order
represents the object with module-level stores plus `destroyInterface()` (step 0 of the next boot), and its
contract is that the stores return to their constructed state. Three did not:

- `EventFlag` (`Interface.h:368`). A boot that ended with flags pending handed them to the next boot:
  measured `4253` → `4253` across boot 2 instead of `1`, i.e. a stale `EF_SELECTION` (128) bit. Boot 2's
  first `HandleEvents` then ran `SelectionChanged`, `UpdateAnimation`, `PortraitWindow.UpdatePortraitWindow`
  and `ActionsWindow.UpdateActionsWindow` from boot 1's leftovers. This is the one piece of state a browser
  re-boot did **not** re-initialise, and the reason the owner's "the second load is broken" report had a
  real smell behind it (`RB-R25-1`).
- The three palette stores (`Interface.h:402–404`) and `moviePlayer` (`Interface.h:360`) were left as the
  previous boot had them (RB-R25-2/3).

The round also censused the whole lifecycle so a later audit does not have to: 98 module-level mutable
bindings across the 21 files a boot touches, 28 carriers measured at runtime across two boots in one
process (27 equal, the `EventFlag` one the exception), 12/12 game-state fields identical after a boot-1 load
and a boot-2 load, one logger writer per boot with no doubled lines, 21 listener registrations and 0
leaking, and a teardown order of `abort` → `activeTeardown()` → `__grbBoot.close()` all before the new
engine exists.

**Nothing can remove a party member on a load or a re-boot.** Of the 18 call sites that can shrink the
roster in either tree, only three definitions exist (`leaveParty`, `delPC`, `delNPC`) and the two that are
structurally reachable on a load are double-gated on retail BG2:EE — `IniSpawn.initialSpawn`'s
`while getPartySize > 1` needs `HasFeature(SPAWN_INI)` and `bg2ee.js` sets `SpawnIni = 0` (0 IniSpawn
constructions in a full load, 0/40 areas carrying a spawn INI), and `UpdateHappiness`'s `leaveParty` is
guarded by `if (!actor.Ticks) return` while every loaded actor has `Ticks = 0`. The remaining fifteen are a
GUI script, chargen, a script action or an opcode effect.

## The ctor's console hotkey registers once per EventMgr (r2150)

`Interface::Interface` arms Ctrl+Space for `Console.ToggleConsole` on KeyDown
(`Interface.cpp:665–671`) on `EventMgr`, which upstream is a **static** — the constructor therefore
registers exactly one callback in the process's life, and `EventMgr::RegisterHotKeyCallback`
(`EventMgr.cpp:328–339`) appends to a `std::vector` per key without a duplicate check because nothing
ever calls it twice for the same key. The port turned that line into a public seam the host calls when it
attaches its own EventMgr (`boot.js`, `registerInterfaceHotKeys`), and since the host attaches on every
boot and every reload, two attaches bound **two identical callbacks** — measured 1 then 2, both calls
returning `true` — so one Ctrl+Space press would have run `Console.OnLoad`'s toggle twice.

The seam is now pinned to the instance it was made on, in `core/Interface.js`: a repeat for the same
EventMgr is a no-op, and a _different_ EventMgr takes the callback over (unregister from the old one
first). That is this port's spelling of "one static EventMgr"; `EventMgr` itself keeps upstream's
append-without-dedupe, because the duplicate was never the mechanism's fault. Pinned in
`r2150-round57-load-idempotence.test.js` (one callback on repeated attach, KeyDown consumed, KeyUp not,
the callback moving with the instance).

## Quitting returns to a reset Game, and the death window needs a computed window pack (r2117)

- `Interface::QuitGame` (`Interface.cpp:2481–2501`) stops the cutscene, hard-ends the music, stops the
  ambients, then `game.reset()` + `worldmap.reset()`, `SetNextScript("Start")` only when
  `BackToMain`, and `GSUpdate(true)`. The port's `quitGame` seam list was complete except the Game
  reset: `gameReset` was declared, read at `Interface.js:1455`, and **never supplied by any caller**
  (`grep -rn gameReset packages/engine/src` = 3 hits, all inside `Interface.js`). A quit therefore left
  the dead session's Game alive — roster, area graph and `protagonistMode` (a `No` from a game over
  disables the next session's `EveryoneDead`) — where upstream has no Game object at all. The flag pump
  now supplies `Game#reset`, the port's in-place analogue of `game = nullptr` / `std::move(newGame)`
  (GO-27-1).
- **Port deviation (rule 25; GAMEOVER-1):** the script command `GameOver(text)` of the Enhanced Editions opens the death window with that text, or the
  usual one for -1. Upstream has it as another name of `QuitGame` (`GameScript.cpp:718`), and `BALDUR.BCS` calls it when nobody of the party lives, so the window never showed.
- The death window asks for a **window pack computed from the screen**: `GUIWORLD.py:125` reads
  `GUICommon.GetWindowPack()`, which picks `GUIW20`/`GUIW19`/`GUIW13`/`GUIW10`/`GUIW08` from
  `SV_HEIGHT`/`SV_WIDTH` + `HasResource` and defaults to `GUIW` (`GUICommon.py:20–71`). The port asks a
  host seam instead, and a host-less boot answers `""` — not nullish, so `?? "GUIW"` never fires and
  window 17 fails to load (no death screen, no reload button). The shipped host supplies the pack, so
  the defect is host-mitigated; the faithful fix is to port `GetWindowPack` into
  `GUIScripts/GUICommon.js` and delete the seam (GO-27-2, open).

## A teardown releases stores; the boot's module-level closures need `dispose()` (r2118)

`~Interface` (`Interface.cpp:676–699`) is the whole teardown upstream, and `main` ends the process right
after `PluginMgr::Get()->RunCleanup()` (`GemRB.cpp:51–59`). A page that opens a second game never reaches
process exit, so the port has to reproduce both halves — and the one that mattered was the second.

- **`destroyInterface()` is `~Interface`'s member list**: the windows, the GameControl, the palette
  stores, `moviePlayer`, the spellbook memory, plus the plugin cleanups and the script registry
  (`ScriptEngine.GUIDict`, the GUI dictionary, the label-feature provider, the PVRZ page source). Its
  stores are the Interface's; that is why `getGame()`, `getGameControl()` and `getWindowManager()` answer
  `null` after a teardown, measured on a 1/3/6-area BG2:EE boot.
- **The graph that stayed reachable was not in a member.** Two module-level slots held closures created
  inside `bootEngine` — `ITMImporter`'s cached `proftype` `loadTable` and `boot.js`'s
  `activeResourceCache` — and each closure's scope chain _is_ the boot activation record, so each one
  pinned `Game`, `GameData`, `script`, `gameControl` and `fxServices` at once: 68.7 MB heap + 124.9 MB
  ArrayBuffers on 3 areas, and a one-lever bisection freed exactly 0 bytes. `PluginMgr.registerCleanup`
  (`PluginMgr.cpp:51–67`) had no registrations and no callers, and the cache slot was released only by the
  _next_ boot — so a second boot ran with two full graphs (158.7 MB heap + 246.7 MB AB across a 6-area
  re-boot).
- **What upstream remembers until its process ends** is forgotten here with the game, because the next one may be another: each module that keeps such a
  thing registers a function with `PluginMgr.registerCleanup`, and `destroyInterface()` runs them (NEXTGAME-1). So go the missing `xpbonus.2da` and
  `difflvls.2da` (`GameData.cpp:1007–1042`), the silent areas (`Map.cpp:2222`), the colours of sparks (`Particles.cpp:32–54`), the special items, the store at the right, the stream of the INI trigger
  (`Triggers.cpp:4775–4788`) and the spell lists of IWD2 (`CREImporter.cpp:2797`).
- **The characters are numbered anew** (`Scriptable.cpp:29`), and the tables of their rules are empty: a boot writes only the rows that its game has (NEXTGAME-2).
  `tests/integration/one-game-after-another.test.js` plays four games twice in one process. Both times must be equal, and no closed game may stay in memory.
- **`eng.dispose()` is the host-facing teardown** (idempotent): cache `dispose()` → `activeResourceCache
= null` → `destroyInterface()`. Measured on the fixed tree: 172.2 MB heap + 242.4 MB AB booted for a
  campaign + 3 areas → **41.2 MB / 0.2 MB after `dispose()` and dropping the handle**, against a 37.0/0.1
  MB module baseline, with `Game` collectable. What is left is module code, not a boot leak.
- **The host calls it.** `close` of a running game (`packages/host/src/game.js`) stops the frame loop, disposes its window
  manager and then runs `eng.dispose()` (r2119) — the engine half used to run only at the next boot's step 0, so
  a re-boot held two graphs at peak. A stopped loop draws no frame that was asked for before, which is why the order is
  load-bearing.
- **A GameData store is still missing** (`CACHE28-3`, open): `~Interface`'s `gamedata.reset()`
  (`Interface.cpp:695`) has no target because the port keeps GameData only inside the boot frame and
  `eng.gameData`, so the factory is emptied by the _cache's_ `dispose()` rather than by `~GameData`
  (`GameData.cpp:38–46`). No bytes hang on it after `dispose()`; the law is unported.

## `GetSystemVariable`'s types, and a ported law with no caller is dead code (r2118)

- **`GemRB.GetSystemVariable` answers a string or an int, not "the field".** `GUIScript.cpp:9676–9715`
  is `int value = 0; path_t path;` … `if (path.length()) return PyString(path); else
return PyLong(value);`: the four PATH ids (`SV_GAMEPATH`, `SV_SAVEPATH`, `SV_INICONFIG`,
  `SV_UNHARDCODEDPATH`) answer the path when set and the **int 0** when not, and the numeric ids answer
  InterfaceConfig's member initialisers (`Bpp 32`, `Width 640`, `Height 480`, `GamePath "."`;
  `InterfaceConfig.h:38,70–72,83`). An unknown index is −1. The port answered `""` for every unset
  path, which made `GameCheck.HasMod` build `/weidu.log` — an absolute path that cannot resolve — so
  `HasWideScreenMod()` was always false and the wide-screen branch of the window-pack law was
  unreachable (WP28-6/7/8/9).
- **`GUICommon.getWindowPack` existed and nothing called it.** `boot.js` answered
  `guiHooks.windowPack?.() ?? ""`, so without a host every pack site got `""`; the `?? "GUIW"` in
  `GUIWORLD.js` could never fire (`""` is not nullish) and the death window's `LoadWindow(17, "")`
  refused. Both facades now answer `GUICommon.windowPack(svc)` — the script's own law over the
  facade's `getSystemVariable`/`hasResource` — and the host asks the engine for the same value
  (`eng.getWindowPack()`), so the CHU loader and the GUIScripts cannot disagree (WP28-1/2).
