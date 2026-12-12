# S2 — the world: Game/Map, area formats (ARE/WED/TIS/WMP/GAM/SAV), pathfinding, spawns, persistence

- **Tree state:** branch `truthfulness-sweep`, HEAD **`56df0800` (r2202)**, working tree **clean**
  (`git status --short` empty). Verified before any read; re-checked at write time.
- **Oracle:** `_blobs_/gemrb-master/gemrb/` @ `cf82209b9b668ffb3ff888dc64080214044cc304`, cited
  relative to `gemrb/`.
- **Scope (the files I owned, all read-only):**
  `packages/engine/src/core/{Game,Map,MapMgr,MapReverb,WorldMap,IniSpawn,Geometry,Polygon,
OccupancyBitmap,BucketPriorityQueue,PathFinder,PathFinderRequest,PathFinderScheduler,
PathFinderWorker,FogRenderer,TileMap,Bitmap,Tile,TileOverlay,TileProps,TraversabilityCache,
Searchmap,AreaAnimation,Light,SaveGame,SaveGameAREExtractor,SaveGameIterator,SaveGameMgr}.js`,
  `core/Scriptable/{Scriptable,Door,Container,InfoPoint,Highlightable}.js` (area/entity-load half
  only), and `plugins/{AREImporter/{AREImporter,AREFormat},WEDImporter,TISImporter,WMPImporter,
GAMImporter,SAVImporter,CREImporter,ITMImporter,PROImporter,BIFImporter}`.
  **`BIFFiles` does not exist** in the oracle (`plugins/` has `BIFImporter`, whose port exists at
  `plugins/BIFImporter/BIFImporter.js`); I audited that instead.
- **Probes (read-only, parked, not applied):** `grb-tmp/audit19/s2-census.mjs` (the per-file
  oracle-definition vs engine-name census). Nothing else was created, edited or deleted.

## §1 Verdict

**This slice is a faithful port: 0 P0, 0 P1, 1 P2, 4 P3.** I completed the two blind spots no wave
had ever opened — `PathFinder.FindPath`'s whole body and `PathFinderScheduler`'s thread fold — and
both hold: the generation-stamped A*/Theta* search, `StepCost`/`getHeuristic` float ordering, the
`dxAdjacent` neighbour order, the `BucketPriorityQueue` chunk pool **including its load-bearing
tie-break** (lowest cost, then chain order), the immediate-mode `ClearSearchMapFor`/`BlockSearchMapFor`
pair, the worker-side repaint on the private props copy, `canRePathIgnoringActors`, and the
`originFrame`/`requestExpirationFrames` expiry all match limb for limb.

**The one substantive defect is a missing seam in persistence**: `SaveGameIterator` reads
`this.services.savePath` at four sites and **nothing in the tree supplies it**, so `config.SavePath`
(which `InterfaceConfig.js:262` computes, and which upstream reads at `SaveGameIterator.cpp:267/323/553/674`)
never reaches a save path. The port writes `pathJoin("", "save")` and works only because the Node host's
root happens to be `GamePath`, which is `SavePath`'s default.

