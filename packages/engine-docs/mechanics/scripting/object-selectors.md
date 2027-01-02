# Script object matching

[`Matching.js`](../../../engine/src/core/GameScript/Matching.js) follows
`core/GameScript/Matching.cpp`. Callers supply the current game, IDS predicates,
object filter dispatch, and the settings read from the game's `script.2da`
(`GameScript.cpp:1670–1692`). BG2 uses seven IDS fields, five levels of object
nesting and disables additional rectangles.

## From bytes to an operand

[BCS reader](bcs-interpreter.md) · [Dispatch tables](registrations/objects.md) · [Controlled tests](../../test/scripting/object-selectors.test.js) · [IWD2 class groups](../../test/scripting/object-selectors.iwd2.test.js) · [BG2:EE archive test](../../test/scripting/object-selectors.bg2ee.test.js)

An operand describes a search. The caller supplies the sender, map, target flags, profile and a separate missing-object bit. Preserve three possible outcomes through resolution — no list, an allocated list with zero entries, or an ordered list of scriptables. They drive different fallback paths. A direct membership question and a request for the first target also use different algorithms.

Read script.2da before parsing. In GemRB's BG1, BG2, BG:EE and BG2:EE profiles the serialized integers are EA, GENERAL, RACE, CLASS, SPECIFIC, GENDER, ALIGNMEN, then five OBJECT.IDS slots. A quoted name follows. Classic IWD/HoW uses ALIGN for the last predicate and permits an intervening rectangle. The port’s [IWD:EE tables](../../../engine/src/data/unhardcoded/iwdee.js) inherit the BG2:EE layout. Classic PST serializes nine fields (EA, FACTION, TEAM, then the BG order with ALIGN), an optional rectangle, and an `[x,y]` point on every trigger. PST:EE does not: all 133 236 object lines in its compiled scripts use the BG2:EE layout, and its triggers carry no point, so the port's [PST:EE tables](../../../engine/src/data/unhardcoded/pstee.js) take bg2ee's `script.2da` ([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-pstee-script-objects-2026-12-14.md), PSTEE-4). Validate the configured counts against ten object fields and five filter slots. Read any profile-specific trailing fields separately. See GameScript.cpp:1270–1286,1666–1696 and ParseBCS.cpp:48–101.

```text
OB
0 0 0 0 0 0 0 1 18 0 0 0 ""OB
```

This example asks for LastSeenBy(Myself). Start with no matching identifiers. Slot 1 builds a singleton containing the sender. Slot 18 replaces it with the actor whose ID the sender remembers. The first zero ends dispatch. In text compilation, inserting each nested function at the front gives this execution order. An omitted inner operand can supply Myself (ParseText.cpp:97–145).

- For an IWD rectangle [x.y.right.bottom] store (x, y, right − x, bottom − y). The reader tolerates the rectangle being absent.
- Collapse an empty name, zero first filter and all-zero primary fields to null. A rectangle or later nonzero filter alone cannot save that operand. For a trigger expecting an object, record the missing flag on a null operand. For an action expecting an object, check both override slot 0 and subject slot 1 for null before setting it (GameScript.cpp:2375–2388, ParseBCS.cpp:138,266–269).
- A manually allocated all-zero object bypasses this normalization. It seeds no actors and can finish as an empty list. A null operand takes the special enumeration path below.

IESDP file_formats/ie_formats/bcs.htm:155–175, NearInfinity src/org/infinity/resource/bcs/BcsObject.java:20–42 and WeiDU src/bcs.ml:492–505 agree on the BG field order and nested identifier slots. NearInfinity maps the seven target fields to internal positions 0 and 3–8. Those skipped internal positions consume no extra words on disk. Read the IWD rectangle before the name. These sources establish the encoding. GemRB supplies the execution semantics below.

## Target list invariants

Store a scriptable reference and an unsigned 32-bit sort key per entry. Reject null, ST_ANY and ST_GLOBAL entries. For actors with nonzero flags apply ValidTarget(flags) without an explicit checking actor on insertion. Insert before the first strictly larger key. Equal keys retain insertion order and repeated references count separately. A type-specific rank counts only matching types, starting at zero. Erasing through a cursor returns the next entry, potentially of another type. Check its type before reading actor fields (Targets.cpp:13–109, Targets.h:30–37).

