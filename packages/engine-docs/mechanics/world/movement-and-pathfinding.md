# Movement, searchmap, pathfinding

[Executable tests](../../test/world/movement-and-pathfinding.test.js) · [LOS ray tests](../../test/world/movement-and-pathfinding.los.test.js) · [Searchmap census](../../test/world/movement-and-pathfinding.searchmap.test.js) · [Formation slots](../../test/world/movement-and-pathfinding.formation.test.js) · [Player movement](exploration.md) · [Fog and visibility](fog-of-war.md) · [Specification](../index.md)

Ground truth: `core/Scriptable/Movable.cpp`, `core/PathFinder.cpp`,
`core/Map.cpp`, `core/Scriptable/Actor.cpp` (GemRB master; lines verified
this round). The direct engine supports GemRB's immediate, zero-worker
queued, and worker-backed request modes. Immediate is the default in the
absence of an injected worker factory.

## 1. Coordinates & maps

- **Display pixels** — engine world coordinates (`Point`), BG2 tile 320×200.
- **Searchmap cells** — the nav grid: `SEARCHMAP_TILE_WIDTH=16`,
  `SEARCHMAP_TILE_HEIGHT=12`, `SEARCHMAP_TILE_DIAGONAL=20` (`core/Region.h:88–90`);
  the diagonal is a third constant, not a width — `SearchmapPoint` divides by the
  two sides and the pathfinder measures in whole diagonals
  (`SEARCHMAP_TILE_DIAGONAL * SEARCHMAP_TILE_DIAGONAL`, `PathFinder.cpp:147`);
  one cell is one "foot" of the engine's own scale — `Feet2Pixels` builds its
  ellipse from exactly 16 px horizontally and 12 px vertically
  (`Feet2Pixels`, `Core.cpp:175–181` — the two divisors are its `16` and `12`). Anisotropic: a cell is 16 px wide, 12 px tall.
- Flags per cell (`core/TileProps.h:25–42`, `enum class PathMapFlags : uint8_t`
  — corrected r1503; the old "`WALKABLE`/`UNREACHABLE`/`mask<<8 | cost`" note
  described a vocabulary upstream no longer has): `IMPASSABLE 0` == `UNMARKED 0`
  (impassability is the _absence_ of `PASSABLE`), `PASSABLE 1`, `TRAVEL 2`,
  `NO_SEE 4`, `SIDEWALL 8`, `AREAMASK 15`, `DOOR_OPAQUE 16`,
  `DOOR_IMPASSABLE 32`, `PC 64`, `NPC 128`, `ACTOR 192`, `DOOR 48`,
  `NOTAREA 240`, `NOTDOOR 207`, `NOTACTOR 63`. The byte is stored in the top
  8 bits of the packed tile prop (`searchMapMask 0xff000000`, `searchMapShift
24`, `TileProps.h:52–60`), owned by `TileProps` (from WED + ARE door state).
- Two one-byte lookup tables turn a raw cell into a query answer
  (`PathFinder.h:164–218`): `SearchMapFixupEntry` (TRAVEL implies PASSABLE;
  `DOOR_IMPASSABLE`/`ACTOR` clear PASSABLE; `DOOR_OPAQUE` becomes `SIDEWALL`)
  and `RadiusFixupEntry`, composed on top of it.
- **Actor's own overlay**: `Map::BlockSearchMapFor` (`Map.cpp:683–686`)
  forwards to `PathFinder::BlockSearchMapFor` (`PathFinder.cpp:640–644`),
  which paints `IsPC() ? PC : NPC` at the actor's `SMPos` with
  `blocksize = circleSize`. The footprint overload of
  `TileProps::PaintSearchMap` (`TileProps.cpp:135–175`) clamps the block
  size to `[1, MAX_CIRCLESIZE 8]`, walks `PlotCircle(p, blocksize − 1)` and
  writes each row span as `(mapval & NOTACTOR) | value` — but **only** where
  the cell already carries `PASSABLE|TRAVEL` (upstream's comment: "marking a
  wall as occupied is wrong and buys us nothing… readers that accept a tile
  based on its ACTOR bit would then see a hole in the wall"). So an actor
  mark replaces the actor bits and keeps terrain and door flags; doors
  repaint the shared map on open/close, actors re-stamp after. Clearing
  paints `UNMARKED` and then re-blocks nearby blocking actors
  (`PathFinder.cpp:647–700`).

The engine keeps upstream's `ActorSearchMapData` records (`PathFinder.h:44–51`:
identity, position, searchmap cell, circle size, PC flag and a
`blocksSearchMap` flag — six fields, not five) and repaints through
`ClearSearchMapFor` (`PathFinder.cpp:647–700`), which removal also calls
(`Map.cpp:2581–2593`). Both live in `core/PathFinder.js`, pinned by
`search-map-runtime.test.js`.

## 2. DoStepForActor + DoStep (per tick, Map.cpp:660 → Movable.cpp)

The direct engine sends `WalkTo` and repath requests against the area's
decoded search map through the path scheduler. It keeps walking an old
route while a request is pending and keeps the route if the repath returns
no replacement. A pathless failure is reported once for the same destination.
A same-cell request clears the path and sets HEAD_TURN. Waypoints extend
from the previous path end and mark that node until it is reached
(`Actor.cpp:8336–8366`, `Movable.cpp:602–624,684–832`).

`AreaMap.doStepForActor` applies the map, speed, immobility and death
gates before calling the actor. The direct step uses float32 deltas and
floor-based fraction carry, skips nodes underfoot, and clears the fractions
on each new leg. The collision probe uses the next whole pixel, including
the fractional carry. Even a frame without a whole pixel of movement
makes exactly one query (`Movable.cpp:395–403,427–431`, REF096-1).
If a blocker is near the only node, the mover can abandon the path
once it is within the requested range. Otherwise it bumps an eligible actor
or backs off. A wall abort requires all four pixels around the prospective
position to be SIDEWALL. Cutscenes bypass this wall check. Port deviation
(rule 25; SCENEWEDGE-1): in a cutscene a creature that stands still and cannot
be bumped does not stop the mover either, because the scene would wait for
ever. In the Shaengarne of Icewind Dale II, Torak has to leave a gap between
two powder kegs. Port deviation (rule 25; WEDGE-1): a blocker that stands still
and cannot be bumped stops the mover only in the tiles that the route finder
counts as taken (`computeActorFootprint`), and never on the way out of them.
Upstream asks for a pixel in an ellipse around the centre of another tile
(`Selectable.cpp:64–84`), so it refuses the steps of its own route. A completed
ordinary route clears WALK or RUN to AWAKE
(`Map.cpp:660–671`, `Movable.cpp:324–559,934–960`).

The PATHFINDER channel reports when the mover is near the only node but still
outside the requested range, when it abandons inside that range, and when it
backs off after a failed bump check. Near-goal abandon keeps the current
action. Wall abandon releases it and reports the floor-position probe, radius
flags and action ID. The radius sample runs only with the channel enabled
(`Movable.cpp:432–512`, `PathFinder.h:33–38`).

Bumping scores nearby free cells in tile space, penalizing moves ahead
of the bumper or across its path. If no candidate is free, placement
starts the regular search one tile out. An idle bumped actor tries to
return to its original position (`Movable.cpp:174–314`).

Speed uses the inverse movement rate or the avatar's INI scales.

