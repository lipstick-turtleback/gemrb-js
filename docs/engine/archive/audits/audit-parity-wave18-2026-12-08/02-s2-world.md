# S2 — the world: Game, Map, area formats (ARE/WED/TIS/WMP/GAM/SAV), pathfinding, spawns, persistence

- **Tree state:** branch `truthfulness-sweep`, HEAD **`c2a0dbe5` (r2199)**, working tree **clean**
  (`git status --porcelain` empty, `git rev-parse --short HEAD` = `c2a0dbe5`). Verified before any read.
- **Oracle:** `_blobs_/gemrb-master/gemrb/` @ `cf82209b9b668ffb3ff888dc64080214044cc304`,
  cited relative to `gemrb/`.
- **Scope (the files I owned, all read-only):**
  `packages/engine/src/core/{Game,Map,MapMgr,WorldMap,AreaAnimation,FogRenderer,Searchmap,Tile,
TileMap,TileOverlay,TileProps,OccupancyBitmap,PathFinder,PathFinderRequest,PathFinderScheduler,
PathFinderWorker,TraversabilityCache,BucketPriorityQueue,Spawn,IniSpawn,Rest,Calendar,Light,
Region,Polygon,Geometry}.js`, `core/{SaveGame,SaveGameAREExtractor,SaveGameIterator,SaveGameMgr}.js`,
  `plugins/{AREImporter/{AREFormat,AREImporter},WEDImporter,TISImporter,WMPImporter,GAMImporter,
SAVImporter}/*.js`, and the engine side of the world→screen viewport seam
  (`core/Video/AreaView.js` + the `viewport` state `Map.drawMap`/`Game` hand the host).
- **Probes (read-only, parked, not applied):** `grb-tmp/audit18/s2-cite-probe.mjs`,
  `grb-tmp/audit18/s2-header-cites.mjs`. Nothing else was created, edited or deleted.

## §1 Verdict

**This slice is a faithful port and I found no P0 and no P1.** I re-derived — not inherited — the
wave-17 blind spots and they hold: `IniSpawn`'s whole PST nameless/spawn machinery, `Map`'s tick
(`UpdateScripts` → `#updateMovement` → `#setPriority` → `#updateInfoPoints`), `purgeArea`,
`moveVisibleGroundPiles`/`#mergePiles`, `getNextAreaAnimation`, `getCursor`, `loadIniSpawn`,
`SAVImporter` end to end, the `WMP` writer limb for limb, `WEDImporter.GetDoorIndices`' `BaseClosed`
out-param, `SaveGameIterator`'s slot/prune order, `FogRenderer::DrawFog`'s coalescing loops and
`Region.js`'s geometry primitives. Branch order, sentinels, unsigned wraps, `Clamp` forms and the
`Modified[]`-as-current-stat idiom all match the oracle line for line.

**The dominant failure class is citation truthfulness, and one part of it is new.** The r2199
instrument round (`check-oracle-cites` learned 1–9-line ranges _and_ a definition-start rule) drove a
re-anchor pass — 378 files, 637 cites — that moved cites in this slice **off** their correct targets: five
grouped `A / B` cites in `Map.js` now name two functions but cite only the second (W18-S2-02), two
`FogRenderer.h` type cites were pushed onto their constructors (W18-S2-03), and the wave-17 S2-07
"fix" replaced a bare _port_-line pointer with a **false oracle cite** (W18-S2-01). The instrument
cannot see either shape: its `definitionSpans` needs `Name(` on the line, so `struct FogMapData {`
is invisible and the constructor becomes the "definition"; and its name check accepts a range that
merely _mentions_ the name — including a doc comment (W18-S2-04).

**Residual risk is concentrated, not broad**: the bodies of `GAMImporter`, `TileProps`,
`TraversabilityCache`, `PathFinderScheduler`'s thread fold and `FogRenderer`'s cell raster were not
re-derived this wave and are named in §6 with ranges.

## §2 Coverage

Depth: **deep** = branch-by-branch against the oracle this wave; **medium** = the named regions
plus their callers; **mechanical** = census/cite/offset check only, body not re-read this wave
(each marked with the reason). Method census is against the oracle `.cpp` + `.h` of the row.
`port-methods --audit` = **1 259/1 259** overall; `port-depth --check` = **0 drifted, 0 unmeasured**
and **no S2 file is below threshold**; `check-oracle-cites` = **21 326 cites, 0 stale** (range-only

- definition-start); `check-bare-cites` = 6 752 spans, **29 suspects (ceiling 29)**;
  `engine-purity` = 0/0; `check-found-issues` = 0 problems (170 live: 7 open/135 fixed).