Area enumeration uses floor(sqrt(dx² + dy²)), while the IDS scan uses dx² + dy². For offsets (2,1) and (2,0), enumeration sees a tie at 2. IDS sees 5 and 4 and ranks the second closer. Both scans visit actors in reverse map order. Preserve this distinction even when a spatial index supplies candidates (Geometry.h:22–39, Matching.cpp:96–140,261–278).

## Resolving objects

- A name excludes IDS qualification. Look for an actor by script name and
  target flags, then a door, container or info point in that order. Containers
  precede info points for AR1512. When evaluation returns no target list for
  a name, look for the tile-map object again, then a global PC and global NPC
  by script name. A resolved list later emptied by a rectangle skips the
  name fallback (`Matching.cpp:143–161, 227–259, 281–302, 348–391`).
- **Animations, sounds and spawn points** of an area are no objects: `AmbientActivate`, `StaticStart`, `SoundActivate` and
  `SpawnPtActivate` look for the name themselves (`Map.cpp:2531–2539`, `AmbientMgr.cpp:103–132`). Capitals do not count.
  `AmbientActivate` tries the animations first, then the sounds (`GSUtils.cpp:2162–2184`); a sound is switched alone.
- **Spaces in a name do not count (port deviation, SPACENAME-1).** A thing loses the spaces of its name when it is loaded
  (`Scriptable.cpp:86`), but upstream looks for the name as the script writes it (`GameScript.h:129`), so "Container 1",
  "Bear Cage" and "Winged Chest" are never found. 21 names in scripts and talks of the three Enhanced Editions have
  spaces. The port takes them out on both sides, in `scriptNameEquals`, and in the names of the `Dead` triggers.
- An internal first IDS field of `-1` uses the second field as an unsigned
  global ID. A local actor must pass the target flags. With no such actor,
  query the current map's scriptables by ID and exclude the map itself.
  An empty resolved list can still fall back to a global actor by ID
  (`Matching.cpp:164–180, 348–368`).
- A missing operand without the missing-object flag enumerates the sender's
  area, putting the sender first at distance zero before scanning the actor
  array backwards. `[ANYONE]` shares the empty operand but carries
  `ACF_MISSING_OBJECT` or `TF_MISSING_OBJECT`. It pops the first result, which
  can be another actor if the flags already excluded the sender. A plain
  missing operand counts as zero for count triggers. Object counts include
  other scriptables, while level counts sum only actor `GetXPLevel(true)`
  (`GameScript.h:71,83`, `Matching.cpp:217–278, 464–516`).
  In text, `[ANYONE]` and `[0]` parse to no object at all, as in a compiled script
  (`ParseBCS.cpp:97–99`), which is what sets that flag (CONFUSE-1).
  A name or a kind inside a selector, as in `LastTalkedToBy("kieres")` and `SecondNearest([PC])`, is kept beside
  the filters, as in a compiled script. Upstream looks for another filter there and loses it
  (`ParseText.cpp:128–143`), so the crew in BG1:EE's KIERES.DLG had no target (NESTOBJ-1).
- IDS selectors scan actors backwards and exclude the sender unless
  `AREA_OVERRIDE` is set for PST. Zero fields impose no condition. An
  unimplemented predicate warns and leaves its nonzero field satisfied.
  At least one nonzero field is required to seed the target list. Results are
  ordered by squared distance with scan order retained for ties
  (`Matching.cpp:34–51, 183–215`, `Targets.cpp:79–109`).

## Identifier predicates

Combine the supplied nonzero fields with logical AND. A zero is a wildcard and contributes nothing to the decision that the search is constrained. EA 126 therefore seeds candidates even though it accepts everyone. EA 0 alone does not. Use current stat values. GENERAL, RACE, SPECIFIC and GENDER compare equality, with GENDER reading IE_SEX. For ALIGN or ALIGNMEN compare the high and low four bits independently, ignoring each zero query nibble. A query of 0x20 accepts 0x21 and 0x23 but rejects 0x31.

