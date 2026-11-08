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

- ARE `ENTRANCE` records are the **only** party-placement mechanism.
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

## Host deviation (documented in code, `main.js` startSim)

Initial load and the `#areas` dropdown have no source-side transition (the
worldmap/WMP is not ported), so there is neither a name nor direction to
carry. The host emulates `ADIRF.CENTER` — a GemRB extension — instead of
GemRB's step 4, and never the old random-center `spawnPixel` heuristic that
caused the user-reported "PC lands in the middle of the map" bug. Door and
travel-region transitions already pass the region's entrance name, so the
full law runs on them; the entrance miss case deliberately keeps GemRB's
far-corner result + ERROR so data bugs stay loud.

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
points. It is applied after the law, so it never alters a correct entrance
landing (verified against the real AR0601/AR0602 entrance data).

## Law vectors

`packages/sim/test/entrance.test.js`: named entrance ±32 offsets, padding
trim, unknown-name ERROR + fall-through, each ADIRF position (north-first
precedence), no-name/no-direction WARNING + corner; snap passable-passthrough,
spiral-and-log, exhausted-map keeps the point.