**The rate of the creatures of BG1:EE and BG2:EE** is `move_scale` in the INI file of their animation (IESDP, `ini_anim`). Port deviation
(rule 25; WALKRATE-1, as IWE-8 for Icewind Dale): `createAnimationRateLookup` in `boot.js`. Upstream takes
`moverate.2da`, which is the `extspeed.2da` that the game used before it had those files, and for all others the number of pictures in their
walk (`Actor.cpp:411–431`). So people walked at 10 where the game says 9, spiders at 8 and not 5, jellies at 13 and not 2, and a bat at 40
and not 9. A rate of 0, as for people who only sit, means that the creature does not move; its scripts go on. A mod's own `moverate.2da` still wins.
Test: [`r2306-iwdee-movement.test.js`](../../../engine/test/r2306-iwdee-movement.test.js).

Weight
and capacity determine the encumbrance factor. Avatar data, capacity,
StepTime, modal reset and comment timing still arrive through engine
services. Worker request lifecycle and stale-result trimming remain
follow-up ports (`Actor.cpp:5348–5422`, `Movable.cpp:570–600,633–681`).

The following pseudocode summarizes GemRB's `DoStepForActor` and `DoStep`. It
was first written for the retired `@grb/sim` and twice described guards upstream
does not have — a per-tick `lastTickStep` stamp and a `stepTime == 0 → Stop()`
branch — which the port correctly never grew (corrected 2026-12-15, DOC-1: neither
name exists anywhere in GemRB master, and `DoStep`'s scale divides by the **speed**,
never by the step time). The port's `core/Map.js:1086` gates and
`core/Scriptable/Movable.js` step states are the truth below.

```
DoStepForActor(actor, time):
  walkScale = actor->GetSpeed()              # 1500 / movementRate (Actor.cpp:5381–5394)
  skip if Immobile / walkScale == 0 / off-map / !ValidTarget(GA_NO_DEAD)   # Map.cpp:662–665
  if !(GetBase(IE_STATE_ID) & STATE_CANTMOVE): actor->DoStep(walkScale, time)   # :667–669
                                             # (no per-tick stamp: every caller
                                             # already steps each actor once)

DoStep(walkScale, time):
  if !path: return                           # async window: park until the first
                                             # result lands (Movable.cpp:368–371)
  while Pos == currentStep.point:            # Movable.cpp:373–380 — nodes underfoot
      if !AdvancePastReachedStep(): return   # idx++; frac=0 (new leg); path end → finish/Stop
  step = path.currentStep
  dx = step.x - (Pos.x + stepFractionX);  dy = step.y - (Pos.y + stepFractionY)
  ScaleDeltas(dx, dy, GetStepTime() / walkScale)     # Movable.cpp:393, §3
  exact = Pos + frac + (dx,dy);  move = floor(exact) - Pos
  stepFraction = exact - (Pos + move)                # sub-pixel carry
  blocker = GetActor(Pos + move, NO_DEAD|NO_UNSCHEDULED|NO_SELF)
  if blocker && both block searchmap:
      if last node && near step && (no requested range || within requested range):
          ClearPath(true); pathAbandoned = true; return
      if mover can bump && blocker is bumpable: blocker.BumpAway(mover, dx, dy)
      else: Backoff(); return
  if blocking and outside cutscene and all four surrounding pixels are SIDEWALL:
      ClearPath(true); ReleaseCurrentAction(); return
  ActorMove(move.x, move.y)                  # sets Pos, anim face
  if Pos == step: AdvancePastReachedStep()
  if path empty:
      if Destination != Pos && distance > goalDistance:
          WalkTo(Destination, requestedGoalDistance)   # finish approach
      else Stop()   # → stance HEAD_TURN, InMove false
```

`Stop()` clears path, sets `IE_ANI_HEAD_TURN`. `RunTo` = WalkTo +
`IF_RUNNING` — in BG2's rate-mode movement this changes **only the run
animation/stance** (speed comes from `GetSpeed()` = 1500/rate regardless;
Movable.cpp:324). Facing during move comes from
`Movable::GetNextFace` (`Movable.cpp:132–138`, wrapping `GetNextFace`,
`Orientation.h:136`) on each 8-way direction change.

## 3. ScaleDeltas — anisotropic speed (PathFinder.cpp:611)

```
ScaleDeltas(dx, dy, factor):                      # master PathFinder.cpp:611
  STEP_RADIUS = 2.0                               # px, = 1/8 tile along x
  if dx == 0 and dy == 0: return                  # no motion — no scale!
  length = hypot(dx/16, dy/12)                    # ⚠ measured in TILES
  q = (STEP_RADIUS/16) / length                   # = 0.125 / length
  scale = min(q * factor, 1)                      # never overshoot the node
  dx *= scale; dy *= scale
```

The length is in searchmap tiles (`/16`, `/12`) while deltas are pixels —
a deliberate BG2 artifact: the navmap is anisotropic, so normalizing in
tile space keeps the walk _isotropic in ground covered_, not on screen.
`factor = stepTime / speed` (DoStep, `Movable.cpp:393`); for BG2 (StepTime
566, human rate 15 → speed 100) a straight leg scales to 0.7075 → **11.32
px/tick** (16-px tile ≈ 15 ticks of walking via the fraction carry), and a
one-tile diagonal scales to 0.0883884 × 5.66 = 0.500278 → 8.0044/6.0033
px/tick, i.e. (8,6) after DoStep's floor. `scale` is below 1 on **every**
full leg at BG2 speed (0.7075 straight, 0.500278 diagonal); the extreme
rate is what makes the step **sub-pixel** — `dx = 2 × stepTime / speed`, so
it drops under 1 px/tick only past `speed 1132` (`2 × 566`), where the
fraction carry takes over (rate 1 → speed 1500 → 0.7547 px/tick). On the
final short remainder of any leg the scale clamps to 1, landing the actor
exactly on the node.
All arithmetic is float32 at the same points as C++ (`dx/16`, `dy/12`, `hypot`,
`scale`, and the final products). The zero-delta branch returns the original
values unchanged, preserving signed zero. `NormalizeDeltas` applies
`sign(v) * ceil(abs(v))` to both scaled components; GemRB uses it for
spell/cone snapping rather than `DoStep`, and it is ported in `PathFinder.js`.

## 4. A* (PathFinder::FindPath, PathFinder.cpp:293, sync spec)

### Direct search-map queries and landing placement

The direct engine owns a mutable copy of the decoded SR flags per area.
Actor footprints paint Bresenham spans of radius `clamp(size, 1, 8) - 1`
on passable or travel terrain, retaining terrain and door bits. Clearing
removes the old mark and repaints nearby valid blocking actors in area order.
The proximity limit is nine feet via `WithinRange`. The actor mark uses
`IsPC` (EA at most CHARMED)
(`TileProps.cpp:124–175`, `PathFinder.cpp:640–680`, `Interface.h:196`).

Packed `TileProps` stores one 32-bit pixel per cell: search-map flags in bits
31–24, material in 23–16, greyscale elevation in 15–8 and the lightmap palette
index in 7–0 (`TileProps.cpp:20–25`). The sprite constructor retains a tightly
pitched 32-bit buffer; decoded terrain is a compatibility input packed into the
same canonical representation. `PaintSearchMap(point, value)` replaces one
search-map byte. Its footprint overload is exactly
`PaintSearchMap(point, uint16_t blocksize, value)`: clamp the block size to
1–8, paint radius `blocksize - 1`, touch only cells carrying `PASSABLE|TRAVEL`,
and replace only the `PC|NPC` bits while preserving terrain and door flags.
`PlotCircle` is second-order Bresenham, so radius one fills the full 3×3 square,
not a plus (`TileProps.cpp:124–175`, `Geometry.cpp:130–192`).
`OwningTileProps::CopyFrom` deep-copies pixels without the source image or
palette; `MakeEmpty` creates a zeroed buffer, or an empty instance for an
invalid size (`TileProps.cpp:177–185`).

