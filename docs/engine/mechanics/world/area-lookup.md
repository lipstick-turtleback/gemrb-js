# Game and area lookups

[Executable tests](../../../tests/world/area-lookup.test.js) · [Constructor constants](../../../tests/world/area-lookup.constants.test.js) · [Specification](../index.md) · [Runtime identity](#runtime-identity) · [Starting rosters](#starting-rosters) · [Event delivery](../scripting/events.md)

The structural `Game` and `AreaMap` are global and area scriptables. The
script runtime reuses the game's journal, and named area variables resolve
against loaded maps. Dialogue resolves participants in the game's current
area.

- Party slots index the stored actor array. `GetPC(slot, true)` still
  consumes dead actors' slots, so a dead slot returns null.
  `GetPartySize(true)` counts only living actors. PC and NPC name lookups
  compare script names case-insensitively and return the first match.
  Numeric lookups use the actor's `InParty` value
  (`Game.cpp:145–151,161–257,510–523,981–987`).
- Loaded maps are searched newest-to-oldest by case-insensitive resource
  reference (`ResRef` is `FixedSizeString<8, strnicmp>`, so `==` is
  case-blind — `includes/ie_types.h:104`; the scan is `Game::FindMap`'s
  `while (index--)`, `Game.cpp:665–675`). Master areas insert at the front and advance the current
  map index. Named `GetMap` may request a load, and only the change form
  updates the current area and last master area. The loader and area-entry
  side effects use injected services. The daylight check treats hours
  6 through 20 as day. Control status emits the control event for any
  accepted bit operation, including an operation that leaves the value
  unchanged (`Game.cpp:665–743,847–854,1405–1412,2241–2249`,
  `globals.h:228–249`).
- Area actor name matching scans backwards and applies target flags.
  The explicit script-name lookup scans forwards. Dialogue lookup scans
  actors forwards, then checks info points and doors if enabled.
  Save-filtered actor enumeration skips party members and actors with
  `IF_FROMGAME`. Adding an actor assigns its area name, avoids duplicate
  list membership and attaches its map and visited state only when
  requested (`Map.cpp:178–186,1742–1753,1969–1999,2084–2126,2184–2192`,
  `Actor.cpp:6332–6337`).

Area fog uses the direct [exploration masks](fog-of-war.md).
PST item dialogue remains injected on the area map.
The area loader reads cached ARE bytes through the resource search path.
The loaded-area registry owns live maps until DelMap can evict them.
[Area swap-out details](../persistence/save-files.md#5-area-swap-out-details-what-makes-are-save-nontrivial)

## Runtime identity

An object’s global ID answers “which live instance?” A script name can designate several instances. A party position can change while the actor stays alive. A CRE resource can be instantiated repeatedly. Keep separate indexes for these questions if the implementation accelerates lookup.

### Construction and scheduling

GemRB `core/Scriptable/Scriptable.h:63–82,103–114,249–255,388`, `core/Scriptable/Scriptable.cpp:29–71,150–153,161–274`, `core/Game.cpp:70`, `core/Map.cpp:189` and `core/Scriptable/Actor.cpp:262`.

1. Initialize the shared unsigned 32-bit counter to 10000 once. On every Scriptable construction increment modulo 2³² and assign the new value. A zero result is fatal. The first value is 10001. This counter spans actors, maps and the Game itself. Freeing an object does not unwind the counter. The [port](../../../../packages/engine/src/core/Scriptable/Scriptable.js) exposes resetGlobalActorCounter for isolated tests. Never call it mid-session to recycle IDs.
2. Type numbers are actor 0, proximity 1, trigger 2, travel 3, door 4, container 5, area 6 and global 7
   (`core/Scriptable/Scriptable.h:106–114`). The flag words that follow are
   `Scriptable.h:66,72,79,80` (NOINT 32, USEDSAVE 0x400, ACTIVE 0x10000, VISIBLE 0x40000) and the
   tick-phase law below is `Scriptable.cpp:191`; the counter start and these words are pinned by
   [`area-lookup.constants.test.js`](../../../tests/world/area-lookup.constants.test.js). ANY = 8 is a matching sentinel. Initialize actor flags to VISIBLE (0x40000) and USEDSAVE (0x400). Add ACTIVE (0x10000) if START_ACTIVE is enabled. Other types start ACTIVE, VISIBLE and NOINT (0x20). These are base constructor values before subclass and load changes.
3. Reset casting, clear pending triggers, then enqueue OnCreation. This adds FORCEUPDATE (0x400000) even to an inactive actor. See [event delivery](../scripting/events.md). In the [feature matrix](../runtime/game-features.md) row 66, bg2, bgee, bg2ee and iwdee enable START_ACTIVE. bg1, iwd and how leave it off. GemRB stores the feature switches in file statics refreshed on construction. The port captures them per instance. The comparison assumes one profile per running game.
4. The constructor order influences script order. Each object increments its own Ticks before checking Ticks modulo 16 against ID modulo 16. An area also gets its initial update. If the first five allocations are Game, map, A, B and door, the phases are 1, 2, 3, 4 and 5. Creating a temporary actor before A shifts all subsequent phases. A replay must account for temporary allocations even if they never enter the area. See [tick gating](../runtime/tick-loop.md).
5. At base destruction release a current action if present, then ClearActions(4). The ID is no longer a valid way to recover that instance once it leaves all searchable collections. An old scalar event can still contain the number.

### Lookup scopes

All ID searches below return the first match in the stated order. A miss returns null. A map rejects zero immediately. The game walks both rosters without filtering. A zero ID can never match because `globalActorCounter` starts at 10000 and each construction stores `++globalActorCounter`, so every live ID is at least 10001 (`core/Scriptable/Scriptable.cpp:28,45`). ID lookup itself does not test visibility, allegiance, life, schedule or distance. A caller can impose those filters later.

| Operation                     | Search order                                                          | Example miss                        |
| ----------------------------- | --------------------------------------------------------------------- | ----------------------------------- |
| Map.GetActorByGlobalID        | This map’s actor list forward                                         | NPC currently detached from the map |
| Map.GetScriptableByGlobalID   | Actors, info points, containers, doors, then the receiving map itself | Game ID, even on the current map    |
| Game.GetGlobalActorByGlobalID | PC vector then NPC vector                                             | Local creature only in an area      |
| Game.GetActorByGlobalID       | Loaded maps in registry order, then the global actor search           | Door or region ID                   |

GemRB `core/Map.cpp:1797–1870`, `core/Game.cpp:207–220,2413–2420`. Exercise the same searches in [AreaMap](../../../../packages/engine/src/core/Map.js) and [Game](../../../../packages/engine/src/core/Game.js). A sender in area X can retain the ID of an actor now in Y. Game lookup can find it in Y while [LastTrigger](../scripting/events.md#lasttrigger-and-saved-trigger-metadata) from X cannot. Replacing the local lookup with a global dictionary changes that result. The [lookup test](../../../tests/world/area-lookup.test.js) pins this table with synthetic maps: the five-rung scriptable order (using a forced duplicate ID, since live IDs are unique), the two roster orders and the map-before-roster rule, the door miss, `FindPC`/`FindNPC` by id and by case-insensitive name. It also pins the map-registry bullet above: `FindMap` scanning newest-first, the index form's bound, and only the change form writing the current area and, for a master area, the last master area.

### Ownership transitions

GemRB `core/Scriptable/Actor.cpp:5755–5768,6332–6337`, `core/Map.cpp:201–217,1742–1753,1773–1795,2588–2603`, `core/Game.cpp:239–247,335–370,803–844,879–896,905–978`.

| Transition               | Required changes                                                                                                                                                                                                                   | Observable result                                                                                                                                    |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| SetPersistent(slot)      | Negative clears InParty and FROMGAME (0x4). Otherwise assign slot narrowed to a byte, set FROMGAME, create stats and initialize buttons.                                                                                           | Slot zero can be persistent. Persistent means InParty is nonzero or FROMGAME is set.                                                                 |
| AddNPC                   | Return existing NPC index on identity match. Reject a current PC. The RULES_3ED plus SaveAsOriginal path rejects insertion. Otherwise make persistent at zero, append, reapply selection when requested.                           | Roster membership is independent of area attachment.                                                                                                 |
| RemoveActor for transfer | Search backwards by instance. ClearPath(true), release the search map stamp, detach map, clear AreaName and erase the entry. Log a warning on a miss.                                                                              | The same instance can be [placed in a destination](area-placement.md) with its ID and queued actions.                                                |
| DeleteActor(index)       | Stop, call LeaveParty, release the stamp, clear map and AreaName, erase the stencil. Destroy only when InStore returns a negative index. Finally erase the area slot.                                                              | InStore searches the NPC roster. Leaving the party can move a PC there. A retained actor survives without its old location.                          |
| Evict a map              | After [eviction gates](../runtime/tick-loop.md), deselect nonparty residents, swap out the area, purge scheduler references under its lock, destroy the map and remove the registry slot. Adjust the current index when necessary. | Map destruction closes its current container and destroys nonpersistent residents. Registry indexes can change.                                      |
| Load a map               | Register it, attach matching PCs with init false, place matching persistent NPCs, then InitActors.                                                                                                                                 | Existing objects retain IDs. A replacement created from NPCLEVEL is a different object even if position, conversation counters and area were copied. |

In PlacePersistents, bound replacement checks to the original NPC population. When a replacement succeeds, revisit the shifted slot and reduce the last eligible index. Newly appended substitutes must not repeatedly replace themselves. CheckForReplacementActor skips cutscenes, empty tables, previously recruited or dead actors, average level one and actors already at least the average level. For a matching script-name prefix it selects the party-average column capped at table width, accounting for the row label. This describes the placement path with a populated party.

### Starting rosters

Use the [GAM reader](../persistence/save-files.md). GemRB `plugins/GAMImporter/GAMImporter.cpp:29–60,96–106,173–196,336–349,459–498,856–872` reads separate PC and NPC tables. For the surveyed layouts the offset/count dword pairs start at 0x20 and 0x30 respectively. Each row is 0x160 bytes. Check the table bounds before iterating.

- At row +2 read the unsigned party-order word. At +4 and +8 read CRE offset and size. At +0x0C read the resource reference. At +0x18 read the area. With a nonzero offset, slice the embedded CRE and pass party order plus one for a PC or zero for an NPC. With zero offset, load the named CRE and pass the raw order to the creature reader. The outer loop then invokes JoinParty or AddNPC according to table membership.
- PutActor writes the low word of InParty minus one. For a stored NPC with InParty = 0 this gives 0xFFFF. IESDP `file_formats/ie_formats/gam_v2.0.htm:326–355` describes this sentinel. NearInfinity `src/org/infinity/resource/gam/PartyNPC.java:56–61,717–725` distinguishes party position, area and referenced CRE. WeiDU `src/tpaction.ml:650–674` treats the indexed and saved BALDUR.GAM files separately. These tools do not establish the running engine’s ID allocation order.

Read indexed BALDUR.GAM from [KEY and BIFF](../resources/resource-archives.md) before overrides. Each of the 80 NPC records below had zero CRE offset, nonempty CRE and area references and party order **zero**. Deriving party membership solely from a non-0xFFFF order would promote every one of them.

| Installation | Signature | PCs | NPCs |
| ------------ | --------- | --: | ---: |
| BG2 demo     | GAMEV2.0  |   0 |   22 |
| BG:EE        | GAMEV1.1  |   0 |   36 |
| BG2:EE       | GAMEV2.0  |   0 |   22 |
| IWD:EE       | GAMEV2.0  |   0 |    0 |

### Identity checks

This reduced model uses arrays in engine iteration order. Detaching B represents just the membership change. The path, selection and map writes required for a real transfer are above.

```js
let counter = 10000;
function allocate() {
  counter = (counter + 1) >>> 0;
  if (!counter) throw Error("global ID exhausted");
  return { id: counter };
}
const [game, area, a, b, door] = Array.from({ length: 5 }, allocate);
const local = [a, b],
  npc = [b];
const find = (list, id) => list.find((x) => x.id === id) ?? null;
const lookup = (id) => find(local, id) ?? find(npc, id);
if (door.id % 16 !== 5 || lookup(b.id) !== b) throw Error("order");
local.pop();
if (find(local, b.id) !== null || lookup(b.id) !== b) throw Error("scope");
npc.pop();
if (lookup(b.id) !== null || allocate().id === b.id) throw Error("reuse");
```

For direct engine checks see [constructor and script state](../../../../packages/engine/test/scriptable.test.js) and [area lookup tests](../../../../packages/engine/test/batch298-map-globalid.test.js).

### Two-area replay

The following direct engine checks used the installed campaign data in separate processes. They exercise explicit detachment and insertion, bypassing travel eligibility, landing selection and script processing. Use [the audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-script-events-2026-12-13.md#installation-replay) for boot diagnostics.

1. Boot with a fixed millisecond clock, load the campaign template, then compose and prefetch the two area views including their search maps. Get the first map as current and the second without changing the current area. Keep both resident.
2. Select the first source actor in the NPC store for a roster case, or the first outside it for the local case. Record the ID. Clear the actor’s pending list and append a single Trigger message with param1 = 42. Do not execute a script pass between these operations.
3. RemoveActor from the source. Its local ID lookup must fail. Check Game.GetActorByGlobalID while the actor is detached. AddActor to the destination with init true. The destination must resolve the original instance under the same ID. Trigger(42) must match and OnCreation must fail.
4. Discard the in-memory session. No save is needed. The last column gives observed list lengths after the operation, useful for identifying differing data sets.

| Installation | Source → destination | Actor  | Game lookup while detached | Final source / destination |
| ------------ | -------------------- | ------ | -------------------------- | -------------------------- |
| BG2 demo     | AR0602 → AR0603      | Roster | Same instance              | 30 / 41                    |
| BG:EE        | AR2301 → AR2600      | Roster | Same instance              | 18 / 43                    |
| BG2:EE       | AR0602 → AR0603      | Roster | Same instance              | 34 / 41                    |
| IWD:EE       | AR1001 → AR1016      | Local  | Null                       | 1 / 1                      |

A caller must retain the local actor through the gap even though no ID search can find it. Allocating another actor for the destination would also enqueue OnCreation again.