The remaining four rows are one documentation defect (the ARE load-order comment misdescribes upstream's
order **and** the code's own order), one narrow writer gap (a classic `GAMEV1.1` GAM cannot be re-saved),
and two order-of-operations drifts in the scheduler's cache-refresh gate that need live timing to size.

Residual risk is thin and named in §6: `FogRenderer`'s per-cell raster, `TraversabilityCache`'s
token grid, `Polygon`/`Geometry`'s primitives, and `TileMap`'s body remain census-only.

## §2 Coverage

Depth: **deep** = branch-by-branch against the oracle this wave; **medium** = the named regions plus
their callers; **mechanical** = census/cite/offset check only. "defs" is my probe's count of
`Class::Method` definitions across the row's oracle files; every `missing` name was then hand-checked
against the port for a fold/rename, and the fold is named where it exists.

Instrument baseline re-derived this wave (all with `--max-old-space-size=1024`):
`port-methods --audit` = **1 259/1 259, 0 missing** (20 class-based files only — most of this slice is
outside its reach, hence the probe); `check-oracle-cites` = **21 605 cites, 7 921 named, 0 off their
definition, 0 stale**; `check-bare-cites --check` = 6 815 spans / 506 files, **28 suspects (ceiling 29)**;
`engine-purity` = 0 error / 0 warning; `port-depth --check` = **0 drifted, 0 unmeasured**;
`check-found-issues` = 0 problems (live 170 rows, archive 424).

| #   | Engine file (loc)                                                        | Oracle file(s)                                         | Census                                                                                                                                                                                                                                                          | Depth                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Result            |
| --- | ------------------------------------------------------------------------ | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| 1   | `core/Game.js` 2228                                                      | `core/Game.cpp` 2621 + `.h` 507                        | probe defs=98, name-missing 1 (`~Game`)                                                                                                                                                                                                                         | medium — `loadMap` (1971–2011) vs `:847–902`, `placePersistents` (499–520) vs `:828–844`, `advanceTime` (975–1022) vs `:1429–1513`, `restParty`'s heal-only gate (937–972) vs `:1930–1969`                                                                                                                                                                                                                                                                                       | clean             |
| 2   | `core/Map.js` 3491                                                       | `core/Map.cpp` 3517 + `.h` 646                         | probe defs=140, name-missing 1 (`~Map`)                                                                                                                                                                                                                         | **deep** this wave on `addActor`/`removeActor`/`clearSearchMapFor`/`blockSearchMapFor`/`getBlocked`/`getBlockedTile`/`getBlockedInRadius`/`calculateImmediatePath`/`findPath`/`pathFinderOptions` (1239–1400); the tick/render/pile laws inherited from wave 18's §5                                                                                                                                                                                                             | clean             |
| 3   | `core/MapMgr.js` 38                                                      | `core/MapMgr.h` 37                                     | probe defs=0 (abstract)                                                                                                                                                                                                                                         | mechanical — unchanged since `c5339b1c`                                                                                                                                                                                                                                                                                                                                                                                                                                          | clean             |
| 4   | `core/MapReverb.js` 237                                                  | `core/MapReverb.cpp/.h`                                | probe defs=0 (fold)                                                                                                                                                                                                                                             | mechanical — not re-read (no churn)                                                                                                                                                                                                                                                                                                                                                                                                                                              | not re-derived    |
| 5   | `core/WorldMap.js` 626                                                   | `core/WorldMap.cpp` 564 + `.h` 202                     | probe defs=19, missing 0                                                                                                                                                                                                                                        | mechanical — wave-17 deep verdict inherited; only the r2202 cite re-anchors changed                                                                                                                                                                                                                                                                                                                                                                                              | clean             |
| 6   | `core/IniSpawn.js` 782                                                   | `core/IniSpawn.cpp` 851 + `.h` 153                     | probe defs=14, name-missing 1 (`IniSpawn`=ctor)                                                                                                                                                                                                                 | mechanical — wave-18 §5 whole-file re-derivation inherited (PST nameless/spawn machinery)                                                                                                                                                                                                                                                                                                                                                                                        | clean             |
| 7   | `core/Geometry.js` 248                                                   | `core/Geometry.cpp` 252 + `.h`                         | probe defs=0 (file-scope functions)                                                                                                                                                                                                                             | mechanical — `distance`/`squaredDistance`/`area2` read at the `PathFinder` call sites only                                                                                                                                                                                                                                                                                                                                                                                       | not re-derived    |
| 8   | `core/Polygon.js` 181                                                    | `core/Polygon.cpp` 369                                 | probe defs=0 (fold)                                                                                                                                                                                                                                             | mechanical — unchanged since `c5339b1c`                                                                                                                                                                                                                                                                                                                                                                                                                                          | not re-derived    |
| 9   | `core/OccupancyBitmap.js` 120                                            | `core/OccupancyBitmap.h` 183                           | probe defs=0 (template)                                                                                                                                                                                                                                         | **deep** — `set`/`reset`/`test`/`nextSetFrom`/`clearRange` (58–119) vs `:68–118`, incl. the `MaskFrom(p>=64)=0` and `from>=SLOTS` limbs                                                                                                                                                                                                                                                                                                                                          | clean             |
| 10  | `core/BucketPriorityQueue.js` 244                                        | `core/BucketPriorityQueue.h` 283/316                   | probe defs=0 (header class)                                                                                                                                                                                                                                     | **deep (whole file)** — `reserve`/`push`/`pop`/`clear`/`takeChunk`/`freeChunk`/`insert`/`detach` vs `:48–283`                                                                                                                                                                                                                                                                                                                                                                    | clean             |
| 11  | `core/PathFinder.js` 974                                                 | `core/PathFinder.cpp` 1034 + `.h` 455                  | probe defs=22, missing 0                                                                                                                                                                                                                                        | **deep** — `FindPath` body (392–608) vs `:293–610`; `buildPath` vs `:550–603`; `getBlockedInRadiusTile` vs `:712–762`; `accumulateAlongTheLine` vs `:766–794`; `isVisibleLOS`/`isLineWalkable`/`isWalkableTo`/`getBlockedInLine*` vs `:796–867`; the 256-entry fixup tables vs `PathFinder.h:164–224`; `LineActorBlockingData.blocks` vs `:274–287`; `neighbors` vs `dxAdjacent/dyAdjacent` (`:46–47`); `fixedDistance` vs `StepCost` (`:90–95`) and `getHeuristic` (`:414–424`) | clean             |
| 12  | `core/PathFinderRequest.js` 72                                           | `core/PathFinderRequest.h` 281                         | probe defs=0 (header)                                                                                                                                                                                                                                           | **deep (whole file)** — priorities (`:51–59`), builder defaults (`:78–174`), `CreateNextId` (`:199–224`)                                                                                                                                                                                                                                                                                                                                                                         | clean             |
| 13  | `core/PathFinderScheduler.js` 399                                        | `core/PathFinderScheduler.cpp` 1066 + `.h` 416         | probe defs=17, name-missing 5 (**all folds**)                                                                                                                                                                                                                   | **deep (whole file)** — `requestPath` vs `:65–109`, `cancelPath`/`isRequestLive`/`isPathCalculated`/`takeCalculatedPath`/`takeCompletedRequest`/`removeFoundPath` vs `:112–185`, `drainCompletedPathsEarly` vs `:306–338`, `sync` vs `:341–706`, `#captureSnapshots` vs `:640–689`, `#dispatchNext` vs `:921–969`, `#run` vs `:975–1063`, `onMapDeletion` vs `:709–764`                                                                                                          | **W19-S2-04**     |
| 14  | `core/PathFinderWorker.js` 92                                            | fold (`PathFinderScheduler.cpp:788–819`, `:1021–1063`) | probe defs=17 (**all folds**)                                                                                                                                                                                                                                   | **deep (whole file)** — `calculateRequestedPath` ≡ `PerformPathCalculation` incl. the `canRePathIgnoringActors` retry; `calculateQueuedPath` ≡ the worker repaint; `tilePropsOf` ≡ `OwningTileProps::MakeEmpty`                                                                                                                                                                                                                                                                  | clean             |
| 15  | `core/FogRenderer.js` 575                                                | `core/FogRenderer.cpp` 429 + `.h` 126                  | probe defs=16, name-missing 1 (`FogRenderer`=ctor)                                                                                                                                                                                                              | medium — `BAM_FLAGS` array (81–94) vs `FogRenderer.h:89–94`, `loadFogSprites` (522–544) vs `:17–35`, `convertFogPointToScreen`/`isUncovered`; the cell raster (230–520) **not** re-read (§6)                                                                                                                                                                                                                                                                                     | clean (raster §6) |
| 16  | `core/TileMap.js` 356                                                    | `core/TileMap.cpp` 362 + `.h` 94                       | probe defs=21, name-missing 1 (`~TileMap`)                                                                                                                                                                                                                      | mechanical — wave-18 medium verdict inherited                                                                                                                                                                                                                                                                                                                                                                                                                                    | not re-derived    |
| 17  | `core/Bitmap.js` 76                                                      | `core/Bitmap.h`                                        | probe defs=0                                                                                                                                                                                                                                                    | mechanical — `getAt`/`setPoint`/`fill`/`data` read as `FogRenderer`'s callees only                                                                                                                                                                                                                                                                                                                                                                                               | not re-derived    |
| 18  | `core/Tile.js` 33 · `TileOverlay.js` 111 · `Searchmap.js` 208            | `Tile.h` · `TileOverlay.cpp/.h` · `TileProps.h`        | probe defs=4/0                                                                                                                                                                                                                                                  | mechanical — unchanged since `c5339b1c`                                                                                                                                                                                                                                                                                                                                                                                                                                          | clean             |
| 19  | `core/TileProps.js` 310                                                  | `core/TileProps.cpp` 245 + `.h` 160                    | probe defs=9, name-missing 2 (`TileProps`=ctor, `pixelFormat`=static data)                                                                                                                                                                                      | medium (closes half of wave-18 §6 #5) — `querySearchMap` (240–243) vs `:106–120`, both `paintSearchMap` limbs (246–263) vs `:124–175`, `copyFrom` (274–279) vs `:177–180`, the `PathMapFlags`/mask constants vs `:25–55`                                                                                                                                                                                                                                                         | clean             |
| 20  | `core/TraversabilityCache.js` 312                                        | `core/TraversabilityCache.cpp` 333 + `.h` 208          | probe defs=2                                                                                                                                                                                                                                                    | mechanical — the token constants and `ActorFootprint.covers` read against `LineActorBlockingData.blocks` only (§6)                                                                                                                                                                                                                                                                                                                                                               | not re-derived    |
| 21  | `core/AreaAnimation.js` 249                                              | `core/AreaAnimation.cpp` 185 + `.h` 91                 | probe defs=8, name-missing 1 (`AreaAnimation`=ctor)                                                                                                                                                                                                             | medium — `initAnimation` (116–130) vs `:51–65` (W18-S2-01 spot-check)                                                                                                                                                                                                                                                                                                                                                                                                            | clean             |
| 22  | `core/Light.js` 82 · `SaveGame.js` 115 · `SaveGameMgr.js` 38             | `Light.cpp/.h` · `SaveGame.h` · `SaveGameMgr.h`        | probe defs=0                                                                                                                                                                                                                                                    | mechanical — unchanged                                                                                                                                                                                                                                                                                                                                                                                                                                                           | clean             |
| 23  | `core/SaveGameAREExtractor.js` 191                                       | `core/SaveGameAREExtractor.cpp` 160 + `.h`             | probe defs=8, name-missing 1 (`SaveGameAREExtractor`=ctor)                                                                                                                                                                                                      | mechanical — wave-18 medium verdict inherited (key casing re-checked: `parseSav` lowercases, `registerLocation` receives `ar0602`)                                                                                                                                                                                                                                                                                                                                               | clean             |
| 24  | `core/SaveGameIterator.js` 683                                           | `core/SaveGameIterator.cpp` 714 + `.h`                 | probe defs=7, missing 0                                                                                                                                                                                                                                         | **deep** on `#rescanSaveGames` (194–225), `createSaveGameAtIndex` (246–292), `#pruneQuickSave` (302–345), `createSaveGame` (350–420), `#writeSlot`/`createSavePath` (435–470), `deleteSaveGame` vs `:262–299, 573–625, 342–382, 633–714, 551–570, 706–714`                                                                                                                                                                                                                       | **W19-S2-01**     |
| 25  | `core/Scriptable/{Scriptable,Door,Container,InfoPoint,Highlightable}.js` | same-named `.cpp/.h`                                   | probe defs=65/23/13/12/12, missing 0 (+3 ctor names)                                                                                                                                                                                                            | mechanical — the area/entity-load half is read in `AREImporter.importArea`; the `Door`/`Container`/`InfoPoint` bodies are S3's                                                                                                                                                                                                                                                                                                                                                   | censused          |
| 26  | `plugins/AREImporter/AREImporter.js` 980                                 | `AREImporter.cpp` 2620 + `.h`                          | probe defs=42, name-missing 33 (**folds**: `Import`+`GetMap`→`importArea`, `Get*`→`AREFormat` parsers, `Put*`→`serializeAre`)                                                                                                                                   | **deep** on `importArea`'s object order (200–600) vs `:1487–1636`, the `RULES_3ED` actor block (439–470) vs `:1137–1161`, `exportArea` head (600–640)                                                                                                                                                                                                                                                                                                                            | **W19-S2-03**     |
| 27  | `plugins/AREImporter/AREFormat.js` 1455                                  | `AREImporter.cpp`                                      | probe defs=42 (**all folds** into per-section readers/writers)                                                                                                                                                                                                  | mechanical this wave (wave-18 deep inherited); re-checked the `GetSpawnPoint` stride 0xC8 (671–700) and the `hasIwd2Scriptname`/`altPoint` writer slot                                                                                                                                                                                                                                                                                                                           | clean             |
| 28  | `plugins/WEDImporter/WEDImporter.js` 568                                 | `WEDImporter.cpp` 413 + `.h`                           | probe defs=11, name-missing 7 (**folds**: `Open`→`parseWed`, `ReadWallPolygons`→`buildWallPolygons`/`wallPolygonFromRecord`, `Closed/OpenDoorPolygons`+`GetDoorPolygonCount`+`MakeGroupFromTableEntries`→`buildPolygonTable`, `GetWallGroups`→`readWallGroups`) | **deep** — header (106–140) vs `:26–70`, `buildPolygonTable` (424–475) vs `:192–215, 340–361`, `readDoor`/`getDoorIndices` (301–345) vs `:219–252`                                                                                                                                                                                                                                                                                                                               | clean             |
| 29  | `plugins/TISImporter/TISImporter.js` 334                                 | `TISImporter.cpp` 216 + `.h`                           | probe defs=6, name-missing 5 (**folds**: `Open`→`parseTis`, `GetTile(int)`→`getTileSprite`, `GetTilePVR`+`Blit`→`#decodeTilePvr`, `GetTilePaletted`→the paletted branch)                                                                                        | medium — header/`pvrRef`/`pvrzName`/`getTileSprite` (74–190) vs `:22–200`                                                                                                                                                                                                                                                                                                                                                                                                        | clean             |
| 30  | `plugins/WMPImporter/WMPImporter.js` 306                                 | `WMPImporter.cpp` 398 + `.h`                           | probe defs=12, name-missing 9 (**folds**: `Open`→`parseWmp`, `Put*`→`putMap`/`putWorldMap`)                                                                                                                                                                     | mechanical — wave-18 limb-for-limb writer verdict inherited                                                                                                                                                                                                                                                                                                                                                                                                                      | clean             |
| 31  | `plugins/GAMImporter/GAMImporter.js` 1376                                | `GAMImporter.cpp` 1261 + `.h`                          | probe defs=22, name-missing 18 (**folds**: `GetStoredFileSize`→`gamStoredFileSize`, `Put*`→`serializeGam`/`writeMaze`, `GetPCStats`→`actorLayout`)                                                                                                              | **deep** — `resolveGamVersion` (30–56) vs `:28–64`, `signatureOf` vs `:765–773`, `gamStoredFileSize` (1214–1237) vs `:568–677`, `serializeGam`'s offset cursor + `PutFamiliars` limb (1276–1372) vs `:568–664, 1164–1182`, `putGame` guard (391–398) vs `:1186–1193`                                                                                                                                                                                                             | **W19-S2-02**     |
| 32  | `plugins/SAVImporter/SAVImporter.js` 245                                 | `SAVImporter.cpp` 128 + `.h`                           | probe defs=4, name-missing 2 (**folds**: `DecompressSaveGame`→`parseSav`, `AddToSaveGameCompressed`→the single `stream.write` in `addToSaveGame`)                                                                                                               | medium — `parseSav` (56–140), `createArchive` (217–218), `addToSaveGame` (229–244) vs `:16–128`                                                                                                                                                                                                                                                                                                                                                                                  | clean             |
| 33  | `plugins/CREImporter` · `ITMImporter` · `PROImporter` · `BIFImporter`    | same-named `.cpp/.h`                                   | probe name-missing 33/3/2/1 (**all folds**; the BIF one is `~BIFImporter`)                                                                                                                                                                                      | census only — outside the byte-level remit of this slice's report, and S3 owns `CREImporter`                                                                                                                                                                                                                                                                                                                                                                                     | censused          |

**What I did not read this wave** (honest list): `FogRenderer`'s cell raster (`:230–520`),
`TraversabilityCache`'s body, `TileMap`, `MapReverb`, `Polygon`, `Geometry`, `Bitmap`, and
`IniSpawn`/`WorldMap`/`WMPImporter`/`AREFormat` bodies — all unchanged since `c5339b1c`/`44c07ab9`
or re-derived by waves 17–18; their verdicts are **inherited**, and each is marked as such above.

## §3 Findings

| #         | Sev | Kind   | Port (file:line)                                                     | Oracle cite                                         | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Conf. |
| --------- | --- | ------ | -------------------------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| W19-S2-01 | P2  | GAP    | `core/SaveGameIterator.js:195, 302, 389, 453`                        | `core/SaveGameIterator.cpp:267, 323, 345, 553, 674` | **`config.SavePath` never reaches the save subsystem.** All four sites read `this.services.savePath ?? ""`, and no builder in the tree supplies `savePath` — so it is always `""` and every slot path is `pathJoin("", SaveDir())` = the bare relative `"save"`. Upstream joins `core->config.SavePath`. The default coincides only because `SavePath` defaults to `GamePath` (`InterfaceConfig.cpp:297`) and the Node host's root happens to be `GamePath`; a configured `Save Path=` is silently ignored, and a read-only `GamePath` makes every save fail at `makeDirectory`.                                                                                                                                                                                                                                                                                                                                                                                       | `grep -rn savePath packages/engine/src apps packages/platform-node/src` → 4 reads in `SaveGameIterator.js` (+ two `dist/` build artefacts) and **no writer**; `boot.js:7366–7377` builds the iterator's bag with `prefix/worldMapName/enhancedEdition/time/tokens/getString/getStringReference` only; `InterfaceConfig.js:262` computes `config.SavePath`; `apps/cli/index.js:59` mounts `NodeFilesystem(gamePath)` so `"save"` resolves under `GamePath` | high  |
| W19-S2-02 | P3  | GAP    | `plugins/GAMImporter/GAMImporter.js:391–398, 1219–1223`              | `GAMImporter.cpp:584–606, 1186–1193`                | **A classic BG GAM can be read but not written.** `putGame` and `gamStoredFileSize` both refuse anything but BG2/TOB/PST, so a `GAMVersion.BG` game (`GAMEV1.0`, or `GAMEV1.1` without `SOUNDFOLDERS`/`HAS_KAPUTZ` — the ToTSC path the reader accepts at `:33–54`) gets `-1` from the sizer and a failed write. Upstream sizes it (PCSize 0x160, `FamiliarsOffset = 0` at `:645–646`, no saved-loc block) and writes it. The refusal itself is deliberate and documented, but the doc comment lists the refused families as "GemRB's own extended layout, IWD, IWD2" and omits BG, so the record understates the set.                                                                                                                                                                                                                                                                                                                                                 | read `GAMImporter.js:384–398` (doc + guard) and `:1214–1230`; oracle `:584–606` (the version switch incl. `case GAMVersion::BG`), `:640–664` (`FamiliarsOffset`/saved-loc branches), `:1186–1249` (`PutGame`); `GAMVersion.BG = 10` at `core/versions.js:15`; `signatureOf` (`:59–62`) reproduces upstream's `GAMEV1.1` for BG                                                                                                                            | high  |
| W19-S2-03 | P3  | STALE  | `plugins/AREImporter/AREImporter.js:262–263` (order), `:282` (tiles) | `AREImporter.cpp:1529–1636`                         | **The area load-order comment is wrong twice.** It claims "Object order follows GemRB GetMap: script, regions, containers, doors, actors, animations, entrances, variables, notes, door state". Upstream is infoPoints (`:1531`), containers (`:1536`), doors (`:1541`), spawnpoints (`:1546`), actors (`:1555`), animations (`:1562`), entrances (`:1569`), variables (`:1586`), ambients (`:1598`), automap notes (`:1604`), traps (`:1609`), tiles (`:1616`), explored bitmap (`:1621`), wallgroups (`:1627`), door state (`:1629`). The list omits infoPoints/spawnpoints/ambients/traps, and the code mounts **tiled objects 2nd** (`:282`) where upstream mounts them 12th. No behavioural divergence was provable — the families land in separate lists (`TileMap.containers`, `Map.spawns`, `Map.entrances`) and the explored bitmap/wallgroups are mounted from `areaEntities` at `Map.js:394–399`/`:2033` — so this is a truthfulness row, not a parity one. | read `AREImporter.js:200–340, 560–600`; oracle `:1525–1636` whole; `Map.js:357, 381, 394–399, 2033` for the construction-time mounting; `check-oracle-cites` passes because the range does contain the calls                                                                                                                                                                                                                                              | high  |
| W19-S2-04 | P3  | PARITY | `core/PathFinderScheduler.js:249–263`                                | `PathFinderScheduler.cpp:449–452, 479–482`          | **The traversability-cache refresh gate is a different law.** Upstream refreshes when `lastRequestFrameNumber >= lastCacheUpdateFrameNumber` — "any request arrived at or after the last refresh", which is also true on the **first** `Sync` (`0 >= 0`) and for one frame after traffic stops. The port refreshes only when `this.#incoming.size` is non-zero, i.e. a request arrived since the previous `Sync`. The port's token grid can therefore be one frame staler at session start and after a lull. Mechanism is proven by reading both gates; the _impact_ is a one-frame staleness of actor occupancy in a path query and needs live timing to size, so it is filed at P3 rather than P2.                                                                                                                                                                                                                                                                   | read `PathFinderScheduler.js:249–271`; oracle `:444–452` (`const bool shouldSyncCache = …`), `:479–482` (`for (auto* map : allMaps) map->UpdateTraversabilityCache()`), `:659–661` (`lastCacheUpdateFrameNumber = currentSyncFrameNumber`)                                                                                                                                                                                                                | high  |
| W19-S2-05 | P3  | PARITY | `core/PathFinderScheduler.js:125–130`                                | `PathFinderScheduler.cpp:66–91, 520–547`            | **`RequestPath`'s "drop the previous request from this instigator" limb is applied eagerly.** Upstream only _schedules_ the cancel for entries already in `scheduledQueue` (`cancelledQueue.push_back`, `:87–90`) and applies it in the next `Sync` (`:520–547`); the id stays live until then. The port deletes the entry from `#scheduled` in place, so `isRequestLive(oldId)` flips to false immediately. Harmless today — `Movable` only ever queries its newest id — but it is the one place the fold is not observably equivalent, and the scheduler model is new to a wave.                                                                                                                                                                                                                                                                                                                                                                                     | read `PathFinderScheduler.js:125–135`; oracle `:66–90` (incoming erase + scheduled cancel), `:112–135` (`CancelPath`), `:520–547` (1.2/1.3 applying `cancelledQueue`); consumers compared at `Movable.js:374–408, 541–552` vs `Movable.cpp:167, 341–347, 650, 693–707`                                                                                                                                                                                    | high  |

Severity distribution: **0 P0 · 0 P1 · 1 P2 · 4 P3**. Kinds: `GAP` 2 · `STALE` 1 · `PARITY` 2.

**Not re-reported (already in the ledger / already closed):** `CIT-1`/`DOC-10` are the standing
cite instruments and I re-baselined both (§2) — no S2 site adds a suspect. `W16-S2-01`, `W16-S2-02`
(GAM version switch), `W17-S2-05` (WMP writer) and `W18-S2-01…05` are all **confirmed fixed** in §5.

## §4 Detail

### W19-S2-01 (P2, GAP) — `config.SavePath` is computed and never used

**Oracle** — `core/SaveGameIterator.cpp:265–269`:

```cpp
bool SaveGameIterator::RescanSaveGames()
{
	// delete old entries
	save_slots.clear();

	path_t Path = PathJoin(core->config.SavePath, SaveDir());
```

and the same join at `:323`, `:345` (`FormatQuickSavePath`), `:553` (`CreateSavePath`) and
`:674` (the "no slot name" branch of `CreateSaveGame`). `SaveDir()` is the `SaveDir` token
(`:175–178`), which the port reproduces as `saveDir(tokens)` at `SaveGameIterator.js:45–47`.

**Port** — `core/SaveGameIterator.js:193–197`:

```js
	#rescanSaveGames() {
		this.saveSlots = [];
		const root = pathJoin(this.services.savePath ?? "", saveDir(this.services.tokens));
```

`this.services.savePath` is `undefined` at every call site because **no builder assigns it**:

- `boot.js:7366–7377` constructs `new SaveGameIterator({ prefix, worldMapName, enhancedEdition,
time, tokens, getString, getStringReference })` — seven keys, no `savePath`;
- a tree-wide `grep -rn savePath packages/engine/src apps/ packages/platform-node/src` returns
  **four** engine reads and no writer (the only other hits are `apps/game/dist/**` bundles);
- `InterfaceConfig.js:262` does compute it — `configPath("SavePath", "SavePath", config.GamePath)`
  — mirroring `InterfaceConfig.cpp:297` (`CONFIG_PATH("SavePath", config.SavePath, config.GamePath)`)
  — and `config.SavePath` _is_ used elsewhere (`Interface.js:1720–1731`, `saveConfig`), so the value
  exists and is simply never handed to the one consumer that needs it.

**Consequence.** `pathJoin("", "save")` is `"save"`, so every save slot is created at `<hostRoot>/save`.

- On the default configuration this is _accidentally_ correct: `SavePath` defaults to `GamePath`,
  and `apps/cli/index.js:59` mounts `new NodeFilesystem(gamePath)` — the host resolves relative
  paths against that root (`packages/platform-node/src/filesystem.js:147–153`), so `"save"` becomes
  `<GamePath>/save`, the same directory upstream would use.
- A configured `Save Path=` is **silently ignored** — the user's saves land in the game install.
- On a read-only `GamePath` (the case upstream's separate `SavePath` exists for), `makeDirectories`
  fails, `#rescanSaveGames` logs `Unable to create save game directory` and returns false, and every
  save attempt ends in `#saveFailed()`.
- **TEST-GAP folded into this row:** `packages/engine/test/save-writing.test.js:269` pins the literal
  `assert.deepEqual(saved, ["save/000000007-Chapter One"])`, i.e. the _rootless_ path. The suite
  mounts its own root at the same place, so it cannot distinguish "honours `SavePath`" from "ignores
  it". The coordinator's note that the pins inject `savePath` is close but not exact — they do **not**
  inject it; they pin the bare `"save/…"` and therefore ratify the bug.

The fix is one line in `boot.js` (`savePath: config.SavePath`) plus the same value in
`Interface.js`'s `getSaveGameIterator`-adjacent construction if there is one; nothing else in the
reader/writer needs to change, which is why this is P2 and not P1.

### W19-S2-02 (P3, GAP) — a read-able BG GAM cannot be written

`GAMImporter.js:30–56` reproduces upstream's `Import` dispatch faithfully, including
`["GAMEV1.0", GAMVersion.BG]` and the `GAMEV1.1`-without-features → `BG` limb (`:50–55`). Both
writers then refuse that value:

```js
// GAMImporter.js:391–398
export function putGame(stream, game, services) {
	if (!stream || !game) return -1;
	if (
		game.version !== GAMVersion.BG2 &&
		game.version !== GAMVersion.TOB &&
		game.version !== GAMVersion.PST
	)
		return -1;
```

and the same triple at `:1219–1223` in `gamStoredFileSize`. Upstream's `GetStoredFileSize`
(`:584–606`) has an explicit `case GAMVersion::BG:` beside `BG2`/`TOB` with `PCSize = 0x160`, and
`PutGame` writes it (only `FamiliarsOffset = 0` at `:645–646` distinguishes it). So a ToTSC-era
classic save loads and cannot be saved back.

Impact today is small (the default target is BG2:EE, where the signature is `GAMEV2.0` →
`GAMVersion.BG2`), which is why it is P3. The _documentation_ half matters more: the doc comment at
`GAMImporter.js:384–389` enumerates the refusals as "GemRB's own extended layout, IWD, IWD2" and
omits BG, so a future wave reading the comment will assume BG works.

### W19-S2-03, -04, -05 (P3)

Each is fully specified in §3's Findings cell (quote of both gates / both orders / both cancel
paths, plus the evidence). None has a behavioural consequence I could prove without a live run:

- **-03** is the W18-S2-02 family (a right-range/wrong-content cite comment); `check-oracle-cites`
  cannot see it because the cited range _does_ contain the calls.
- **-04** and **-05** are the only two places where the thread-model fold is not limb-for-limb
  identical; both need frame-level timing to observe.

## §5 Verified clean (wave 20 need not re-read this)

**`core/BucketPriorityQueue.js` — whole file, first read by any wave.** `reserve` (`:54–82`)
reproduces the worst-case slot bound `cellCount + (CHUNK_SIZE-1) * min(cellCount, BUCKETS_COUNT)`
(`BucketPriorityQueue.h:48–79`), `push` (`:88–117`) the "already queued ⇒ move" rule with the
same-bucket fast path (`:90–108`), `pop` (`:120–152`) the `NextSetFrom` advance _then_ the linear
scan for the true minimum with `cost < bestCost` (strict — the first lowest slot wins), the
`cellState[cell].slot = -1` write **before** `detach` (`:133–138`), `clear` (`:155–184`) the
generation bump plus the `dirtyLo/dirtyHi` ranged clear, and `insert`/`detach` (`:237–283`) the
newest-chunk-first chain with last-entry-into-the-hole. The tie-break order is therefore upstream's
exactly: scan order = chunk chain order (newest chunk first), then slot index ascending.

**`core/PathFinder.js::findPath` (`:392–608`) — the body no wave had read.** Verified against
`PathFinder.cpp:293–610`: the `PF_ACTORS_ARE_BLOCKING` threshold/selfToken pair (`:299–302`), the
blocked-destination `adjustPositionDirected` with `getOrient(dst, src)` (`:304–315`), the
`can't fit in destination` gate (`:331–339` ↔ `:328–333`), `pointInside` on the source, the
generation-stamp reset incl. the `searchGen == 0` wrap (`:475–489` ↔ `:369–376`), the open-set seed,
the 25-iteration/15 000 ms abandon (`:505–518` ↔ `:432–442`), the `genOf != searchGen` skip, the
`current == goal || (minDistance && parent != self && squaredDist < min² && (!PF_SIGHT || LOS))`
exit (`:521–530` ↔ `:449–461`), `isClosed` then `parents`/`distFromStart` reads, the neighbour order
`{1,0},{0,1},{-1,0},{0,-1},{1,1},{1,-1},{-1,1},{-1,-1}` (identical to `dxAdjacent/dyAdjacent`,
`:46–47`), the `useBigSize` child dispatch (`getBlockedTile(…, size>2 ? size : -1)` ⇔
`GetChildBlockedStatusFor{Big,Small}Size`), the `LineActorBlockingData.blocks` self-token subtraction
(re-derived: `cell >= threshold && (!covers || cell - selfToken >= threshold)` is _exactly_
upstream's two-step `if (cell >= thr && covers) cell -= self; if (cell >= thr) continue`), the
Theta* candidate then the corner-aware A* fallback with `bestDist >= oldDist` bailing **without**
writing the cell, the commit order `genOf`→`isClosed`→`parents`→`dist` (`:544–548`), and the
`parentDist + StepCost` / `dist + heuristic` arithmetic. `buildPath` (`:341–374`) reproduces the
self-parented-source walk, the `if (sourceCenter != source) unshift(source)` stub, the compaction with
its moving anchor, and the reverse `area2(nmptStep, GetStep(0).point, nmptPrevious) < 300` BACKAWAY
test as `area2(point, next, previous)`.

**`core/PathFinder.js`'s shared queries.** `getBlockedInRadiusTile` (`:645–672`) vs
`PathFinder.cpp:712–762`: the `Clamp<uint16_t>(size,2,MAX_CIRCLESIZE)-2` radius (the port's
`min(MAX_CIRCLESIZE, max(2, size & 0xffff)) - 2`), the explicit `r === 0` short path (upstream's own
branch, `:721–728`), the `stopOnImpassable && flags === IMPASSABLE` early return, and the
`postProcessRadiusFlags` tail. `accumulateAlongTheLine` (`:737–761`) vs `:766–794` including
`useBigSize = stopOnImpassable && actorCircleSize` and the `blocks(p) ? IMPASSABLE : getBlocked(p)`
fold. `isLineWalkable` (`:791–795`) vs `:837–849` — geometry **before** the actor test. `isVisibleLOS`
(`:727–734`) ≡ `IsNoOpaqueBlockerOnTheLine` (`:816–824`). `getBlockedInLine`/`getBlockedInLineTile`/
`isWalkableTo` (`:765–800`) ≡ the five overloads at `:796–867`, with `gridRayCast` choosing the
tile/pixel space by point type as `GridRayCast`'s two constructors do. The 256-entry
`SearchMapFixupTable`/`RadiusFixupTable` (`:611–632`) match `PathFinder.h:164–224` limb for limb.

**`core/PathFinderScheduler.js` — the thread model, first read by any wave.** Verified: the
`ScheduledQueuesPrioritiesCount = 3` sizing (`Array.from({length: Immediate})`, `Immediate = 3`),
the immediate-mode predicate `(!#workers.length && mode === "immediate") || priority === Immediate`
≡ `isInMainThreadImmediateMode || priority == Immediate` (`PathFinderScheduler.cpp:93`), the
`back-off`/5 ms-lock machinery correctly absent (there is no second thread to yield to), the
`DrainCompletedPathsEarly` → expire → incoming-→-scheduled → snapshot order, the `originFrame` expiry
comparison `>= requestExpirationFrames (60)` with an empty `Path` published for the stale id, the
snapshot 4.1/4.2/4.3 split (traversability only for a changed cache, terrain+actors for **every** map
on a request-bearing frame), and `#run`'s publish-only-if-still-scheduled reconciliation.

**`core/PathFinderWorker.js` and `Map.calculateImmediatePath`.** `PerformPathCalculation`'s retry —
`if (!path.length && canRePathIgnoringActors) { flags &= ~PF_ACTORS_ARE_BLOCKING; search again }`
(`PathFinderWorker.js:34–41` ↔ `PathFinderScheduler.cpp:788–819`) — and the immediate path's
`ClearSearchMapFor` → live-props search → `BlockSearchMapFor` envelope
(`Map.js:1349–1367` ↔ `PerformImmediatePathCalculation`, `:1040–1059`), with
`updateTraversabilityCache()` where upstream calls `request.map->UpdateTraversabilityCache()`
(`:93`).

**`core/PathFinderRequest.js` — whole file.** `FindPathRequestPriority`/`Type` values
(`PathFinderRequest.h:39–59`), `CreateNextId`'s `++last; if (== 0xffff) last = 1` reproduced exactly
(`:199–224`), and `NULL_PATH_REQUEST_ID = 0`.

**`core/OccupancyBitmap.js`.** `nextSetFrom` (`:98–118`) incl. the `from >= SLOTS → SLOTS` guard and
the `MaskFrom(p >= 64) = 0` degenerate shift; `reset`'s cascading word clear; `clearRange`'s
blanket `l3 = 0` with its documented precondition.

**`core/TileProps.js::querySearchMap`/`paintSearchMap` (closes half of wave-18 §6 #5).**
`querySearchMap` (`:240–243`) vs `TileProps.h:106–120` — the mask/shift and the
`defaultSearchMap` out-of-bounds answer; both `paintSearchMap` limbs (`:246–263`) vs
`TileProps.cpp:124–175` — the `CanStoreActor = PASSABLE|TRAVEL` gate, `(mapval & NOTACTOR) | value`
as `(flags & ~ACTOR) | value` (identical for 8-bit flags since `NOTACTOR = DOOR|AREAMASK = 0x3F`),
the `Clamp(blocksize,1,MAX_CIRCLESIZE)-1` radius, and the per-span `x` clamp standing in for
upstream's out-of-bounds `QuerySearchMap` default.

**`core/FogRenderer.js`'s BAM coupling** (`FogRenderer.h:74–100`, `FogRenderer.cpp:15–35`). The
13-entry `BAM_FLAGS` array matches slot for slot (`S`→`MIRRORY`, `SW`→`MIRRORY`, `E`→`MIRRORX`,
`NE`→`MIRRORX`, `SE`→`MIRRORX|MIRRORY`, all else `NONE`), and `loadFogSprites` reproduces the
frame table (`N`=`getFrame(0,0)`, `W`=`getFrame(1,0)`, `NW`=`getFrame(2,0)`, `S`=`N`, `SW`=`NW`,
`E`=`W`, `NE`=`NW`, `SE`=`NE`). **This closes the "worst cite record" file's highest-risk limb** —
a mirrored fog tile can only come from the raster now, not the tables.

**`core/Game.js::loadMap`/`advanceTime`.** `loadMap` (`:1971–2011`) vs `Game.cpp:847–902`: the
`FindMap` early return, both load-screen calls, the ARE extractor's `!= GEM_OK` bail with
`LoadProgress(100)`, and the order **AddMap → PC sweep → PlacePersistents → InitActors →
(SPAWN_INI) UpdateFog → LoadIniSpawn → SetReverbProperties → LoadProgress(100)**. `advanceTime`
(`:975–1022`) vs `Game.cpp:1429–1513`: the before/after hour comparison, the `WB_HASWEATHER` clear,
`Clock.UpdateClock`, the `checkExpiry(after)` sweep over the current area's actors, the
`int(IsDay(h))+int(IsDay(h2))==1` song transition written as `isDay(before) !== isDay(after)` (equal
because `IsDay` is boolean), the `ticks >= hour_size` block in order (ResetCommentTime → ConHeal →
`Heal(0)` on the regenerating-ref → `Heal(add/conRate)` → `healOnly` return → `AutoLockDoors` →
`AT_DAYNIGHT` familiar move), the `!fatigue` timer back-dating, and the `ChangeMap(IsDay())` +
day/night movie tail. **No host clock stands in for a tick anywhere in this slice** —
`grep setInterval|setTimeout|requestAnimationFrame|performance.now|Date.now` over
`Game/Map/WorldMap/IniSpawn/PathFinder*/FogRenderer/TileMap` returns **zero** hits; the only clock is
the injected `getMilliseconds`, which `boot.js:2548` defaults to `Date.now` and `:6800` hands to the
map (upstream's `GetMilliseconds`).

**`core/Map.js`'s searchmap bookkeeping and immediate path.** `addActor` (`:1241–1257`) vs
`Map.cpp:1742–1753` (`AreaName` first, `HasActor` guard, then `SetMap`+`MarkVisited` under `init`);
`removeActor` (`:1259–1270`) vs `:2588–2604` (**last** match — `lastIndexOf` ≡ the reverse `while
(i--)` — then `ClearPath(true)`, `ClearSearchMapFor`, `SetMap(nullptr)`, `AreaName.Reset()`, splice);
`getBlocked`/`getBlockedTile`/`getBlockedInRadius` (`:1320–1334`) vs `:2296–2312`; the documented
`setSpeed` port addition (W-4) and the `#noTileProps` once-per-map log.

**`plugins/WEDImporter`'s polygon table (closes wave-18 §6's WED remainder).** `buildPolygonTable`
(`:424–475`) reproduces `ReadWallPolygons`/`GetDoorPolygonCount`/`ClosedDoorPolygons`/
`OpenDoorPolygons`/`MakeGroupFromTableEntries` (`WEDImporter.cpp:192–215, 255–361`) _including_ the
non-obvious arithmetic: upstream's `polycount = roundUp(delta/18) + count - WallPolygonsCount` and
`DoorPolygonsCount = max(DoorPolygonsCount, polycount)` compose to exactly the port's
`count = max(count, ceil(delta/18) + size)`, and the `pstStateFlags → WF_COVERANIMS` limb (`:340`)
is carried. Header field order/size (`:106–140` ↔ `:26–70`), `readDoor`/`getDoorIndices`
(`:301–345` ↔ `:219–252`) incl. the `bool& BaseClosed` out-param.

**`plugins/WEDImporter`/`TISImporter`/`GAMImporter`/`SAVImporter`/`AREImporter` method census.** My
probe reports 7/5/18/2/33 "name-missing" definitions, and **every one is a documented fold**: TIS's
`GetTile(int)`/`GetTilePVR`/`Blit`/`GetTilePaletted` → `getTileSprite`/`#decodeTilePvr`/`pvrRef`
(`TISImporter.js:85–190`); WED's `ReadWallPolygons` → `buildWallPolygons`/`wallPolygonFromRecord`;
GAM's `GetStoredFileSize` → `gamStoredFileSize` and `Put*` → `serializeGam`/`writeMaze`;
SAV's `DecompressSaveGame` → `parseSav` and `AddToSaveGameCompressed` → the single
`stream.write(compressed)` in `addToSaveGame` (`SAVImporter.js:239` — the 4 KiB loop upstream only
exists to avoid one big buffer); ARE's `Import`+`GetMap` → `importArea`, `Get*` → `AREFormat`
section readers, `Put*` → `serializeAre`. `PathFinderScheduler`'s 5 and `PathFinderWorker`'s 17 are
the same story (`GetOrCreateTraversabilityData` → `#snapshots`, `PathfinderThreadUpdate` →
`#dispatchNext` + `calculateQueuedPath`, `PerformPathCalculation` → `calculateRequestedPath`,
`PerformImmediatePathCalculation` → `Map.calculateImmediatePath`, `WorkerThreadMainLoop` → the
`createWorker` seam). **No missing method, no invented method.**

**`plugins/GAMImporter`'s sizing vs `PutFamiliars` — the wave-18 §6 #4 question, settled.**
`serializeGam` advances `cursor += FAMILIAR_SIZE + (getBeastsIni() ? BESTIARY_SIZE : 0)`
(`GAMImporter.js:1278`) for every version, where upstream adds `BESTIARY_SIZE` and then
`9*8 + 82*4` only when `version != PST` (`GAMImporter.cpp:646–656`), i.e. the port over-counts a PST
game by 400 bytes. **I chased it to the reader and it is unreachable:** the only header fields taken
from that cursor are `savedOffset` and `planeOffset`, both of which are `0` on the PST limb
(`GAMImporter.js:1283–1285`), and the emitted bytes are laid out by the writer, not the cursor
(`:1360–1372`), with `gamStoredFileSize` returning the real `serializeGam(...).length`. **No offset
is wrong; do not "fix" it without re-deriving this.**

**Wave-18 S2 rows, all five spot-checked — every one confirmed fixed:**

- **W18-S2-01** (false oracle cite in `AreaAnimation.js`) — **confirmed fixed**:
  `AreaAnimation.js:18–20` now names `AreaAnimation.cpp:55` and `:61` _as the `Log` statements_, and
  the oracle's `:55`/`:61` are exactly `Log(ERROR, "Map", "Cannot load animation: {}", BAM)` /
  `"Will not load empty animation"`; the port's own logs sit at `:120`/`:125` with per-site cites.
- **W18-S2-02** (five grouped `A / B` cites landed on B in `Map.js`) — **confirmed fixed**:
  `Map.js:797` now cites `Map.cpp:2701–2704` / `2706–2709`; `:1513` cites `3012–3015` / `3017–3030`;
  `:1819` cites `2314–2317, 2319–2322`; `:1826` cites `2325–2328, 2330–2334`; `:1992` cites
  `2525–2528, 2530–2536`. All ten oracle ranges are the ten definitions.
- **W18-S2-03** (`FogRenderer.h` cites) — **confirmed fixed**: `FogMapData (…:20–42)` is the struct
  (`:20` `struct FogMapData {`, `:42` `};`), `FogPoint (…:44–60)` the class, `operator+ (:56–59)`,
  `Direction (:74–85)`, `CELL_SIZE (:88)`, `BAM_FLAGS (:89–94)`, `OPAQUE_FOG (:96)`,
  `TRANSPARENT_FOG (:97)` — every one on its declaration.
- **W18-S2-04** (the `Name (X.h:N)` family, 22 sites) — **confirmed fixed**: `check-oracle-cites`
  now reports `7921 named cite(s), 0 off their definition`, and the `definitionSpans`
  `struct`/`class`/`union` learning lands `IniSpawn (IniSpawn.h:113)`, `CritterEntry (…:52)`,
  `NextSetFrom (OccupancyBitmap.h:98)`, `OccupancyBitmap (…:28)`, `WorldMapArray (WorldMap.h:179)`.
- **W18-S2-05** (`AREImporter.js` self-contradicting history) — **confirmed fixed**:
  `AREImporter.js:445–448` now reads "…was right at the time: it landed in r1766 … wave-18 S2-05
  dropped the 'stale' that contradicted it."

**Also re-confirmed unchanged:** `W16-S2-01` (the `RULES_3ED` block, `AREImporter.js:450–470`),
`W16-S2-02` (GAM version switch, `GAMImporter.js:30–56`), `W17-S2-03` (`TileMap` `UseAsLibrary`
gate), `W17-S2-05` (WMP writer offsets), `W17-S2-06` (`Spawn.js` deviation note), `W17-S2-08`
(`AreaView.js` header). `Interface.js:1720–1729` (the coordinator's second lead) is **`saveConfig`,
not `LoadGemRBINI`**, and it is faithful: `Interface.cpp:2393` is the same
`PathJoin(config.SavePath, gemrbINI)` fallback, reached only when `PathJoin(config.GamePath, …)`
fails to create — `Interface.js:1726–1734` reproduces both attempts in order.

**Host churn check.** `git diff --stat c2a0dbe5..HEAD` over this slice shows **only comment/cite
edits** (66 insertions / 51 deletions across 16 files; the largest is `AreaAnimation.js` 20 lines).
No behaviour changed in my files between wave 18 and this wave, so the §5 verdicts inherited from
waves 16–18 are inherited against the same code.

## §6 Blind spots (the wave-20 work list for this slice)

1. **`core/FogRenderer.js:230–520` — the per-cell raster.** `drawExploredCell`, `drawVisibleCell`,
   `drawFogCellByDirection*`, `drawFogSmoothing`, `drawVPBorders`, `fillFog`,
   `setFogVerticesByOrigin` have **never been read** (wave 18 verified `drawFog`'s loop and I closed
   the BAM/direction tables this wave, so the remaining surface is the vertex/colour maths and the
   `CELL_SIZE` arithmetic). Oracle `FogRenderer.cpp:110–429`. A mirrored or half-tile-offset fog cell
   is the only remaining place for it to hide.
2. **`core/TraversabilityCache.js` (312 lines) vs `TraversabilityCache.cpp` 333 + `.h` 208** — read
   this wave only as the _reader_ of `getData()`/`ACTOR_TOKEN`/`SOLID_ACTOR_TOKEN`/
   `computeActorFootprint`/`ActorFootprint.covers` from `PathFinder`/`PathFinderScheduler`.
   `Update` (`:141–260`), `ClearOldPosition`/`MarkNewPosition`, the `getSizeCategory()` call the
   scheduler comment mentions at `:322–332`, and the +1 "dumpster" cell are unread. Since the
   `bucketQueue`/`FindPath` tie-break is now verified, a wrong token here is the next candidate for a
   "random" pathing bug.
3. **`plugins/AREImporter/AREFormat.js` (1455 lines)** — wave-18 read `PutInfoPoint`'s IWD2 tail and
   the writer preamble; I re-checked only the `GetSpawnPoint` stride (0xC8) and the `altPoint` slot.
   The remaining ~1400 lines of section readers (`GetDoor`, `GetContainer`, `GetInfoPoint`,
   `GetTrap`, `GetAreaAnimation`) are the largest unread byte-level surface in my slice, and every
   one of them is a place where a field order or signedness slip is silent until a save round-trips.
4. **`plugins/TISImporter/TISImporter.js` (334) vs `TISImporter.cpp` 216** — I verified the header
   and the fold names only. `parseTis`'s tile-palette construction, the AR1700 green-key scan
   (`looksLikeGreenScreen`, `:60`) and `#decodeTilePvr` vs `GetTilePVR`+`Blit` (`:87–143`) want a
   byte read; the oracle's `Blit` is 37 lines of per-block copy arithmetic.
5. **`core/Polygon.js` (181) + `core/Geometry.js` (248)** — still never read (wave-18 §6 #6 survived).
   `PointBehind`, the ray/segment tests and `distance` are shared by the wall stencil,
   `wallsIntersectingRegion` and now `PathFinder.area2`'s BACKAWAY test (which I _did_ read the use
   of, not the body).
6. **`core/TileMap.js` (356) + `core/Bitmap.js` (76)** — census-only for four waves.
   `TileMap.addContainer`/`addInfoPoint`/`getDoors` are the collections my `AREImporter` ordering row
   (W19-S2-03) had to assume are independent lists; confirming that is a 20-minute read and would
   either close W19-S2-03 as harmless or promote it.
7. **`core/MapReverb.js`, `core/Light.js`, `core/SaveGame.js`, `SaveGameMgr.js`** — census + cite
   check only; `MapReverb`'s `EFX_PROFILE_REVERB_INVALID` heuristic (`Map.js`/`AREImporter.js:256–259`)
   was read at the caller, never at the definition.
8. **No live probe.** Per the brief nothing was booted, so every impact statement is a code-path
   argument. W19-S2-01's consequence on a read-only `GamePath`, W19-S2-04's one-frame cache staleness
   and W19-S2-05's `isRequestLive` window all want a running session; each is stated as the mechanism
   only, never as an observed symptom.