Tile queries add PASSABLE to TRAVEL, clear PASSABLE for actors or impassable
doors, and replace opaque doors with SIDEWALL. Radius queries sample
`clamp(size, 2, 8) - 2`, can stop at a zero flag, and clear PASSABLE when
the accumulated flags contain sidewalls, impassable doors or actor marks
(`PathFinder.h:164–177`, `PathFinder.cpp:703–761`).

The grid ray skips the source, includes the destination, and advances both
axes at exact corners. Tile endpoints use cell centers. Pixel endpoints
retain their subcell coordinates. LOS checks SIDEWALL only. Walkability
stops on zero flags, rejects geometry, and uses the actor-blocking flag
when interpreting accumulated actor marks
(`PathFinder.h:370–434`, `PathFinder.cpp:766–867`).

Arrival adjustment clamps coordinates above the map dimensions to the
dimensions, then scans the perimeter at the starting radius. Each radius
uses one random bit to choose which axis to scan first. Horizontal scans
advance X and test top before bottom. Vertical scans advance Y and test
left before right. Each radius grows by one per axis until it reaches that
axis's map size. An exhausted search leaves the clamped goal. The directed
variant visits a cone of deduplicated offsets ordered by X then Y. It picks
the farthest candidate within the requested distance, the nearest when all
are outside, or falls back to the perimeter scan. Equal-distance candidates
overwrite earlier candidates (`PathFinder.cpp:869–1034`).

### Direct path scheduling and route search

A request snapshots source, goal, search-map position, speed, collision
size, bumpability and search flags. WalkTo starts with blocking actors and
may retry with bumping, while repath, waypoint and flee requests use their
own flags. IDs start at 2, wrap from 65534 to 1, and reserve 0 as null
(`PathFinderRequest.h:39–59,78–174,184–247`, `Movable.cpp:629–682`).
Extended party requests have highest priority. For NPCs, an attack target,
spell target, ground target or panic state marks a combat request, followed
by background requests (`Actor.cpp:292–301,681–687`). The initial ground
target is invalid (`Scriptable.cpp:60,933–938`).

Immediate requests calculate and apply a result inside submission, returning
the null ID. They build a traversability snapshot, clear the requester's
live stamp, and restore it on exit (`PathFinderScheduler.cpp:65–109,766–819`).
Queued mode dispatches incoming requests during the post-script sync and
copies tile flags, traversability and actor marks. With zero workers, the
next sync processes that batch in priority order and exposes its results
to the following actor step. Each search clears the request's original
footprint on a private tile copy and repaints nearby captured blocking
actors within 144 pixels. Snapshots retain every area actor in area order,
including nonblocking actors, with numeric identity, pixel position,
search-map position, circle size, PC state and `BlocksSearchMap()`. The
snapshot restore overload filters the captured blocking state and identity,
then delegates through the same canonical `ClearSearchMapFor` helper used
by zero-worker calculation; it never consults live actors. A consumed
result is removed. A new request supersedes the actor's pending order,
stopping cancels it, and area removal purges orders, results and snapshots.
JS can remove an order
directly because only the game realm owns the queues
(`Game.cpp:1612,1649–1650`, `PathFinderScheduler.cpp:112–179,341–468,614–705,709–764,1021–1030`,
`PathFinder.cpp:682–699`, `Movable.cpp:934–960`).

With workers, each idle slot claims an untaken request from the highest
available priority, oldest dispatch frame first. JS uses insertion order
for equal ages. The job takes the latest map snapshot at claim time and
reuses it on that slot until a different snapshot version is needed.
Each job receives numeric actor identity and by-value terrain, occupancy
and actor data through a host message channel. Its search still paints a
private tile copy. A slot publishes completed paths without touching live
actors and takes another request. Results are reconciled at the start of
the game tick and at the end-of-tick sync. When a request has spent 60
syncs in the scheduled queue, it receives an empty result. A result
already published wins over expiration. A cancelled, expired, or evicted
request cannot be revived by a late reply, even after ID reuse
(`PathFinderScheduler.h:245`, `PathFinderScheduler.cpp:306–338,558–705,709–764,921–1065`).

Engine queues only run in one JS realm. Message delivery replaces the
mutex, wakeup, and timed backoff used by GemRB. Workers each retain their
last area snapshot rather than sharing C++ snapshot handles and retain
their own engine RNG, following the JS port's deterministic seed policy.
Spawn failure uses the configured zero-worker mode when no slot could
start. If a running slot fails, its live request becomes available again,
and remaining slots or the next sync process it. Stopping terminates
slots and clears requests, results and snapshots
(`PathFinderScheduler.cpp:181–275,362–382,1046–1063`, `RNG.cpp:40–44`).

The actor steps along its old route while the new order is live. If the
order disappears it restores movement from that route or returns to idle.
When a walk or repath result arrives, a leading node behind the actor can
be trimmed only if it moved since submission and can walk straight to the
next node. The first remaining node is reoriented from the current
position (`Movable.cpp:324–371,562–600,684–764`).

Snapshot cells sum one token per bumpable actor and 15 per non-bumpable actor. Bounds come
from the actor's exact pixel ellipse, including the far edge for size two
and above. The search subtracts the mover's token inside its footprint.
With bumping enabled, line queries still reject non-bumpable occupants
(`TraversabilityCache.cpp:36–59,68–84,305–318`,
`PathFinder.cpp:274–289,327–339,397–409,493–497`).

`LineActorBlockingData` owns the token cache, exact actor footprint, rejection
threshold, self token and map width. Its defaults are `EMPTY_ACTOR_TOKEN`,
`ACTOR_TOKEN` and zero map width (`PathFinder.cpp:273–287`). A cell blocks
exactly when `cell >= threshold && (!footprint.covers(point) ||
cell - selfToken >= threshold)`: the mover's own footprint is ignored, but a
bumpable co-occupant still blocks its line. `FindPath` applies this predicate
to every child tile and passes the same data to both center-to-center and
pixel-to-center line accumulation. With `PF_ACTORS_ARE_BLOCKING`, actor
terrain marks block and the cache view passed to line accumulation is null;
sight-only public line APIs never receive actor-blocking context
(`PathFinder.cpp:327–339,397–409,493–497,766–814`). Reconstruction straightens
against the pixel-derived lines, then emits search-map centers
(`PathFinder.cpp:550–603`).

The live cache is incremental. `Update` sets its once-per-frame latch before
scanning, compares each cached actor's position, alive flag, bumpable flag and
size category, and returns `false` without allocating when nothing changed.
New, removed and changed actors are collected first. Removed actors clear
their complete old footprints; moved or resized actors clear then stamp their
new footprints; alive-to-dead actors clear without restamping; dead-to-alive
actors stamp. A simultaneous bumpable/alive transition stamps only once
because `MarkNewPosition` refreshes both cached flags. New actors stamp last,
removed cached entries are erased in reverse index order, and new entries are
appended. Roster reordering alone is not a state change
(`TraversabilityCache.cpp:68–260,201–260`).

