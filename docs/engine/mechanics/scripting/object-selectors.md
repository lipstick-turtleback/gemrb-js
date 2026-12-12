# Script object matching

[`Matching.js`](../../../../packages/engine/src/core/GameScript/Matching.js) follows
`core/GameScript/Matching.cpp`. Callers supply the current game, IDS predicates,
object filter dispatch, and the settings read from the game's `script.2da`
(`GameScript.cpp:1670–1692`). BG2 uses seven IDS fields, five levels of object
nesting and disables additional rectangles.

## Resolving objects

- A name excludes IDS qualification. Look for an actor by script name and
  target flags, then a door, container or info point in that order. Containers
  precede info points for AR1512. When evaluation returns no target list for
  a name, look for the tile-map object again, then a global PC and global NPC
  by script name. A resolved list later emptied by a rectangle skips the
  name fallback (`Matching.cpp:143–162, 227–259, 281–302, 348–391`).
- An internal first IDS field of `-1` uses the second field as an unsigned
  global ID. A local actor must pass the target flags. With no such actor,
  query the current map's scriptables by ID and exclude the map itself.
  An empty resolved list can still fall back to a global actor by ID
  (`Matching.cpp:164–180, 348–369`).
- A missing operand without the missing-object flag enumerates the sender's
  area, putting the sender first at distance zero before scanning the actor
  array backwards. `[ANYONE]` shares the empty operand but carries
  `ACF_MISSING_OBJECT` or `TF_MISSING_OBJECT`. It pops the first result, which
  can be another actor if the flags already excluded the sender. A plain
  missing operand counts as zero for count triggers. Object counts include
  other scriptables, while level counts sum only actor `GetXPLevel(true)`
  (`GameScript.h:71,83`, `Matching.cpp:217–278, 464–516`).
- IDS selectors scan actors backwards and exclude the sender unless
  `AREA_OVERRIDE` is set for PST. Zero fields impose no condition. An
  unimplemented predicate warns and leaves its nonzero field satisfied.
  At least one nonzero field is required to seed the target list. Results are
  ordered by squared distance with scan order retained for ties
  (`Matching.cpp:34–51, 183–215`, `Targets.cpp:79–109`).

## Visibility and object filters

For an actor sender, check target invisibility, visual range or an enabled
positive-area rectangle, searchmap line of sight, then the target's live
`Protection:Creature` effects. `GA_DETECT` skips the invisibility check only.
A non-actor sender supplies distance and skips these checks. Protection checks
the sender's EA, GENERAL, RACE, active CLASS, SPECIFIC, SEX and ALIGNMENT against
parameter pairs whose second field runs from 2 to 8. Zero in the lookup's
first parameter matches any first parameter on the effect
(`Matching.cpp:96–140`, `Actor.h:1081`, `EffectQueue.cpp:1795–1819`).

Filter-only selectors can build a list from scratch. Unnamed actor candidates
are checked for death before filters run. Filters run in order, stop at zero,
skip negative IDs and warn on unimplemented IDs. An empty result after an
implemented filter ends resolution. IWD2 clears `GA_NO_HIDDEN` while dispatching
filters. The final rectangle pass runs after all filters and requires positive
width and height (`Matching.cpp:54–93, 241–259`, `Targets.cpp:126–138`).

`IsInObjectRect` accepts every position when additional rectangles are disabled,
either origin coordinate is negative, or width is nonpositive. IWD2 then
requires a zero origin. Nonpositive height encodes a circle whose radius is the
width. Positive height uses half-open rectangle edges. The radial form applies
to direct actor matching. The final target-list pass skips it
(`GSUtils.cpp:1684–1708`, `Matching.cpp:406–408`, `Targets.cpp:126–138`).

`MatchActor` looks up the actor locally, checks its rectangle, and matches by
case-insensitive name or IDS. A filter chain receives the actor only if a name or
IDS condition matched. The chain can replace the list, so the final check
searches all returned actor IDs. A blocking action stores a selected actor only
when the operand contains a filter. It revalidates that actor against the sender
on subsequent ticks. If the actor is invalid or gone, the action receives no
target and does not select a replacement (`Matching.cpp:305–331, 393–462`).

## Ranked selectors

- `GetMyTarget` clears the incoming list and resolves the subject's
  `LastTarget` in its current map. The sender is used if no actor was supplied.
  `XthNearestDoor` ranks doors from the first scriptable's position and uses a
  zero-based index. `XthNearestOf` ranks actors in the incoming list and uses
  the last actor for a negative index. Successful selections replace the
  list with one zero-distance entry (`Matching.cpp:518–585`).
- `XthNearestMyGroupOfType` matches `IE_SPECIFIC`. Allegiance grouping uses
  inclusive good and evil cutoffs and treats the middle band as neutral.
  `XthNearestEnemyOfType` uses strict cutoffs for candidates and requires
  scheduling. `ClosestEnemySummoned` accepts scheduled `SEX_SUMMON` actors
  outside the subject's good or evil band, including neutral summons. Its
  loop keeps the last eligible entry (`GSUtils.cpp:1920–1929`,
  `Matching.cpp:587–719`).
- `XthNearestEnemyOf` builds a list from the first actor's area, checking
  visibility, schedule, death and inclusive enemy cutoffs. IWD2 re-enables
  `GA_NO_HIDDEN` and removes `MC_SEENPARTY` from an evil origin's base flags
  using the normal base stat setter. The farthest variant negates squared
  distance and stores the result as unsigned. A colocated enemy therefore
  still sorts first, with nonzero distances in descending order after it
  (`Matching.cpp:721–770`, `Actor.cpp:4093–4098`, `Targets.h:37`).

The port uses the actor visibility and schedule services and injected
`GetActiveClass` and `GetXPLevel` until those actor methods land. The latter
accounts for CRE version and dual- or multiclass levels, and the former accounts
for inactive dual classes (`Actor.cpp:5162–5187, 11655–11680`). The JS list guards
the actor-only death check when an erase returns a non-actor entry. Mapless
enumeration returns an empty list and mapless direct actor matching returns
false, covering callers whose global sender has no current area.

## Global-ID entity lookups (round 675, Batch 298)

`Map::GetContainerByGlobalID` / `GetDoorByGlobalID` (`Map.cpp:1836–1845,
1825–1834`, pinned by `batch298-map-globalid.test.js`) join the ported
`GetInfoPointByGlobalID` / `GetScriptableByGlobalID`: a zero ID short-circuits to
null, otherwise scan `tileMap.getContainers()` / `getDoors()` for the entity whose
`getGlobalID()` matches. These resolve a global sender/target ID to the concrete
area entity for script actions and effect targeting.