| EA query | Accepted actor EA |
| -------- | ----------------- |
| 0, 126   | Any               |
| 30       | ≤ 30              |
| 31       | ≥ 31              |
| 198      | ≤ 30 or ≥ 200     |
| 199      | ≤ 199             |
| 200      | ≥ 200             |
| Other    | Exact query       |

CLASS ordinarily tests GetActiveClass(). For these eight values, sum the indicated class level accessors and accept a positive result. Let the actor accessors handle inactive dual classes. A nonzero stored level byte by itself is insufficient.

| Query | BG and IWD including EE | RULES_3ED                  |
| ----- | ----------------------- | -------------------------- |
| 202   | Mage + Sorcerer         | Bard                       |
| 203   | Fighter + Monk          | Cleric + Druid             |
| 204   | Cleric                  | Druid + Shaman             |
| 205   | Thief                   | Fighter + Paladin + Ranger |
| 206   | Bard                    | Paladin                    |
| 207   | Paladin                 | Ranger                     |
| 208   | Druid + Shaman          | Thief                      |
| 209   | Ranger                  | Mage + Sorcerer            |

[`object-selectors.iwd2.test.js`](../../test/scripting/object-selectors.iwd2.test.js) drives both columns through the real `idClass`: each query is answered by each of its IWD2 members alone, the BG member of the same id must _not_ answer it under `RULES_3ED` (202 is Mage+Sorcerer on BG and Bard on IWD2; 209 is the mirror), and the specific-class arm still reads `GetActiveClass()`. GemRB explicitly calls the Shaman inclusion a guess. It is reproducible in that implementation. Retail equivalence remains unverified. For profiles using ClassMask, first test bit (active class − 1), then intersection with the actor class mask. AVClass always succeeds in this implementation. See Objects.cpp:1204–1386, includes/ie_stats.h and Actor.cpp:5200–5225,11729–11754.

## Visibility and object filters

For an actor sender, check target invisibility, visual range or an enabled
positive-area rectangle, searchmap line of sight, then the target's live
`Protection:Creature` effects. `GA_DETECT` skips the invisibility check only.
A non-actor sender supplies distance and skips these checks. Protection checks
the sender's EA, GENERAL, RACE, active CLASS, SPECIFIC, SEX and ALIGNMENT against
parameter pairs whose second field runs from 2 to 8. Zero in the lookup's
first parameter matches any first parameter on the effect
(`Matching.cpp:96–140`, `Actor.h:1081`, `EffectQueue.cpp:1799–1822`).

Filter-only selectors can build a list from scratch. Unnamed actor candidates
are checked for death before filters run. Filters run in order, stop at zero,
skip negative IDs and warn on unimplemented IDs. An empty result after an
implemented filter ends resolution. IWD2 clears `GA_NO_HIDDEN` while dispatching
filters. The final rectangle pass runs after all filters and requires positive
width and height (`Matching.cpp:54–92, 241–259`, `Targets.cpp:126–138`).

`IsInObjectRect` accepts every position when additional rectangles are disabled,
either origin coordinate is negative, or width is nonpositive. IWD2 then
requires a zero origin. Nonpositive height encodes a circle whose radius is the
width. Positive height uses half-open rectangle edges. The radial form applies
to direct actor matching. The final target-list pass skips it
(`GSUtils.cpp:1718–1742`, `Matching.cpp:406–408`, `Targets.cpp:126–138`).

`MatchActor` looks up the actor locally, checks its rectangle, and matches by
case-insensitive name or IDS. A filter chain receives the actor only if a name or
IDS condition matched. The chain can replace the list, so the final check
searches all returned actor IDs. A blocking action stores a selected actor only
when the operand contains a filter. It revalidates that actor against the sender
on subsequent ticks. If the actor is invalid or gone, the action receives no
target and does not select a replacement (`Matching.cpp:305–331, 393–462`).

## First result, direct membership and stored targets

| Resolution result         | First-target operation                                               |
| ------------------------- | -------------------------------------------------------------------- |
| Nonempty list             | Return the first entry of any type                                   |
| Empty list, internal ID   | Ask the game for a global actor by that ID                           |
| Empty list, other operand | Return no target                                                     |
| No list, named operand    | Retry tile objects, then search PCs and NPCs in forward roster order |
| No list, other operand    | Return no target                                                     |

