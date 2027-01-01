# Area placement law — where the party appears on area entry

[Executable tests](../../test/world/area-placement.test.js) · [New-game placement law](../../test/world/area-placement.start.test.js) · [The install and AR0601 census](../../test/world/area-placement.census.test.js) · [Player movement](exploration.md) · [Area spawn points](area-spawns.md) · [Specification](../index.md)

Ported as `packages/engine/src/core/GameScript/GSUtils.js` and
`packages/engine/src/core/GameScript/TravelLinks.js`, exercised by `apps/game`
for authored region and scripted travel. Oracle: `Map::MoveToNewArea`
(`core/Map.cpp:258–355`), whose InfoPoint caller passes `direction = 0` and the
destination entrance name from the source region (`Map.cpp:357–388`). Scripted
transfers share `MoveBetweenAreasCore` (`core/GameScript/GSUtils.cpp:1408–1447`).

## The law, in order

On loading an area, immediately after adding it to the game and before placing
party members, remove expired corpses in reverse actor order (`Game.cpp:882–883`,
`Map.cpp:2006–2025`). The entry pass requires a nonzero removal time. It shares
the purge check for persistent actors, petrified statues, the keep-corpse flag
and removal times still in the future.

1. **Named entrance wins.** `GetEntrance(entranceName)` — an ARE
   `ENTRANCE` record (parsed 104 B/record in `AREFormat.js`; GemRB
   `AREImporter.cpp:1558`). Hit → `pos = ent->Pos`, `face = ent->Face`,
   then the compass x-offset (below). `Map.cpp:285–330`.
2. **Unknown name ≠ abort.** GemRB logs
   `ERROR "Invalid entrance '{}' for area {}"` (`Map.cpp:288`) and falls
   through to the direction branch.
3. **No (usable) entrance → direction flags** (`ADIRF_*`, `Map.h:105–109`:
   NORTH `0x01`, EAST `0x02`, SOUTH `0x04`, WEST `0x08`, CENTER `0x10` —
   CENTER is a GemRB extension, "not in the original engine", `Map.h:109`).
   Checked north→east→south→west→center (`Map.cpp:299–313`; GemRB notes
   the original order differs "but it doesn't seem to matter"). In map-pixel
   terms (GemRB writes `XCellCount * 64` etc. = full width/height):
   | flag                                                           | pos         |
   | -------------------------------------------------------------- | ----------- |
   | NORTH                                                          | (W/2, 64)   |
   | EAST                                                           | (W, H/2)    |
   | SOUTH                                                          | (W/2, H−64) |
   | WEST                                                           | (0, H/2)    |
   | CENTER                                                         | (W/2, H/2)  |
   | All five yield `face = -1` = "keep the actor's current facing" |
   | (passed to `LeaveArea` as -1, `Map.cpp:295`).                  |
4. **Nothing matched** → GemRB comment and fallback (`Map.cpp:315–319`): "crashes in original
   engine" + WARNING `"WARNING!!! EntryPoint '{}' does not exist and
direction {} is invalid"`; GemRB places at `(XCells*64, YCells*64)` —
   _past_ the bottom-right corner. We mirror the WARNING and the corner.

## Entrance x-offset (`Map.cpp:322–330`)

Measured upstream in Candlekeep: actors land offset from the raw entrance
point. `W < face < E` (compass facing north) gives `x −= 2*16`, while
`face < W || face > E` gives `x += 2*16`. Due west and due east use the
entrance x directly. The y is unchanged.

## Entrances vs. spawn points vs. the ARE actor record

- ARE `ENTRANCE` records place the party on named travel arrivals. New
  games use the campaign start tables below, and saves carry actor positions.
- ARE `SPAC` spawn points are **monster spawners**: name, position,
  creature resrefs, frequency (`AREImporter.cpp:987–1030`); `Map` keeps them
  as `map.spawns` (`core/Map.js:459`, fed from the ARE entities), never used
  for the party.
