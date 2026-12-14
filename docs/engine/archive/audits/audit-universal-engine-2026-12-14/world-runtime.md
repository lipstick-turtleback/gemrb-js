# World runtime — supporting report, universal-engine review 2026-12-14

## Scope and method

Scope: tick loop, area/map lifecycle, movement, travel, world objects. Port files reviewed:
`core/Game.js`, `Map.js`, `MapMgr.js`, `TileMap.js`, `TileProps.js`, `Searchmap.js`,
`TraversabilityCache.js`, `PathFinder.js`, `PathFinderRequest.js`, `PathFinderScheduler.js`,
`PathFinderWorker.js`, `AreaAnimation.js`, `Spawn.js`, `WorldMap.js`, `Calendar.js`, `Timer.js`,
`GlobalTimer.js`, `core/Scriptable/{Movable,Door,Container,InfoPoint,Highlightable,Selectable,Scriptable}.js`,
`core/GUI/GameControl.js` (world paths only), plus the `boot.js` wiring that supplies the map/actor
seams (`boot.js:5193–5330`). Oracle: `_blobs_/gemrb-master/gemrb/core/{Game,Map,GlobalTimer,
Interface,WorldMap,Calendar,TileMap}.cpp`, `core/Scriptable/{Door,Container,InfoPoint,Highlightable,
Movable}.cpp`, `core/PathFinder.cpp`, `core/PathFinderScheduler.cpp`, `core/Timer.h`,
`core/Core.cpp`, `includes/globals.h`, `core/Orientation.h`.

Method: docs first (they claim behaviour), then the port, then the oracle at the exact cited line.
Everything below was read in both trees; nothing is inferred from the docs alone. Doc claims I
could confirm are listed under _Verified clean_; the doc claim I could falsify is UE-WR-1.

Read-only: no repo file was modified; no test/build suite was run (five sibling reviewers).
Only cheap commands were used (`grep`, `sed`, `awk`, `ls`).

## Findings

| id      | severity | subsystem - port location                                                                                                  | oracle cite                                                         | finding                                                                                                                                                                                                                                                                                                                                         | evidence                                                                                                                                                                                                            |
| ------- | -------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UE-WR-1 | P4       | docs `mechanics/world/movement-and-pathfinding.md:127` vs `core/Scriptable/Movable.js:717`                                 | `core/Scriptable/Movable.cpp:424`                                   | The law page states the `DoStep` collision lookahead wrongly; the code is right and the page contradicts it.                                                                                                                                                                                                                                    | Page: `r = (circleSize < 3 ? 3 : circleSize - 1) * 3`; oracle: `((circleSize < 3 ? 3 : circleSize) - 1) * 3`; port `(Math.max(3, this.circleSize) - 1) * 3`                                                         |
| UE-WR-2 | P3       | `core/Game.js:456–531` (`getMap` + `placePersistents`)                                                                     | `core/Game.cpp:847–851,879–889`, `core/Map.cpp:1718–1728,1742–1753` | `getMap(area, change=true)` runs roster placement on a **resident** area, and adds PCs with `init=true`; upstream returns at the `FindMap` cache check before `PlacePersistents`/`InitActors`, and adds PCs with `init=false`. The deviation is documented on a mechanics page but not marked in code and has no `decisions.md` entry (rule 1). | `Game.js:489` `this.placePersistents(map, name)`; `Game.js:512–513` PC loop with `init = true` and an extra `!actor.getCurrentArea()` filter upstream lacks                                                         |
| UE-WR-3 | P4       | `core/Map.js:839–840, 989`; `core/Map.js:1359–1363`                                                                        | `core/Map.cpp:470,553–559,678`                                      | Missing DI seams silently _change tick semantics_ instead of failing loudly (rule 12): no `gameControl` ⇒ the `DF_FREEZE_SCRIPTS` pause gate vanishes and the stuck-actor NPCBump limb never fires; no `game.pathFinderScheduler` ⇒ pathing silently degrades from the queued (next-sync) mode to immediate in-call results.                    | `const control = this.services.gameControl ?? game.services.gameControl;` then `if (control?.getDialogueFlags?.() & DF_FREEZE_SCRIPTS) return;`; `return scheduler?.requestPath ? scheduler : immediatePathFinder;` |
| UE-WR-4 | P4       | `core/Game.js:1786–1788`                                                                                                   | `core/Game.cpp:2510`                                                | `checkPartyBanter` returns `false` with no log when `banttimg.2da` cannot be loaded; upstream asserts the table. A missing/corrupt table silently disables all party banter for the session and the deviation from the assert is unmarked.                                                                                                      | `const bantTiming = …loadTable?.("banttimg", true); if (!bantTiming) return false;`                                                                                                                                 |
| UE-WR-5 | P4       | `core/Game.js:341–360`; `core/Map.js:958`; `core/Core.js:245–246,325–329`; `core/Scriptable/Scriptable.js:282–284,704–706` | —                                                                   | Duplicated / dangling JSDoc blocks. Some are merely noisy; two are actively misleading (a `DeleteActor` doc with no member; a class doc that a later declaration steals).                                                                                                                                                                       | three stacked `GetPC` blocks then `getPC`; `/** DeleteActor … */` immediately above `#updateMovement`; two `/** GetHour */`, two `/** Schedule */`, two `/** SetInternalFlag */`                                    |

### UE-WR-1 — the collision-lookahead formula on the movement law page is wrong

**What upstream does.** `Movable::DoStep` sizes the along-the-step actor probe as

```cpp
int collisionLookaheadRadius = ((circleSize < 3 ? 3 : circleSize) - 1) * 3;   // Movable.cpp:424
```

The subtraction is _outside_ the conditional, so a circle size of 1 or 2 gives `(3-1)*3 = 6` pixels,
size 4 gives 9, size 5 gives 12. The final-leg clamp then reduces it to the remaining leg length
(`Movable.cpp:430–436`).

