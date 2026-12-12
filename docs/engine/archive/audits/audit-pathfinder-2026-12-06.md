# Audit — `PathFinder.cpp` (plan §4 item 1.12)

Round r1782, 2026-12-06. Oracle: `_blobs_/gemrb-master/gemrb/core/PathFinder.cpp` (~1,040 LOC).
Port: `packages/engine/src/core/PathFinder.js`. Tool: `scripts/port-depth.mjs`.

## Verdict

**Item 1.12 is done.** 33 upstream functions, **0 unresolved** (three were name-only gaps, now
`FOLDED` with their homes named), **46.2 → 46.7 %** depth, **12 flags → 1** (a documented
overload merge). The plan's own two notes for this item were already satisfied — `LogDebugPathfinder`
(r1770, five traces with a pin) and the worker loop, which belongs to §9, not here.

## §1 The three unresolved rows were folds, not gaps

| upstream                                | where the behavior lives                                                                | why it looked missing                                                                                    |
| --------------------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `MakeCircleOffsetTable` `:71–78`        | `TileProps.circleSpans` over the module-level `circles` table (`plotCircle` per radius) | the port builds the same offsets once, at module load, in `TileProps.js` instead of a `PathFinder` local |
| `StepCost` `:90–96`                     | `PathFinder.fixedDistance` (`Math.floor(f32(COST_SCALE · √(dx²+dy²)) + 0.5)`)           | renamed for its second caller; the float32 ladder and the round-half-up are line-for-line                |
| `IsNoOpaqueBlockerOnTheLine` `:816–824` | inlined in `isVisibleLOS`                                                               | a six-line static helper whose only caller is the one function that mirrors it                           |

Recorded in `scripts/port-resolve.mjs` `FOLDED`, so the census stops calling them gaps and the
reasons travel with the ledger.

## §2 One missing branch mirrored — the radius-0 short path

`GetBlockedInRadiusTile` (`:712–761`) has a dedicated `r == 0` branch: "a radius-0 circle is the
tile itself" (`:721–728`). The port let the generic span scan handle it, and because
`PlotCircle(…, 0)` emits the same origin in all eight octants, `circleSpans` yields four identical
one-tile spans — four reads of the same tile on the pathfinder's hottest query, and one branch
fewer than upstream. The branch is now mirrored (and the shared PASSABLE/`SIDEWALL` tail moved into
`postProcessRadiusFlags`, `PathFinder.cpp:753–759`). Behavior is unchanged: the oldest pins
(`search-map-runtime.test.js:186–188`, radius 0 and 1, with and without `stopOnImpassable`) pass
untouched.

## §3 The flags, read

| row                      | span                            | up       | js   | read result                                                                                                                                                                    |
| ------------------------ | ------------------------------- | -------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ClearSearchMapFor`      | 647–650 (1/0), 652–680, 682–700 | —        | 28/8 | **documented overload merge**: three upstream overloads are one body dispatching on the argument shape; r1231/r1232/r1236 pinned the two live-restore and worker-repaint paths |
| `CalculateLineEnd`       | 262–271                         | 7/0      | 9/0  | faithful (the JS carries the pixel search-map diagonal); doc range started at `261` → corrected                                                                                |
| `blocks`                 | 281–286                         | 2/2      | 5/2  | faithful `ActorSearchMapData::blocks` (cache load + two guards); had no doc cite → added                                                                                       |
| `GetBlockedInLine`       | 796–799 / 801–804               | 1/1, 1/0 | 11/2 | merged overloads (caller vs explicit circle size); both spans now cited                                                                                                        |
| `GetBlockedInLineTile`   | 806–809 / 811–814               | 1/1, 1/0 | 1/0  | merged overloads; both spans cited                                                                                                                                             |
| `IsVisibleLOS`           | 826–829 / 831–834               | 1/0 each | 5/1  | merged overloads (pixel vs search-map); both spans cited                                                                                                                       |
| `IsWalkableTo`           | 851–855 / 857–861 / 863–867     | 2/0 each | 2/0  | merged overloads; all three spans cited                                                                                                                                        |
| `GetBlockedInRadiusTile` | 712–761                         | 35/7     | 15/5 | faithful (§2); the `SHALLOW` was the span-scan shape — upstream's LOC is the offset-table asserts and the nested x loop the port expresses as `circleSpans`                    |

## §4 Ledger

`depthPercent` for `core/PathFinder.cpp`: **46.2 → 46.7** (`npm run port:ledger`; the radius-0
branch and the three folds). The remaining and largest rows (`FindPath` 193→157, `AdjustPosition*`
31–42→16–31) are the recursive A* and the scan-order movers that r1231–r1236 already read and
pinned; nothing in them is a name-only or seam-only body.
