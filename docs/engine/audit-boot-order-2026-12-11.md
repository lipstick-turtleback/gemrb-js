# Boot order — r2281 review audit, 2026-12-11

Owner report behind r2281: opening a random game folder did not start the game correctly
and took the debug quickstart by default. This audit reviews r2281's fix against the
oracle (`_blobs_/gemrb-master/gemrb`) and records the boot-order design it led to,
[specs/boot-order.md](specs/boot-order.md).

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

Slices 1–2 of [specs/boot-order.md](specs/boot-order.md) §4: library mode arms no script;
`GUIScripts/DevStart.js` + `DevSetup.js` (GemRB's demo pack chain) carry every host dev
entry through `HandleFlags`; `apps/game/dev-entry.js` holds the host recipes;
`hasStartFlow` refuses unported packs by name. Behaviour change: the `?hero=random` dev hero
now leaves through `CharGenEnd` like a chargen hero and keeps the GAM's ControlStatus
(no forced party AI).
