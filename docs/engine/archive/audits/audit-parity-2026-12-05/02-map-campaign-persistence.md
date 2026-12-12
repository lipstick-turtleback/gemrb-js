# S2 — Game/Map state, campaign loop, persistence, area/world data formats

Wave 13 (2026-12-05), scope **S2**. Oracle: `_blobs_/gemrb-master/gemrb/` (pinned
`cf82209b9b668ffb3ff888dc64080214044cc304`, read-only). Method: `grb-tmp/audit/BRIEF.md`
(§1 inventory, §2 cite check, §3 risk-priority deep read, §4 sentence rules).
Finding ids: `S2-nn`. Port paths are relative to `packages/engine/src` unless stated.

Specs used (cross-checked, not re-derived): `docs/engine/mechanics/presentation/map-rendering.md`,
`map-load-referee.md`, `area-boot-sequence.md`, `area-placement.md`, `area-spawns.md`,
`doors.md`, `containers.md`, `fog-exploration.md`, `game-area-lookup.md`, `savegame.md`,
`movement-pathfinding.md`, `are-entities.md`, `feature-audit.md` (no `travel*.md` exists in
`docs/engine/mechanics/` — the travel law lives in `WorldMap.js`/`Game.js` and in
`area-boot-sequence.md`).

Depth legend: **Deep** = line-by-line against the oracle function bodies;
**Line** = function-level reading of both sides plus branch diff on the hot paths;
**Mech** = method census + cite check only (declared as such).

---

## 1. Inventory — JS file ↔ oracle counterpart

| JS                                                    | lines      | Oracle counterpart                                                                                                                                                         | lines | Note                                                                                                                                            |
| ----------------------------------------------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/Game.js`                                        | 2162       | `core/Game.cpp` + `Game.h`                                                                                                                                                 | 2621  | 1:1                                                                                                                                             |
| `core/Map.js`                                         | 3337       | `core/Map.cpp` + `Map.h`                                                                                                                                                   | 3517  | 1:1                                                                                                                                             |
| `core/WorldMap.js`                                    | 625        | `core/WorldMap.cpp` + `.h`                                                                                                                                                 | 564   | 1:1                                                                                                                                             |
| `core/SaveGameIterator.js`                            | 678        | `core/SaveGameIterator.cpp`                                                                                                                                                | 714   | 1:1                                                                                                                                             |
| `core/SaveGame.js`                                    | 115        | `SaveGameIterator.cpp:113–172` (`SaveGame` class) + `SaveGame.h`                                                                                                           | —     | **folded**: GemRB keeps `SaveGame` inside SaveGameIterator.cpp; the port gives it its own file. Legitimate (single canonical home), named once. |
| `core/SaveGameAREExtractor.js`                        | 158        | `core/SaveGameAREExtractor.cpp`                                                                                                                                            | 160   | 1:1                                                                                                                                             |
| `core/TileMap.js`                                     | 349        | `core/TileMap.cpp`                                                                                                                                                         | 362   | 1:1                                                                                                                                             |
| `core/TileProps.js`                                   | 310        | `core/TileProps.cpp` + `.h`                                                                                                                                                | 245   | 1:1                                                                                                                                             |
| `core/Searchmap.js`                                   | 157        | **no upstream file** — `TileProps.h:25–40` (`PathMapFlags`), `TileProps.h:65–68` (channel defaults), `AREImporter.cpp:59–115,192–268` (`PathFinderCosts`, `MakeTileProps`) | —     | **invented module name**, functionality is upstream's; header documents the fold. See S2-12 for the one real gap it carries.                    |
| `core/TraversabilityCache.js`                         | 312        | `core/TraversabilityCache.cpp` + `.h`                                                                                                                                      | 333   | 1:1                                                                                                                                             |
| `core/PathFinder.js`                                  | 905        | `core/PathFinder.cpp` + `PathFinder.h` (header-only A*)                                                                                                                    | 1034  | 1:1                                                                                                                                             |
| `core/PathFinderScheduler.js`                         | 399        | `core/PathFinderScheduler.cpp`                                                                                                                                             | 1066  | threads folded (worker loop replaced by the synchronous path); documented in-file                                                               |
| `core/Region.js`                                      | 442        | `core/Region.cpp` + `.h`                                                                                                                                                   | 268   | 1:1                                                                                                                                             |
| `core/Polygon.js`                                     | 170        | `core/Polygon.cpp`                                                                                                                                                         | 369   | 1:1 (raster detail below upstream's)                                                                                                            |
| `core/Geometry.js`                                    | 248        | `core/Geometry.cpp`                                                                                                                                                        | 252   | 1:1                                                                                                                                             |
| `core/IniSpawn.js`                                    | 781        | `core/IniSpawn.cpp`                                                                                                                                                        | 851   | 1:1                                                                                                                                             |
| `plugins/AREImporter/AREImporter.js` + `AREFormat.js` | 872 + 1288 | `plugins/AREImporter/AREImporter.cpp`                                                                                                                                      | 2620  | 1:1 (byte layout split into `AREFormat.js`)                                                                                                     |
| `plugins/GAMImporter/GAMImporter.js`                  | 1259       | `plugins/GAMImporter/GAMImporter.cpp`                                                                                                                                      | 1261  | 1:1                                                                                                                                             |
| `plugins/SAVImporter/SAVImporter.js`                  | 245        | `plugins/SAVImporter/SAVImporter.cpp`                                                                                                                                      | 128   | 1:1 + stricter validation (each deviation marked in-code)                                                                                       |
| `plugins/WMPImporter/WMPImporter.js`                  | 274        | `plugins/WMPImporter/WMPImporter.cpp`                                                                                                                                      | 398   | 1:1                                                                                                                                             |
| `plugins/WEDImporter/WEDImporter.js`                  | 537        | `plugins/WEDImporter/WEDImporter.cpp`                                                                                                                                      | 413   | 1:1                                                                                                                                             |
| `plugins/TISImporter/TISImporter.js`                  | 321        | `plugins/TISImporter/TISImporter.cpp`                                                                                                                                      | 216   | 1:1                                                                                                                                             |
| `plugins/PVRZImporter/PVRZImporter.js`                | 382        | `plugins/PVRZImporter/PVRZImporter.cpp`                                                                                                                                    | 385   | 1:1                                                                                                                                             |
| `plugins/MOSImporter/MOSImporter.js`                  | 267        | `plugins/MOSImporter/MOSImporter.cpp`                                                                                                                                      | 178   | 1:1                                                                                                                                             |

**Oracle files in scope with no JS counterpart: none.** Checked and folded where they are
not obviously present: `core/PathFinderRequest.h` → `PathFinderScheduler.js` request objects;
`core/TileOverlay.cpp` → `TileMap.js` overlays; `core/Scriptable/Door.cpp` →
`core/Scriptable/Door.js` (out of S2's file list, verified only as the ARE door target);
`includes/versions.h` → `core/versions.js`.

### Mechanical census (`grb-tmp/audit/s2/`, `node --max-old-space-size=1024`)

`Class::method` extraction from every oracle file in scope + whole-word camelCase grep in the
mapped JS:

```
Game.cpp              96 methods, 0 missing
Map.cpp              139 methods, 0 missing
WorldMap.cpp          25 methods, 0 missing
SaveGameIterator.cpp  13 methods, 0 missing (GetPortrait/GetPreview/GetGame/GetWmap/GetSave/
                                     GetGameDate are in core/SaveGame.js)