The local name scan runs backwards (Map.cpp:1951–1967). A local actor failing the internal-ID validation ends that seed lookup without a tile retry. A failed name lookup stops before filters. Other failed seeds create a working list. A known filter returning zero entries destroys the list, whereas clipping the last entry after filtering leaves an allocated list. These paths explain why a failed filter can expose a global named actor that clipping hides (Game.cpp:179–220, Matching.cpp:143–180,227–259,348–391).

Direct MatchActor needs a sender and local actor ID. A missing operand succeeds once that actor exists. A present operand checks the rectangle before identifiers and omits the visibility scan. Supply no target flags to its filters. A first filter of −1 violates a native assertion. In the stored-target path, subsequent ticks use the game actor lookup and ValidTarget(flags, sender). Reset CurrentActionTarget on action release (Scriptable.cpp:497–507). See [action queue](action-queue.md).

Myself clears the list, resolves the sender by ID locally or through the game when between maps, and drops GA_NO_UNSCHEDULED on insertion. LastSeenBy and LastTalkedToBy use the first actor, falling back to an actor sender. Resolve LastSeen or LastTalker in that subject’s area. LastSeenBy can also use an input proximity region if no actor supplied the memory. Clear the input before returning the remembered actor at distance zero (Objects.cpp:27–42,204–228,424–438).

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
  loop keeps the last eligible entry (`GSUtils.cpp:1954–1963`,
  `Matching.cpp:587–719`).
- `XthNearestEnemyOf` builds a list from the first actor's area, checking
  visibility, schedule, death and inclusive enemy cutoffs. IWD2 re-enables
  `GA_NO_HIDDEN` and removes `MC_SEENPARTY` from an evil origin's base flags
  using the normal base stat setter. (Matching.cpp:721–770, Actor.cpp:4131–4136).
- NearestAllyOf and its ordinals choose the actor rank first, then apply GA_NO_ENEMY and GA_NO_NEUTRAL on reinsertion. A rejected candidate leaves no ally. Do not retry with the next actor (Objects.cpp:1094–1141).
- For a good origin (EA ≤ 30), the typed enemy test requires EA > 200. For an evil origin (EA ≥ 200), require EA < 30. The area rebuild accepts exactly 200 or 30 respectively. A neutral origin yields no enemies. Dispatch matters even for group filters. GemRB registers fourth, fifth and eighth NearestMyGroupOfType to their EnemyOfType counterparts, including the misspelled eighth alias (GameScript.cpp:1127–1268).

### Why two ranks can return the same actor

FarthestEnemyOf calls XthNearestEnemyOf with count −1 and the default farthest=false. Select the last entry in ordinary ascending order. For ranks 2 through 10 pass count = rank − 1 and farthest=true. The link table has to say so per row: the un-prefixed name passes −1 with `farthest` left at its default, and only the ordinals pass `true`. Writing the first row as `(0, true)` — which the port did until found-issues SOBJ-1 — returns the actor at distance 0, the _closest_ one, where upstream answers the farthest; `packages/engine/test/matching.test.js` now pins the arguments of all ten rows and the result each produces. Negate the squared distance modulo 2³² and select that zero-based entry in ascending key order. Zero stays zero, ahead of every nonzero key. Ties in the first case favor the earliest map index. Ties in the second keep reverse map order (Objects.cpp:805–853, Matching.h, Matching.cpp:721–770).

Here the origin is at (0,0). Supply only eligible enemies in map order, y = 0. Results are one-based enemy numbers. The stable sort models insertion order.

```js
function farthest(xs, rank) {
  const entries = xs
    .map((x, i) => ({
      id: i + 1,
      key: (rank === 1 ? x * x : -x * x) >>> 0,
    }))
    .reverse();
  entries.sort((a, b) => a.key - b.key);
  return entries.at(rank === 1 ? -1 : rank - 1)?.id;
}
for (const [xs, first, second] of [
  [[0, 16, 32], 3, 3],
  [[32, -32, 16], 1, 1],
  [[8, 16, 32], 3, 2],
]) {
  console.assert(farthest(xs, 1) === first);
  console.assert(farthest(xs, 2) === second);
}
console.assert(farthest([8], 2) === undefined);
```