Token addition and subtraction retain `uint8_t` modulo-256 wrap. The backing
store has one extra dumpster cell, which incremental updates neither clear nor
stamp; a map-size mismatch allocates a fresh zeroed store. `ActorFootprint`
uses upstream's unsigned-wrap range comparison, so an empty clamped range can
report `covers` true even though the stamping loops skip that range
(`TraversabilityCache.h:53–78`, `TraversabilityCache.cpp:36–59,86–130,322–332`).
The scheduler's worker snapshot remains a fresh equivalent token grid; it
carries the same data plus a monotonically increasing version
(`PathFinderScheduler.cpp:640–689`).

The direct search visits eight neighbors in upstream order, uses fixed-point
Euclidean costs scaled by 256, and applies a 1.5-weighted heuristic. It
tries the current node's parent first. When that line is blocked it checks
closed neighbors, testing walkability on diagonal fallback edges. The
open queue holds one entry per cell, pops the exact cheapest cost, and
keeps the upstream four-slot chunk order for ties. The JS implementation
allocates request-local arrays and uses sparse buckets in place of GemRB's
thread-local arrays, chunk pool, and occupancy bitmap
(`PathFinder.cpp:42–50,82–95,293–550`, `BucketPriorityQueue.h:86–145,193–298`).

**There is no node cap.** The search's capacity bound is the map: the four
per-cell arrays are `resize(mapCellsCount)` and the resize is a no-op after the
first search on that map (`PathFinder.cpp:358–363`), so the open queue can hold
at most one entry per cell and never more. The only abort inside
`while (!open.IsEmpty())` is the clock — every 25 iterations against a 15 s
threshold (`PathFinder.cpp:429–436`). A port or page that states a "maximum
number of nodes" is stating a constant upstream does not have; the port's
generation-stamped `searchState` (`core/PathFinder.js:365–380`) keeps the same
bound by sizing to the cell count.

The exact destination tile ends the search. The approach-distance test is
strict, excludes the source, and checks LOS to the unadjusted goal when
`PF_SIGHT` is set. Blocked destinations use the directed adjustment.
Reconstruction straightens from the actor's actual pixel, includes the
source-center stub only when needed, and ends at a tile center.
`PF_BACKAWAY` reverses a leg's facing when its next leg satisfies the
relaxed collinearity check. When a clock is supplied, the search checks
the 15-second limit every 25 iterations (`PathFinder.cpp:308–339,430–470,550–603`).

### Legacy simulation path search

- `q = CircleCheckDistanceFromPath` — actor's 32-bit circle template
  scaled to `circleSize` (creature size 1–10; BG2 PC = circle 4?).
- Open list = **priority queue** ordered by `f + g/1000` (tie-break
  prefers deeper nodes); closed = hash of cells expanded.
- Start = the actor's own pixel truncated to a searchmap cell (`smptSource`,
  `PathFinder.cpp:322`; port `new SearchmapPoint(src)`, `core/PathFinder.js:406`).
  A blocked start is **not** relocated — the mover's footprint is subtracted
  from the traversability it reads, so its own stamps never block it. End =
  `AdjustPositionDirected`
  (PathFinder.cpp:938): if the goal cell is blocked, relocate it with a
  **sparse cone** — 5 rays (target→actor direction, ±2 and ±1 steps) at
  radii `circle-1 … 2·circle-1`, closest-to-original passable candidate —
  so "walk to a blocked point" still walks as close as possible; the cone
  applies to wall/door/sidewall blocking only, not actor stamps (passable
  under the actor approach gate). The goal test is **pixel-exact**
  (upstream's `minDistance` argument, `PathFinder.h:268`, tested at
  `PathFinder.cpp:458–465`; squared once at `:387`): any popped cell other than
  the start whose navmap **center** lies strictly within `minDistance` px of
  the destination point becomes the path end, and the destination cell itself
  always ends the search (PathFinder.cpp:453) — goal 0 means "enter the dest
  cell", and a goal smaller than half a cell degenerates gracefully to that.
  The px leg only accepts if `PF_SIGHT` is off **or** the cell sees the
  destination (`IsVisibleLOS(tileProps, cell, smptDest0)`, PathFinder.cpp:461;
  the LOS target is the **unadjusted** destination cell `smptDest0` = the
  pixel destination truncated to searchmap cells (`SearchmapPoint` ctor,
  `Region.h:92–100`) — upstream's `// FIXME: should probably be smptDest` at
  :461 is kept verbatim); the exact-cell leg is never gated (§7). `PF_SIGHT`
  (PathFinder.h:151) is `FindPath`'s **default** (PathFinder.h:268) and is
  ORed by every `Movable::WalkTo` (Movable.cpp:647), so in-game all
  minDistance walks are sight-gated — a SIDEWALL between actor and target
  makes the walk route around until it can see the goal (round 68).
  (Round 66: this replaced a coarse Chebyshev ±cells test that could stop
  ~48 px out of the caller's px goal — outside the AttackCore swing predicate
  — and livelocked the brawl e2e.)
- Neighbors = 8 directions with cost `DIAGONAL=20` diag, `16`/`12`…:
  heuristic = octile in cell units × DIAGONAL.
- Terrain gate per step: the target cell's `PathMapFlags` must match the
  mover's `traversability` snapshot (`PathFinder.cpp:293`; port's
  `findPath(traversability, …)`, `core/PathFinder.js:396`) — land actor:
  `WALKABLE`, water walking: `WATER`… — with the `UNREACHABLE` bit and the
  stamp's `IMPASSABLE`/`DOOR` bits excluding.
- On failure `SetMovementState(PathSearchFailed)`/sync: report failure
  once; the caller (MoveToPoint action) then `RandomTurn()`s or gives up.

The original engine's A* is identical modulo GemRB's async plumbing
(the `PathFinderScheduler` — `PathFinderScheduler.cpp:306`
`DrainCompletedPathsEarly` — and the `MovementState` enum; the sync port
replaces all of that with a direct call at `WalkTo` time;
`WalkTo` re-issue guard, same-cell stop, head-turn behavior above stay).

### Formation points — where a party's move target comes from

A click-to-move target is a _formation slot_, not a pixel. Five slots are stored
(`Game.h:255–256`: `WhichFormation` 0–4 and `Formations[5]`), `Game::GetFormation()` returns
the selected slot with an out-of-range selection clamped to 0 (`Game.h:401–407`), and each
slot's value indexes a row of `formatio.2da`. GemRB's vendored BG2 table has twelve named
shapes — FOLLOW, T, GATHER, WAVYLINE, 3BY2, PROTECT, 2BY3, RANK, TRIANGLE, WEDGE, S, LINE —
with `X1..X20` columns (`unhardcoded/bg2/formatio.2da`, generated by `admin/make_formation.py`,
whose `num_coords = 20`); the reader takes only the first ten pairs. `FORMATIONSIZE = 10`
(`GameControl.cpp:41`), `Formations::GetFormation` loads `formatio` once, clamps the row to the
table and reads each point from columns `j*2` / `j*2+1`, and a missing table yields a single
all-zero row (`:44–76`). `GetFormationPoint` rotates the slot's point by the facing plus 90°,
multiplies y by 0.75 (the isometric projection) and, when the point is unreachable, sweeps an
arc of `radius = 36 / 2` — "36 diameter is copied from make_formation.py" — up to
`maxStep = 4` times before leaving the rest to the pathfinder (`:137–229`, constants at
`:145,172`); a slot past `FORMATIONSIZE` extends the last table point into a line
(`:155–167`). The port keeps the split: `getFormation` (`GameControl.js:223`) owns the law and
`boot.js` injects the loaded table (`engine/src/boot.js:2376–2377`), and `setFormation` accepts only 0–4,
seeding `[0, 1, 2, 3, 4]` for a game with no saved presets (`:9189–9195`). The three properties
above — ten pairs, the `j*2` column pair, the row clamp and the all-zero fallback — are pinned
by `movement-and-pathfinding.formation.test.js` with a synthetic table whose cells are
`row * 100 + column`, so every asserted pair is a literal.