| #   | Engine file (loc)                         | Oracle file(s)                                    | Method census          | Depth                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Result                                                        |
| --- | ----------------------------------------- | ------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| 1   | `core/Game.js` 2228                       | `core/Game.cpp` 2621 + `Game.h` 507               | tool 101/101           | medium (the `loadMap` spawn-ini gate, `GetActor`, `joinParty`/`selectActor` constants, restmov trio inherited from wave 17)                                                                                                                                                                                                                                                                                                                                                                                        | clean; W18-S2-04                                              |
| 2   | `core/Map.js` 3491                        | `core/Map.cpp` 3517 + `Map.h` 646                 | tool 147/147           | **deep** — `updateScripts` (816–860), `#updateMovement` (957–1000), `#setPriority` (863–883), `#recordVisibleHostile` (886–898), `generateQueues`/`sortQueues` (911–935), `#updateInfoPoints` (1054–1097), `#setPriority`/`getActor` (1396), `fillExplored`/`exploreTile`/`changeMap` (1513–1541), `isVisibleLOS`/`isWalkableTo` (1819–1836), `addVVCell` (1992), `getCursor` (2756), `getNextAreaAnimation` (2811), `loadIniSpawn` (3016), `moveVisibleGroundPiles`/`#mergePiles` (3040–3097), `purgeArea` (3159) | **W18-S2-02, -04**                                            |
| 3   | `core/MapMgr.js` 38                       | `core/MapMgr.h` 37                                | 4 ↔ 4 (wave-16)        | mechanical — unchanged since `c5339b1c` (abstract contract)                                                                                                                                                                                                                                                                                                                                                                                                                                                        | clean                                                         |
| 4   | `core/WorldMap.js` 626                    | `core/WorldMap.cpp` 564 + `WorldMap.h` 202        | 28 ↔ 41 (wave-16)      | mechanical this wave — wave-17 deep-read verdict inherited (whole file, branch by branch); I re-read only the class headers for the cite census                                                                                                                                                                                                                                                                                                                                                                    | clean; W18-S2-04                                              |
| 5   | `core/AreaAnimation.js` 249               | `core/AreaAnimation.cpp` 185 + `.h` 91            | 9 ↔ 10 (wave-16)       | **deep** on `operator=`/copy-ctor/`drawingRegion`/`schedule`/`getHeight`/`draw` (81–230)                                                                                                                                                                                                                                                                                                                                                                                                                           | **W18-S2-01, -04**                                            |
| 6   | `core/FogRenderer.js` 575                 | `core/FogRenderer.cpp` 429 + `.h` 126             | 17 ↔ 18 fold (wave-16) | **deep** on `drawFog` (148–227) + the clamp/`p0` arithmetic; header/constant cites read against the real header                                                                                                                                                                                                                                                                                                                                                                                                    | **W18-S2-03**                                                 |
| 7   | `core/Searchmap.js` 208                   | fold (`TileProps.h` + `AREImporter.cpp:59–111`)   | fold                   | mechanical — unchanged since `c5339b1c`                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | clean (one grouped cite in §3 note)                           |
| 8   | `core/Tile.js` 33                         | `core/Tile.h` 55                                  | fold (wave-16)         | mechanical — unchanged                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | clean                                                         |
| 9   | `core/TileMap.js` 356                     | `core/TileMap.cpp` 362 + `.h` 94                  | tool 26/26             | medium — `cleanupContainer`'s now-live `UseAsLibrary` gate + its production wiring                                                                                                                                                                                                                                                                                                                                                                                                                                 | clean (W17-S2-03 confirmed fixed)                             |
| 10  | `core/TileOverlay.js` 111                 | `core/TileOverlay.cpp` 96 + `.h` 40               | 6 ↔ 4 (wave-16)        | mechanical — unchanged                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | clean; W18-S2-04                                              |
| 11  | `core/TileProps.js` 310                   | `core/TileProps.cpp` 245 + `.h` 160               | 13 ↔ 14 (wave-16)      | mechanical — unchanged since `c5339b1c` (census + `querySearchMap`/`queryMaterial` signatures only)                                                                                                                                                                                                                                                                                                                                                                                                                | not re-derived (§6)                                           |
| 12  | `core/OccupancyBitmap.js` 120             | `core/OccupancyBitmap.h` 183                      | 9 ↔ 7 fold (wave-16)   | mechanical — unchanged; class/`NextSetFrom` declarations opened for the cite census                                                                                                                                                                                                                                                                                                                                                                                                                                | clean; W18-S2-04                                              |
| 13  | `core/PathFinder.js` 974                  | `core/PathFinder.cpp` 1034 + `.h` 455             | tool 30/30             | medium — `getBlockedTile`/`getBlockedInRadiusTile` entries, `GridRayCast`/`ActorSearchMapData` cites, `FindPath` entry/exit only (`:625–660` verified in wave 17)                                                                                                                                                                                                                                                                                                                                                  | clean; W18-S2-04                                              |
| 14  | `core/PathFinderRequest.js` 72            | `core/PathFinderRequest.h` 281                    | 8 ↔ 1 (wave-16)        | mechanical — unchanged                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | clean                                                         |
| 15  | `core/PathFinderScheduler.js` 399         | `core/PathFinderScheduler.cpp` 1066 + `.h` 416    | 29 ↔ 19 fold (wave-16) | mechanical — public entry-point census only (`start`/`stop`/`requestPath`/`cancelPath`/`isRequestLive`/`isPathCalculated`/`takeCalculatedPath`/`takeCompletedRequest`/`removeFoundPath`/`drainCompletedPathsEarly`/`sync`/`onMapDeletion` ↔ oracle's 14 public methods)                                                                                                                                                                                                                                            | not re-derived (§6)                                           |
| 16  | `core/PathFinderWorker.js` 92             | fold (scheduler worker step)                      | fold                   | mechanical — unchanged                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | clean                                                         |
| 17  | `core/TraversabilityCache.js` 312         | `core/TraversabilityCache.cpp` 333 + `.h` 208     | 17 ↔ 20 (wave-16)      | mechanical — unchanged; `markNewFrame` reachability checked from `Map.updateScripts`                                                                                                                                                                                                                                                                                                                                                                                                                               | not re-derived (§6)                                           |
| 18  | `core/BucketPriorityQueue.js` 244         | `core/BucketPriorityQueue.h` 283                  | 11 ↔ ?                 | mechanical — the five method cites were re-anchored by r2199 and all five are now **correct** (Reserve 48, Push 90, Pop 117, Clear 155, Detach 264)                                                                                                                                                                                                                                                                                                                                                                | clean                                                         |
| 19  | `core/Spawn.js` 51                        | `Map.h:50–53,164–200` + `Map.cpp:49–84`           | fold                   | medium — `readSpawnGroups` + the new deviation note                                                                                                                                                                                                                                                                                                                                                                                                                                                                | clean (W17-S2-06 confirmed fixed)                             |
| 20  | `core/IniSpawn.js` 782                    | `core/IniSpawn.cpp` 851 + `.h` 153                | 15 ↔ 20 (wave-16)      | **deep (whole file re-derived)** — `ReadCreature` (429–560), `PrepareSpawnPoints` (381–428), `SelectSpawnPoint` (316–380), `SpawnCreature` (635–742), `SpawnGroup` (578–598), `InitialSpawn` (600–617), `RespawnNameless` (755–782), `parsePointDef`/`varHasContext` (189–236) vs `IniSpawn.cpp:123–851`                                                                                                                                                                                                           | clean; **W18-S2-04** (2 cites) — closes wave-17 blind spot #1 |
| 21  | `core/Rest.js` 114                        | fold (`Game.cpp:1936–2010,2027–2134`)             | fold                   | mechanical — unchanged                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | clean                                                         |
| 22  | `core/Calendar.js` 67                     | `core/Calendar.cpp` 60                            | 3 ↔ 2 (wave-16)        | mechanical — unchanged                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | clean; W18-S2-04                                              |
| 23  | `core/Light.js` 82                        | `core/Light.cpp` 68 + `.h` 16                     | 3 ↔ 2 (wave-16)        | mechanical — unchanged                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | clean                                                         |
| 24  | `core/Region.js` 442                      | `core/Region.cpp` 268 + `Region.h` 267            | 13 ↔ 54 (helpers)      | **deep** on `BasePoint`/`Point`/`SearchmapPoint`/`Size`/`Region` primitives (30–412) vs `Region.cpp:11–75` + `Region.h:88–137` — closes wave-17 blind spot #4 for the primitives only                                                                                                                                                                                                                                                                                                                              | clean; W18-S2-04 (2 cites)                                    |
| 25  | `core/Polygon.js` 181                     | `core/Polygon.cpp` 369                            | 10 ↔ 11 (wave-16)      | mechanical — unchanged since `c5339b1c`                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | not re-derived (§6)                                           |
| 26  | `core/Geometry.js` 248                    | `core/Geometry.cpp` 252 + `.h`                    | 12 helpers             | mechanical — `Distance` cite checked only                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | clean; W18-S2-04                                              |
| 27  | `core/SaveGame.js` 115                    | `core/SaveGame.h` 76                              | 14 ↔ 15 (wave-16)      | mechanical — unchanged                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | clean; W18-S2-04                                              |
| 28  | `core/SaveGameAREExtractor.js` 191        | `core/SaveGameAREExtractor.cpp` 160 + `.h`        | 10 ↔ 8 (wave-16)       | medium — `registerLocation`/`areLocations` key casing, `extractARE`/`extractByEntry` vs `:76–140`                                                                                                                                                                                                                                                                                                                                                                                                                  | clean; W18-S2-04                                              |
| 29  | `core/SaveGameIterator.js` 683            | `core/SaveGameIterator.cpp` 714 + `.h`            | 17 ↔ 32 (wave-16)      | medium — `createSaveGameAtIndex`/`createSaveGame`/`#replaceSave`/`#writeSlot`/`createSavePath` vs `:551–714` (order: savegame.2da → PruneQuickSave → CanSave → slot scan → CreateSavePath → DoSaveGame)                                                                                                                                                                                                                                                                                                            | clean                                                         |
| 30  | `core/SaveGameMgr.js` 38                  | `core/SaveGameMgr.h` 22                           | 3 ↔ 3 (wave-16)        | mechanical — unchanged                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | clean                                                         |
| 31  | `core/Video/AreaView.js` 575              | `core/TileOverlay.cpp` (`Draw`) + host compositor | n/a (port-side module) | medium — header claim vs body (the wave-17 S2-08 wording)                                                                                                                                                                                                                                                                                                                                                                                                                                                          | clean (**W17-S2-08 confirmed fixed**)                         |
| 32  | `plugins/AREImporter/AREFormat.js` 1455   | `plugins/AREImporter/AREImporter.cpp` 2620 + `.h` | 51 ↔ 14 fold (wave-16) | **deep** on `PutInfoPoint`'s IWD2/dialogs tail (1227–1247) + the writer preamble (1015–1035)                                                                                                                                                                                                                                                                                                                                                                                                                       | clean (**W17-S2-01 confirmed fixed**)                         |
| 33  | `plugins/AREImporter/AREImporter.js` 980  | same                                              | same                   | medium — `exportArea`'s info record (`:760–775`) and feature set (`:916–921`), the `RULES_3ED` block (`:439–462`)                                                                                                                                                                                                                                                                                                                                                                                                  | **W18-S2-05**; W17-S2-02 partly fixed                         |
| 34  | `plugins/WEDImporter/WEDImporter.js` 568  | `plugins/WEDImporter/WEDImporter.cpp` 413 + `.h`  | 14 ↔ 13                | **deep** on `readDoor`/`getDoorIndices` (301–345) vs `WEDImporter.cpp:219–252` — the `bool& BaseClosed` out-param _is_ carried (`{tiles, baseClosed}`); reader-only throughput rest mechanical                                                                                                                                                                                                                                                                                                                     | clean (closes part of wave-17 blind spot #3)                  |
| 35  | `plugins/TISImporter/TISImporter.js` 334  | `plugins/TISImporter/TISImporter.cpp` 216 + `.h`  | 13 ↔ 12 (wave-16)      | mechanical — unchanged since wave 16                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | clean (W16-S2-05 fix inherited)                               |
| 36  | `plugins/WMPImporter/WMPImporter.js` 306  | `plugins/WMPImporter/WMPImporter.cpp` 398 + `.h`  | 13 ↔ 8 (wave-16)       | **deep** on `putMap`/`putWorldMap`/`putMap` offsets (233–300) vs `Open` `:20–63`, `GetHeaderSize` `:184–224`, `PutWorldMap` `:226–245`, `PutMap` `:307–382`                                                                                                                                                                                                                                                                                                                                                        | clean (**W17-S2-05 confirmed fixed and correct**)             |
| 37  | `plugins/GAMImporter/GAMImporter.js` 1376 | `plugins/GAMImporter/GAMImporter.cpp` 1261 + `.h` | 23 ↔ 34 (wave-16)      | medium — `gamStoredFileSize` (1216–1240) vs `GetStoredFileSize` `:568–600`, and its production wiring (`Interface.js:1693`)                                                                                                                                                                                                                                                                                                                                                                                        | clean (W17-S1-02 fixed upstream of me)                        |
| 38  | `plugins/SAVImporter/SAVImporter.js` 245  | `plugins/SAVImporter/SAVImporter.cpp` 128 + `.h`  | 5 ↔ 12                 | **deep (whole file)** — `parseSav`/`serializeSav`/`createArchive`/`addToSaveGame` vs `DecompressSaveGame` `:16–70`, `CreateArchive` `:72–81`, `AddToSaveGame` `:83–106`, `AddToSaveGameCompressed` `:108–124`, incl. the `.are` register/lookup key casing (`entries` is keyed lowercased at `:73`, so `registerLocation` gets `ar0602`)                                                                                                                                                                           | clean (closes wave-17 blind spot #3 for SAV)                  |

**What I did not read this wave** (honest list): the bodies of `TileProps`, `TraversabilityCache`,
`Polygon`, `PathFinderScheduler`'s worker fold, `PathFinder.FindPath`'s repair loop, `Rest`,
`Calendar`, `Light`, `MapMgr`, `SaveGameMgr`, `PathFinderRequest`, `PathFinderWorker`, and
`GAMImporter`'s `writeActors`/`PutMaze` bodies — all unchanged since `c5339b1c` or `44c07ab9`;
their wave-16/17 verdicts are inherited, not re-derived, and are marked as such above.

## §3 Findings

| #         | Sev | Kind  | Port (file:line)                                                                                                                                                                                                                                                                                                                              | Oracle cite                                                                                                                                                                                                                                                                 | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Evidence                                                                                                                                                                                                                                                                                                | Conf. |
| --------- | --- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| W18-S2-01 | P3  | STALE | `core/AreaAnimation.js:18–20`                                                                                                                                                                                                                                                                                                                 | `AreaAnimation.cpp:114`, `:119` (claimed)                                                                                                                                                                                                                                   | The wave-17 `W17-S2-07` "fix" replaced a bare **port**-line pointer (`→ :114`) with `AreaAnimation.cpp:114`, turning it into a **false oracle cite**: oracle `:114` is `bool AreaAnimation::Schedule(ieDword) const` and `:119` is a blank line inside `Schedule`. The port lines it meant (114/119) are also stale: the two logs now sit at `:120` and `:125`                                                                                                                                                                                                                                                                                  | read `AreaAnimation.cpp:114–127` and `AreaAnimation.js:18–20,116–127`; `git diff 44c07ab9..HEAD` shows the exact `→ :114` → `→ AreaAnimation.cpp:114` edit; `check-oracle-cites` passes because the range merely mentions nothing it checks                                                             | high  |
| W18-S2-02 | P3  | STALE | `core/Map.js:797, 1513, 1819, 1826, 1992`                                                                                                                                                                                                                                                                                                     | `Map.cpp:2701/2706`, `3012/3017`, `2314/2319`, `2325/2330`, `2525/2530`                                                                                                                                                                                                     | Five **grouped** `A / B` cites were re-anchored by r2199 onto **B's** definition, so each now names two oracle functions and cites only the second's range — and `:1819` contradicts itself in one line ("both the Point and the SearchmapPoint overload" over a range covering one). Before r2199 each range _started_ at A. The gate checks only the last name (lesson 49 #4) so all five pass                                                                                                                                                                                                                                                | read the nine definition lines with `grep -n 'Map::GetLinePath\|GetLineEnd\|FillExplored\|ExploreTile\|IsVisibleLOS\|IsWalkableTo\|AddVVCell'` and both sides of the diff (`2701–2709 → 2706–2714`, `2314–2322 → 2319–2327`, `2324–2335 → 2330–2341`, `2525–2536 → 2530–2541`, `3012–3030 → 3017–3035`) | high  |
| W18-S2-03 | P3  | STALE | `core/FogRenderer.js:28, 40, 43, 61, 67, 81, 98, 99`                                                                                                                                                                                                                                                                                          | `FogRenderer.h:20, 44, 56, 74, 88, 89, 96, 97`                                                                                                                                                                                                                              | **8 of the 10 `FogRenderer.h` cites in this one file are wrong**, and two of them were moved _off_ their definitions by r2199: `FogMapData (…:21–43)` (struct is `:20–42`) and `FogPoint (…:54–70)` (class is `:44–60`; `:54` is a delegating-ctor line and `:70` is `FogPoint end;` inside `FogRenderer`). Also `CELL_SIZE (:82)` vs `:88`, `operator+ (:55–58)` vs `:56–59`, `Direction (:71–83)` vs `:74–85`, `BAM_FLAGS (…h:84–89)` vs `:89`, `OPAQUE_FOG (:91)`/`TRANSPARENT_FOG (:92)` vs `:96`/`:97`                                                                                                                                     | read `core/FogRenderer.h:15–100` whole and `FogRenderer.js:20–101`; diff confirms `20–42 → 21–43` and `44–60 → 54–70`; probe `grb-tmp/audit18/s2-header-cites.mjs` reproduces every row                                                                                                                 | high  |
| W18-S2-04 | P3  | STALE | `core/IniSpawn.js:30, 79, 238`; `core/OccupancyBitmap.js:50, 101`; `core/WorldMap.js:46, 144, 156, 583`; `core/AreaAnimation.js:81, 93, 172, 191`; `core/Region.js:209, 318`; `core/Calendar.js:17`; `core/Geometry.js:84`; `core/TileOverlay.js:25`; `core/SaveGame.js:23`; `core/SaveGameAREExtractor.js:34`; `core/PathFinder.js:665, 803` | `IniSpawn.h:52, 104, 113`; `OccupancyBitmap.h:28, 98`; `WorldMap.h:55, 93, 108, 179`; `AreaAnimation.cpp:17, 46, 129, 144`; `Region.h:134, 176`; `Calendar.h:15`; `Geometry.h:22`; `TileOverlay.h:16`; `SaveGame.h:19`; `SaveGameAREExtractor.h:19`; `PathFinder.h:370, 44` | One family across the slice: **18 of the 29** `Name (X.h:N)` / `Name (X.cpp:N)` cites my probe flagged are _not_ on the declaration they name — they land on the type's doc comment, on a constructor that shares the type's name, or on a line from an older snapshot. Worst: `IniSpawn (IniSpawn.h:77)` → the class is at **113** (`:77` is `int SpecVarValue = 0;`), `CritterEntry (IniSpawn.h:18)` → **52** (`:18` is `#include "Region.h"`), `NextSetFrom (OccupancyBitmap.h:75)` → **98**, `OccupancyBitmap (OccupancyBitmap.h:13)` → **28**, `WorldMapArray (WorldMap.h:165)` → **179** (`:165` is `FindNearestEntry` inside `WorldMap`) | `grb-tmp/audit18/s2-header-cites.mjs` (29 rows) then hand-read each of the 18 against the oracle; the 11 I dropped were false positives of my own pattern (a grouped range that does cover both names, e.g. `Game.js:94 LS_LEARN │ LS_MEMO (Spellbook.h:34–36)` is correct)                             | high  |
| W18-S2-05 | P3  | STALE | `plugins/AREImporter/AREImporter.js:443–446`                                                                                                                                                                                                                                                                                                  | `AREImporter.cpp:1137–1161`                                                                                                                                                                                                                                                 | The wave-17 `W17-S2-02` fix corrected the round number but left the sentence self-contradictory: _"W16-S2-01's note that this was unported was stale — the body landed in r1766"_. If the body first appears in `r1766` (after wave 16's snapshot `6c98bad5` = r1763) the wave-16 note was **correct**, not stale; the archived row says exactly "fixed r1766". A wave-19 reader following the comment will distrust a correct ledger row — the same harm S2-02 was filed to prevent                                                                                                                                                            | read `AREImporter.js:439–462`; `found-issues-archive.md:707` (W16-S2-01 "fixed r1766"); `git log --oneline -S AF_SEEN_PARTY` returns only `6cb2a787 r1766`                                                                                                                                              | high  |

Severity distribution: **0 P0 · 0 P1 · 0 P2 · 5 P3**. Kinds: `STALE` 5.

**Not re-reported (already in the ledger):** `CIT-1` (`Map` is one of its 26 files) — **confirmed still
open**; my W18-S2-02/-03/-04 are the _named_ subset `CIT-1`'s `--cite-outside` mode cannot reach
(it reports cites that overlap _no_ paired oracle span; these overlap one and name another).
`DOC-10` (bare-cite ceiling) — **confirmed still open at 29/29**, and no S2 site contributes a new
suspect.

## §4 Detail

All five rows are P3, so these are short; the table above carries the full claim.

### W18-S2-01 — the S2-07 fix replaced a port pointer with a false oracle cite (P3, STALE)

Port, `core/AreaAnimation.js:16–21`:

```js
// upstream ERROR logs ARE present and cited (`initAnimation`: "Cannot load
// animation" AreaAnimation.cpp:55 → AreaAnimation.cpp:114, "Will not load empty
// animation" AreaAnimation.cpp:61 → AreaAnimation.cpp:119). They are rule-12
// diagnostics, not presentation — do not delete them (corrected r1640, wave-7
// W7-13; the cites carry the file name on both sides so no bare span can bind a
// wrong line, wave-17 S2-07).
```

Oracle, `core/AreaAnimation.cpp:114–122`:

```cpp
bool AreaAnimation::Schedule(ieDword gametime) const
{
	if (!(flags & Flags::Active)) {
		return false;
	}

	// check if the time is right
	return GemRB::Schedule(appearance, gametime);
}
```

`AreaAnimation.cpp:114` is `Schedule`, `:119` is blank, and neither is a log line. The numbers were
originally JS _port_ lines (`initAnimation` sat at 114/119 in r1640) and the r1640/r1778 churn moved
the two logs to `AreaAnimation.js:120` and `:125` — where their own per-site cites
(`AreaAnimation.cpp:55`, `:61`) are **correct**. So the file now holds one right and one wrong
citation for the same two log lines, twelve lines apart.

Consequence: rule-1 truthfulness only — but it is the exact class the round set out to remove, and
it was _created_ by the removal. The reported one-line self-justification ("so no bare span can bind
a wrong line") names the defect it did not fix.

### W18-S2-02 — r2199 re-anchored five grouped `A / B` cites onto `B` (P3, STALE)

Oracle definitions (`grep -n 'Map::…' core/Map.cpp`):

```
2314: bool Map::IsVisibleLOS(const Point& s, const Point& d) const
2319: bool Map::IsVisibleLOS(const SearchmapPoint& s, const SearchmapPoint& d) const
2525: void Map::AddVVCell(std::unique_ptr<ScriptedAnimation> vvc)
2530: void Map::AddVVCell(std::unique_ptr<VEFObject> vvc)
2701: Path Map::GetLinePath(const Point& start, const Point& dest, …) const
2706: PathNode Map::GetLineEnd(const Point& p, int steps, orient_t orient) const
3012: void Map::FillExplored(bool explored)
3017: bool Map::ExploreTile(const FogPoint& fogP, bool fogOnly)
```

Port, `core/Map.js` — the current text and the pre-r2199 text:

| port line | now cites                                                                           | named functions live at | cited before r2199 |
| --------- | ----------------------------------------------------------------------------------- | ----------------------- | ------------------ |
| `:797`    | `GetLinePath / GetLineEnd (Map.cpp:2706–2714)`                                      | 2701 / 2706             | `2701–2709`        |
| `:1513`   | `FillExplored and ExploreTile (Map.cpp:3017–3035)`                                  | 3012 / 3017             | `3012–3030`        |
| `:1819`   | `IsVisibleLOS (Map.cpp:2319–2327) — both the Point and the SearchmapPoint overload` | 2314 / 2319             | `2314–2322`        |
| `:1826`   | `IsWalkableTo (Map.cpp:2330–2341)`                                                  | 2325 / 2330             | `2324–2335`        |
| `:1992`   | `AddVVCell (Map.cpp:2530–2541)`                                                     | 2525 / 2530             | `2525–2536`        |

Every one moved **+5** (or +6): the range start now equals the _second_ overload's line, so the first
name in the comment has no line at all. `:1819` is the clearest — its own text says "both … overload"
over a range that contains only the second. The pre-r2199 ranges were also imperfect (they started at
the right function and stopped inside it), but they at least anchored the first name; the re-anchor
is a regression on all five, produced by a checker that only ever validates the last name of a
grouped cite (`lessons-learned.md` §Lesson 49 #4, verbatim).

Fix shape (not applied): one name, one range — `GetLinePath (Map.cpp:2701–2704)`, `GetLineEnd
(Map.cpp:2706–2714)`, etc.

### W18-S2-03 — `FogRenderer.js`'s header cites, 8 of 10 wrong (P3, STALE)

Oracle (`core/FogRenderer.h`), from `grep -n`:

```
20:struct FogMapData {              44:class FogPoint : public BasePoint {
48:explicit FogPoint(const Point& p) 56:FogPoint operator+(…) const noexcept
62:class GEM_EXPORT FogRenderer {   74:enum class Direction : uint8_t {
88:static constexpr int CELL_SIZE = 32;
89:static constexpr EnumArray<Direction, BlitFlags> BAM_FLAGS {
96:static constexpr BlitFlags OPAQUE_FOG = BlitFlags::NONE;
97:static constexpr BlitFlags TRANSPARENT_FOG = …;
```

Port cites: `FogMapData (:21–43)`, `CELL_SIZE (:82)`, `FogPoint (:54–70)`, `operator+ (:55–58)`,
`Direction (:71–83)`, `BAM_FLAGS (h:84–89)`, `OPAQUE_FOG (:91)`, `TRANSPARENT_FOG (:92)`. Only
`FogPoint(const Point&) (:48–52)` and `FogRenderer (:62–120)` are right.

Two of the seven are **new**: `git diff 44c07ab9..HEAD -- core/FogRenderer.js` shows
`20–42 → 21–43` and `44–60 → 54–70`. The mechanism is visible in the tool: `check-oracle-cites`'s
`definitionSpans` (`scripts/check-oracle-cites.mjs:169–219`) only recognises a definition line that
contains `Name(`, so `struct FogMapData {` is invisible and the _constructor_ at `:21` becomes "the"
definition; for `FogPoint` the first such line is the delegating ctor at `:54`. The re-anchor then
moved two correct cites onto the tool's belief. This is the same instrument defect class as
`W17-S1-04`, one shape further on.

### W18-S2-04 — 18 cites are not on the declaration they name (P3, STALE)

Probe output (full list in §3's Oracle column). The four worst, each verified by opening both lines:

```
IniSpawn.js:238   /** IniSpawn (IniSpawn.h:77–120) … */     → :77 is `int SpecVarValue = 0;`, the class is :113
IniSpawn.js:30    /** CritterEntry (IniSpawn.h:18–56) */    → :18 is `#include "Region.h"`,  the struct is :52
OccupancyBitmap.js:101 /** NextSetFrom (OccupancyBitmap.h:75–98) */ → :75 is a doc line; the body is :98
WorldMap.js:583   /** WorldMapArray (WorldMap.h:165–184) */ → :165 is `FindNearestEntry` inside WorldMap; the class is :179
```

The rest are smaller (3–11 lines) and of two shapes: a cite landing on the `@class`/`@struct` doc
comment (`WorldMap.js:46/144/156`, `TileOverlay.js:25`, `SaveGame.js:23`,
`SaveGameAREExtractor.js:34`) and a cite landing on the constructor that shares a type's name
(`IniSpawn.js:79` VariableSpec `:108` vs struct `:104`, `AreaAnimation.js:81/93` where `operator=`
starts at `:17` and the copy ctor at `:46` but the cites say `:11` and `:38`).

Why the gate cannot see it: `definitionSpans` needs `Name(` (a `struct X {` line never matches), and
the `mentions` fallback accepts any range that _contains_ the identifier — a doc comment containing
`@class X` satisfies it. A one-line instrument change (also accept `class|struct|enum Name`) would
make this family impossible and would have prevented W18-S2-03's two regressions.

## §5 Verified clean (wave 19 need not re-read this)

**`core/IniSpawn.js` — whole file re-derived (closes wave-17 blind spot #1, the largest unread body).**
`ReadCreature` (`:429–560` ↔ `IniSpawn.cpp:357–529`): the 24-char `time_of_day` bit walk
(`(TimeOfDay ^ value) >>> 0`), `do_not_spawn`, the `h/H`→2 `m/M`→1 detail gate against the
dictionary's `Detail Level`, `disable_renderer`→`CF_DISABLE_RENDERER`, the `VarHasContext`
`SpecContext.Format("{:.6}")` fold, `spec_var_inc/value/qty`, `create_qty` defaulting to
`spec_qty`, the `sscanf("[%hhu.…]")` partial-match rule (0 matches → `ScriptName` +
`CF_CHECK_NAME` + `Spec.fill(255)`), `AssignScripts`, both flag tables with `area_diff_*`
defaulting **true** (inverted into the flag), and `CF_GOOD << i` over `DC_GOOD..DC_MURDER` with
`DeathCounters[i] = ps & 0xff`. `PrepareSpawnPoints` (`:381–428` ↔ `:210–291`): `point_select`
first char, the `No spawn points defined` ERROR, the `point_select_var` `::`-slice (context keeps
the whole string, var the tail — upstream's exact `Begin()+8`), `inc_spawn_point_index` gated on
`'i'`, `ignore_can_see`, `find_safest_point && !ignoreCanSee`, and the two `'e'`-only global reads.
`SelectSpawnPoint` (`:316–380` ↔ `:152–208`): the `'e'` early return, the safest-point walk with
`parsePointDef`'s 3-field/2-field split (orient written only on a 3-field match — the port's
`hasOrient`), `IsVisible` skip, the `IsZero` retry, `Roll(1,spawnCount,-1)` for `'r'`,
`CheckVariable % spawnCount` for `'i'`, `orient != -1 → Orientation2 != -1 → Roll(1,16,-1)`, and
both `SetPointVariable`/`SetVariable` save-backs. `SpawnCreature` (`:635–742` ↔ `:628–785`): the
spec-var gate both ways (`DiffCore` and the ar0203 `!specvar` rule), the `CF_IGNORECANSEE`/`IsVisible`
inversion, the `NO_DIFF_MASK` 1/2/4 switch with `diff_bit = 0` default, the `CHECK_NAME` vs
`GetObjectCount < TotalQuantity` split with the `i <= 8` field copy, `Roll(1,size,-1)`, the
`INC_INDEX` double-increment note, the `>>> 0` on `specvar + SpecVarInc`, the nine `SetSpec`
stats in order, `ClampToOrientation`, the empty-`ScriptName` guard, all seven `APP_*` counters
(`DC_GOOD/1/2/DC_MURDER`), the seven `SetScript` slots in order, and `SetDialog`.
`SpawnGroup` (`:578–598` ↔ `:787–815`): `interval && gameTime` gate with the `>>> 0` sum, `Schedule`
per critter, `SpawnCount` loop with `j === 0 || !(CF_HOLD_POINT)`, `lastSpawndate = gameTime`.
`InitialSpawn`/`ExitSpawn`/`CheckSpawn` (`:600–633` ↔ `:817–851`), incl. the party fan-out loop.
`RespawnNameless` (`:755–782` ↔ `:573–620`): finale → `Die` + `OpenPSTDeathWindow`, the `IsZero`
`JoinParty(JP_INITPOS)`, `Resurrect`, `SelectActor(…, SELECT_NORMAL)`, `NamelessState === 36 →
setStance(18 == IE_ANI_PST_START, CharAnimations.h:50)`, `RemoveEquippingEffects(0xffffffff)` when
the area changed, `MovePCs`, `Heal(0)`, the `NamelessVar` globals, `ChangeMap(nameless, true)`.
Header defaults match (`NamelessState = 35`, `SpawnMode = 0`, `SpecVarOperator = LESS_OR_EQUALS`,
`SaveSelected*Context = "GLOBAL"`). `boot.js:4756–4790` supplies every seam this file reads
(`JP_INITPOS`, `SELECT_NORMAL`, `checkVariable`, `getObjectCount`, `getCreature`,
`moveBetweenAreasCore`, `changeMap`, `timeStruct`, `openIni`), and `Map.loadIniSpawn` (`:3016–3036`
↔ `Map.cpp:2809–2817`) honours the `RESDATA_INI`/`WEDResRef` split with the caller's
`GFFlags.SPAWN_INI` gate (`Game.cpp:893–897`).

**`core/Map.js` — the tick, the render-prep and the pile/purge laws.** `updateScripts` (`:816–860`
↔ `Map.cpp:424–654`): `markNewFrame`, `has_pcs` scan, `GenerateQueues`/`SortQueues`,
`!has_pcs && !(MasterArea && !actors.empty())` return, `has_pcs → Update()` else `ProcessActions()`,
the `DF_FREEZE_SCRIPTS` return, `IsTimestopActive`/`SetTimestopOwner(nullptr)`, `time = game.Ticks`,
the reverse `queue[Priority::RunScripts]` walk with `GetCurrentArea() != this`, `TimeStoppedFor`,
`fxqueue.Cleanup()`, the `StateOverrideFlag|Time` + `STATE_HELPLESS` + (`RULES_3ED` && `race != 190`)
skip with `IF_JUSTDIED` NAND, `Update`/`UpdateActorState`/`SetSpeed(false)`, then `#updateMovement`;
then the Display-queue `Cleanup` walk, doors, containers, `#updateInfoPoints`, `UpdateSpawns`,
`GenerateQueues`, `SortQueues` — the order is upstream's.
`#updateMovement` (`:957–1000` ↔ `:530–563`): the backoff branch, the `radius =
ValidTarget(GA_CAN_BUMP) ? circleSize : circleSize2Radius()*4` rule, `GetActorInRadius(…, actor)`,
`DoStepForActor`, `UpdatePosCounter(lastPos == Pos)`, and the `lastPosTicks > 10 && InCutSceneMode()
&& !CAN_BUMP` NPCBump with `FX_DURATION_INSTANT_LIMITED` and `core->Time.round_sec`.
`#setPriority` (`:863–883` ↔ `:2395–2432`) incl. the `IF_ACTIVE` arm's unconditional visibility
check (the port keeps it _before_ the returns, as upstream does), `IE_ANI_TWITCH|DIE` → Display, the
`scheduled && (visible || ForceScriptCheck())` activate path, `ActorSpottedByPlayer`, and
`#recordVisibleHostile` (`:886–898` ↔ `:1704–1715`) with the `!RULES_3ED || !(MC_ENABLED)` negation
and the `IF_TRIGGER_AP` latch. (`Modified[IE_EA]` and `getStat(IE_EA)` are the _same_ table in this
port — `Actor.js:1789–1797` returns `this.Modified[id]`, and GemRB's `Actor::GetStat` returns
`Modified[…]` too — so the port's `getStat(IE_EA)` read is faithful, not a base/modified slip.)
`generateQueues`/`sortQueues` (`:911–935` ↔ `:2436–2472`): the reverse `while (i--)` with
`CheckOnDeath → deleteActor`, `priority >= Ignore` dropped, the descending-`Pos.y` sort (ties are
upstream-unstable, marked in-file), `hostilesVisible = hostilesNew`.
`#updateInfoPoints` (`:1054–1097` ↔ `:581–646`): the `wasActive` inversion, the `ST_TRIGGER`
short-circuit, `SetInTrap(index + 1)` (the 1-based `ipCount`), `CannotPassEntrance`, the
`InDialog → DialogNoAreaMove` display, the `_TRAP_USEPOINT` enter sound, and the trailing `Update()`.
`getNextAreaAnimation` (`:2811–2843` ↔ `:811–843`): the four corner vertices, the `> 150` midpoint
extension, `NotInFog ? IsVisible : IsExplored`. `purgeArea` (`:3159–3197` ↔ `:2025–2083`): the
`IF_JUSTDIED` mark, `SetMap(null)`, the `STATE_NOSAVE` → `MC_KEEP_CORPSE`/`removalTime`/`Persistent`
chain, the non-critical item sweep, `CleanupContainer` + `objectStencils.erase`, and the
`GetRandomWalkCounter`/`MC_IGNORE_RETURN`/`ValidTarget`/`HomeLocation` reset.
`moveVisibleGroundPiles` + `#mergePiles` (`:3040–3097` ↔ `:3157–3244`): the explored-pile merge, the
`i < 3` early return, the duplicate-reshuffle, and the `skipped`/`skipped = 1`/`if (!skipped)`
stacking tail. `getCursor` (`:2756–2766` ↔ `:3277–3288`), `getActor(index, any)` (`:1396–1405` ↔
`:2085–2098`, the `MustSave` filter), `fillExplored`/`exploreTile` (`:1513–1544` ↔ `:3012–3030`),
`changeMap` (`:1526–1541` ↔ `:3449–3468`).

**`core/FogRenderer.js::drawFog`** (`:148–227` ↔ `FogRenderer.cpp:46–108`): the `start`/`end` clamps
against `FogPoint(fogSize)`, `end = Clamp(FogPoint(vp.Maximum()) + FogPoint(2 + largeFog, …))`, the
`p0` origin arithmetic (incl. `largeFog * CELL_SIZE / 2`), and all four queue-flush sites —
`cell.x - unexploredQueue`, `cell.x - shroudedQueue`, the `else` arm's `++unexploredQueue` then
shroud flush, and the row tail's `x - (shroudedQueue + unexploredQueue)`. `FogPoint`'s truncating
`/32` and `operator+` are exact, and `isUncovered` is a byte test on the mask.

**`core/Region.js` primitives** (`:30–412` ↔ `Region.cpp:11–75`, `Region.h:88–137`):
`operator<` kept as the component-wise `<=` QUIRK (documented in-file), `IsWithinRadius`'s squared
compare, `IsWithinEllipse`'s bbox reject + `b²x² + a²y² ≤ a²b²r²`, `Point::operator/` as truncating
int division, `SearchmapPoint(Point)` truncation (negative quirk kept), `ToNavmapOrigin`/
`ToNavmapCenter` with the `+WIDTH/2` centre, `Size::Center`/`Size::Area` (`:209–221`) and `Region::Center` (`:318–321`) both present.

**`plugins/WMPImporter`'s writer** (limb for limb, `:233–300` ↔ `WMPImporter.cpp:184–398`):
`PutWorldMap`'s 8-byte signature + `count`/`offset` pair per stream; `PutMap`'s
`AreaEntriesOffset = WorldMapsOffset + count*184` then per-map `+= entries*240` / `links*216`; the
map header in upstream order (`MapResRef`, `Width`, `Height`, `MapNumber`, `AreaName` as a strref,
`unknown1/2`, entries count/offset, links offset/count, `MapIconResRef`, `Flags`, `endGarbage` 124 B);
`PutAreas`' 240-byte record (upper-cased `AreaName`/`AreaResRef`, `ScriptName` 32, `GetAreaStatus(true)`,
`pos.x/y` as dwords, 4×(index,count), 128 fill) and `PutLinks`' 216-byte record (5 upper-cased
`EncounterAreaResRef`, 128 fill); `putWorldMap`'s single/two-stream split with the memorised
`WorldMapsOffset1/2` and a DEBUG line when nothing was memorised.

**`plugins/SAVImporter` — whole file** (`:48–245` ↔ `SAVImporter.cpp:16–124`): the `"SAV V1.0"`
signature, the `fnlen`-including-NUL name read (`slice(0, -1)`), the `.are`-suffix register
(`dot === filename.length - 4`) vs the `CacheCompressedStream` branch, no inflate during the index
pass, `CreateArchive`'s 8 bytes, `AddToSaveGame`'s name/inflated-size/`0xcdcdcdcd` placeholder/
patch-the-real-length sequence (`Pos2 - Pos - 4` ≡ `compressed.length`), and
`AddToSaveGameCompressed`'s 4 KiB copy loop. The `areLocations` key casing is **safe on the load
path**: `parseSav` stores entries under `filename.toLowerCase()` and `createAREExtractor` iterates
those keys, so `registerLocation` receives `ar0602` — the same key `createSavedResourceSource` looks
up and `ResRef`'s lowercasing provides upstream.

**`plugins/WEDImporter.getDoorIndices`/`readDoor`** (`:301–345` ↔ `WEDImporter.cpp:219–252`): the
`0x1A` header scan, the `stricmp` name compare, the `Found door without WED entry!` ERROR + null,
the tile-cell read at `DoorTilesOffset + tileStart*2`, and — the trap — the **`bool& BaseClosed`
out-param is carried** as `{tiles, baseClosed: DoorClosed != 0}`.

**`core/SaveGameIterator.js`'s save path** (`:246–292` ↔ `SaveGameIterator.cpp:575–626`,
`:360–465` ↔ `:633–714`): the ordering `savegame.2da` row → `PruneQuickSave` (mqs only) → `CanSave`
→ slot scan → `CreateSavePath` → `DoSaveGame` → feedback; `index = 7` then `rowCount + 1` then
`max(saveID) + 1`; `index--` before the `DirExists` loop; the `isRunningSaveGame → createCacheBlob`
order ahead of `DeleteSaveGame`; `CreateSavePath`'s `DelTree` before `MakeDirectory`.

**Wave-17 S2 rows, spot-checked (all 8; the brief asks 4–8):**

- **W17-S2-01** (IWD2 `AlternatePoint` cannot round-trip, P2) — **confirmed fixed**.
  `AREImporter.js:763–770` now carries `altPoint: point(ip.AltPoint)` per info point and
  `:922` sets `hasIwd2Scriptname: hasFeature(GFFlags.IWD2_SCRIPTNAME)`; `AREFormat.js:1025`
  reads it and `:1231–1236` writes `u32(x).u32(y).pad(28)` **in upstream's position** — it is the
  `PutRegions … WriteFilling(36)` slot _before_ the `INFOPOINT_DIALOGS` tail
  (`AREImporter.cpp:2149–2160`). The record length is unchanged on both layouts.
- **W17-S2-02** (false history claim) — **partially fixed**: the round number is now r1766 but the
  "was stale" claim still contradicts it → filed as **W18-S2-05**.
- **W17-S2-03** (`TileMap` `UseAsLibrary` gate dead) — **confirmed fixed**:
  `boot.js:4966` now passes `new TileMap({ services: { useAsLibrary: Boolean(config.UseAsLibrary) } })`,
  so `TileMap.js:233–238`'s third gate matches `TileMap.cpp:224–238`.
- **W17-S2-04** (missing `Map::UpdateScripts` debug log) — **confirmed fixed**:
  `Map.js:963–971` emits `logDebugPathfinder("Map::UpdateScripts", "{}: backoff expired at {}, re-pathing to {}", …)`
  before `#newPath`, matching `Map.cpp:530–537`. (The `{}` arguments are formatted as `"x.y"`
  strings rather than upstream's `Point` formatter — a debug-only presentation fold, acceptable.)
- **W17-S2-05** (WMP writer's hard-coded `16`) — **confirmed fixed and correct**: `putMap(maps,
mapsOffset)` writes the memorised word and derives `areaEntriesOffset = mapsOffset + maps.length*184`,
  exactly `PutMap`'s `WorldMapsOffset + count * 184` (`WMPImporter.cpp:315–323`); the fallback logs
  instead of guessing; `parseWmp` keeps `mapsOffset2` from the second stream (`WMPImporter.cpp:45–52`).
- **W17-S2-06** (undocumented spawn-group guard) — **confirmed fixed**: `Spawn.js:36–39` states the
  deviation and its reason.
- **W17-S2-07** (two-sided bare cite in `AreaAnimation.js`) — **regressed**: the notation now
  fabricates an oracle cite → **W18-S2-01**.
- **W17-S2-08** (`AreaView.js` header promised less than the file does) — **confirmed fixed**:
  `core/Video/AreaView.js:1–12` now states day/extended-night, static floor at frame 0, water frames
  for the 15 fps recomposite, and what is _not_ baked (non-water frame playback, wall occlusion).

Also confirmed: **W16-S2-01/-03/-05/-06** and **W17-S1-02** (`getStoredFileSize`) still hold — the
`RULES_3ED` block sits at the right nesting level, the song list defaults to `0`, an odd
`TilesSectionLen` logs and loads with upstream's stride, and `Interface.js:1693` now falls back to
`gamStoredFileSize` so the `storedSize <= 0` refusal is reachable.

## §6 Blind spots (the wave-19 work list for this slice)

1. **`core/PathFinderScheduler.js` (399 JS lines) vs `core/PathFinderScheduler.cpp` (1 066)** — the
   thread model is folded (single-threaded `immediate` mode, `#dispatchNext`, `#captureSnapshots`),
   and no wave has ever read the fold. `GetOrCreateTraversabilityData` (`PathFinderScheduler.cpp:56–63`)
   has no port-named counterpart; `Sync`'s frame bookkeeping (`currentSyncFrameNumber`,
   `lastRequestFrameNumber`, `lastCacheUpdateFrameNumber`, `:51–54`) and the snapshot-version
   invalidation (`traversabilityCacheDataSnapshotVersion`) are the parts most likely to hide a
   stale-path bug. Needs a whole-file read plus the `TraversabilityCache` side.
2. **`core/PathFinder.js`'s `FindPath` body (`:700–974`)** — wave 17 verified the fixup tables,
   `scaleDeltas`/`normalizeDeltas`, the radius-0 branch and the entry/exit only. The repair loop,
   the `openPoints`/`closedPoints` bookkeeping and the `BucketPriorityQueue` interaction
   (`PathFinder.cpp:640–1034`) are unread in every wave to date.
3. **`FogRenderer.js`'s cell raster** (`:230–575`: `drawExploredCell`, `drawVisibleCell`,
   `drawFogCellByDirection*`, `drawFogSmoothing`, `drawVPBorders`, `fillFog`,
   `setFogVerticesByOrigin`) — `DrawFog`'s loop is now verified but the per-cell drawing it drives
   is not; the vertex-order/BAM-flag coupling (`BAM_FLAGS`, `Direction`) is exactly where a mirrored
   fog tile would hide, and it is the file with the worst cite record (W18-S2-03).
4. **`plugins/GAMImporter/GAMImporter.js:1100–1376`** (`writeActors`, `PutMaze`, `putGame`) — only
   `gamStoredFileSize` was read this wave. The per-layout actor record (`PCSize` 0x160/0x168/0x340
   vs `GAMImporter.cpp:596–620`) and the `KillVarsCount`/`HAS_KAPUTZ` rule were never re-derived
   against the oracle; `W16-S2-02`'s "unreachable" closure rests on that. **One concrete question to
   settle first:** the familiar block. Upstream's sizing is `if (GetBeastsINI()) += BESTIARY_SIZE;`
   then `if (version != PST) += 9*8 + 82*4` (`GAMImporter.cpp:646–656`), i.e. a PST save is sized
   BESTIARY-sized, while `serializeGam` advances the cursor by
   `FAMILIAR_SIZE + (beasts ? BESTIARY_SIZE : 0)` for every version (`GAMImporter.js:1277–1278`).
   If the port's PST writer really emits the 400-byte familiar record, a PST GAM's `GlobalOffset`
   lands 400 bytes later than upstream's — self-consistent for the port's own reader, but not
   upstream's layout. I could not settle it without reading the last 250 lines, so it is a question,
   not a row.
5. **`core/TileProps.js` + `core/TraversabilityCache.js`** — unchanged since `c5339b1c`, census-only
   in waves 16–18. `querySearchMap`/`postProcessRadiusFlags` feed every pathfinder fixup, so a
   single mis-mapped bit is a silent walkability bug.
6. **`core/Polygon.js` + `core/Geometry.js`** (`Polygon.cpp` 369 lines vs 181 JS) — `PointBehind`,
   the ray/segment tests and `Distance` are shared by the wall stencil and `wallsIntersectingRegion`
   (both verified in wave 17 _on the assumption_ that these primitives are right). Never read.
7. **My own probe is unverified on 11 of its 29 rows** — I hand-read 18 and dropped 11 as false
   positives of my pattern, but the pattern's blind spots (a cite that names a macro, a cite to a
   `.py` file, a `//` sub-line pointer) mean W18-S2-04's census is a floor, not a total. The
   instrument fix proposed in §4 would settle it mechanically.
8. **No live probe.** Per the brief nothing was booted, so every impact statement here is a
   code-path argument. In particular W18-S2-01's false cite and W18-S2-03's ctor-anchored type
   cites want nothing more than the oracle files — but the _behavioural_ clean verdicts in §5
   (IniSpawn's PST spawn pipeline, `RespawnNameless`, the SAV index) have never been exercised
   against a real PST/IWD2 install in any wave.
