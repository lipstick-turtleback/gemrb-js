# Start entry and folder re-open — audit, 2026-12-11

Owner report: _"opening a game folder automatically selects the game and starts actual
gameplay instead of showing the opening video and the default CHU game-mode selector /
options screen"_, then _"opening a game folder should not act as a quickstart shortcut, it
should be normal game loading and flow"_ and _"after one game was already loaded … the
whole game state should be reset"_.

Oracle: `_blobs_/gemrb-master/gemrb` (GemRB master). Behaviour wins over structure, per
AGENTS.md.

## What upstream does at start

| Step        | Oracle                                                                                                                                                                                                                                  |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Init        | `Interface::Init` sets `QuitFlag = QF_CHANGESCRIPT` (`core/Interface.cpp:568`) and calls `SetNextScript("Start")` — "Start is the first script executed" (`:408`).                                                                      |
| First frame | `Interface::HandleFlags` consumes `QF_CHANGESCRIPT`: `LoadScript(nextScript)` + `RunFunction(nextScript, "OnLoad")` (`:889–893`).                                                                                                       |
| `Start.py`  | Logos (`GUIScripts/bg2/Start.py:115–130`), then the branch ladder: BG:EE window 7 (`:132–134`), no ToB → `RunStart2(False)` (`:137–139`), BG2:EE chooser window 11 (`:141–143`), classic SoA/ToB window 7 (`:145–165`).                 |
| `RunStart2` | ToB `INTRO`/`ThemeT.mus`, BG:EE `INTRO`/`oldthm.mus` (the `elif IsBGEE()` arm, `:24–31`), classic `INTRO15F`/`Theme.mus` (`:33–41`).                                                                                                    |
| Re-entry    | GemRB owns exactly one `Interface` per process; its destructor frees `winmgr`, `worldmap`, the audio objects, `Spellbook::ReleaseMemory()` and `gamedata` and wipes `CachePath` (`:676–699`). Loading another game means a new process. |

## Findings

| id    | severity | subsystem | port location                     | oracle cite                                                            | finding                                                                                                                                                                                                                                                                                                                                                                 | status                                                          |
| ----- | -------- | --------- | --------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| STR-1 | P1       | host      | `apps/game/main.js` pre-game gate | `Interface.cpp:408`, `GUIScripts/bg2/Start.py:115–165`, `iwd/Start.py` | The pre-game GUI phase was gated on `isBG2OrEE(eng)`. Every other folder — BG:EE, IWD:EE, IWD2, PST — fell through to the host's "provisional fighter" path: `loadCampaignTemplate` + a host-built level-7 fighter + `STARTARE` entry. Opening a BG:EE folder landed directly in AR2600's prologue with the narrative popup, logo movie and START window 7 never shown. | fixed r2281 — `boot-entry.test.js`, `r2281-start-entry.test.js` |
| STR-2 | P2       | engine    | `boot.js` init, `Start.js`        | `Interface.cpp:408,568`; `Start.py:11–41,132–165`                      | `bootEngine` left `QuitFlag = QF_NORMAL` and no next script; the host stood in for `Interface::Init` by calling `setNextScript("Start")` inside its chargen loop (only for BG2). Start.js also refused every game type but bg2/bg2ee/bgee and `RunStart2` lacked upstream's BG:EE arm (INTRO bit 2 / `oldthm.mus`) and used `Theme.mus` there.                          | fixed r2281 — `r2281-start-entry.test.js`                       |

## Fix

- `bootEngine` arms the start script like `Interface::Init`: `QuitFlag = QF_CHANGESCRIPT` +
  `SetNextScript("Start")`, with the oracle cites in place. A fresh boot therefore always
  lands in the game's own start flow.
- `apps/game` no longer decides the entry by game family: `bootEntry()` (new module, pinned by
  `boot-entry.test.js`) runs the pre-game loop for every folder. Only the explicit dev entries
  skip it and drop the armed script through the new `Interface.clearNextScript()` seam:
  `?debug=1` (debug party/area preview), `?save=` (GAM restore), `?hero=random` (BG2 charger
  shortcut) and `?chargen=0` (the old provisional-party diagnostic). The host-side
  `setNextScript("Start")` stand-in and the `GUICG.chu` precondition are gone: the engine
  decides, and a missing window is the script's own logged refusal (rule 12).
- `Start.js` follows the pack law and upstream's ladder: the module serves the game types whose
  GUI pack is bg2 (`usesBG2GUI`: bg2, bg2ee, bgee, iwdee) and refuses iwd/pst, which have their
  own Start modules. `RunStart2` keeps the three arms (ToB, BG:EE, classic).
- Harnesses that drive a game directly (`hud-entergame`, `gui-game-expansion`,
  `gui-spellbook-window`) drop the armed script the way a dev entry does; a pending
  `QF_CHANGESCRIPT` would otherwise run `Start.OnLoad` and clear the `EventFlag` they queue.

## Re-boot (second folder in one page)

`destroyInterface()` + `bootEngine`'s cache/config/dictionary/ScriptEngine.GUIDict resets
already mirror `~Interface` + `Init`; observed end to end with the dev harness:

- BG2:EE folder → logo → START window 11 (campaign chooser). Open BG:EE in the same page →
  the logo movie plays again, `SeenIntroVideos`/`oldgame`/`PlayMode` are empty again in the new
  engine, the BG2:EE window is gone and BG:EE's START window 7 is live.
- Re-opening the same BG2:EE folder behaves the same way (window 11, fresh dictionaries).

Harnesses that boot twice in one process are pinned by `r2281-start-entry.test.js`
(`clearNextScript … the next boot arms it again`).

## Verified clean

- `Interface::HandleFlags`' `QF_CHANGESCRIPT` consumption and `SetNextScript`'s atomic flag
  OR (`Interface.cpp:889–893`, `:4238–4241`) — `core/Interface.js` matches.
- `~Interface` teardown stores (`Interface.cpp:676–699`) — `destroyInterface()` matches,
  including `Spellbook::ReleaseMemory` and the `CachePath` wipe (`boot.js` also clears
  `cacheDirectory` unless `KeepCache`).
- The BG2:EE / BG:EE start windows themselves (controls, labels, hover states, Options and
  Quit wiring) were already pinned by `gui-start.test.js` and stay green.