SaveGameAREExtractor   7 methods, 0 missing
TileMap.cpp           20 methods, 0 missing
TileProps.cpp         10 methods, 0 missing
TraversabilityCache   12 methods, 0 missing (reserve/emplace_back are std::vector plumbing,
                                     deliberately not ported)
PathFinder.cpp        20 methods, 0 missing
PathFinderScheduler   17 methods, 5 missing: GetOrCreateTraversabilityData,
                       PerformImmediatePathCalculation, PerformPathCalculation,
                       PathfinderThreadUpdate, WorkerThreadMainLoop — the thread limbs
PathFinderScheduler   17 methods (see above)
Region.cpp            12 methods, 0 missing
Polygon.cpp            8 methods, 1 missing: RecalcBBox
Geometry.cpp           0 methods (free functions), all present
IniSpawn.cpp          13 methods, 0 missing
```

Ignore-list used: `operator=`, destructors, `Get*Ref`-style accessors and `std::vector`
plumbing — stated once here rather than per file.

Cite census over the 25 files: **1067** `File.cpp:NNNN` cite tokens;
`node scripts/check-oracle-cites.mjs` → _"16303 cite(s) … no stale cites"_. Claim-level
spot checks (the checker cannot do this) are recorded per file below; the cite claims that
turned out wrong are S2-14 and S2-15.

---

## 2. Findings

Counts: **18 findings** — P1: 1 · P2: 5 · P3: 12. Kinds: BUG 9, STALE 4,
MISSING-FEATURE 2, DEVIATION-UNDOCUMENTED 2, QUIRK-not-reproduced 1 (see S2-09).

| id    | sev    | kind                   | port location                                                                                | oracle                                                                            | one-liner                                                                                                                                                                                                                                               |
| ----- | ------ | ---------------------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S2-01 | P2     | BUG                    | `plugins/MOSImporter/MOSImporter.js:88`                                                      | `plugins/MOSImporter/MOSImporter.cpp:120–170`                                     | MOS V1 block palettes are read with a red/blue swap (`Palette.fromBGRA`) where upstream reads the 1024-byte table verbatim into `Color{r,g,b,a}`                                                                                                        |
| S2-04 | P2     | BUG                    | `plugins/AREImporter/AREImporter.js:417`                                                     | `plugins/AREImporter/AREImporter.cpp:1170`                                        | the area entry's dialog is applied only when non-empty; upstream calls `act->SetDialog(dialog)` unconditionally, so an empty area dialog _clears_ the CRE's dialog                                                                                      |
| S2-12 | **P1** | BUG                    | `core/Searchmap.js:120–138` (+ `core/Video/AreaView.js:509`)                                 | `plugins/AREImporter/AREImporter.cpp:89–111,250`; `unhardcoded/bg2ee/terrain.2da` | `terrain.2da` is never consulted — `parseSearchmap`'s `terrainTable` parameter has no caller — and the built-in defaults disagree with the table GemRB ships at terrain ids 0, 11 and 13                                                                |
| S2-08 | P2     | STALE                  | `docs/engine/mechanics/map-load-referee.md` §A                                               | `AREImporter.cpp:1475–1636`, `Map.js:266–353,273`                                 | the referee's §A rows (object order, spawn/traps/tiles, door-state placement, header fields, `Map` ctor) describe the pre-r1707 importer, not the code                                                                                                  |
| S2-02 | P2     | BUG                    | `plugins/AREImporter/AREImporter.js:232–236`; `plugins/AREImporter/AREFormat.js:118,177`     | `AREImporter.cpp:301–320,1482`                                                    | `AreaDifficulty` is forced to 1 for every ARE **V1.0** area (upstream leaves 0), re-enabling the `CF_NO_DIFF_MASK` spawn filter and the `AreaCheck` trigger on BG2:EE                                                                                   |
| S2-03 | P3     | BUG                    | `core/Map.js:296`; `plugins/AREImporter/AREFormat.js:165`                                    | `AREImporter.cpp:292,1481`                                                        | the ARE `LastSave` dword is decoded and then dropped: `Map.LastSaveTime` is never populated                                                                                                                                                             |
| S2-05 | P3     | DEVIATION-UNDOCUMENTED | `plugins/AREImporter/AREImporter.js:330,525`                                                 | `AREImporter.cpp:928–960`; `core/TileMap.cpp:54–65`                               | ARE doors are created without their WED tile indices or `closedIndex` (the `AddDoor(…, baseClosed, indices, …)` arguments), so `Door::ToggleTiles` has no state and `REVERSE_DOOR` has nothing to flip                                                  |
| S2-06 | P3     | BUG                    | `plugins/AREImporter/AREImporter.js:404`                                                     | `AREImporter.cpp:1128–1132`                                                       | `ignoredFields.origScriptName` is never stored under `AF_NAME_OVERRIDE`; a save loses the CRE's original scripting name                                                                                                                                 |
| S2-07 | P3     | BUG                    | `plugins/AREImporter/AREImporter.js:415`                                                     | `AREImporter.cpp:1163–1166`                                                       | `ignoredFields.altName` is stored only when non-empty; upstream stores it unconditionally for `AREVersion::V1_0`                                                                                                                                        |
| S2-09 | P3     | QUIRK (not reproduced) | `plugins/WMPImporter/WMPImporter.js:56–64`                                                   | `WMPImporter.cpp:96–100`                                                          | upstream reads the **first** map of the second WMP stream with the _first_ stream's offset (`if (index && str == str2)`); the port always uses the file's own offset. Dead on BG2:EE (one WMP).                                                         |
| S2-10 | P3     | BUG                    | `plugins/TISImporter/TISImporter.js:200–215`                                                 | `TISImporter.cpp:147–166`                                                         | the corrupt-tile error is logged on every tile access; upstream logs once per file (`static const TISImporter* last_corrupt`)                                                                                                                           |
| S2-11 | P3     | BUG                    | `plugins/WEDImporter/WEDImporter.js:385`                                                     | `WEDImporter.cpp:302–346`                                                         | a HOVER polygon with exactly 4 vertices becomes a 2-point polygon upstream (built, then point-tested) but is dropped here by `points.length < 3`                                                                                                        |
| S2-13 | P3     | MISSING-FEATURE        | `plugins/AREImporter/AREImporter.js:539` (`exportArea`)                                      | `AREImporter.cpp:1790–1792,2493–2511`                                             | the ARE writer omits the tiled-object section (declared "pending" in the doc comment), so a port-written save drops it where upstream writes `TileCount` records                                                                                        |
| S2-14 | P3     | STALE                  | `docs/engine/mechanics/feature-audit.md:319`                                                 | `AREImporter.cpp:970–983,795–798`; `Map.js:800`                                   | the row claims door scripts "remain unslotted", infopoint scripts are "data-only" and containers "do not run a script slot", and links to the **archived** `packages/sim/src/…`; all four ARE implemented                                               |
| S2-15 | P3     | STALE                  | `plugins/AREImporter/AREFormat.js:508`                                                       | `AREImporter.cpp:970–983`                                                         | the comment calls the empty-open/close-sound default fallback "unported"; `AREImporter.js:361–366` implements it                                                                                                                                        |
| S2-16 | P3     | DEVIATION-UNDOCUMENTED | `core/Game.js:411`, `:902,:936,:967`                                                         | `Game.cpp:685–715,1429–1513,1920–2025`                                            | two port-added behaviors (`getMap(change)` re-running `placePersistents`; `#restHealOnly`) carry a code comment but no `docs/engine/decisions.md` entry                                                                                                 |
| S2-17 | P3     | MISSING-FEATURE        | `plugins/GAMImporter/GAMImporter.js:823–831`                                                 | `GAMImporter.cpp:357–421`                                                         | the IWD2/GemRB extended `PCStats` layout (8 weapon slots, 9 quick spells, quick-spell book types, `QSlots`) is unported; declared and logged, but IWD2 saves then mis-read name/statistics offsets                                                      |
| S2-18 | P2     | STALE                  | `core/Game.js` (16 doc-comments), `core/Map.js` (11), `core/Region.js`, `core/PathFinder.js` | the named functions they cite                                                     | `/** Name (File.cpp:NNN) */` line numbers were taken from an older oracle snapshot: the named function is hundreds of lines away from the cited line. `scripts/check-oracle-cites.mjs` cannot catch this (the range exists, it is just the wrong range) |