## 5. RandomWalk / RunAway

Occasional random walking waits off-screen. On-screen it can queue a turn
ahead of a copy of the walk action. Timed variants count moves, and after
ten moves the next attempt calls `WalkTo(HomeLocation)`. Otherwise the
engine clears the actor stamp, chooses from 16 directions, and samples the
normalized ray until it reaches the pixel radius. A blocked sample picks
a new direction and restarts from the origin, up to 16 retries. It then
backs up until the next cell is passable or actor-occupied and installs
one route node. Continuous walking queues a `MoveToPoint` followed by a
fresh continuous action (`Movable.cpp:840–913`, `PathFinder.cpp:169–205`,
`Actions.cpp:5758–5806,6117–6137`). The JS port returns failure for zero
step time and bounds the final retreat on wholly blocked maps.

`RunAwayFrom` normalizes the away vector, probes at triple the step, and
randomly flips each axis after a blocked probe. It uses the last successful
point as the target of a route request with the circle size
as approach distance and optional `PF_BACKAWAY`. Its action countdown
continues independently of route completion. The leave-area variants can
reset morale to 20, subject to PST and Heart of Fury policy. GemRB's
actual travel-region escape branch is still a TODO
(`PathFinder.cpp:133–164`, `Map.cpp:2679–2692`,
`GSUtils.cpp:2652–2714`, `Actor.cpp:11894–11907`).

Line paths retain the source node and stop on the last sampled pixel
before the destination. They can stop at walls, pass through, or reflect
the orientation at each wall sample while keeping the original ray.
Line endpoints clamp to the last tile origin. `RandomFly` turns by one
orientation or keeps its heading, then uses a single line endpoint for
20 steps (`PathFinder.cpp:212–271`, `Movable.cpp:117–130`,
`Actions.cpp:5809–5824`).

**Who stands too narrow (port deviation, rule 25; NARROW-1).** From size three on, upstream wants the tiles around a creature free
as well (radius = size − 2). Some creatures were placed where they have no such room, for example a harpy among the rocks of AR2100. They
could never leave, and only said that they attack. In the original engine a creature of that size needs its own tile alone. The port
leads a creature that does not fit at its own place as one of size two; all others keep upstream's rule.

## 6. Blocking / personal space

Personal space is a pixel subtraction, not a second grid: `PersonalDistance`
(`Core.cpp:44–112`) is `hypot(Δ)` minus `CircleSize2Radius() * 4` for each
actor side — `max((circleSize − 1) * 4, 3)` (`Selectable.cpp:18–25`), so one
size step is 16 px and even size 1 subtracts 12 — clamped at 0.
`SquaredPersonalDistance` is the same shape with the squared factor 14. The
scripts consume it through `MAX_OPERATING_DISTANCE`
(`GSUtils.cpp:1036,1217,1484`) and the `PersonalSpaceDistance` trigger
(`Triggers.cpp:1532`).

The older GemRB had a `PathFinder::CircleBlockedForActor` helper and an
`Actor::CanMoveAround` gate that made the mover `Wait(5)` when its own circle
overlapped somebody's stamp; both are **gone from master** and the port has
neither (`core/PathFinder.js` has no `circleBlocked*`, `core/Scriptable/Actor.js`
no `canMoveAround`). What remains is the stamp-aware step: the collision
probe and the bump/back-off in `DoStep` (§2, §9), which read
`BlocksSearchMap()` — the actor's `IE_DONOTJUMP < DNJ_UNHINDERED`,
`!(IF_REALLYDIED|IF_JUSTDIED)` and no `IE_AVATARREMOVAL`
(`Actor.cpp:10889–10894`) — so a corpse, a removed avatar or an unhinderable
actor never stamps and never bumps.

## 7. Line of sight — `Map::IsVisibleLOS` (Map.cpp:2305–2313)

"SIDEWALL obstructs LOS, while IMPASSABLE doesn't" (Map.cpp:2304). The law
is one DDA line (`PathFinder::IsVisibleLOS` PathFinder.cpp:826–834 →
`IsNoOpaqueBlockerOnTheLine` :816–824): walk the segment with
`GridRayCast` (PathFinder.h:370–434, branchless Amanatides & Woo) and test
**every yielded cell** — the start is never yielded (`Step` returns false on
`current === target` **at entry**, PathFinder.h:385) but the target **is**;
the last `true` lands on it. Each cell is read through `GetBlockedTile`
(PathFinder.h:296–303), the `SearchMapFixupEntry` table (PathFinder.h:
164–177): TRAVEL gains PASSABLE, DOOR_IMPASSABLE/ACTOR clear PASSABLE,
DOOR_OPAQUE is **replaced wholesale by SIDEWALL** — opaque doors block LOS
without the ray ever asking about doors. IMPASSABLE (bit 0),
DOOR_IMPASSABLE and ACTOR stamps never block. SIDEWALL arrives from the SR
bitmap's terrain nibble through `PathFinderCosts::Passable[16]`
(`AREImporter.cpp:198–241` maps each SR pixel, `(smval & 0xf0) == 0`, to
`Passable[smval]`). The built-in array maps **only nibble 10** to SIDEWALL
(`:59–77`), but the constructor then overwrites every entry from `terrain.2da`
when that table exists (`:85–102`), and GemRB's own `unhardcoded/bg2/terrain.2da`
— identical in `bg2ee`, and no install ships its own, so it governs — sets
nibbles **0, 10 and 13** to 8 (`PASSABLE 8 1 1 1 1 1 1 1 0 1 8 1 0 8 3 1`).
A real run therefore walls off far more than the fallback table suggests: the
demo's AR0601SR is 160 × 160 nibbles — 8,669 of nibble 0, 14,049 of nibble 8 and
2,882 of nibble 9, **zero of nibble 10** — so **8,669 SIDEWALL cells, not none**.
Both halves are pinned by
[`movement-and-pathfinding.searchmap.test.js`](../../test/world/movement-and-pathfinding.searchmap.test.js):
the array and both vendored tables, then the census read out of
`_blobs_/bg2-demo/game` (skipped unless `GRB_TEST_DATA=1`).

