# Spec: movement, searchmap, pathfinding

Ground truth: `core/Scriptable/Movable.cpp`, `core/PathFinder.cpp`,
`core/Map.cpp`, `core/Scriptable/Actor.cpp` (GemRB master; lines verified
this round). GemRB runs the pathfinder **asynchronously** (worker thread +
per-tick request queue) to offload big maps — that is a performance
deviation; the original engine solved the path synchronously inside the
move action. For grb-js the **synchronous model is the spec** (determinism
first; JS is single-threaded anyway) and the async machinery is only worth
porting if profiling ever demands it (Web Worker + same queue shape).

## 1. Coordinates & maps

- **Display pixels** — engine world coordinates (`Point`), BG2 tile 320×200.
- **Searchmap cells** — the nav grid: `SEARCHMAP_TILE_WIDTH=16`,
  `SEARCHMAP_TILE_HEIGHT=12`, `SEARCHMAP_DIAGONAL=20` (`core/Region.h`);
  1 cell ≈ 1 BGT foot. Anisotropic: a cell is 16 px wide, 12 px tall.
- Flags per cell (`Region.h`): `WALKABLE 0`, `IMPASSABLE 1`, `WATER 2`,
  `WOOD 3`, `UNREACHABLE 128`, `DOOR 5`, plus the `DOOR_IMPASSABLE 4`,
  `DOOR_OPAQUE 8`, `DOOR_VISIBLE 16` dynamic bits; the searchmap stores
  `mask<<8 | cost` — 16 bits/cell, owned by `TileMap` (from WED + ARE
  door state).
- **Actor's own overlay** (`Map::BlockSearchMapFor`, Map.cpp:1236): each
  actor stamps its collision footprint on top of the shared map:
  `searchMapCell[i] = (searchMapCell[i] & ~impedeMask) | circledata[i]`
  with `impedeMask = IMPASSABLE|DOOR_OPAQUE|DOOR_IMPASSABLE` — so actors
  overwrite walkable terrain but never walk through walls; doors repaint
  the shared map on open/close, actors re-stamp after.

## 2. DoStepForActor + DoStep (per tick, Map.cpp:678 → Movable.cpp)

```
DoStepForActor(actor, ticks):
  if actor->lastTickStep == ticks: return    # shared stamp this tick
  actor->lastTickStep = ticks
  skip if Immobile / off-map / dead / STATE_CANTMOVE
  actor->updatePath()                        # revalidate if path blocked
  actor->DoStep(ticks)

DoStep(ticks):
  if movementState != Moving: return         # GemRB async states; sync port:
                                             # just "have path / not"
  if speed == 0: Stop(); return              # movement rate 0
  walkScale = speed/10 (1.5 when running if IE_RUNNING ok)  # Movable.cpp
  stepTime  = gamedata->GetStepTime()        # px/tick, from WED/game flags
  if stepTime == 0: Stop(); return           # areas without walking anims
  if no path:
      if (ticks % 15) == 0: WalkTo(Destination, requestedGoalDistance)  # retry
      return
  while stepTime and at-current-node: AdvancePastReachedStep()
  step = path.currentStep
  dx = step.x - (Pos.x + stepFractionX);  dy = step.y - (Pos.y + stepFractionY)
  ScaleDeltas(dx, dy, stepTime / walkScale)          # §3
  exact = Pos + frac + (dx,dy);  move = floor(exact) - Pos
  stepFraction = exact - (Pos + move)                # sub-pixel carry
  # collision lookahead along the step:
  r = (circleSize < 3 ? 3 : circleSize - 1) * 3      # px ahead
  (last leg: clamp r to leg length)
  for r..1: if GetActor(Pos + (dx,dy)*r, NO_DEAD|NO_UNSCHEDULED|NO_SELF):
      blocker = that actor
  if blocker && both block searchmap:
      near-goal rules: last node && within 1 foot (Feet2Pixels) &&
      distToDest <= requestedGoalDistance → ClearPath, pathAbandoned, Stop
      else → retry later (DoStep returns; WalkTo retried every 15 ticks)
  move wall probes: circleEdge probes around new Pos (see DoStep verbatim):
      blocked → ClearPath(true); pathAbandoned = true; return
  ActorMove(move.x, move.y)                  # sets Pos, anim face
  if Pos == step: AdvancePastReachedStep()
  if path empty:
      if Destination != Pos && distance > goalDistance:
          WalkTo(Destination, requestedGoalDistance)   # finish approach
      else Stop()   # → stance HEAD_TURN, InMove false
```

`Stop()` clears path, sets `IE_ANI_HEAD_TURN`. `RunTo` = WalkTo +
`IF_RUNNING` (speed ×1.5, running anim). Facing during move comes from
`GetNextFaceCore` on each 8-way direction change.

## 3. ScaleDeltas — anisotropic speed (PathFinder.cpp:611)

```
ScaleDeltas(dx, dy, scale):
  if scale < 1: dx*=scale; dy*=scale; return     # slow: straight scale
  if dx == dy: dx *= scale; dy *= scale/1.35      # exact diagonal
  else:
    length = hypot(dx/16, dy/12)                  # ⚠ measured in CELLS
    if length == 0: return                        # no motion — no scale!
    q = (length + scale - 1) / length             # steps to cover
    s = min(q * scale, 1);  dx *= s; dy *= s
  NormalizeDeltas(dx, dy)                         # snap to 8 directions
```

