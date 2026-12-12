# Boot order — r2281 review audit, 2026-12-11

Owner report behind r2281: opening a random game folder did not start the game correctly
and took the debug quickstart by default. This audit reviews r2281's fix against the
oracle (`_blobs_/gemrb-master/gemrb`) and records the boot-order design it led to,
[mechanics/runtime/boot-order.md](../../mechanics/runtime/boot-order.md).

## Verified clean

- r2281's core fix: `bootEngine` arms `Start` + `QF_CHANGESCRIPT` like `Interface::Init`
  (`core/Interface.cpp:408,568`); `Start.js` matches `GUIScripts/bg2/Start.py:11–165` line for
  line (branch order, the three `RunStart2` arms, window ids, strrefs).
- `apps/game/boot-entry.js`: a plain folder open runs the start flow for every game family.

## Findings

| id   | severity | subsystem | port location                      | oracle cite                                                | finding                                                                                                                                                                                                                                                                                 | status                                                          |
| ---- | -------- | --------- | ---------------------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| BO-1 | P2       | engine    | `boot.js` Init arming              | `Interface.cpp:404–408`                                    | r2281 armed `Start` unconditionally; upstream arms it only `if (!config.UseAsLibrary)`.                                                                                                                                                                                                 | fixed r2282 — `r2282-dev-start.test.js`                         |
| BO-2 | P2       | host      | `apps/game/main.js` dev entries    | `GUIScripts/demo/Start.py:37–41`, `demo/SetupGame.py:8–22` | Dev entries (`?debug=1`, `?chargen=0`, `?hero=random`, `?save=`) built the game in host code before any frame and erased the armed script (`clearNextScript`). They never went through `QF_ENTERGAME`, so `Console.OnLoad`, `Game.EnterGame` and `ConsolidateParty` never ran for them. | fixed r2282 — `dev-entry.test.js`, `r2282-dev-start.test.js`    |
| BO-3 | P3       | tooling   | `scripts/soak-*.mjs`               | `Interface.cpp:889–893`                                    | The soak probes tick `updateGameLoop` without clearing the armed script, so the first `HandleFlags` ran `Start.OnLoad` over the soaked area and reset `EventFlag` (`:819`).                                                                                                             | fixed r2282 — probes call `clearNextScript()`                   |
| BO-4 | P3       | host      | `apps/game/main.js` pre-game entry | every pack ships `Start.py` (`GUIScripts/iwd/Start.py`)    | Classic iwd/how have no ported `Start`; the bg2 one refuses, and the pre-game loop waited forever on a blank screen.                                                                                                                                                                    | fixed r2282 — `hasStartFlow` refusal, `r2282-dev-start.test.js` |
| BO-5 | P3       | engine    | `GUIScripts/GameCheck.js:144`      | `GUIScripts/bg2/Start.py` has no IWD:EE branch             | IWD:EE runs bg2's `Start` (port extension r2275): `RunStart2(False)` plays `INTRO15F`, sets `BALDUR`/`WORLDMAP` and `Theme.mus`. Unverified against any upstream IWD:EE flow.                                                                                                           | open                                                            |

## Fix (r2282)