**What the port does.** `core/Scriptable/Movable.js:717` —
`let collisionLookaheadRadius = (Math.max(3, this.circleSize) - 1) * 3;`. This is exactly
`((circleSize < 3 ? 3 : circleSize) - 1) * 3`, and the clamp at `:721–726` mirrors
`static_cast<int>(legLeft / stepLength)`. **The code is faithful.**

**What the page says.** `docs/engine/mechanics/world/movement-and-pathfinding.md:127` prints

```
r = (circleSize < 3 ? 3 : circleSize - 1) * 3      # px ahead
```

which reads as `(circleSize < 3 ? 3 : (circleSize - 1)) * 3`, i.e. **9** px for a size-1/2 creature
instead of 6. Every other number on that page (the 11.32 px/tick straight leg, the (8,6) diagonal,
the `speed 1132` sub-pixel boundary, `PF_SIGHT` behaviour) reproduces exactly, so this is an
isolated typo in the pseudocode, not a shifted quote.

**Impact.** AGENTS.md rule 10 makes the mechanics pages the memory: later rounds are told to cite
the docs and not re-read the C++. A future "fix the code to match the page" widens the blocking
corridor by 50 % for every small creature — the exact class of regression the page exists to
prevent (a mover held 9 px from a parked actor instead of 6 changes when the near-goal
abandon/`WalkTo` retry fires).

**Suggested fix.** Correct the page to
`r = ((circleSize < 3 ? 3 : circleSize) - 1) * 3`, and add the two worked values (6 for size 1–2,
12 for size 5) so a reader can tell the parenthesisation apart.

**Pinning test idea.** `movable-verify.test.js`: assert the observable radius rather than the
constant — put a blocker **7 px** ahead along a straight leg and assert the mover does _not_
detect it for `circleSize = 2` (upstream 6), and that it _does_ at 5 px. A second case with
`circleSize = 4` and a blocker 8 px ahead pins 9. Both fail if anyone "corrects" the code to 9/6.

### UE-WR-2 — resident-area re-entry re-runs `PlacePersistents`, and the PC limb differs from upstream

**What upstream does.** `Game::GetMap(areaName, change)` calls `LoadMap(areaName, change)`
(`Game.cpp:687`); `LoadMap` first does `int index = FindMap(resRef); if (index >= 0) return index;`
(`:847–851`) — so a **resident** area short-circuits before any of the load work. Only a fresh load
then runs `newMap->AddActor(pc, false)` for matching PCs (`:879–883`), `PlacePersistents(newMap,
resRef)` (`:884`, which itself does `newMap->AddActor(NPCs[i], false); NPCs[i]->SetMap(newMap);`,
`:828–844`) and finally `newMap->InitActors()` (`:885`), whose comment is explicit: _"setting the
map can run effects, so play on the safe side and ignore any actors that might get added"_
(`Map.cpp:1718–1728`). `Map::AddActor(actor, init)` (`Map.cpp:1742–1753`) only sets `AreaName` and
pushes; `SetMap` + `MarkVisited` happen for `init`, or for every resident when `InitActors` runs.

**What the port does.** `Game.getMap` (`Game.js:456–489`) resolves the map first and then, on the
`change` path, _unconditionally_ calls `this.placePersistents(map, name)` (`:489`) — including on
the resident/cache-hit case where upstream returns at `:851`. And `placePersistents`
(`Game.js:510–531`) differs from `Game::PlacePersistents` in two ways:

- it adds PCs with `init = true` (`:513`; upstream `AddActor(pc, false)` at `Game.cpp:881`), and
- it filters PCs by `!actor.getCurrentArea()` (`:513`), a guard upstream does not have — but note
  the PC loop is effectively dead on the _fresh load_ path because `loadMap` already attached them
  at `Game.js:2019–2021`, so the filter only matters on the cache-hit path this finding is about.

`loadMap` itself (`Game.js:1994–2034`) is faithful: cache check, load-screen, ARE extraction,
`addMap`, the PC loop with `init = false`, `placePersistents(…, true)`, `initActors()`, then the
`SPAWN_INI` fog-then-ini-spawn order (`Game.cpp:893–897`) and the reverb push (`:899`).