Both consumers of this predicate are now ported: AttackCore's LOS redirect
(GSUtils.cpp:1615, round 67) and the `PF_SIGHT` goal filter (PathFinder.cpp:
461, round 68). They use its two overloads (PathFinder.cpp:826–834): the
**pixel** one takes actor points (`NavmapPoint` ctor, w=16 h=12 — used by
`Map::IsVisibleLOS`/AttackCore), the **cell** one takes searchmap cells
(`SearchmapPoint` ctor, PathFinder.h:376–377: half-tile space — `(2x+1, 2y+1)`
with `w = h = 2` — used by `FindPath`'s goal test). Both share
`IsNoOpaqueBlockerOnTheLine`. The cell overload's `current === target` entry
test (`Step` returns false immediately, PathFinder.h:385) is why a cell always
"sees" itself — and why `FindPath` needs no sight gate on its exact-goal-cell
leg (PathFinder.cpp:453). Port: `core/PathFinder.js` — `gridRayCast` (a
generator over the ray), `isVisibleLOS` (a SIDEWALL anywhere on the ray blocks
sight, PathFinder.cpp:831–834), `getBlockedInLine{,Tile}`, `isLineWalkable`,
`isWalkableTo` and `findPath` with the `PF.SIGHT` flag (PathFinder.h:150–154) —
surfaced as `Map.isVisibleLOS` in `core/Map.js`. The port has no `NavmapPoint`
type: `gridRayCast` picks the space by whether **both** endpoints are
`SearchmapPoint`s (cell mode — `(2x+1, 2y+1)` with `w = h = 2`) or plain
`Point`s (navmap pixels, `w = 16`, `h = 12`), so the two C++ overloads are one
generator with a two-case head. Both halves are pinned by
`packages/engine-docs/test/world/movement-and-pathfinding.los.test.js`: the ray's literal cell
and pixel vectors, the fixup truth table, the half-open start/target asymmetry,
and the `minDistance` × `PF_SIGHT` gate.

## 8. Port mapping

| GemRB                             | GemRB.js                                                                                                         |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| searchmap (TileMap)               | `core/TileProps.js` (searchmap bits, circle spans) and `core/Map.js`                                             |
| `Map::BlockSearchMapFor` etc.     | `core/Map.js`, called from `core/Scriptable/Actor.js` and `Movable.js`                                           |
| `Movable`                         | `core/Scriptable/Movable.js` (`DoStep`, `BumpAway`, `FindBumpSpot`)                                              |
| `PathFinder::FindPath`            | `core/PathFinder.js`; requests through `PathFinderRequest.js` / `PathFinderScheduler.js` / `PathFinderWorker.js` |
| `ScaleDeltas/NormalizeDeltas`     | `core/PathFinder.js`                                                                                             |
| `Map::IsVisibleLOS`+`GridRayCast` | `core/PathFinder.js` (`isVisibleLOS`, `gridRayCast`, §7), surfaced on `core/Map.js`                              |
| `GameData::GetStepTime`           | `core/GameData.js`                                                                                               |

All paths are under `packages/engine/src/`.

## 9. Tests

The playable opening exercises party collisions.
GemRB can bump an idle, nonhostile party member outside combat. The
mover must be controllable or have `IE_NPCBUMP`, and a sitting or
moving blocker is excluded (`Actor.cpp:6348–6357`). The bump records
the old position and tries a spot to the side before a nearest-cell
fallback (`Movable.cpp:251–273/467–480`). The engine ports both
halves: the `GA_ONLY_BUMPABLE` and `GA_CAN_BUMP` target gates in
`core/Scriptable/Actor.js`, and `bumpAway` / `findBumpSpot` /
`bumpBack` in `core/Scriptable/Movable.js`.

- `find-path.test.js` pins `ScaleDeltas` straight/half/diagonal/sub-pixel
  float32 values, clamping and signed zero; `NormalizeDeltas` component signs
  and ceilings; child blocked-status fixup/radius dispatch; and
  `AdjustPositionX/Y` scan order, edge clamping, circle-size forwarding and
  exhausted-goal immutability.
- A* on synthetic 30×20 searchmaps (maze fixtures): path exists, first
  node adjacent, all cells walkable; `goalDistance` early-stop test
  (path to a blocked door stops just outside).
- `PF_SIGHT` goal filter: SIDEWALL wall with a gap behind it, the sim's `goalDistancePx`
  reaching across the wall — default refuses the out-of-sight stop and routes
  to the first in-range cell that sees the destination; `pfSight:false`
  accepts the out-of-sight stop; `goalDistancePx:0` reaches the dest cell
  regardless (exact-cell leg). the retired sim's `pathfinder.test.js` (round 68).
- LOS: the six §7 laws now have their own chapter test,
  `packages/engine-docs/test/world/movement-and-pathfinding.los.test.js` (literal ray vectors
  from PathFinder.h:370–434, the fixup truth table, the half-open start/target
  asymmetry, the pixel-vs-cell tile walk of `Test_PathFinder.cpp:1457`, and the
  `minDistance` × `PF_SIGHT` gate at PathFinder.cpp:458–465). The consumer side
  is pinned too: [attack-resolution.los.test.js](../../test/combat/attack-resolution.los.test.js)
  drives `attackCore` against this same ray on a walled map (speak of "swing vs
  walk-around" in that page's terms). The SIDEWALL census that used to sit here as
  unpinned is now
  [`movement-and-pathfinding.searchmap.test.js`](../../test/world/movement-and-pathfinding.searchmap.test.js):
  the demo install is `_blobs_/bg2-demo/game` (README "Test data locations"),
  its AR0601SR is 8,669 SIDEWALL cells under the shipped table, and the file
  skips unless `GRB_TEST_DATA=1`. §7 carries the numbers.
- stamp/door interaction: actor in a room with closed door → path fails;
  door opens (DOOR_IMPASSABLE cleared) → path found (re-path path).
- DoStep golden trace: BG2 rate-15 straight walk (11.32 px/tick folded to
  integer px — 11 then the 5-px clamped finish per 16-px tile), rate-1
  sub-pixel walk (0.7546 px/tick, fraction carry across ticks), diagonal
  walk at exactly (8,6) px/tick.
- [Contact and recovery](../../../engine/test/walk-step.test.js) check that an idle actor
  stays put until contact, steps aside, then returns once the old spot is free.
  [Movement traces](../../../engine/test/r2228-movable-pathfinder-traces.test.js)
  check fractional carry and the requested range.
- property: A* never passes an IMPASSABLE/UNREACHABLE cell (random maps).

The chapter test `packages/engine-docs/test/world/movement-and-pathfinding.test.js` pins the two
laws this page states with numbers and that the engine suite only exercises with
stubs: §3's BG2 vectors (11.32 px/tick straight, 8.0044/6.0033 diagonal, the
`speed 1132` sub-pixel boundary, the short-remainder clamp, signed zero) and the
actor mark (`Scriptable::IsPC` — EA ≤ `EA_CHARMED` 6 is `PC`, 7 is `NPC`; a wall
cell is never marked; `(mapval & NOTACTOR) | value` keeps a door bit).

## Movable stance/oracle batch (round 1222, verified)

**SetStance (Movable.cpp:49–93)**

- Death override gate: if current stance is `IE_ANI_TWITCH`/`IE_ANI_DIE` and the
  new arg is **not** TWITCH, and `IF_REALLYDIED` is set → warning, no change
  (:51–57). TWITCH→TWITCH passes through.
- `arg >= MAX_ANIMS` (19, CharAnimations.h:29) → `SetStanceDirect(IE_ANI_AWAKE)`
  - ERROR (:59–63).
- Leaving `IE_ANI_CONJURE` stops and releases the actor's casting sound (:65–70);
  setting CONJURE again keeps it.
- `IE_ANI_ATTACK` is re-rolled: `RAND(0,99)` vs `AttackMovements[0]`
  (backslash), `+[1]` (slash), else jab (:74–83) — the Actor's
  `setAttackMoveChances` distribution from the CRE header.
- Actor tail: `PlayArmorSound()` on every stance change (:88–92); movement
  stances bypass this call path (they set stance directly).

**SetOrientation (Movable.cpp:95–105)** — `NewOrientation = value`; actors play
the armor sound whenever `NewOrientation != Orientation` — a _slow_ change
re-announces on every call until it lands (:97–101); `!slow` applies it
immediately (:102–104).

**GetMostLikelyPosition (Movable.cpp:26–42)** — no path → `Pos`; else
`path.GetNextStep(len/2)` (Path::GetNextStep = `currentStep + x`,
PathFinder.h:109–117, zero node past end); zero node → `Destination`, else
`node.point + Point(8, 6)` (:38).

**~Movable / cancelPathRequest (Movable.cpp:164–169)** — a non-null request id
is cancelled exactly once; scheduling cancels the pending request **before**
filing (:631–634).

**ScheduleFindPath (Movable.cpp:629–682)** — request data is read on the main
thread (actor speed, bumpability, circle size, SMPos); flags = `PF_SIGHT |
extra` and `PF_ACTORS_ARE_BLOCKING` **only for WalkTo** (:644–647);
`canRePathIgnoringActors` = WalkTo + actor + `GA_CAN_BUMP` (:645);
`selfBumpable` = non-actor or `GA_ONLY_BUMPABLE` (:638); map defaults to the
current area (:636); state → `FindPathScheduled` (:677) and the request is
submitted (:680). `Map::RunAway` uses the upstream call shape `(…, this,
extraFlags)` (Map.cpp:2686) — JS migrated r1222, the legacy fifth-slot flags
shim deleted.

**BumpBack (Movable.cpp:275–314)** — actors only (:276, rule-12 log added).
Clear footprint; if `GetBlocked(oldPos)` is PASSABLE → un-bump, `MoveTo(oldPos)`,
tries=0 (:280–285). If the cell is ACTOR-marked **and** `GetActor(oldPos,
GA_NO_DEAD|GA_NO_UNSCHEDULED)` is this actor → same un-bump (:288–293).
Otherwise re-block (:296); EA < `EA_GOODCUTOFF` (30, ie_stats.h) increments
`bumpBackTries`; after `MAX_BUMP_BACK_TRIES` (16, Actor.h:81) with
`SquaredDistance(Pos, oldPos) < (circleSize*32)²` → `oldPos = Pos`, un-bump,
tries=0; if destination is within the same cutoff → log BUMP-BACK ABANDON
through the PATHFINDER channel, then `ClearPath(true)`
(:292–306).

**Scriptable SetScript (Scriptable.cpp:120–138)** — idx ≥ MAX_SCRIPTS → error
(JS also rejects negative idx, marked addition); a **running** script gets
`dead = true` and stays in its slot until the update loop releases it (:126–127);
non-running slots are reset (:128–131); script load only when name non-empty and
(`UseAsLibrary || name != "NONE"` — ResRef compare is case-insensitive, JS
matches with `toLowerCase`) (:133–136); `ai` is honored **only** at
`AI_SCRIPT_LEVEL` (= 4, GameScript.h:347) (:135).

**AddAction(string) (Scriptable.cpp:374–378)** — `GenerateAction(actStr)` then
the holder overload; JS logs seam failures (rule 12).

Pinned in `packages/engine/test/movable-verify.test.js`.

## Upstream's own test suite as the oracle (round 1503)

`_refs_/gemrb-master/gemrb/tests/core/` holds GemRB's C++ test suite — an
**independent oracle** we had never mined. Its searchmap tests draw an area as
ASCII art (`tests/core/SearchMapBuilder.h`) and therefore need no game data:
every case is a pure `TileProps` → `PathFinder` query we can replay on the JS
port as-is. Glyph law (`SearchMapBuilder.h:104–110`): `#` = `SIDEWALL`,
`X` = `IMPASSABLE`, `.` = `PASSABLE`, `/` = `PASSABLE|TRAVEL`,
`D` = `PASSABLE|DOOR_IMPASSABLE`, `O` = `+DOOR_OPAQUE`.

Ported and pinned in `packages/engine/test/upstream-pathfinder-pins.test.js`;
the vectors were proved to bite by mutating `isVisibleLOS`'s SIDEWALL test and
`findPath`'s `getBlockedTile` size argument:

| Upstream case (`tests/core/Test_PathFinder.cpp`)                                                  | Law it pins                                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `:1435` LineQueriesFollowTheRealSegment                                                           | the walk follows the real segment (a `NormalizeDeltas` staircase misses the one gap) — for pixels and cells alike                                                                                                                   |
| `:1457` NavmapPixelLOSUsesTheSameTileWalk                                                         | the pixel overload walks the same tiles as the cell one                                                                                                                                                                             |
| `:1486` ShallowLineSeesPastAWallBesideTheSegment / `:1511` …WallUnderTheStaircase                 | a shallow segment never enters the 45° staircase tiles (and does enter the ones on the line)                                                                                                                                        |
| `:1533` TheCornerRegionBetweenEndpointsIsThreeTiles                                               | a y,x,y crossing visits three cells; Bresenham's chain skips the middle one and so reports the wall there                                                                                                                           |
| `:1254` APlainDoorIsSeenThroughWhereverItStands / `:1266` AnOpaqueDoorBlocksSightWhereverItStands | `DOOR_IMPASSABLE` alone never blocks sight; `DOOR_OPAQUE` always does (via the fixup's SIDEWALL rewrite)                                                                                                                            |
| `:1230` ShutDoorBlocksTheOnlyCorridorUntilItOpens                                                 | a shut door (either kind) seals a one-tile corridor; opening it is a searchmap write, not a pathfinder flag                                                                                                                         |
| `:658` WalksAnOpenCorridor                                                                        | an unobstructed route is a single waypoint on the goal                                                                                                                                                                              |
| `:684` RoutesAroundABarrier                                                                       | a barrier is walked around (route dips to the open row), never through                                                                                                                                                              |
| `:710` WillNotEnterASealedRoom                                                                    | an unreachable goal yields an empty path                                                                                                                                                                                            |
| `:731` RespectsActorSize                                                                          | `circleSize > 2` routes through `GetBlockedInRadiusTile`, so a size-3 actor cannot use a one-tile slit a size-1 actor fits                                                                                                          |
| `:860` MinDistanceEndsTheRouteShortOfTheGoal                                                      | `minDistance` is in **navmap pixels** (`Tiles(n) = n * SEARCHMAP_TILE_DIAGONAL`, `SearchMapBuilder.h:529`), the early stop needs `PF_SIGHT` to see the _original_ goal cell, and the route then ends strictly closer than the order |

Remaining unmined (deliberately): `Test_Movement.cpp` and `Test_PathFinder`'s
`DRAW`/fixture cases need `TestGameMap`'s live-game scaffolding (game loop,
drawn actors, traversability cache tokens), and `Test_SaveGame.cpp` /
`LiveGameFixture.h` need real game data; those are future increments, not
current gaps. `Test_Orient.cpp`, `Test_MurmurHash.cpp`, `Test_Palette.cpp`,
`Test_BucketPriorityQueue.cpp` and `Test_DataStream.cpp` are small enough to
port as pins the same way.

## Upstream suite, part 2: value semantics and the open-set laws (round 1504)

Continuing the oracle above with the cheap modules. Two of these caught real defects, so
the "read it against upstream" method is what to keep doing:

- **`core/MurmurHash`** — exact: `feed(0x34333231)` → `0x721C5DC3`, then `0x38373635` →
  `0x91B313CE` (`tests/core/Test_MurmurHash.cpp`). That matters beyond the hash: the
  palette _version_ is a MurmurHash of all 256 `Color::Packed()` words
  (`Palette.cpp:93–104`), so it is the cache key every palette consumer trusts.
- **`core/Palette` — a real divergence, fixed (r1504).** Upstream's
  `void SetColor(size_t index, const Color& c) { colors[index] = c; … }` (`Palette.cpp:56–60`)
  assigns the `Color` _struct_: the palette owns its entries. The port stored the caller's
  object, so `pal.setColor(1, c); c.a = 123;` changed an entry **without** bumping the
  version — a cache key that lies. `setColor`/`copyColors` now copy the values into the
  existing slot (the slot identity is kept, which matches upstream's `const_reference`
  observation semantics). `tests/core/Test_Palette.cpp:SetColorVersion` is the case that
  catches it: an identical re-write must not bump the version, and a mutated caller
  `Color` must not change an entry.
- **Two latent live-reference snapshots, exposed by that fix** — both had only worked
  because the alias store _replaced_ the slot object, so the "saved" reference kept the old
  values:
  - `Container::Draw` (`Container.cpp:56–58`): `Color tmpc = p->GetColorAt(1)`, hide index 1
    for the blit, restore it. With a live reference the transparent write overwrites the
    saved entry and the ground icon loses its outline colour.
  - `SDLVideo::BlitSpriteClipped` (`SDLVideo.cpp:464–479`): `Color ck = pal->GetColorAt(0)`,
    force index 0 black for `ONE_MINUS_DST|DST|SRC` blits, then restore only
    `if (ck != ColorBlack)`. With a live reference `ck` is the slot, the black write makes
    `ck` black, and the restore is skipped — the sprite's transparency colour is destroyed
    for every later blit of that palette.
    Both now copy the entry, as upstream does. Pinned in `batch65-container.test.js` and
    `sdl20-video.test.js` (both bite when reverted).
- **`core/Orientation`** — all 16 segment centres map back to their own direction
  (`tests/core/Test_Orient.cpp`), self is `S`.
- **`core/BucketPriorityQueue`** — the eight invariants of
  `tests/core/Test_BucketPriorityQueue.cpp` hold: 300/3000 same-cost pushes all return;
  an overfull bucket does not corrupt its neighbour; `Pop()` is exactly cheapest-first over
  20 000 random costs and under 2000-per-bucket collision; a re-push _moves_ the entry
  (`[3,1,2]`); 4000 decrease-key rounds stay bounded by the cell count; `Clear()` returns
  every chunk so one queue survives five searches. The port uses a small deterministic PRNG
  instead of reproducing `std::mt19937` — the property is the ordering law, not the stream.

Still unmined: `Test_Movement.cpp` / `TestGameMap.h` (live-game fixture),
`Test_SaveGame.cpp` (real data), and `Test_DataStream.cpp` / `Test_2DAImporter.cpp`
need their `tests/resources/` fixtures.

## 10. Formation, follow and the group move (round 2091)

First sweep of this area (no prior audit). The oracle has **no** `MoveGroup`/`GroupAction`; the live
machinery is `GameControl::CommandSelectedMovement` + `GetFormationPoint(s)` + `CreateMovement`
(`GameControl.cpp:2167–2485`), and `Formations::GetFormation` is a process-global table built from
`formatio.2da` (`GameControl.cpp:41–88`).

Laws the port now carries (all pinned in `test/r2091-formation-follow.test.js` /
`test/gamecontrol-formation.test.js`):

- **The table row is read, never handed out.** `Point GameControl::GetFormationOffset(size_t,
uint8_t)` returns **by value** (`:131–135`) and `Actor::FollowOffset` is a value member
  (`Actor.h:501`). Returning the cached row's `Point` let `FollowObjectFormation` (action 215) store a
  table slot in `FollowOffset`, so the next `FollowOffset.invalidate()` / `.x=/.y=` write
  (`Actions.cpp:7185,7207,7247–7248`) edited the engine-wide row for the rest of the session — on the
  shipped `BALDUR.gam` formation (`formations=[6,8,1,9,5]`) member 2 ended 20 px off its slot. One
  `new Point(o.x, o.y)` per call is the whole fix. Same class as RND-1 (`Color Map::GetLighting`).
- **`pos` is a `uint8_t`.** The clamp is `std::min<uint8_t>(pos, FORMATIONSIZE - 1)` (`:133`), so the
  `ieDword` action field narrows first: `260 → 4 → slot 4`, `-1 → 255 → slot 9`.
- **The angle is `float_t` all the way to `cos`/`sin`.** `angle += M_PI_2` on a float (`:153`) and
  `RotatePoint(stepVec, angle + stepAngle)` with a float `stepAngle` (`:213`) — every sum is float32,
  worth ±1 px on a slot. `getFormationPoint` therefore `Math.fround`s the three sums.
- **`CommandActor(Holder<Action>, bool clearPath = true)`** (`Actor.h:730`, `:3808–3812`): a
  one-argument call clears the path in progress. The action-bar cast/use/talk, `TriggerWalkTo` and
  `ConsolidatedLoot` pass one argument and rely on that default — without it the character keeps
  sliding to its old destination after a cast issued mid-walk.
- **`exclude` defaults to an empty list** (`GameControl.h:112`).

Verified clean here, do not re-audit: the `GetFormationPoint` structure (radius 18, `maxStep` 4, the
`0.75` projection, the arc sweep), `DrawFormation`/`InitFormation`, `MakeSelection`/`SelectionRect`,
the `0 - = 7 8 9` selection keys, `Game.selectActor`/`swapPCs`/`reversePCs`, `Movable.stop`,
`Actor.setLeader`, `moveNearerTo`, and `Map.resolveEntrance`'s facing spread (63 real entrances, 0
mismatches vs `Map.cpp:322–330`). The formation **table content** is the data's, not the engine's:
the loaded `formatio.2da` equals the vendored text cell for cell (240/240).