- ARE **actor** records carry their own `pos` — creatures placed in the
  area stand exactly there (`AREImporter.cpp:1115` `act->SetPos(pos)`).
  Their `animationID` field (offset in the 192 B actor record) is read and
  **thrown away**: `AREImporter.cpp:1062`
  `str->Seek(4, GEM_CURRENT_POS); //actor animation, unused` — the CRE's
  own `AnimationID` drives visuals (see
  [`avatar-selection.md`](../presentation/avatar-selection.md)).

## New-game placement

`Game::JoinParty` calls `InitActorPos` for `JP_INITPOS` (`Game.cpp:436–444`).
`InitActorPos` uses the play mode to select a row in `START.2DA`.
Its `AREA` cell names a row in `STARTARE.2DA`. `XPOS`, `YPOS` and `ROT`
name rows in `STARTPOS.2DA`, indexed by the party slot minus one. The
engine sets the absolute position and clamps rotation to the orientation
enum (`Game.cpp:396–434`).

`Game.initActorPos` implements that law in the port (`core/Game.js`), and the
host's fresh boot reaches it through `buildHostParty` (`packages/scenarios/src/dev-entry.js`)
→ `Game.joinParty` with `JP_INITPOS` (`Game.cpp:436–444`). Measured against all four shipped installs: **none of them carries `START:2DA`**
(`chitin.key` of the BG2 demo, BG:EE, BG2:EE and IWD:EE), while each carries `STARTARE` and
`STARTPOS`. In the tables that do ship, `STARTARE`'s `START_AREA` row is **AR0602**,
`STARTPOS`'s `START_XPOS`/`START_YPOS` column 1 is **(3741, 2801)**, and `STARTARE`'s own
`START_XPOS`/`START_YPOS` cells (3666, 2878) are values `InitActorPos` never reads. Because
`START` is absent, `gamedata->LoadTable("start")` fails on shipped data: upstream that is the
`error()` at `Game.cpp:402–404`, and the port logs `Game is missing character start data.` and
leaves the actor untouched. The row-selection half of this law — the `NORMAL`/`TUTORIAL`/
`EXPANSION` rows, the `ROT` cell and its `GetRowIndex("*")` → −1 → 0 facing — therefore runs
only on a hand-built table, which is what the chapter test drives.
`PlayMode` picks the row — 0 `NORMAL`, 1 `TUTORIAL`, 2 `EXPANSION` — and any other value (the −1
a pregenerate can leave behind) is unsigned, so it falls back to `NORMAL` (`Game.cpp:405–412`). Saved-party restoration uses
the recorded GAM placements through the [campaign save flow](../persistence/save-files.md#9-named-saves-in-the-active-engine).

**The Black Pits (port extension).** Upstream leaves the start menu's Black Pits button without an
action (`Start.py:60`). The port sets `BlackPits` and reads the campaign's own tables: `STARTBP`
gives the area (`OH8000`), the point and the starting experience, and `TBPPARTY` gives the five
companions who join in slots 2–6. The movie is `BLACKPIT`. The area's own scripts play the opening.
`?hero=random&campaign=blackpits` starts it without the menus. The campaign's own rules are on
[its page](black-pits.md). Siege of Dragonspear is started from [`CAMPAIGN.2DA`](campaigns.md).

Explicit `?area=` and Debug › World area previews are a web convenience. They use the
first ARE entrance or `ADIRF.CENTER` when there is no entrance. A fresh
boot with incomplete campaign tables uses that preview fallback. Named
travel continues through `Map.resolveEntrance` (`core/Map.js:1151`, called by
`moveToNewArea` at `:1204`) and keeps the offset.

## Live area transfer and return trips

`Map::UseExit` checks `InfoPoint::CheckTravel`, then passes its decision
and the authored destination to `MoveToNewArea` (`Map.cpp:357–388`). The
latter loads the destination before issuing `LeaveArea` as a movement
command. The selection/party branches choose eligible local PCs and NPCs
or the triggering actor (`Map.cpp:335–354`). The current browser
exercises the single-player crossing. The full selection, whole-party,
familiar and worldmap policies are separate ports.

The direct engine mounts decoded ARE records with
`TileMap.addInfoPoint` and runs their entry checks in the area script pass.
Raw ARE types 0, 1 and 2 map to proximity, trigger and travel scriptables.
An authored polygon uses GemRB's raster hit test. A travel region can also
accept its polygon's bounding box, launch point or talk point. Where the
campaign enables the use-point flag, both travel and proximity regions
can use the authored use point. The limit is strictly below the operating
distance using personal distance (`TileMap.cpp:246–273`,
`AREImporter.cpp:606–690`, `InfoPoint.cpp:20–40,151–188`).

**Two corrections of the way out (port deviations, rule 25; [pins](../../../engine/test/info-point.test.js)):**

- **Beside it is near enough** (EXITNEAR-1). In many doorways the ground is blocked. The walk then ends at the next free place, outside
  the region and too far from its points, and upstream lets nobody through; its own comment has the thought (`InfoPoint.cpp:174–175`). In
  BG1:EE 316 of 1,039 exits have such a spot, and 17 nothing else. The port also takes an actor that was sent through, has
  come to rest, and stands within the operating distance of the bounding box.
- **A way out waits only for members who are in its area** (ELSEWHERE-1). Upstream counts every selected member
  (`Game.cpp:1307–1311`), so with one in a house and all selected nobody could leave. The same holds for a click on the ground
  or on the exit: it is meant for the members in the area that is shown
  ([pins](../../../engine/test/gamecontrol-movement.test.js)). Where the whole party has to gather, nothing changes.

**TileMap registry construction (verified 2026-11-26):** the raw `AddDoor`
overload constructs a `Door` with overlay 0 and the supplied `DoorTrigger`, then
copies flags, closed index, tile indices, ID and script name before appending it
(`TileMap.cpp:54–65`). Raw `AddInfoPoint` maps type 0/1/2 to proximity/trigger/
travel, defaults unknown types to proximity, adopts a non-null outline and its
BBox, then appends it (`TileMap.cpp:246–273`). The four count accessors return
the current vector sizes (`TileMap.h:41,58,67,73`). The decoded-ARE overload is a
separate importer seam and mounts the richer ARE fields. These contracts are
pinned in `batch288-tilemap-finish.test.js`; upstream's unguarded `overlays[0]`
is represented as null until a base overlay exists.

The direct travel check skips dead party members and, in the selected branch,
unselected members. Living movers must be controllable and mobile, and
actors with an area must be on the source map within 400 pixels. Whole-party
travel also checks familiars; PST team movement bypasses gathering.
`UseExit` rate-limits gather feedback and clears the reset bit when every PC
stops. A destinationless region with slot zero emits `entered` and immediately
runs that slot and its actions. Destination exits call the direct
`AreaMap.moveToNewArea` (`Game.cpp:1277–1283`, `:1286–1332`, `InfoPoint.cpp:62–87`,
`Map.cpp:357–397`).

The direct transfer loads the destination without changing the current map.
For whole-party travel it records the nearest world-map entry and requests
an autosave before issuing commands when the destination allows saving.
It then visits local PCs in reverse roster order, followed by local NPCs
with EA strictly below the good cutoff. Selected travel uses the selected
local actors from both rosters. Single-actor travel uses the triggering
actor. Each actor clears the exit latch and its current orders, queues
the generated `LeaveArea` action, and processes it immediately
(`Map.cpp:258–354`, `Actor.cpp:11619–11625`).

The whole-party world-map handoff uses the exact lookup in
`FindNearestEntry`. It counts down the numeric suffix, stopping at the first
stored entry or after probing a multiple of 1,000
(`WorldMap.cpp:228–244`). Both indexed lookups search AreaName before
AreaResRef, in reverse storage order within each pass. Route calculation and
encounter resolution may then use the `FLEXIBLE_WMAP` pass to resolve an IWD2
subarea. That pass uses the first entry in reverse storage order whose
numeric ID is lower by fewer than 100. `GetDistance` stays exact
(`WorldMap.cpp:171–221,248–316,361–396,480–487`).

The world-map control selects the WMP containing the game's active area and
uses the recorded `WorldMapArea` (or its alias) as the route origin
(`Interface.cpp:1294–1297`, `WorldMapControl.cpp:32–51`).
Route relaxation compares unsigned costs but stores signed distances.
Encounter travel subtracts half the final link's cost and returns that result
as a signed distance too
(`WorldMap.cpp:296–310`, `GUIScript.cpp:2898–2926`).
Encounter selection follows the predecessor chain and rolls from the source
toward the destination. The port logs invalid or cyclic chains and reports
no route. A path through n world-map entries can have at most n − 1 hops
(`WorldMap.cpp:361–396`).

When a scripted approach targets an actor in another area, `MoveNearerTo`
uses the first travel region whose destination matches that area's ResRef and
arms it with `Actor::UseExit` (`GSUtils.cpp:1647–1657`, `TileMap.cpp:329–338`).
Clearing the latch records the source area and the armed region's script
name (`Actor.cpp:10914–10933`). PST's `UsedExit` trigger ignores pending travel
and looks for that recorded pair in its 2DA. The area compares as an
eight-character ResRef and the region name as a 32-character ieVariable.
Both ignore case (`Triggers.cpp:4286–4320`, `ie_types.h:103–104`).

`LeaveArea`, `LeaveAreaLUA`, and `ForceLeaveAreaLUA` share the transfer
behavior. The second string sets loading art when present. The entry
variant first treats that string as loading art and then reads
`entries.2da` at the destination row and entry column. Its parsed
coordinates replace the action's point before transfer. The panic
variants only set loading art. `MoveBetweenAreas` and its effect alias
request the optional travel visual and share the same move or defer gate.
Nonpersistent actors use the registered `MoveToArea` effect. IWD2
original-save mode skips effect creation and reports deferred success for
nonparty actors crossing to a different area.
A successful `LeaveArea` for the first PC also transfers familiars with
an area (`Actions.cpp:2674–2687,3197–3278`, `GSUtils.cpp:1391–1449,2037–2047`,
`Game.cpp:2681–2688`).

`MoveGlobal` resolves its target actor and takes the same effect or direct
branch. Its movement effect uses facing 0, and its direct move preserves
the existing facing (`Actions.cpp:732–743`). `MoveBetweenAreasEffect`
calls the point overload of `CreateVisualEffectCore` before moving the
actor, so the VEF or VVC belongs to the source map
(`Actions.cpp:2674–2687`, `GSUtils.cpp:969–988`). The browser prepares every
uncached destination required by a direct or batch transfer, and holds the
current action before it writes loading art or adds the departure visual.

`MoveBetweenAreasCore` loads the destination without changing the current
map, removes and reattaches the existing actor, then calls `SetPosition`
and selects READY and the supplied facing (`GSUtils.cpp:1408–1449`).
`Map::RemoveActor` invalidates the area-local path and searchmap stamp and
keeps actions that may be valid after the move (`Map.cpp:2581–2593`).
`Map::AddActor` reattaches the actor without creating a new ID
(`Map.cpp:1724–1734`). The area's backlink and initial equipment setup are
separate concerns (`Actor.cpp:5118–5174`), and `SetPosition` clears the path
and can adjust the landing point (`Actor.cpp:5177–5195`).
With decoded SR terrain, the direct engine uses
[GemRB's perimeter scan](movement-and-pathfinding.md#direct-search-map-queries-and-landing-placement)
for position adjustment and stamps the actor's footprint after arrival.
It keeps the authored pixel if position adjustment leaves
the search-map cell unchanged, and uses the new cell's center otherwise.
The transfer updates the actor registries and search-map coordinates, marks
previously unvisited world-map entries visible and visited for party
crossings, and requests host centering. A failed load leaves the actor and
its path in the source area.

## Deferred NPC transfers

`CreateMovementEffect` resolves `MoveToArea` through the opcode registry
and applies an instant-permanent self effect. An unbound opcode falls
back to the direct action. Projectile immunity can block the generated
effect while the action still takes the effect path
(`GSUtils.cpp:1389–1406`, `Interface.cpp:3677–3717`,
`EffectQueue.cpp:777–820,2280–2310`).

On the first application, opcode 186 sets `Parameter6` to 1. If the
destination differs from the current game area, it moves the actor into
the global NPC roster, removes the actor from its source map, and records
the destination resref. The effect stays live. Map loading attaches
roster actors whose saved area matches. When that area is current and
refreshes its effects, the opcode removes the NPC from the global roster,
restores area-local persistence, and places it at the effect point or
the source point if the effect point is zero or invalid. It then expires.
`EFFECT_REINIT_ON_LOAD` repeats first-apply dispatch, so the stored
`Parameter6` prevents repeated departure
(`FXOpcodes.cpp:617,5519–5563`, `EffectQueue.cpp:432–444`,
`Game.cpp:831–847,886–893,959–982`, `Actor.cpp:5793–5814`).

**Port deviation (rule 25, UE-WR-2): a resident destination attaches its
pending roster actors.** Upstream's `GetMap(area, true)` places no actors on
a `LoadMap` cache hit (`Game.cpp:688–702,854–856`). An NPC that opcode 186
sent to an area that is loaded but not current is on no map
(`FXOpcodes.cpp:5531–5541`), and only a map's own effect pass could finish
the move (`:5545–5558`). No other upstream path reattaches it, so it stays
lost until the area is evicted and loaded again (`Game.cpp:835–845`). The
port's `Game.getMap(…, true)` runs `placePersistents` on the cache hit as
well, which attaches only roster actors that are on no map. Pinned by
`movement-effect.test.js` "a resident destination attaches pending actors".
NPC level replacement stays a fresh-load step (`loading` is false here), and
persistent quick-slot initialization remains outside this slice.

The host reads the destination ahead (`createPlaces`, `packages/host/src/places.js`)
and follows only once the engine's current area changes (`follow` in
`packages/host/src/game.js`, reached from the check in every frame). During asynchronous
loading the source remains current and the session clock holds. The party
moves through the engine's travel path: `Map.moveToNewArea` (`core/Map.js:1186`)
resolves the entrance and issues `LeaveArea(...)`, and `Map.addActor` (`:1272`)
places the actor on the destination map. The host keeps the `Game`, clock, RNG,
dialog and combat hooks, inventory, queued engine actions and global state. The
area-local dialog, hovered target, chest and pending context order close
on the switch. On spawn or arrival the browser centers the viewport
on the protagonist at room scale. This is a host presentation choice.
Maps without a simulated protagonist use a full-area overview.

The Jail Portal and Irenicus Room Teleport use the original `TELE0603`
script. The keyed response sends slot-specific `LeaveAreaLUA` actions
to each party member with their own coordinates and facing.
`LeaveAreaLUAPanic` only sets the optional loading art
(`Actions.cpp:3219–3237/3266–3274`). The ordinary action adjusts the
landing point, sets READY, and preserves the actor's identity
(`GSUtils.cpp:1408–1449`, `Actor.cpp:5177–5195`).
The web host batches same-destination orders at the tick boundary and
loads the destination before moving the party. It follows the
protagonist when their area changes. A companion-only move keeps the
current view and stores the destination in the session cache. Named-entry
variants, familiar transfers and world-map visit flags are ported and pinned;
loading-parchment rendering remains a separate presentation concern. Live
BG2:EE probes revalidated the AR0602 ↔ AR0601 route, including deferred
area-local NPC resume and batch transfers through forced uncached destinations.

Upstream `Game::GetMap(area, change)` separates loading from setting the
current area (`Game.cpp:688–718`). `DelMap` can archive a non-current area
when it is safe to free (`Game.cpp:750–786`). The browser keeps one active
view. `DelMap` purges inactive areas that pass `CanFree`, writes them to
CachePath through `SwapoutArea`, and releases their map objects
(`Game.cpp:783–826`, `Interface.cpp:3737–3768`). Returning reconstructs the
area from the saved ARE and reattaches party and persistent NPCs from the GAM
roster. The [campaign save flow](../persistence/save-files.md#9-named-saves-in-the-active-engine) also packs
the cached areas into the slot's SAV. A failed load leaves the source playable. Switching previews
or installs invalidates an outstanding travel request. A region
latched by a failed load or an arrival must be exited before it can trigger
again, which prevents a retry or return loop in the browser.

GemRB's party-region branch checks that living party members who can move are
in the area and within 400 pixels of the actor at the exit
(`InfoPoint.cpp:62–87`, `Game.cpp:1286–1321`, `Scriptable.h:30`).
An out-of-range party gets the gather message and the exit stays in
the area (`Map.cpp:357–389`). The whole-party transfer queues
`LeaveArea` for each party member in the source map using the same
named entrance (`Map.cpp:332–354`). The browser preserves the ARE
party and deactivation flags, can start a whole-party crossing when
any member enters the polygon, and retries automatically as the
remaining members gather. It stages the destination before moving
the same party instances. The first arrival uses the exact existing
entrance placement and later arrivals snap away from occupied cells.
The host's single-area session retains protagonist-only crossing
for unflagged exits. Selected-only travel, familiars and allied NPCs
outside the party are pending.

### Arrival on an impassable cell

GemRB passes the arrival point through `Actor::SetPosition` with adjustment
enabled (`GSUtils.cpp:1439`, `Actor.cpp:5177–5195`), so an impassable authored
point moves to a nearby free cell. The engine does the same:
`moveBetweenAreasCore` (`core/GameScript/GSUtils.js`) calls
`Actor.setPosition` (`core/Scriptable/Actor.js`). The case is real data: on
the demo disc AR0601 (2560×1920 map px) has its exact center cell
`(1280, 960)` **impassable**, while its single entrance (`Exit0602`, 2236,1693) and that
point's ±32 x-offsets are free — BG2:EE ships the same area with the same census. Fresh campaign boot uses the absolute authored point, as in
`Game.cpp:422–426`. (The retired sim stood in its own `snapToWalkable` spiral
for this adjustment.)

## Law vectors

`packages/engine-docs/test/world/area-placement.test.js` pins `Game.everyoneNearPoint`
(`Game.cpp:1286–1332`), the gather half of `InfoPoint::CheckTravel`
(`InfoPoint.cpp:62–87`) that no engine test exercises un-stubbed: a dead member
is skipped wherever it stands, the distance comparison is strict (`> 400`
fails, 400 passes), `CanMove` rejects an EA above `EA_GOODCUTOFF` or a
`STATE_CANTMOVE` mover (the mask at `ie_stats.h:137`, not just `STATE_HELPLESS`) (and is not consulted otherwise), `OnlySelect` ignores
unselected PCs, and the familiar limb only runs with `ENP.Familiars`.

`packages/engine/test/area-transfer.test.js` pins scripted transfers
(`MoveBetweenAreasCore`, failed loads, deferred travel, `MoveGlobal` /
`MoveGlobalsTo` placement); `r1854-gsutils-travel-dialog.test.js` pins the
pending-travel checks and `FindOffScreenPoint`; `move-familiars.test.js` and
`escape-position.test.js` cover familiars and escape points. Entrance
resolution (`Map.resolveEntrance`, `Map.cpp:284–330`: the ±32 facing offset and
the ADIRF compass fallbacks in flag order) is pinned in `area-transfer.test.js`
too; `map-verify.test.js` pins `getEntrance` name and index lookup.