**Port discrepancy SOBJ-1.** [ScriptLinks.js](../../../engine/src/core/GameScript/ScriptLinks.js) passes count 0 and reversed keys for rank one. The registered handler returns 1, 2 and 3 for the three first-rank examples. The controlled helper test supplies the GemRB arguments explicitly. IESDP files/ids/bgee/object.htm:427–434 describes the distant enemy but leaves tie behavior unspecified. Retail execution remains unverified.

## Installed operands

The [archive audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-object-selection-2026-12-13.md) counts indexed BCS lines including padding. Depth is the number of nonzero identifier slots among the last five. The two tuple columns count exact nonzero sequences. No sample reached depth four or combined a name with nonzero primary fields. This observation does not reduce the decoder limit.

| Dataset  | Scripts | Depth 0 |     1 |     2 |   3 | Named | Primary fields used | (1,18) | (1,12) | OBJECT rows |
| -------- | ------: | ------: | ----: | ----: | --: | ----: | ------------------: | -----: | -----: | ----------: |
| BG2 demo |    2725 |   99202 | 11211 |  7518 |  40 |  5173 |                3595 |   2224 |   4732 |          70 |
| BG:EE    |    1116 |  131607 | 24073 | 23967 |  31 |  3573 |                6183 |  19479 |   2378 |         117 |
| BG2:EE   |    4358 |  334056 | 61505 | 71509 | 314 | 13284 |               16592 |  54506 |   9268 |         117 |
| IWD:EE   |    1367 |  100624 |  7058 |  8116 | 120 |  2769 |                1882 |   5780 |   1704 |          94 |

All four supply Myself (1), NearestEnemyOf (12) and LastSeenBy (18). Compare IESDP files/ids/iwd/object.htm:43,54 and files/ids/bgee/object.htm. Both BG Enhanced Editions include FarthestEnemyOf (105) and SecondFarthestEnemyOf (106). Their 117 rows contain 115 distinct numbers. Slots 57 and 67 each have Eigth and Eighth spellings for NearestEnemyOfType and NearestMyGroupOfType respectively. Read to the end of the resource even when the legacy header says 20, as in the demo and IWD:EE. Resolve names using the [IDS rules](../resources/ids-symbols.md) and [registration order](registrations.md). A binding in OBJECT.IDS establishes availability in the table, not a call count.

## Global-ID entity lookups

The JavaScript implementation guards the actor death check after erasure, returns an empty enumeration without a map and fails mapless direct membership. The native enumeration assumes a current map. An empty native ANYONE list also has no valid front element to pop.

Use [lookup scopes](../world/area-lookup.md#lookup-scopes) for actor, region, container, door and map IDs. [LastTrigger](events.md#lasttrigger-and-saved-trigger-metadata) specifically uses the sender’s area even if another object supplied the remembered ID.

## Can my weapon hurt this one? `WeaponEffectiveVs` and `WeaponCanDamage` (WEAPAI-1)

The Enhanced Edition scripts for party members (`BDDEFAI`) and for all 120 ordinary summoned creatures (`BDSUM00`)
look through the six nearest enemies and keep the last one that passes both triggers. Upstream logs a TODO and answers
no (`Triggers.cpp:4750–4773`), so the scripts fell back to the nearest enemy, even one that no weapon can hurt.

Port deviation (AGENTS.md rule 25), with the meaning from IESDP (`0x40EC`, `0x40F2`):

- `WeaponEffectiveVs(target, hand)`: the weapon passes the target's weapon immunity, asked as a real blow asks it
  (`Actor.cpp:9691–9694`).
- `WeaponCanDamage(target, hand)`: that, and the target resists less than 100% of the weapon's damage type
  (`Actor.cpp:7893–7903`).
- The hand is `HAND.IDS`: 1 main, 2 off, 3 either one.
- Stone skins do not count. They are a number of blows, and only blows wear them off.