Slices 1–2 of [mechanics/runtime/boot-order.md](../../mechanics/runtime/boot-order.md) §4: library mode arms no script;
`GUIScripts/DevStart.js` + `DevSetup.js` (GemRB's demo pack chain) carry every host dev
entry through `HandleFlags`; `apps/game/dev-entry.js` holds the host recipes;
`hasStartFlow` refuses unported packs by name. Behaviour change: the `?hero=random` dev hero
now leaves through `CharGenEnd` like a chargen hero and keeps the GAM's ControlStatus
(no forced party AI).

## BO-6 — a queued load is entered before it finishes (2026-12-11, slice-3 work)

**Repro** (`grb-tmp/probe-qload.mjs`, real BG2:EE): quick-save a game with a party and
4242 gold, boot fresh, press the quick-load key with no host hook, pump one frame.
Right after that frame the game has 0 PCs and no area; a few microtasks later the
loaded game appears (gold 4242, 1 PC, AR0602), but it was never entered.

**Cause.** `GUILOAD.QuickLoadPressed` queues `SetupLoadGame` and sets `QF_ENTERGAME`
(`GUILOAD.py:169–175`). Upstream's `HandleFlags` then runs `LoadGame` **synchronously**
and enters the loaded game in the same pass (`Interface.cpp:845–884`). The port's
`loadSavedGame` is async (it awaits the party/NPC CRE loads and the save's aux
streams), but `handleFlags` drops the returned promise and runs `QF_ENTERGAME` at
once: `EnterGame` runs on the empty game, and the loaded game is never entered
(no `Game::EnterGame`, no `ConsolidateParty`, no `ChangeMap`).

**Related.** With a game already running, `pumpLoadGame` rejects with "Save loading
requires a fresh game" and nothing catches it: an unhandled rejection that kills
the Node process (rule 12). Upstream's `LoadGame` replaces the running game itself
(`Interface.cpp:2510–2520`, `delete game`).

**Fix plan (BO-6).** Upstream's main loop blocks inside `LoadGame`; nothing else
runs but the load screen's own `LoadProgress` drawing. The port models that
at the thinnest seam: when `loadGame` returns a promise, `handleFlags` records it
and stops, so the rest of the pass (`QF_ENTERGAME`, `QF_CHANGESCRIPT`) waits. While
it is pending, `mainLoopFrame` skips flags, events, GUI behaviour and the game
tick, and still draws windows (the load screen). When it settles, the next frame
resumes the pass with the loaded game. A rejected load logs FATAL "Unable to
load game." (`Interface.cpp:2620`; already logged by `pumpLoadGame`), and the
pending `QF_ENTERGAME` is dropped with a logged refusal rather than entering an
empty game (upstream would have aborted). The "fresh game" limit (in-game loads
without a host restart) stays as it is and is recorded here as **BO-7** (open):
the browser host restarts its session to load, so only the engine fallback hits it.

**Status.** BO-6 fixed r2287 as planned (pins: `r2287-async-loadgame.test.js`; the real
BG2:EE round trip in `apps/game/dev-entry.test.js`, which fails without the fix: the
host seam is never reached with the loaded party). BO-7 is open in `found-issues.md`.

**BO-7, why it stays open (r2288 note).** Upstream swaps in a freshly loaded `Game`
(`Interface.cpp:2580–2582`, `gamMgr->LoadGame(std::make_unique<Game>(), …)`) and drops the
old one. The port's boot builds one `game` object and closes many seams over it, and
`loadSavedGame` fills that object in place, hence its fresh-game guard. Loading over a
running game needs either the session-level swap upstream does or a full `Game` reset.
That is a structural slice of its own. The browser host already restarts its session for
every load, which has the same effect.

## BO-5 — IWD:EE's start flow checked against its own data (r2291)

Upstream has no IWD:EE game type: there is no `GUIScripts/iwdee` and no `unhardcoded/iwdee`,
and `iwdee` only appears in comments (`Game.h:276`, `globals.h:123`). There is no upstream
flow to port. What can be checked is the port extension (r2275, the bg2 pack) against the
data it runs on:

- **CHU layout:** IWD:EE's `START.CHU` has the same window set as BG2:EE's (windows 0–12,
  including 7 and 11 that `bg2/Start.py` opens), and so does `GUICONN.CHU` (0–23). The
  bytes differ only by EE revision. Classic IWD's `iwd/Start.py` instead opens window 0 of
  `GUICONN` as its main menu, which is the wrong window here.
- **Campaign files:** `BALDUR.GAM` and `WORLDMAP.WMP` ship. `EXPMAP.WMP` does not: Heart
  of Winter's areas are on the one world map, so classic IWD's three-argument
  `SetMasterScript` (`iwd/Start.py:33–36`) does not apply.
- **Media:** `theme.mus` ships (a loose playlist). **`INTRO15F` does not** (`movies/` has
  `intro.wbm`, `bislogo.wbm`, `wotc.wbm`, `tsrlogo.wbm`, …). `RunStart2` asked for the
  missing movie. Fixed r2291: IWD:EE plays `INTRO`, as classic IWD's own Start does
  (`iwd/Start.py:30`). Pin: `r2281-start-entry.test.js`.

BO-5 is closed: the extension is the only start flow that fits IWD:EE's data, and it no
longer names media the game lacks.
