# Area placement law — where the party appears on area entry

Ported as `packages/sim/src/entrance.js` (`resolveEntrancePlacement`),
exercised by `apps/web/main.js` `startSim` on every area switch.
Oracle: `Map::MoveToNewArea` (`core/Map.cpp:258–338`), its only in-engine
caller being door/travel-region transitions (`Map.cpp:388`), which pass
`direction = 0` and the destination entrance name from the source region.

## The law, in order

1. **Named entrance wins.** `GetEntrance(entranceName)` — an ARE
   `ENTRANCE` record (parsed 104 B/record in `are.js`; GemRB
   `AREImporter.cpp:1567`). Hit → `pos = ent->Pos`, `face = ent->Face`,
   then the compass x-offset (below). `Map.cpp:285–321`.
2. **Unknown name ≠ abort.** GemRB logs
   `ERROR "Invalid entrance '{}' for area {}"` (`Map.cpp:288`) and falls
   through to the direction branch.
3. **No (usable) entrance → direction flags** (`ADIRF_*`, `Map.h:105–109`:
   NORTH `0x01`, EAST `0x02`, SOUTH `0x04`, WEST `0x08`, CENTER `0x10` —
   CENTER is a GemRB extension, "not in the original engine", `Map.h:109`).
   Checked north→east→south→west→center (`Map.cpp:296–313`; GemRB notes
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
   | (passed to `LeaveArea` as -1, `Map.cpp:296`).                  |
4. **Nothing matched** → GemRB comment `Map.cpp:314`: "crashes in original
   engine" + WARNING `"WARNING!!! EntryPoint '{}' does not exist and
   direction {} is invalid"`; GemRB places at `(XCells*64, YCells*64)` —
   _past_ the bottom-right corner. We mirror the WARNING and the corner.

## Entrance x-offset (`Map.cpp:323–326`)

Measured upstream in Candlekeep: actors land offset from the raw entrance
point. `W < face < E` (compass facing north) → `x −= 2*16`; else `x += 2*16`.
The y is never shifted.

## Entrances vs. spawn points vs. the ARE actor record

- ARE `ENTRANCE` records place the party on named travel arrivals. New
  games use the campaign start tables below, and saves carry actor positions.
- ARE `SPAC` spawn points are **monster spawners**: name, position,
  creature resrefs, frequency (`AREImporter.cpp:996–1020`); `bootArea`
  mounts them as `map.spawnPoints`, never used for the party.
- ARE **actor** records carry their own `pos` — creatures placed in the
  area stand exactly there (`AREImporter.cpp:1121` `act->SetPos(pos)`).
  Their `animationID` field (offset in the 192 B actor record) is read and
  **thrown away**: `AREImporter.cpp:1067`
  `str->Seek(4, GEM_CURRENT_POS); //actor animation, unused` — the CRE's
  own `AnimationID` drives visuals (see
  [`avatar-animation.md`](avatar-animation.md)).

## New-game placement

`Game::JoinParty` calls `InitActorPos` for `JP_INITPOS` (`Game.cpp:433–441`).
`InitActorPos` uses the play mode to select a row in `START.2DA`.
Its `AREA` cell names a row in `STARTARE.2DA`. `XPOS`, `YPOS` and `ROT`
name rows in `STARTPOS.2DA`, indexed by the party slot minus one. The
engine sets the absolute position and clamps rotation to the orientation
enum (`Game.cpp:393–431`).

`resolveCampaignStart` implements the `NORMAL` row for fresh web boot.
The demo's data selects AR0602, with party slot 1 at **(3741, 2801)** and
missing rotation resolving to 0. The `STARTARE` X/Y rows have other
coordinates. `InitActorPos` reads the actor coordinates from `STARTPOS`.
Tutorial/expansion selection and saved-party restoration are deferred.

Explicit `?area=` and `#areas` previews are a web convenience. They use the
first ARE entrance or `ADIRF.CENTER` when there is no entrance. A fresh
boot with incomplete campaign tables uses that preview fallback. Named
travel continues through `resolveEntrancePlacement` and keeps the offset.

### Deviation — snap to the nearest passable searchmap cell

`Map::MoveToNewArea` just `SetPos` (`Map.cpp:312`): shipped areas author
every entrance and WMP point on walkable ground. Our emulated CENTER spawn
does not have that guarantee — measured on the demo disc, AR0601 (2560×1920
map px) has its exact center cell `(1280, 960)` **impassable**, while both
entrances and their ±32 offset points are free. An impassable spawn freezes
the PC because `packages/sim/src/pathfinder.js` `cellBlocked` refuses every
path from it (the old random `spawnPixel` masked this by luck). The host
therefore runs `snapToWalkable` (sim/entrance.js) after placement: a
Chebyshev spiral in cell steps to the nearest cell free per
`SearchMap.isBlocked` (Map::IsBlocked), logging a WARNING naming both
points. This applies to preview and travel placement. Fresh campaign boot
uses the absolute authored point, as in `Game.cpp:419–423`.

## Law vectors

`packages/sim/test/entrance.test.js`: normal campaign rows, party slot,
rotation default/clamp and incomplete data. Named entrance ±32 offsets, padding
trim, unknown-name ERROR + fall-through, each ADIRF position (north-first
precedence), no-name/no-direction WARNING + corner; snap passable-passthrough,
spiral-and-log, exhausted-map keeps the point. `e2e/viewer.spec.js` pins the
default AR0602 placement and exercises a named region transition separately.