**Impact.** On every re-entry into a still-resident area the port eagerly re-attaches roster NPCs
whose `AreaName` matches, instead of letting the deferred `MoveToArea` (opcode 186) finish them in
the resident area's effect pass — that is what upstream relies on and what
`docs/engine/mechanics/world/area-placement.md` ("Deferred NPC transfers") describes as the law.
The visible risk is an NPC materialising at its authored position a few ticks early (or being
stamped by `SetMap` before the surrounding actor list is complete, the very hazard
`Map::InitActors`' comment guards against). The `init=true` on PCs additionally calls
`actor.setSpeed(false)` (`Map.js:1272`) that upstream does not call from `AddActor`.

This behaviour _is_ described on `world/area-placement.md` ("The direct engine also attaches
pending roster actors when selecting a resident destination. The upstream loader skips roster
placement on cache hits (`Game.cpp:847–854`)."), so it is a known deliberate seam — but the code
comment does not say "deviation", cites no upstream line for the cache hit, and `decisions.md`
has no entry (grep over `decisions.md`/`found-issues.md` finds no `placePersistents` row). Rule 1
requires the deviation and its reason in the same comment.

**Suggested fix.** Either (a) keep the eager attach, but mark it
`// Port deviation (ahost cache seam): upstream returns at Game.cpp:847–851 …` and append a
`decisions.md` entry plus a `found-issues.md` row; or (b) restore upstream's split — do the roster
placement only from `loadMap`, and let the deferred effect finish roster actors on re-entry, with
`getMap(change)` never calling `placePersistents`.

**Pinning test idea.** A `boot-scripts`-style headless case: load area A, start a `MoveToArea` for a
nonpersistent NPC into A while A is resident, then `getMap("A", true)`. Assert the NPC is _not_
attached by `addActor` before the destination's `updateEffects` pass runs, and is attached by that
pass — that pins the upstream split. A second assertion that `getMap("A", true)` calls
`addActor` zero times on an unmodified resident map pins the cache-hit short circuit.

### UE-WR-3 — silent DI-seam fallbacks change tick and movement semantics

**What upstream does.** `Map::UpdateScripts` dereferences the control unconditionally
(`core->GetGameControl()->GetDialogueFlags() & DF_FREEZE_SCRIPTS`, `Map.cpp:470`) and the stuck-actor
limb calls `core->InCutSceneMode()` (`Map.cpp:553`). The pathfinder is a process-wide singleton
(`PathFinderScheduler::Sync`, `Game.cpp:1650`), so "no scheduler" is not a reachable state.

**What the port does.** `Map.js:839` `const control = this.services.gameControl ?? game.services.gameControl;`
and `:840` `if (control?.getDialogueFlags?.() & DF_FREEZE_SCRIPTS) return;`. With no seam,
`undefined & 4096` is `0`, so the pause gate silently passes: the map script pass, actor scripts,
`DoStepForActor`, doors/containers/regions and `updateSpawns` all run on a **paused** game. The
same `control` feeds the cutscene check at `:1010`, silently disabling the `NPCBump` escape hatch.
Separately, `Map.getPathFinderScheduler()` (`:1359–1363`) falls back to `immediatePathFinder` when
`game.pathFinderScheduler` is absent — a fallback that changes _when_ a path becomes visible
(same call vs. next `sync`), i.e. it changes the tick law, not just performance.

Both seams are in fact supplied by the shipped hosts (`boot.js:5193` `gameControl`, `boot.js:5136`
`pathFinderScheduler`), so this is a robustness/rule-12 defect rather than a live bug — hence P4.

**Suggested fix.** Log once (as `Map.#noTileProps` already does for tile properties) on each fallback,
naming the map and what is being skipped; or make `updateScripts` refuse and log when no control
exists, matching upstream's unconditional dereference in spirit.

**Pinning test idea.** Construct an `AreaMap` with no `gameControl` seam, set a scriptable that
counts `update()` calls, run `map.updateScripts(game)`, and assert one WARNING naming the map and
that the pass did not proceed past the freeze gate. Same shape for `getPathFinderScheduler()`
returning the immediate singleton (assert the log).

### UE-WR-4 — `checkPartyBanter` refuses silently on a missing `banttimg.2da`

**What upstream does.** `Game::CheckPartyBanter` does `AutoTable bantTiming =
gamedata->LoadTable("banttimg", true); assert(bantTiming);` (`Game.cpp:2510–2512`). In a release
build the assert is compiled out and the next `QueryFieldSigned` is undefined behaviour.

**What the port does.** `Game.js:1786–1788`: `const bantTiming = …loadTable?.("banttimg", true) ??
…loadTable?.("banttimg", true); if (!bantTiming) return false;` — no log, no flag, and the `??`
chain means a _missing `gameData` service_ also lands here. Rule 12 requires the refusal to name
itself; rule 1 requires the assert→return deviation to be marked.

Note the neighbouring `CheckAreaComment` (`Game.js:1667–1690`) is upstream-silent at `if (!tm) return;`
(`Game.cpp:2557`), so only the banter limb is a deviation.

**Suggested fix.** `Log(LogLevel.WARNING, "Game", "CheckPartyBanter: banttimg.2da unavailable; party banter disabled")`
once, and add the `// Port deviation … upstream asserts at Game.cpp:2510` marker.

**Pinning test idea.** `game-banter.test.js`: a `Game` whose `gameData.loadTable` returns `null` for
`banttimg` returns `false` **and** emits the warning; a second case with `gameData` absent entirely
(the `??` chain) must warn about the service, not about the table.

### UE-WR-5 — duplicated and dangling JSDoc blocks

Verified instances (all read back byte-exact):

| file:line                               | defect                                                                                                                                                                                                                                                            |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/Game.js:341–360`                  | **three** consecutive `/** GetPC … */` blocks on one method. They disagree only in narrative (one cites "found-issues W11-TS-P0-2", one cites "r1775", one cites "r1818 / proposed fix GM-1 disproven").                                                          |
| `core/Map.js:958`                       | `/** DeleteActor (Map.cpp:1773–1795). Roster demotion and spatial cleanup use services. */` sits alone, attached to nothing; the real `deleteActor` is at `:440`. The next member down is `#updateMovement`.                                                      |
| `core/Core.js:245–246`                  | two `/** GetHour (Interface.h:115) … */` blocks.                                                                                                                                                                                                                  |
| `core/Core.js:325–329`                  | a two-line `Schedule` block immediately followed by a second one-line `Schedule` block.                                                                                                                                                                           |
| `core/Scriptable/Scriptable.js:282–284` | `/** Scriptable (Scriptable.h:240–420). */` is followed by `/** Rule-21 bound for ProcessActions … */` and `const MAX_ACTIONS_PER_TICK = 1000;` _before_ `export class Scriptable` — so a doc tool attaches the class doc to the constant and the class has none. |
| `core/Scriptable/Scriptable.js:704–706` | two `/** SetInternalFlag … */` blocks.                                                                                                                                                                                                                            |

**Impact.** Rule 25 makes the docs the maintained home for mechanics knowledge, and these comments
are the in-code half of it. The `GetPC` stack in particular costs a reader three paragraphs to learn
one sentence, and the two "disproven fix" narratives invite a future round to re-open a settled
question — exactly what rule 17's lessons loop is meant to stop. The `Scriptable` mis-attachment is
the one with a mechanical consequence: the class itself shows no doc comment to tooling or to a
`read_file`-driven agent.

**Suggested fix.** Keep one block per symbol (the most recent, with the pinning test name), delete
the rest; move the `DeleteActor` text onto `deleteActor`; put `MAX_ACTIONS_PER_TICK`'s note above the
constant _after_ the class doc, or reorder so the class doc is adjacent to the class.

**Pinning test idea.** Not a runtime law — a lint gate. `scripts/` already has repo gates
(`check:loops`, `check:cites`); a `check:docs-adjacent` that flags two consecutive JSDoc blocks and
a JSDoc block followed by a non-declaration would catch the whole family mechanically and is
cheaper than re-finding these.

## Verified clean

Everything below was read in both trees and matches; no action needed.

### Tick loop and pause (question 1)

- **`Interface::Main` frame order** — `Interface.js:4764–4845` reproduces `Interface.cpp:1030–1079`:
  timer sweep on the **previous** frame's sample (`:4768–4770` vs `:1029–1039`), `HandleFlags` drain,
  events only with a gamectrl, `time = GetMilliseconds()`, the `>= 1000/ticksPerSec` gate, `GameLoop`
  → `GlobalColorCycle.AdvanceTime` → `lastGameUpdate = time`, then `DrawWindows` every frame. The
  FPS block matches `:1066–1077`.
- **`Interface::GameLoop`** — `Interface.js:2226–2239`: `update_scripts = gc ? !(flags & DF_FREEZE) : false`
  (including upstream's `update_scripts = false` default when there is no control), `GSUpdate`,
  then `changeMap(getFirstSelectedPC(true), false)` **outside** the `do_update` gate, then
  `game.updateScripts()` only on a true return. Matches `Interface.cpp:1892–1911`.
- **`GSUpdate`** — `Interface.js:2201–2211`: `timer.update()` when enabled, `timer.freeze()` otherwise,
  `false` either way for the freeze arm. Matches `Interface.cpp:2466–2473`; the missing-timer case
  logs (rule 12) instead of pretending the clock advanced.
- **`Game::UpdateScripts`** — `Game.js:652–706` vs `Game.cpp:1599–1671`, limb for limb: `Update()`,
  `DrainCompletedPathsEarly` **before** the map loop (and the important subtlety that
  `partyAttack = false` is cleared _before_ the loop at `:657` so a `Map::UpdateScripts` attack sets
  it again — the port has this right), map loop against the **live** `this.maps.length`, the
  combat counter 150/dec/`combatEnded`, `shouldChangeSong(partyAttack || combatEnded)`, the two
  countdown decrements, eviction over **forward indexes bounded by the initial count** (`:679–682`
  vs `:1636–1643`), `scheduler.sync(maps)`, the timed-event block (`:686–692` vs `:1649–1657`,
  including "decrement even on the firing pass" and clearing the handler), then
  `everyoneDead()` → death window + `toggleViewsEnabled(false, "NOT_DLG")`, else `partyOverflow()` →
  `partySize = 0` + reform window.
- **`GlobalTimer::Update`/`Freeze`/`UpdateViewport`/`DoStep`/`DoFadeStep`** — `GlobalTimer.js:70–300`
  vs `GlobalTimer.cpp:17–234`: the `goto end` structure is preserved by explicit early returns
  (`startTime = thisTime; return true` for no-startTime / no-gc / no-game / no-map), the
  fade-or-shake arm refreshes fog only when `!fadeToCounter` and projectiles only when shaking,
  then `RealTime++` and `return false`; the ordinary arm runs fog → effects → projectiles →
  `advanceTime(1)` → banter/comment short circuit → bored → `RealTime++`. `RealTime` narrows with
  `>>> 0` at all three sites. The remainder-keeping `startTime` is the documented deviation
  (`clocks.md` "Port timer matched these rows"), and `doStep`'s `goal = gc->Viewport().origin`
  copy semantics are handled with an explicit `new Point`.
- **Pause** — `setPause`/`togglePause`/`autopause`/`isFreezed`/`setUpdateScripts` exist
  (`Interface.js:2158–2200`, `3550–3560`) with the `PF_FORCED` cutscene/dialog refusal; the
  `DF_FREEZE_SCRIPTS` gate is read after the area pass (`Map.js:840` vs `Map.cpp:470`), so a text
  screen opened by the area script stops the actor pass, exactly as upstream's comment says.
- **`Map::UpdateScripts`** — `Map.js:831–877` vs `Map.cpp:424–646`: `markNewFrame`, the
  **any-nonzero-InParty** scan before queue generation, the four-way area-pass table
  (`has_pcs` → `Update`, else `ProcessActions` iff master **and** non-empty, else return), Time Stop
  owner clear, `time = game.Ticks`, reverse `RunScripts` walk with the **mid-pass area-departure
  skip** and `timeStoppedFor`, `fxqueue.cleanup()` **before** the helpless test, the helpless skip
  clearing `IF_JUSTDIED` with the `stateOverrideFlag`/`stateOverrideTime` exemption and the
  `RULES_3ED` race-190 carve-out, then `update()` → `clearTrap` → `updateActorState` → `setSpeed(false)`
  → movement; Display queue cleanup only; doors then containers then info points in index order;
  `updateSpawns()`, `generateQueues()`, `sortQueues()`.
- **`SetPriority`/`GenerateQueues`/`SortQueues`** — `Map.js:880–940` vs `Map.cpp:2395–2472`. The
  autopause/spotted calls sit in the same places relative to the stance and schedule tests, the
  `ForceScriptCheck()` short-circuit is only reached when `scheduled && !visible` in both, `activate()`
  precedes the spotted/autopause pair, `hostilesVisible` is updated once after the walk, and the
  queue clear/sort semantics are right (descending Y, ES2019 stable sort = the documented tie-break
  deviation).
- **`DoStepForActor`** — `Map.js:1031–1063` vs `Map.cpp:678–689`: the immobile/zero-speed/off-map/
  `NO_DEAD` gate and the `STATE_CANTMOVE` suppression are equivalent (the port folds the last one
  into the early return), and the nearby-blocker repath uses `circleSize` when the mover can bump
  and `CircleSize2Radius()*4` otherwise (`Map.cpp:538–542`).
- **`GlobalTimer` clock arithmetic consumers** — `TimeStruct.getHour` (`Core.js:247–249`) is
  `(time / 15) % day_sec / hour_sec` (matches `Interface.h:115`); `ticks2Ms` keeps the 32-bit product
  wrap via `Math.imul(...) >>> 0` (matches `Interface.h:116`); `schedule()` uses
  `GetHour((time - hour_size/2) >>> 0)` then `1 << hour` (matches `Core.cpp:259–262` /
  `globals.h:158`); `Game.isDay` is `hour % 24` in `[6,20]` (matches `Game.cpp:2241–2249`).

### Area lifecycle, travel, worldmap (question 2)

- **`Game::FindMap`/`GetMap`/`AddMap`/`MasterArea`** — `Game.js:449–509` vs `Game.cpp:665–743`:
  newest-first case-blind scan, index form returning `null` past the end, `mapIndex`/`currentArea`/
  `lastMasterArea` written only by the change form, master areas unshifted and `mapIndex++`,
  `changeMap(isDay())` → `setupAmbients()` → `changeSong(false, true)` → `infravision()` →
  `AREA_OVERRIDE` customized-area hook.
- **`Game::DelMap`** — `Game.js:531–583` vs `Game.cpp:747–824`: current-map guard writing
  `anotherArea`, `INISpawn.exitSpawn()`, the `<= MAX_MAPS_LOADED` early return, the master-area
  guard, `canFree` **before** the familiar repositioning, the non-`EscapeArea` familiar warp,
  `PST_STATE_FLAGS` → `processActions()`, `purgeArea(false)`, the summon deselection pass,
  `swapoutArea`, `PathFinderScheduler::OnMapDeletion`, then the registry splice with `mapIndex`
  adjustment.
- **`Map::PurgeArea`** — `Map.js:3195–3250` vs `Map.cpp:2025–2082`: `IF_JUSTDIED`, `SetMap(nullptr)`
  before the dead-actor tests, the `MC_KEEP_CORPSE` / `removalTime > GameTime` / persistent skips,
  the pile-only critical-item strip with `cleanupContainer` + stencil erase for every container, and
  the three-condition `HomeLocation` reset.
- **`Map::DeleteActor`** — `Map.js:440–455` vs `Map.cpp:1773–1795`: `stop()`, `LeaveParty` demotion,
  footprint clear, `SetMap(null)`, `AreaName.Reset()`, stencil erase, area-list erase.
- **`Map::AddActor`/`RemoveActor`/`InitActors`/`CanFree`** — `Map.js:1245–1280, 3015–3027,
1249–1263` vs `Map.cpp:1742–1753, 2588–2604, 1718–1728, 2607–2636`: `AreaName = scriptName`,
  `HasActor` dedupe, `init` → `SetMap`+`MarkVisited`; removal clears path, stamp and `AreaName`
  and keeps queued actions; `CanFree`'s five vetoes (extended party, `IF_USEEXIT`, `AF_CHASE` with a
  **local** party target, cutscene runner, `MC_LIMBO_CREATURE`) match.
- **Entrance placement** — `Map.resolveEntrance` (`Map.js:1116–1148`) vs `Map.cpp:284–330`:
  named entrance first with the compass x-offset (`W=4`, `E=12` — verified against
  `Orientation.h:34,42` and `Orientation.js:26,34`, so `W < face < E` ⇒ `x -= 32`), the five
  `ADIRF` fallbacks with `width = XCellCount*64`, `face = -1`, and the invalid case logging
  `"WARNING!!! EntryPoint '{}' does not exist and direction {} is invalid"` and landing at
  `(width, height)` past the corner.
- **`Map::MoveToNewArea`** — `Map.js:1150–1204` vs `Map.cpp:258–354`: destination `getMap(newArea,
false)` (no view change), the `CT_GO_CLOSER` worldmap `findNearestEntry` + `worldMapArea` write and
  the destination-`AF_NOSAVE`-gated autosave, the `LeaveArea("area",[x.y],face)` command string, the
  `CT_GO_CLOSER | CT_SELECTED` roster branch walking PCs and NPCs in reverse with the
  `EA >= EA_GOODCUTOFF` NPC filter, else the single triggering actor.
- **`Map::UseExit`** — `Map.js:1216–1239` vs `Map.cpp:357–395`: `CT_GO_CLOSER` rate-limited
  `HCStrings::WholeParty` message (`lastGoCloser`, initialised to 0 as `Map.h:306`) plus the
  `EveryoneStopped` → clear `TRAP_RESET`, the two silent returns, the unknown-value error, the
  destination branch and the destinationless `entered` + `ExecuteScript(1)` + `ProcessActions`.
- **`InfoPoint::CheckTravel`** — `InfoPoint.js:126–151` vs `InfoPoint.cpp:62–87`: deactivated →
  `CT_CANTMOVE`; the `_TRAVEL_NONPC` test skipped when the usepoint feature stole the bit;
  `TEAM_MOVEMENT || TRAVEL_PARTY` → `CT_WHOLE`/`CT_GO_CLOSER` via `EveryoneNearPoint(CanMove|Familiars)`;
  selected → `CT_MOVE_SELECTED`/`CT_SELECTED`; else `CT_ACTIVE`.
- **`InfoPoint::Entered`** — `InfoPoint.js:214–252` vs `InfoPoint.cpp:151–211`: the travel
  bbox-lenient `goto check`, the TrapLaunch/TalkPos/UsePoint proximity fallbacks with the
  `AREA_OVERRIDE ? 120 : 40` operating distance (verified as a _mutable_ global set at
  `GameScript.cpp:1744`, so the port's choice is right), `IF_INTRAP`, the disarming-trap carve-out,
  the `TRAP_NPC ^ IsInExtendedParty()` XOR and `LastMarked`.
- **`GameControl::ChangeMap`** — `GUI/GameControl.js:601–640` vs `GameControl.cpp:2726–2764`:
  forced-or-different-area gate, disable → clear mouse → `EndDialog` → `overMe = null`, the PC
  `getMap(name, true)` vs the `LastMasterArea`-preserving no-PC form, the cutscene-gated
  `CenterOnActor`, re-enable, `window.focus()`, then the deferred centering.
- **Travel-record lookups** — `WorldMap.findNearestEntry` (`WorldMap.js:285–301`) reproduces
  `WorldMap.cpp:228–246` including the `%4d` scan parse, `{:04d}` padding, the const `GetArea`
  (names then AreaResRef, **no** FLEXIBLE pass) and the `value % 1000 == 0` stop;
  `getAreaIndexFlexible` matches the non-const `GetArea` FLEXIBLE pass
  (`areaID > curID && areaID - curID < 100`, reverse storage order, `atoi(name+2)`);
  `calculateDistances` matches `WorldMap.cpp:248–317` including the per-pop `seen_entry` refill, the
  `DistanceScale * 4` unsigned accumulate and the signed `Distances` store.

### Movement and pathfinding (question 3)

- **`ScaleDeltas`** — `PathFinder.js:154–159` is `PathFinder.cpp:611–631` exactly: measure in tiles
  (`/16`, `/12`), `q = (2.0/16) / length`, `scale = min(q*factor, 1)`, zero-delta early return
  preserving signed zero, float32 at the same four points.
- **`FindPath` skeleton** — `PathFinder.js:381–560` vs `PathFinder.cpp:293–610`: the
  `AdjustPositionDirected` precondition (`!(GetBlockedInRadiusTile(goal) & PASSABLE)`), the
  same-cell/out-of-map empties, the `minDistance < circleSize` fit refusal, the generation-stamped
  per-cell scratch (capacity bound = cell count, so the open queue can hold at most one entry per
  cell — no invented node cap), the 25-iteration/15 s abandon, the `parent`-first straightening with
  the closed-neighbour diagonal fallback, the `PF_SIGHT` goal filter against the **unadjusted**
  `originalGoal`, and `PF_BACKAWAY` in reconstruction.
- **`LineActorBlockingData` / token law** — the threshold/self-token split
  (`ACTOR_TOKEN` vs `SOLID_ACTOR_TOKEN`, `PF.ACTORS_ARE_BLOCKING`), the null cache view for
  actor-blocking line queries, and the `TraversabilityCache` one-builder rule (the scheduler copies
  `map.traversabilityCache.getData()` including the +1 dumpster cell, `PathFinderScheduler.js:34–50`)
  match `PathFinder.cpp:273–339,397–409` and `TraversabilityCache.cpp:36–130`.
- **`PathFinderScheduler`** — `PathFinderScheduler.js` vs `PathFinderScheduler.cpp`: the
  `lastRequestFrame >= lastCacheUpdateFrame` cache gate, cancellation queued to the next `sync`
  (so an id stays live in the window), `expirationFrames = 60` producing an **empty** path on
  expiry, `#found` entries keeping their request, the identity check in `drainCompletedPathsEarly`
  (protects against id-wrap revival), snapshots gated to `shouldSyncCache` frames with stale removal
  **outside** the gate, `onMapDeletion` purging incoming/scheduled/found/published/snapshots. The
  zero-worker pass is a marked port seam with a rule-12 log.
- **`Movable` request lifecycle** — `Movable.js:411–600` vs `Movable.cpp:644–697, 699–779, 585–615`:
  cancel-before-file, `PF_SIGHT | extra | (WalkTo ? PF_ACTORS_ARE_BLOCKING : 0)`,
  `canRePathIgnoringActors = WalkTo && actor && CAN_BUMP`, `selfBumpable = !actor || ONLY_BUMPABLE`,
  `FindPathScheduled` state, and `OnPathCalculated`'s stale-leading-node trim requiring both movement
  since submission and a walkable straight line.
- **`doStep`** — `Movable.js:618–800` vs `Movable.cpp:319–574`: the zero-speed hold, the
  `FindPathScheduled` result claim then vanish handling, underfoot-node skipping, float32
  `scaleDeltas` + floor/fraction carry, the zero-delta abandon (with upstream's exact "Abandoning
  because I'm exactly at the goal" trace text), the `ModalStateCheck` modal break, the lookahead
  radius and final-leg clamp, the near-goal/abandon/personal-distance split and the `GA_NO_DEAD |
NO_UNSCHEDULED | NO_SELF` probe.
- **`Spawn`/`TriggerSpawn`/`SpawnCreature`/`UpdateSpawns`** — `Spawn.js`, `Map.js:1662–1780` vs
  `Map.cpp:2819–2932`: frequency `0 → 1`, `BGT` `/100` truncation, the 32-char-then-whitespace-strip
  name, `nextSpawn = 0`, the `RAND(0,99) > chance` → WAIT arming, the `RAND(0, size-1)` start entry
  cycled with wraparound under `difficulty >= 0 && count < maximum`, group level charged once,
  per-creature XP with 1 for zero, `first`/`level` captured once at entry, the empty-creature-list
  guard as a marked rule-12 port addition (upstream's `RAND(0, SIZE_MAX)` is undefined), and
  `UpdateSpawns`'s `SpawnsAlive()` short circuit plus the eight-way `GetActorInRadius` test.
- **`CheckRestInterruptsAndPassTime`** — `Map.js:1757–1815` vs `Map.cpp:2943–3005`: the
  three-field zero gate **before** the single `RAND(0,99)`, `>=` failing the gate, the IWD branch
  advancing **before** the slot draw with `max(1, maximum + RAND(-2,2)) + HOF` and no shared
  counters, and the classic branch's `max(1, level*Difficulty)` budget, `hours - slept` return and
  one-hour advance per missing CRE.
- **`Calendar`** — `Calendar.js` vs `Calendar.cpp:14–57`: months.2da days/strref columns,
  `daysInYear` accumulation, `GetMonthName`'s `days[i] != 1` month counter and
  `GetCalendarDay`'s `date % daysInYear`.

### Doors, containers, regions (question 4)

- **`Door::SetDoorOpen`** — `Door.js:138–174` vs `Door.cpp:231–272`: the `playsound`-only
  `BlockedOpen`/`JumpActors` pair with the refuse-on-close, the trigger choice
  (`opened`/`harmlessopened`/`closed`/`harmlessclosed`) **before** any state change and gated on
  `addTrigger`, the auto-unlock nested **inside** the open branch and **outside** the `addTrigger`
  guard (`!REVERSE_DOOR && !RULES_3ED && Ticks > 0`), then `ToggleTiles` → `UpdateDoor` →
  `SetEventFlag(EF_TARGETMODE)`.
- **`Door::UpdateDoor`** — `Door.js:330–370` vs `Door.cpp:65–101`: trigger `SetState`, outline,
  integer-half bbox centre + `SetPos` (keeps `SMPos`), the `TRANSPARENT ? DOOR_IMPASSABLE :
DOOR_OPAQUE|DOOR_IMPASSABLE` split, the opposite-state clear / current-state paint, and the
  `INFO_DOOR` set/clear on the linked info point via the case-insensitive `TileMap::GetInfoPoint`
  (`TileMap.js:125–130` vs `TileMap.cpp:307–315`).
- **`Door::ImpedeBlocks`/`ToggleTiles`/`SetDoorLocked`/`CantAutoClose`/`IsOpen`** —
  `Door.js:117–200, 436–452` vs `Door.cpp:57–63,103–124,144–170`: `QuerySearchMap & NOTDOOR` then
  paint, `state = !closedIndex` with the logical not, the `State == !REVERSE_DOOR` flag write, the
  idempotent lock flip with PST close-on-lock and the sound resref guards.
- **`Container`** — `Container.js` vs `Container.cpp:23–178`: heap inventory, pile-only ground-icon
  refresh on add/remove with `<= MAX_GROUND_ICON_DRAWN`, `RefreshGroundIcons`' null-tail fill and
  `FreeItem` decref, `GetCursor`'s disabled/Pick/take split, `Draw`'s palette-index-1 hide **with a
  copied colour** (the r1504 value-semantics fix), `TryUnlock` with `removeLock = false`,
  `TryPickLock`/`TryBashLock` with HCStrings constants and no broken flag, `dump`.
- **`Highlightable` lock law** — `Highlightable.js:216–300` vs `Highlightable.cpp:129–200`:
  the `RULES_3ED` STR-mod `RAND(1,20)` / `lockDifficulty/6 + 9` arm vs the classic
  `GetStrengthBonus(2,…)` + `LuckyRoll(1,10)` arm, `FaceTarget` before the compare, the
  `roll < adjLockDiff || lockDifficulty == 100` failure with `XPCHANGE`, the `trigger_unlocked` +
  `ImmediateEvent` + `ResetTargetMode` success, and `TryPickLock`'s difficulty-100 custom-fail strref
  preference (`0`/`INVALID` → the HCStrings line).
- **`InfoPoint::TriggerTrap`/`PossibleToSeeTrap`/`CanDetectTrap`/`IsPortal`/`GetCursor`** —
  `InfoPoint.js:154–210` vs `InfoPoint.cpp:90–149`: the untrapped `harmlessentered` (not `entered`)
  with upstream's comment preserved, the detectable+not-deactivated predicate, portal =
  travel+cursor+REVERSE_DOOR, and the Pick/trap/walk/own-cursor split.

### Rest (question 5)

- **`Game::CanPartyRest`** — `Game.js:770–819` vs `Game.cpp:1744–1846`: the `DisableRest` scan with
  `Parameter2 != 1`, `InControl` (`STATE_MINDLESS || IE_CHECKFORBERSERK`), `Scattered` with
  `EveryoneNearPoint(..., 0)`, `Enemies` with `combatCounter` then `AnyEnemyNearPoint`,
  area `AF_NOSAVE` → `MayNotRest`, the PST flag repurposing (both-bits → `PST_REST_PERM`, tutorial →
  `PST_REST_NOT_HERE`, deadmagic → `MayNotRest`), the forest/dungeon/indoor set with the
  `OUTDOOR && !AREA_VISITED_VAR` early success, and the familiar limb whose allowed set omits forest.
- **`Game::RestPartyInternal`/`RestParty`** — `Game.js:822–889, 948–984` vs `Game.cpp:1849–2010`:
  `hoursLeft` → `hp = max(1, hp*(8-left)/8)` with the **pre-decrement** hours, the "no sleep, no
  recovery" bail before any `ClearPath`/`Heal`/`Rest`, the reverse `getPartySize(true)` walk with
  `clearPath` → `setModal(None,false)` → `heal` → (`index === count-1` ⇒ `castOnRest`) → `rest` →
  `partyRested` iff `!left`, the familiar loop with the same order minus `castOnRest`, the
  `Heal Party on Rest`/`NoRepeats` gate, the 99-preference repeat loop with `hours += 8` only on a
  repeat, the `GameTime -= 8*hour_size; AdvanceTime(8*hour_size)` fake transition, the
  `!repeat || first.repeat` summary choice mapping exactly onto upstream's
  `hp == 0 || !allowRepeatedRests` / `else if (!interrupted)` arms (so `HealingRestFull` is correct in
  the repeat case), the `Protection:String` 14022 suppression with `Duration = round_size + GameTime`,
  and the HOUR/DURATION token order with the invalid-strref early return.
- **`Game::AdvanceTime`** — `Game.js:986–1033` vs `Game.cpp:1429–1514`: `ieDword` add, the
  hour-crossing limb gated on `!healOnly` (weather bit, clock refresh, `inventory.checkExpiry(after)`,
  `IsDay(before) != IsDay(after)` → hard song change), the `elapsed >= hour_size` limb (comment timer,
  Constitution heal **or** regeneration-effect full heal, `healOnly` return, `AutoLockDoors`, the
  `AT_DAYNIGHT` familiar warp), the `!fatigue` party-timer shift, and the `changeMap(isDay())` movie
  with the inverted night/day column selection preserved.
- **`TileMap::AutoLockDoors`** — `TileMap.js:52–63` vs `TileMap.cpp:113–122`: the
  `RANDOM_BANTER_DIALOGS` feature gate, `CantAutoClose`, `Roll(1,2,-1)` skip, `SetDoorOpen(false,false,0)`.

### Universality (question 7)

- No BG2:EE area names, resource names or control ids in the reviewed `core/**` paths. The two
  hardcoded PST names that exist (`Map.getItemByDialog`'s `dmhead`/`mertwyn`, `Map.js:1869,1878`)
  are **upstream's own** hardcoding (`Map.cpp:2131–2135,2141`) and are logged when an unknown
  candidate appears — rule 15 satisfied.
- Per-game behaviour is dispatched through feature flags and they are all present in the paths I
  read: `AREA_OVERRIDE` (PST area flags, `MAX_OPERATING_DISTANCE`, customized-area hook),
  `RULES_3ED` (helpless race 190, auto-unlock, bash DC, lockpick skill), `TEAM_MOVEMENT` (PST
  team travel), `IWD_REST_SPAWNS`, `SPAWN_INI`, `USEPOINT_200`/`USEPOINT_400`, `REVERSE_DOOR`
  (PST portal/lock-closes), `FLEXIBLE_WMAP` (IWD2 subareas), `PST_STATE_FLAGS`, `AREA_VISITED_VAR`,
  `RANDOM_BANTER_DIALOGS`, `HAS_EE_EFFECTS`, `HAS_BEASTS_INI`.
- `getTotalPartyLevel`/spawn budget use `Game.getTotalPartyLevel(true)` and per-actor
  `getXPLevel(false, gameData)` — the IWD2 class-sum path lives in `Actor`, not here, so the spawn
  budget stays generic.

### Retentions and loops (question 6, rule 21)

- `Interface.timers` is bounded: `updateTimers` splices non-running entries every frame
  (`Interface.js:4738–4748`) and `Timer` invalidates a `repeats == 0` timer after one fire
  (`Timer.js:41–55` vs `Timer.h:51–64`, exact).
- `PathFinderScheduler`'s maps/sets are all keyed by request id or map and purged by
  `onMapDeletion` + `#dropStaleSnapshots` + the 60-frame expiry; `#cancelled` is a per-sync scratch
  array cleared in `sync`.
- `Map._unavailableDestinations` is bounded by distinct destination resrefs and reports once each.
- `searchState` in `PathFinder.js:368–380` is a single module-scope scratch sized to the map, with
  generation stamps instead of per-call fills — the one unbounded-growth risk in pathfinding is
  correctly absent.
- `TriggerSpawn`'s two loops are bounded by `maximum` and a hard `break` on a failed placement;
  `CheckRestInterruptsAndPassTime`'s outer loop is bounded by `hours`; `ExploreMapChunk`'s by
  `VisibilityPerimeter × min(range, MAX_VISIBILITY)`.
- `Game.maps` is bounded by `MAX_MAPS_LOADED + 1` through the eviction pass, and the current map is
  never evicted (`Game.js:537–540` vs `Game.cpp:756–759`).

## Unverified / needs data

1. **UE-WR-2's live consequence.** Whether the eager `placePersistents` on a resident area actually
   double-processes a deferred `MoveToArea` NPC in a real session (an early visible spawn, or a
   second `SetMap` with incomplete actor lists). Settling it needs one guarded run of the existing
   `boot-scripts.test.js` "first-region travel" scenario plus a scripted `MoveToArea` into a
   _resident_ destination, or a live EE probe with the `actor-area-changed`/`region-enter` debug
   stream on. I did not run tests (constraint), so I record only the code-level divergence.
2. **`EXPLORE`/`getVisualRange` fidelity.** `Map.updateFog` (`Map.js:1635–1660`) matches
   `Map.cpp:3086–3118` structurally, but I did not verify `Actor.getVisualRange()` /
   `SightBonus` against `Actor.cpp` (outside this scope). If that value is wrong, fog radius and
   spawn triggering are wrong together. Data needed: a diff of `Actor.getVisualRange` against
   `Actor.cpp` plus one `exploration.test.js`-style radius assertion.
3. **IWD2 ARE v1.x area-flag read.** `canPartyRest`'s `AREA_TYPE` constants and
   `Map.changeMap`'s `EXTENDED_NIGHT` come from `AREFormat.js`; I verified the _use_ sites, not that
   the IWD2 signature variant maps the same bits. No IWD2 install is present in `_blobs_`, so this
   needs `GRB_TEST_EE` data for IWD2:EE (or a synthetic IWD2-signature ARE) before it can be called
   clean.
4. **Formation/party movement.** `GameControl.getFormationPoint` (`GameControl.js`) and
   `commandSelectedMovement` were only spot-checked against `GameControl.cpp:137–229`; the
   `Formations::GetFormation` row/column law is pinned by
   `movement-and-pathfinding.formation.test.js` per the page, but I did not re-derive it.
5. **Projectiles inside the tick.** `Map.updateProjectiles` (`Map.js:3473`) and
   `GlobalTimer`'s shake-only projectile refresh match the timer law; the projectile motion itself
   (`Projectile.cpp`) is another reviewer's scope and was not audited.
6. **`Map.updateVVCells` / `getNextAreaAnimation` draw ordering.** Read but not compared
   line-by-line to `Map.cpp:380–420` and `:1588–1600`; presentation ordering is out of this scope.

## Recommended fix order

1. **UE-WR-2** (P3) — mark the resident-area `placePersistents` deviation in code, add the
   `decisions.md` entry and a `found-issues.md` row, and decide the `init=true` PC limb. Do this
   first because it is the only finding that can change what a player sees on the normal travel
   path, and because rule 1/18 record-keeping is cheap now and expensive later (the next round will
   read the code, not this report).
2. **UE-WR-1** (P4) — one-line correction to `movement-and-pathfinding.md:127` plus the two worked
   values. Cheap and it removes a trap for the next movement round.
3. **UE-WR-4** (P4) — add the warning and the deviation marker in `checkPartyBanter`; a two-line change
   that turns a silent session-wide feature loss into a diagnosable log line.
4. **UE-WR-3** (P4) — log the missing-seam fallbacks in `Map.updateScripts` and
   `Map.getPathFinderScheduler`, reusing the `#noTileProps` once-per-map pattern already there.
5. **UE-WR-5** (P4) — collapse the duplicated JSDoc blocks and move the two dangling ones
   (`Map.js:958`, `Scriptable.js:282–284`); follow with a `check:docs-adjacent` gate so the family
   stops recurring.