The length is in searchmap cells (`/16`, `/12`) while deltas are pixels —
a deliberate BG2 artifact (diagonals feel like the grid, not the screen).
`q*scale` > 1 means the step covers the node in one tick. Port verbatim;
tests must include sub-pixel frames (`scale < 1`, the BG2 15-tick rate).

## 4. A* (PathFinder::FindPath, PathFinder.cpp:970, sync spec)

- `q = CircleCheckDistanceFromPath` — actor's 32-bit circle template
  scaled to `circleSize` (creature size 1–10; BG2 PC = circle 4?).
- Open list = **priority queue** ordered by `f + g/1000` (tie-break
  prefers deeper nodes); closed = hash of cells expanded.
- Start = `GetNearestMatchingCell(Pos)` (nearest walkable to current
  cell), end = `GetTargetInPath(dest)` (nearest cell to dest **along the
  straight line**, so "walk to blocked point" still walks as close as
  possible) — and the goal test accepts any cell within the caller's
  `distance` (`goalDistance`, feet→cells) of the destination.
- Neighbors = 8 directions with cost `DIAGONAL=20` diag, `16`/`12`…:
  heuristic = octile in cell units × DIAGONAL.
- Terrain gate per step: target cell cost must match `searchMapType`
  (land actor: WALKABLE; water walking: WATER…) with the `UNREACHABLE`
  bit and the stamp's IMPASSABLE/DOOR bits excluding.
- On failure `SetMovementState(PathSearchFailed)`/sync: report failure
  once; the caller (MoveToPoint action) then `RandomTurn()`s or gives up.
- `SearchNearby` (PathFinder.cpp:923): bounded concentric-ring scan used
  for "nearest creature/point of type" searches (target acquisition).

The original engine's A* is identical modulo GemRB's async plumbing
(`pathfindingQueue`, `DrainCompletedPaths`, `MovementState` enum — the
sync port replaces all of that with a direct call at `WalkTo` time;
`WalkTo` re-issue guard, same-cell stop, head-turn behavior above stay).

## 5. RandomWalk / RunAway

`Movable::RandomWalk` (Movable.cpp:855): only when nothing in progress;
off-screen or 50/50 → `RandomTurn()` action (spin); counts moves, after
`MAX_RAND_WALK` → `WalkTo(HomeLocation)`; else `Map::RandomWalk(Pos,
circleSize, maxWalkDistance|5)` picks a random reachable node **one step**
away (prepending a single node — no A*), clears own stamp first.
`RunAwayFrom` → `Map::RunAway` (PathFinder.cpp:808): walk `PathLength`
away from source, preferring the away direction, no path (direct steps).

## 6. Blocking / personal space

`CircleBlockedForActor` (PathFinder.cpp:668): the caller's circle stamped
at the probe point intersected with others' stamps — used by
`Actor::CanMoveAround` (Actor.cpp:3372): before moving, `Distance(Pos,
Destination) <= PersonalDistance && !HasPersonalSpace(ignoring target)`:
if blocked, `Wait(5)` and re-decide; also blocks the final melee approach
until the defender moves away. `PersonalDistance` combines the two
`circleSize`s. `BlocksSearchMap()` excludes summons/impossible actors
(ghost) from stamping.

## 7. Port mapping

| GemRB                         | grb-js                                                                                             |
| ----------------------------- | -------------------------------------------------------------------------------------------------- |
| searchmap (TileMap)           | `packages/core` WED decode → `packages/sim/src/searchmap.js`                                       |
| `Map::BlockSearchMapFor` etc. | `packages/sim/src/map.js` (Map already owns searchmap)                                             |
| `Movable`                     | `packages/sim/src/movable.js` (Actor mixin or field)                                               |
| `PathFinder::FindPath`        | `packages/sim/src/pathfinder.js` — pure fn (sync)                                                  |
| `ScaleDeltas/NormalizeDeltas` | same file                                                                                          |
| circle templates              | `circles 2da`? (GemRB: `Gamedata::GetStepTime`, circle data from `CIRCLES.2DA` — port as resource) |

## 8. Tests

- `ScaleDeltas` table: straight/half/diagonal/sub-pixel cases vs hand-
  computed values (this math is pure — cover exhaustively).
- A* on synthetic 30×20 searchmaps (maze fixtures): path exists, first
  node adjacent, all cells walkable; `goalDistance` early-stop test
  (path to a blocked door stops just outside).
- stamp/door interaction: actor in a room with closed door → path fails;
  door opens (DOOR_IMPASSABLE cleared) → path found (re-path path).
- DoStep golden trace: straight 1-px/tick walk, 15-tick sub-pixel walk
  (fraction carry across ticks), diagonal speed.
- collision lookahead: two actors converging → both wait, one path
  re-issued every 15 ticks (assert tick counts).
- property: A* never passes an IMPASSABLE/UNREACHABLE cell (random maps).