---

## 3. Detailed findings

### S2-01 — MOS V1 block palettes are channel-swapped (P2, BUG, confidence high)

`plugins/MOSImporter/MOSImporter.js:88` reads each 1024-byte block palette with
`Palette.fromBGRA(...)`, whose `Color(bytes[i*4+2], bytes[i*4+1], bytes[i*4], a)` swaps R and B
(`core/Palette.js:177–183`) and forces `a = 255` when the stored alpha is 0.

Upstream `MOSImporter::GetSprite2Dv1` (`plugins/MOSImporter/MOSImporter.cpp:120–135`) does a
straight `str->Read(&Col[0], 1024)` into `Color Col[256]`, and `Color` is
`unsigned char r, g, b, a` in that order (`includes/RGBAColor.h:14–15`). There is **no swap**
in the MOS path (unlike TIS, which does `std::swap(c.b, c.r)` at `TISImporter.cpp:170`).
IESDP agrees: "each entry is an RGBAQUAD" (`_blobs_/iesdp-master/file_formats/ie_formats/mos_v1.htm:102`).

So every MOS V1 image (area/worldmap backgrounds, `MapControl` small maps) decodes with red and
blue exchanged. The unit pin encodes the divergence rather than catching it:
`packages/engine/test/mos.test.js:52–56` feeds palette bytes `[107, 41, 20, 0]` and asserts the
pixel comes out `[20, 41, 107, 255]`.