Known deviation, recorded in the ledger as `ACTION-REG-1`: the oracle binds the `runfollow` token to
`RunAwayFrom` and registers its own `RunFollow` nowhere (`GameScript.cpp:926`); the port binds
`runfollow` to `RunFollow`. Inert — no classic action list carries the token.

## The 15-second guard and the order of the early returns (r2110)

`FindPath` abandons a search that has run for more than 15 s, checked every 25 iterations
(`PathFinder.cpp:430–442`). Two port-only details were wrong and are pinned by
`r2110-round20-pins.test.js`:

- the iteration counter advanced **inside** the clock ternary, so on a host without the
  `GetMilliseconds` seam the counter never moved and the bound was inert (measured: with the clock
  0 nodes and an abandoned search, without it 17 nodes). It now advances unconditionally, and a
  missing clock logs a warning (rule 12) — the loop is still finite because every popped cell is
  marked closed. The booted engine did not hand that clock to the areas it loads until r2197, so
  the searches a map runs itself had no time limit in the game (`r2197-area-and-actor-services.test.js`);
- the off-map source return sat before the "can't fit in destination" test (`:326–335` is the
  other way round), so an off-map source skipped that DEBUG line.

The search itself matched the oracle node-for-node over 909 probes and 208,000 queue buckets,
including the tie-break; step cost is 256 ortho / 362 diagonal, `scaleDeltas` 2 px x / 1.5 px y.

## Terrain sounds

The named `SOUND` row supplies 16 material sounds (`Map.cpp:636–648`). It can
immediately follow `PASSABLE`. The loader no longer interprets the second row
as path costs. The port retains the previous cost fields for callers that read
them, with fixed values 10 and 4.