Fix: read the table with a non-swapping decoder (upstream's `r,g,b,a` order) in the MOS V1 path
only; keep `fromBGRX` for TIS and check whether `BAMImporter.js:334` / `BMPImporter.js:92`
carry the same copy-paste.

### S2-04 — an empty area dialog does not clear the CRE dialog (P2, BUG, confidence medium-high)

`AREImporter.cpp:1170` calls `act->SetDialog(dialog)` unconditionally — the comment above it
("if the creature is already embedded in the area, leave its data intact / if we just loaded the
CRE, apply the override from the area entry") shows the area entry is authoritative for the
dialog field either way. `plugins/AREImporter/AREImporter.js:417` guards it:
`if (ent.dialog) actor.setDialog(ent.dialog);`.

Consequence: a CRE that carries a dialog but whose ARE stub has an empty dialog keeps its dialog
in the port and loses it upstream — the actor becomes clickable/talkable where GemRB would not
open a dialog. Not verified: `Actor::SetDialog("")`'s exact clearing behavior (Actor scope).

Fix: call `actor.setDialog(ent.dialog)` unconditionally (empty string allowed).

### S2-12 — `terrain.2da` is never consulted; the built-in table disagrees with it (P1, BUG, confidence high on divergence)

Upstream builds the searchmap flag table from `terrain.2da` at first use
(`AREImporter.cpp:89–111`) and maps each SR palette index through it
(`Passable[smval]`, `:250`). Defaults are only the fallback when the table is missing.

The port's `parseSearchmap` takes `terrainTable` with the hard-coded
`DEFAULT_TERRAIN_FLAGS` (`core/Searchmap.js:48–65,120`) — and **no caller ever passes it**:
the only production call is `core/Video/AreaView.js:509`,
`parseSearchmap({name, bytes}, {size, elevation, lighting})`. `grep -rn terrainTable
packages/engine/src` returns only `Searchmap.js` itself.

The table GemRB ships for this target (`_blobs_/gemrb-master/gemrb/unhardcoded/bg2ee/terrain.2da`,
vendored into the port as `packages/engine/src/data/unhardcoded/bg2ee.js:2962`) is

```
PASSABLE 8 1 1 1 1 1 1 1 0 1 8 1 0 8 3 1
```

while the port's `DEFAULT_TERRAIN_FLAGS` is
`[4,1,1,1,1,1,1,1,0,1,8,0,0,0,3,1]` — i.e. the _C++ fallback array_, not the shipped table.
They differ at three ids:

| id  | GemRB (table) | port           | effect                                                                                                                                                                                                                              |
| --- | ------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0   | 8 `SIDEWALL`  | 4 `NO_SEE`     | both block movement (PASSABLE clear), but `NO_SEE` is what `IsVisibleLOS`/`GetBlockedInLine` test — the port blocks sight lines across the map border where GemRB passes them, and the stencil/occlusion path sees a different flag |
| 11  | 1 `PASSABLE`  | 0 `IMPASSABLE` | terrain authored as 11 is walkable in GemRB, a wall in the port                                                                                                                                                                     |
| 13  | 8 `SIDEWALL`  | 0 `IMPASSABLE` | same class of divergence                                                                                                                                                                                                            |

Fix: load `terrain.2da` through the same `GameData` table path the rest of the engine uses
(with `*` = keep default) and hand the parsed array to `parseSearchmap`; keep the built-in array
as the documented fallback only.

### S2-08 — `map-load-referee.md` §A is stale (P2, STALE, confidence high)

`docs/engine/mechanics/map-load-referee.md:18–26` still asserts, against the current importer:

- **object order** "actors → area script → entrances → infopoints → doors (each `setDoorOpen`
  immediately) → containers → animations" — `AREImporter.js:259–273` follows upstream's order
  (script slot 7, infopoints, tiles, containers, doors, actors, animations, entrances, variables,
  notes, then one trailing door-state pass) and says so in its own comment;
- **saved traps** "not loaded | Gap (ToB only)" — `AREImporter.js:495–519` loads them
  (`GetTrap`, projectile + effect queue);
- **ARE tiles** "not loaded | Gap (rare)" — `AREImporter.js:272–274` calls `addTile`;
- **door open state** "per door right after its construction … wrong place" — the port now does
  the final pass (`AREImporter.js:523–525`), matching `AREImporter.cpp:1632–1636`;
- **header fields** / **Map ctor** rows claim weather chances, difficulty, `LastSave` and the
  track string are "not loaded" — `Map.js:290–297` reads all of them except `LastSave`
  (that one _is_ a gap: S2-03).

Fix: re-run the referee for the current importer, or mark §A superseded.

### S2-02 — `AreaDifficulty` is 1 for ARE V1.0 areas (P2, BUG, confidence high)

Upstream (`AREImporter.cpp:301–320`) sets `AreaDifficulty = 0` for ARE V1.0 and only enters the
`OrigAreaDifficulty` block for `AREVersion::V9_1`, where it starts at 1 and grows to 2/4 against
the average party level; `map->AreaDifficulty = AreaDifficulty` at `:1482`.

The port gates the whole block on `header.origAreaDifficulty !== undefined`
(`AREImporter.js:232–236`), but `AREFormat.js:118` always defines it
(`header.origAreaDifficulty ?? 0`) — so the block always runs, `areaDifficulty(0, game)` returns
its initial `level = 1`, and every BG2 classic/EE area (all AREAV1.0) ends up with
`AreaDifficulty === 1` where GemRB has 0.

Two consumers change behavior on that value:
`IniSpawn.js:634–651` (`CF_NO_DIFF_MASK`: `switch (map.AreaDifficulty)` picks `CF_NO_DIFF_1` at 1
and 0 at 0 — `case 1` suppresses a critter that upstream would spawn) and
`StatTriggerLinks.js:2712` (`AreaCheck`, `map.AreaDifficulty === 1 << (int0-1)`, which becomes
true for `int0 == 1`).

Fix: carry the ARE version into `importArea` and only compute `AreaDifficulty` for V9.1; leave 0
(and `origAreaDiff` 0) otherwise.

### S2-03 — ARE `LastSave` is decoded and dropped (P3, BUG, confidence high)

`AREFormat.js:165` reads the dword into `header.lastSave` with the comment "read to advance;
unused". Upstream stores it (`AREImporter.cpp:292` → `map->LastSaveTime = LastSave`, `:1481`) and
`Map.h:309` exposes it. `core/Map.js:296` initializes `LastSaveTime = 0` and no importer ever
sets it, so `Map.dump()`/any script reading it sees 0.

### S2-05 — ARE doors lose their WED indices / `closedIndex` (P3, DEVIATION-UNDOCUMENTED)

Upstream creates the door through the tile map with the WED-derived state:
`tmm->GetDoorIndices(shortName, baseClosed)` (with the `REVERSE_DOOR` flip) and
`TMap->AddDoor(shortName, longName, doorFlags, baseClosed, indices, dt)`
(`AREImporter.cpp:928–960`; `TileMap.cpp:54–65` assigns `closedIndex` and `SetTiles`).
`Door::ToggleTiles` (`core/Scriptable/Door.cpp:103–127`) writes `overlay->tiles[tile].tileIndex`
from `closedIndex`/`tiles`.

The port builds `new Door(...)` in `AREImporter.js:330` and calls `tileMap.addDoor(door)` — the
one-argument overload (`core/TileMap.js:179–183`) — so `closedIndex` stays 0, `tiles` stays
empty, and `baseClosed` is never read. The ARE door comment states the WED art is
"projected separately by the host", which covers the drawing but not the engine-side state; no
`decisions.md` entry records it.

### S2-06 / S2-07 — actor `ignoredFields` round-trip (P3, BUG)

`AREImporter.cpp:1128–1132` stores `act->ignoredFields.origScriptName = defaultName` whenever
`AF_NAME_OVERRIDE` (or `IWD2_SCRIPTNAME`) is set, before `SetScriptName`. `AREImporter.js:404`
only calls `actor.setScriptName(ent.name)`. The writer side reads that field back
(`AREImporter.js:704`, `name: ignored.origScriptName ?? ""`), so an area re-saved by the port
loses the original name.

`AREImporter.cpp:1163–1166` stores `altName` for every V1.0 area; `AREImporter.js:415` stores it
only `if (ent.altName)`. Same writer round-trip consequence (`AREImporter.js:718`).

### S2-09 — WMP dual-stream offset quirk not reproduced (P3, QUIRK not reproduced)

`WMPImporter::GetWorldMap` (`WMPImporter.cpp:96–100`) chooses the offset with
`if (index && str == str2) offset = WorldMapsOffset2; else offset = WorldMapsOffset1;` — the
first map of the second stream (index 0) therefore reads at the **first** file's offset. The
port parses each file with its own header (`WMPImporter.js:56–64`), which is the sane behavior
and a divergence from the oracle. Only reachable with two WMP streams (IWD/PST), dead on
BG2:EE; recorded so a future IWD2/PST wave does not re-derive it.

### S2-10 — TIS corrupt-tile error repeats per tile (P3, BUG)

`TISImporter.cpp:147–166` keeps `static const TISImporter* last_corrupt` so the "Corrupt WED
file encountered" error is emitted once per file; the blank tile itself is cached per importer.
`TISImporter.js:200–215` caches `this.badTile` but logs unconditionally on every out-of-range
tile index — a per-frame log storm on a corrupt tileset.

### S2-11 — 4-vertex HOVER wall polygon dropped (P3, BUG)

`WEDImporter.cpp:302–346`: the `< 3` vertex test runs **before** the HOVER adjustment
(`count -= 2`), so a 4-vertex HOVER polygon produces a 2-vertex `std::vector<Point>` that
upstream still builds into a `WallPolygon` around the authored rect.
`WEDImporter.js:385` (`wallPolygonFromRecord`) rejects it with `p.points.length < 3`, so the
polygon disappears from the table and from every wall group. Edge data (HOVER is rare in BG2);
the port also throws/catches on the invalid-rect case upstream merely skips, which is equivalent.

### S2-13 — ARE writer omits tiled objects (P3, MISSING-FEATURE, declared)

`AREImporter.cpp:1790–1792` sizes the section (`TileCount * 0x6c`) and `PutTiles` (`:2493–2511`)
writes it; `AREImporter.js:539` declares "Writing tiled objects is pending" and `exportArea`
never fills `tiles`. A port-written ARE therefore has `TileCount = 0`.
Related, and **reproduced faithfully** (so not a finding against the port): upstream's tile
record is asymmetric — the reader consumes `0x68` per record (`GetTile`, `:1406–1430`:
32+8+4+4+2+2+4+`Seek(48)`), the writer emits `0x6c` (`PutTiles` writes five dwords + 48 bytes).
`AREFormat.js:823` uses `0x68`, `:982` uses `0x6c`. Worth a spec note.

### S2-14 / S2-15 — stale doc and code claims (P3, STALE)

`docs/engine/mechanics/feature-audit.md:319` (map-object scripts row): "Container scripts are
decoded but `GroundContainer` does not run a script slot. Door scripts remain unslotted despite
the door update hook. InfoPoint scripts and trap/trigger activation are largely data-only" — all
four are implemented: door script slots `AREImporter.js:396–397`, container slots `:302–305`,
infopoint script run `Map.js:1146–1149`, `ip.update()` per tick `Map.js:1000–1030`. The row's
evidence links point at `packages/sim/src/area-boot.js` / `map.js`, both archived to
`_archive_/sim` (rules 6/7).

`plugins/AREImporter/AREFormat.js:508`: `// openResRef (empty ⇒ default sound, unported)`.
The fallback is implemented two files over
(`AREImporter.js:361–366`, `DEF_HOPEN/DEF_HCLOSE` for secret doors, matching
`AREImporter.cpp:970–983`).

### S2-16 — two port additions lack a decisions entry (P3, DEVIATION-UNDOCUMENTED)

- `core/Game.js:411` — `getMap(name, change=true)` (a cache hit) calls `placePersistents(map, name)`,
  which upstream's `Game::GetMap` never does (`Game.cpp:685–715`); the comment explains it
  ("Attach transfers that started after the area was loaded") but there is no
  `docs/engine/decisions.md` entry, and the port's `placePersistents` also adds actors with
  `init = true` where upstream passes `false` (`Game.cpp:828–844`; `Map::AddActor`'s `init`
  triggers `SetMap` + `MarkVisited`, `Map.cpp:1742–1753`).
- `core/Game.js:902,936,967` — `#restHealOnly` shadows upstream's
  `core->GetDictionary().Get("Heal Party on Rest", 0) == 99` state
  (`Game.cpp:1434,1470`). Same effect, different mechanism, no decisions entry.

### S2-17 — IWD2/GemRB GAM `PCStats` layout unported (P3, MISSING-FEATURE, declared)

`GAMImporter.js:823–831` logs `"Extended IWD2/GemRB PCStats layout is unported; actor names and
statistics will be unreliable"` and `actorLayout()` only models PST/IWD/BG-ToB strides. Upstream
`GetActor` (`GAMImporter.cpp:355–421`) branches on `version == GemRB || IWD2` for 8 weapon slots,
9 quick spells, `QuickSpellBookType`, three quick-item slots, the innate/bard-song merge and
`QSlots`. Declared and logged (rule 12 satisfied), but it is a real load gap for the two later
targets; the BG2:EE path (non-extended branch) is byte-exact — verified: `Happiness` 2 B +
24×`Interact` 4 B + 4×2 weapon slots + 4×2 headers + 3×8 spells + 3×2 item slots + 3×2 headers
lands `Name` at `0xC0` and statistics at `0xE4`, matching `ACTOR_NAME_OFFSET`/`ACTOR_STATS_OFFSET`
and `PCStatsStruct` (`MAX_INTERACT = 24`, `PCStatStruct.js:23`).

### S2-18 — doc-comment line numbers were written against an older oracle snapshot (P2, STALE, confidence high)

BRIEF §2 check 1 requires the cited range to _point at the limb it claims_; the repo's
`check-oracle-cites.mjs` only proves the range exists. A claim-level scan of the
`/** Name (File.cpp:NNN) */` one-liners in this scope (script in `grb-tmp/audit/s2/`) found a
systematic drift in two files, and each example below was then confirmed by hand with
`grep -n` on the pinned oracle:

`core/Game.js` — 16 of 20 sampled claims name the right function at the wrong line
(2 correct, 2 off by 1–2):

| JS line             | comment                                   | cited           | actual def           | verdict                              |
| ------------------- | ----------------------------------------- | --------------- | -------------------- | ------------------------------------ |
| `Game.js:978`       | `GetSelectedPCSingle`                     | `Game.cpp:1503` | `:547` (`:552` bool) | wrong — 1503 is inside `AdvanceTime` |
| `Game.js:1008`      | `AnyPCInCombat`                           | `Game.cpp:1528` | `:1533`              | wrong (inside `PartyOverflow`)       |
| `Game.js:1040`      | `GetXPFromCR`                             | `Game.cpp:1553` | `:1209`              | wrong (inside `EveryoneDead`)        |
| `Game.js:1116`      | `DelPC`                                   | `Game.cpp:1607` | `:259`               | wrong (inside `UpdateScripts`)       |
| `Game.js:1162`      | `MovePCs`                                 | `Game.cpp:1664` | `:2590`              | wrong                                |
| `Game.js:1274`      | `GetDream`                                | `Game.cpp:1772` | `:1694`              | wrong                                |
| `Game.js:1453`      | `AddJournalEntry`                         | `Game.cpp:1783` | `:1029`              | wrong                                |
| `Game.js:1458`      | `GetJournalCount`                         | `Game.cpp:1822` | `:1105`              | wrong                                |
| `Game.js:1463/1468` | `FindJournalEntry`/`GetJournalEntry`      | `:1827`/`:1837` | `:1110`/`:1121`      | wrong                                |
| `Game.js:1473/1478` | `DeleteJournalEntry`/`DeleteJournalGroup` | `:1846`/`:1856` | `:1009`/`:1019`      | wrong                                |
| `Game.js:1311/1316` | `GetPlaneLocationCount`/`Entry`           | `:2226`/`:2231` | `:1154`/`:1164`      | wrong                                |
| `Game.js:996`       | `OnlyNPCsSelected`                        | `Game.cpp:1515` | `:2578`              | wrong                                |
| `Game.js:2097`      | `SendHotKey`                              | `Game.cpp:1333` | `:526`               | wrong                                |
| `Game.js:328/553`   | `GetTotalPartyLevel`/`ShouldChangeSong`   | `:648`/`:1576`  | `:650`/`:1576`       | OK / correct                         |
| `Game.js:706`       | `CanPartyRest`                            | `Game.cpp:1743` | `:1744`              | off by one                           |

`core/Map.js` — 11 of 12 sampled claims wrong:

| JS line      | comment                | cited         | actual def |
| ------------ | ---------------------- | ------------- | ---------- |
| `Map.js:369` | `HasActor`             | `Map.cpp:250` | `:2578`    |
| `Map.js:394` | `CountSummons`         | `Map.cpp:260` | `:1644`    |
| `Map.js:413` | `IsProjectileUnique`   | `Map.cpp:280` | `:862`     |
| `Map.js:471` | `MarkVisited`          | `Map.cpp:303` | `:1731`    |
| `Map.js:480` | `GetActorByResource`   | `Map.cpp:315` | `:2174`    |
| `Map.js:537` | `GetAllActorsInRadius` | `Map.cpp:339` | `:1948`    |
| `Map.js:552` | `GetScriptablesInRect` | `Map.cpp:360` | `:1899`    |
| `Map.js:592` | `AnyPCSeesEnemy`       | `Map.cpp:404` | `:1755`    |
| `Map.js:604` | `GetRandomEnemySeen`   | `Map.cpp:417` | `:3492`    |
| `Map.js:647` | `AddItemToLocation`    | `Map.cpp:459` | `:3256`    |
| `Map.js:665` | `GetLightLevel`        | `Map.cpp:477` | `:3436`    |

Two more files carry the same drift (checked exemplars, not a full sweep):

- `core/Region.js:286` `PointInside (Region.cpp:122–131)` → the definition is `:130–139`;
  `:293` `RectInside (Region.cpp:133–142)` → `:141`; `:300` `IntersectsRegion (…144)` → `:152`
  (a uniform +8, i.e. the file grew at the top).
- `core/PathFinder.js:136` `NormalizeDeltas (PathFinder.cpp:624–637)` → `:633–…`.

Clean on this check (0 mismatches in the sampled set): `core/TileMap.js`,
`core/TraversabilityCache.js`, `core/IniSpawn.js` (1 of 18), `core/WorldMap.js` (1 of 19),
`plugins/TISImporter`, `plugins/WEDImporter`, `plugins/MOSImporter`, `plugins/AREImporter`.

Behavior in every mismatched case matched the _named_ function when read (the numbers are stale,
not the porting), so this is doc/cite drift only — but it makes every one of those comments
useless for rule-10 "dig once, cite later" and hides real drift from `check-oracle-cites.mjs`.

Fix: regenerate the numbers mechanically from the pinned oracle (resolve `Name` → definition
line, rewrite the comment), and extend `check-oracle-cites.mjs` with a claim check of the
`/** Name (File.cpp:NNN)` form used across the port.

---

## 4. Coverage table — every owned file

| JS file                                | verdict                                                            | deepest check                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/Game.js`                         | ✅ largely PARITY; findings S2-03, S2-16, S2-18                    | **Deep** on `updateScripts`, `advanceTime`, `addMap`/`delMap`/`placePersistents`/`loadMap`/`getMap`, `restParty`/`canPartyRest`/`#restPartyInternal`, ctor field map vs `Game.cpp:66–150`; **Line** on journal/roster/XP/timestop helpers (branch diff read both bodies); **Mech** on the drawing/weather half (`drawWeather`, `startRainOrSnow` internals)                                                       |
| `core/Map.js`                          | ✅ largely PARITY (no P0/P1 finding); S2-18 for its doc-cites      | **Deep** `UpdateScripts` + `#updateMovement`/`doStepForActor`/`#newPath`/`#updateInfoPoints`, `moveToNewArea`/`useExit`/`resolveEntrance`, `spawnCreature`/`triggerSpawn`/`updateSpawns`/`checkRestInterruptsAndPassTime`, ctor field map, `canFree`, `deleteActor`; **Line** `purgeArea`, `consolidateContainers`, `getPile`, `exploreMapChunk`/`updateFog`; **Mech** the `drawMap`/stencil block (`:2040–2560`) |
| `core/WorldMap.js`                     | ✅ PARITY                                                          | **Line** + branch diff on `calculateDistances` (unsigned wrap, first-seen link rule), `findNearestEntry`, `whoseLinkAmI`; **Mech** the rest                                                                                                                                                                                                                                                                       |
| `core/SaveGameIterator.js`             | ✅ PARITY, deviations documented in-code                           | **Line** `#rescanSaveGames`, `createSaveGameAtIndex`, `#pruneQuickSave` (both declared deviations re-read against `SaveGameIterator.cpp:262–382`); **Mech** `createSavePath`/`#writeSlot`/`deleteSaveGame`                                                                                                                                                                                                        |
| `core/SaveGame.js`                     | ✅ PARITY (incl. the `index > PortraitCount` off-by-one quirk)     | **Deep** — all 9 accessors vs `SaveGameIterator.cpp:113–172`                                                                                                                                                                                                                                                                                                                                                      |
| `core/SaveGameAREExtractor.js`         | ✅ PARITY                                                          | **Deep** — every method vs `SaveGameAREExtractor.cpp` (name-length math, `relativeLocation` bookkeeping, `updateSaveGame` move semantics)                                                                                                                                                                                                                                                                         |
| `core/TileMap.js`                      | ✅ PARITY for the modeled paths; S2-05 touches `addDoor`           | **Line** — `addDoor` (both overloads), `getDoorByPosition`, `getContainerByPosition`, `cleanupContainer`, `getMapSize`; **Mech** the rest                                                                                                                                                                                                                                                                         |
| `core/TileProps.js`                    | ✅ PARITY                                                          | **Line** — `#initSprite` guards, `queryTileProp` channel math, masks/shifts and out-of-bounds defaults vs `TileProps.h:50–120`; **Mech** `plotCircle` painting                                                                                                                                                                                                                                                    |
| `core/Searchmap.js`                    | ❌ one P1 (S2-12)                                                  | **Deep** — `PATH_MAP_FLAGS`, `DEFAULT_TERRAIN_FLAGS`, `copyClipped` iterator law, `parseSearchmap` vs `AREImporter.cpp:59–115,192–268`                                                                                                                                                                                                                                                                            |
| `core/TraversabilityCache.js`          | ✅ PARITY                                                          | **Line** — `computeActorFootprint` arithmetic (CeilDiv/FloorDiv vs `Math.ceil`/`Math.floor`, far-edge inclusion), `clearOldPosition`/`markNewPosition` token math, flag bits; **Mech** `update()`/`markNewFrame`                                                                                                                                                                                                  |
| `core/PathFinder.js`                   | ✅ PARITY; S2-18 (`NormalizeDeltas` cite)                          | **Deep** on `findPath` (A*/Theta* commit order, timeout counter vs `ITERATION_FREQUENCY_OF_CHECKING_TIMEOUT`, `useBigSize` selection, `SearchMapFixupTable`/`RadiusFixupTable`); **Line** `getBlockedInRadiusTile`, `calculateRunAwayPoint`, `calculateLinePath`; **Mech** `adjustPosition*`                                                                                                                      |
| `core/PathFinderScheduler.js`          | ✅ PARITY for the synchronous model (threads folded, declared)     | **Mech** + `DrainCompletedPathsEarly`/`Sync`/`OnMapDeletion` call sites verified from `Game.js`/`Map.js`                                                                                                                                                                                                                                                                                                          |
| `core/Region.js`                       | ✅ PARITY; S2-18 (doc-cites +8)                                    | **Line** — `Size.isInvalid` (`w <= 0 \|\| h <= 0`), `pointInside` half-open, `Point` ops; **Mech** rest                                                                                                                                                                                                                                                                                                           |
| `core/Polygon.js`                      | ✅ PARITY (raster fidelity below upstream; no gameplay limb found) | **Line** — `GemPolygon` ctor guard vs `Polygon.cpp`, `WallPolygon.pointBehind`/`setBaseline`; `RecalcBBox` missing (MISSING-METHOD, folded into `bounds()`)                                                                                                                                                                                                                                                       |
| `core/Geometry.js`                     | ✅ PARITY                                                          | **Line** — `plotCircle`/line helpers vs `Geometry.cpp`; **Mech** rest                                                                                                                                                                                                                                                                                                                                             |
| `core/IniSpawn.js`                     | ✅ PARITY                                                          | **Line** — ctor (`Locals`, `PartySpawnArea`/`PartySpawnPoint` sscanf fallback), `initialSpawn`/`exitSpawn`/`checkSpawn`, `spawnCreature` (specvar, `CF_IGNORECANSEE`, `CF_NO_DIFF_MASK`, name check) vs `IniSpawn.cpp:60–130,628–851`; **Mech** the `.ini` parser                                                                                                                                                 |
| `plugins/AREImporter/AREImporter.js`   | ❌ S2-04 + 5 × P3                                                  | **Deep** — `importArea` end-to-end vs `GetMap`/`Get*`; `exportArea`/`putArea` sections enumerated against every `Put*`                                                                                                                                                                                                                                                                                            |
| `plugins/AREImporter/AREFormat.js`     | ❌ S2-02/S2-03 (header) + S2-15                                    | **Deep** on the header decoder and the actor/container/door/infopoint/anim/spawn/tile records incl. strides (272/0xC4/0xC8/0x68/0x6c); **Line** the writer                                                                                                                                                                                                                                                        |
| `plugins/GAMImporter/GAMImporter.js`   | ✅ PARITY for BG2/ToB; S2-17 for IWD2/GemRB                        | **Deep** header (both layouts) + actor record offsets + `readPCStats` + `PutHeader` signature derivation; **Line** journal/familiar/beasts/locations/maze                                                                                                                                                                                                                                                         |
| `plugins/SAVImporter/SAVImporter.js`   | ✅ PARITY (+ marked stricter validation)                           | **Deep** — `parseSav`, `createAREExtractor`, `createArchive`/`addToSaveGame` byte layout                                                                                                                                                                                                                                                                                                                          |
| `plugins/WMPImporter/WMPImporter.js`   | ✅ PARITY on single-stream; S2-09                                  | **Deep** — header, 184-byte map record, entry/link records, `endGarbage` 124, 5 encounter resrefs                                                                                                                                                                                                                                                                                                                 |
| `plugins/WEDImporter/WEDImporter.js`   | ✅ PARITY; S2-11                                                   | **Deep** — `Open`, overlay record (24), tilemap cell (10), `readPolygon` (18-byte header, minX/maxX/minY/maxY), `readWallGroups` (ceil(w/10)×ceil(2h/15)), door record (0x1A)                                                                                                                                                                                                                                     |
| `plugins/TISImporter/TISImporter.js`   | ✅ PARITY; S2-10                                                   | **Deep** — `Open` variants incl. headless/EE, `decodeTileIndices` (palette swap + AR1700 key), `getTile` (secondary animation), `pvrzName`                                                                                                                                                                                                                                                                        |
| `plugins/PVRZImporter/PVRZImporter.js` | ✅ PARITY                                                          | **Line** — header (signature, `dword @4` = 0, version, uncompressed size, format) + block table (dword offset/len, u16 x/y/w/h) + DXT1/DXT5/`0x28` decode entry points vs `PVRZImporter.cpp`; **Mech** the DXT block decoders                                                                                                                                                                                     |
| `plugins/MOSImporter/MOSImporter.js`   | ❌ S2-01                                                           | **Deep** — `Import` (MOSCV1→zlib→MOS V1/V2), V1 block math (`bw`/`bh` last-row/col modulo), V2 block list, keying                                                                                                                                                                                                                                                                                                 |

## 5. Verified clean (with the check that earns the claim)

- **`Map::UpdateScripts` ↔ `Map.js:767–814`** — queue generation/sorting order, the
  `has_pcs`/`masterArea` early return, `Update()` vs `ProcessActions()`, `DF_FREEZE_SCRIPTS`,
  timestop-owner clearing, the reverse-iteration of both queues, the helpless
  `IF_JUSTDIED` clear, `SetSpeed(false)`, the backoff/`InMove` split, `lastPosTicks > 10` +
  `InCutSceneMode` NPCBump, door/container/infopoint passes, `UpdateSpawns` then re-queue: all
  match `Map.cpp:424–646`.
- **`Map::MoveToNewArea`/`UseExit`/`ResolveEntrance`** — travel flags, the autosave gate
  (`!map.isNoSave()`), `FindNearestEntry` worldmap bookkeeping, the `LeaveArea("area",[x.y],face)`
  command string, the six direction-fallback coordinates and the ±32 px entrance offset, the
  PC/NPC loops with `EA_GOODCUTOFF`, `CT_GO_CLOSER`'s `EveryoneStopped` → `TRAP_RESET` clear:
  match `Map.cpp:258–395`.
- **Spawn law** — `SpawnCreature` (`first`/`level`/`count`, `sg` short-circuit, `power` fallback
  1, `level >= cpl || sg || first`, difficulty accounting, `sg->Level()` charge),
  `TriggerSpawn` (`SPF_NOSPAWN|SPF_WAIT`, schedule, day/night chance, `RAND` rotation,
  `SPF_ONCE` disable, `#waitForSpawn` timing), `UpdateSpawns` (`SpawnsAlive` + `SPAWN_RANGE*2`
  actor filter) — match `Map.cpp:2819–2932`.
- **`CheckRestInterruptsAndPassTime`** — header guard, the `RAND(0,99) < chance` polarity,
  the IWD `IWD_REST_SPAWNS` path (`max(1, Maximum + RAND(-2,2))` + HoF), the `hours - i` return
  and the `spawnamount` clamp — match `Map.cpp:2943–3005`.
- **`Game::AdvanceTime`** — hour boundary, `weatherBits &= ~WB_HASWEATHER`, `Clock.UpdateClock`,
  `inventory.CheckExpiry(hours2)`, the day/night `ChangeSong`, the `add >= hour_size` block
  (regeneration, `GetConHealAmount`, `AutoLockDoors`, familiar teleport on `AT_DAYNIGHT`), the
  `!fatigue` timer bump, `ChangeMap` + day/night movie with the inverted movie columns —
  match `Game.cpp:1429–1513`.
- **`Game::DelMap` / `AddMap` / `LoadMap` / `FindMap` / `GetMap(change)`** — master-area insert,
  `AnotherArea`, INISpawn `ExitSpawn`, `MAX_MAPS_LOADED`, `CanFree`, familiar warp
  (action 108), `PurgeArea`, selected-actor erase, `SwapoutArea`, scheduler `OnMapDeletion`,
  `MapIndex` fixups; `LoadMap`'s extractor → importer → `AddMap` → PCs → `PlacePersistents` →
  `InitActors` → `SPAWN_INI` fog/INI spawn → reverb order — match `Game.cpp:665–903`.
- **`Game::UpdateScripts`** (incl. `PathFinderScheduler::DrainCompletedPathsEarly` before the map
  loop, `CombatCounter`/`comboEnded`, `StateOverrideTime`/`BanterBlockTime` decay, the
  `MAX_MAPS_LOADED` delete loop, `SetTimedEvent` fire-then-decrement, `EveryoneDead` →
  `DeathWindow`, `partyOverflow` → `PartyReform`) — match `Game.cpp:1599–1671`. All the seams it
  calls (`pathFinderScheduler`, `guiScriptEngine`, `toggleViewsEnabled`) are supplied by
  `boot.js`, so none of the `?.` calls is a dead law.
- **`CanPartyRest`** — EE no-rest opcode (`Parameter2 != 1`), `InControl`
  (`STATE_MINDLESS`/`CHECKFORBERSERK`), `Scattered`, `Enemies` (`CombatCounter` +
  `AnyEnemyNearPoint` — upstream calls both, the port short-circuits; same boolean), `Area`
  (`AF_NOSAVE`, PST flag repurposing, the `AT_FOREST|AT_DUNGEON|AT_CAN_REST_INDOORS` test with
  the IWD outdoor exception, the familiar area test) — match `Game.cpp:1744–1837`.
- **Persistence header byte maps** — ARE V1.0/V9.1 header incl. the `0x54+16` V9.1 seek, the
  `AUTOMAP_INI` extra dword, `exploredBitmapSize/Offset`, `embeddedCreOffset` implication;
  GAM V2.x header + both PST branches + EE tail; WMP 184/`endGarbage` 124; SAV entry framing;
  MOS/TIS/PVRZ/WED headers. Actor stride 272 with `Name` at `0xC0` / statistics at `0xE4`
  (PST `0xC8`/`0xEC`), and `Interact[24]` (`MAX_INTERACT`) — recomputed by hand and matched.
- **Quirks reproduced deliberately** (not findings): `SaveGame::GetPortrait`'s `index >
PortraitCount` off-by-one; `TouchAll`… n/a here; the ARE tile record's 0x68-read/0x6c-write
  asymmetry (S2-13 note); `Game::Ticks` used as the frame clock; PST formation swap in the GAM
  reader; `MOS V2` page reuse (`lastPVRZ` cache).
- **Cite spot checks that passed**: `Game.cpp:96–99` (npclevel block), `Game.cpp:1601–1604`
  (DrainCompletedPathsEarly), `Map.cpp:426` (MarkNewFrame), `AREImporter.cpp:1578`
  (entrance garbage), `AREImporter.cpp:1621–1624` (explored bitmap), `TileProps.h:25–40`
  (`PathMapFlags`), `PathFinder.cpp:432–442` (timeout), `IniSpawn.cpp:817–835`
  (`InitialSpawn`), `WEDImporter.cpp:289–296` (rect scalars), `MOSImporter.cpp:120–170`.
  The claim-level _failures_ are S2-18, S2-14, S2-15.

  Method caveat for S2-18: the scanner I wrote (`grb-tmp/audit/s2/cite-claims.mjs`) resolves a
  `/** Name (File.cpp:NNN)` claim by grepping the oracle for the _definition_ line of `Name`;
  its function-span estimate (brace counting) is unreliable in the presence of braces inside
  comments, so **only the hand-confirmed rows in the S2-18 tables are claimed** — the per-file
  counts elsewhere are "sampled", not exhaustive.

## 6. Could not verify

- `Actor::SetDialog("")`'s clearing semantics (Actor scope) — needed to promote S2-04 from
  `medium-high` to `high`.
- Whether real BG2:EE `*SR.bmp`s actually contain terrain ids 11/13 (needs a data census; the
  divergence itself is proven from the two tables).
- `PathFinderScheduler`'s worker-thread equivalence beyond the synchronous call sites: the
  oracle's 1066-line threaded implementation (`PerformPathCalculation`,
  `WorkerThreadMainLoop`) has no JS body, and the port's synchronous substitute was only read at
  the request/queue level.
- `core/Polygon.js` raster fidelity (trapezoid/raster-data detail) — no gameplay limb found that
  depends on it, so not pursued; marked in the coverage table.
- `Map.js`'s `drawMap`/stencil block (`:2040–2560`) and `Game.js`'s weather drawing: mechanical
  only (rendering is S3/S4 territory).
