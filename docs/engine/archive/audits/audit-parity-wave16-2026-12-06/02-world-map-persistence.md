# S2 — Game, Map, world/travel, area formats, pathfinding, spawns, persistence

- Tree state: `6c98bad5` (r1763), branch `truthfulness-sweep`.
- Oracle: `_blobs_/gemrb-master/gemrb/` @ `cf82209` (read-only), cited relative to `gemrb/`.
  Layout cross-checks: NearInfinity (`_blobs_/NearInfinity-devel`) / WeiDU only where the oracle
  defers to the format.
- Scope (this slice only): `core/{Game,Map,MapMgr,WorldMap,Calendar,Rest,IniSpawn,Spawn,
AreaAnimation,FogRenderer,TileMap,Tile,TileOverlay,TileProps,Searchmap,OccupancyBitmap,
TraversabilityCache,PathFinder,PathFinderRequest,PathFinderScheduler,PathFinderWorker,
BucketPriorityQueue,Geometry,Polygon,Region,Light,SaveGame,SaveGameAREExtractor,
SaveGameIterator,SaveGameMgr}.js` and `plugins/{AREImporter(AREFormat+AREImporter),
WEDImporter,TISImporter,WMPImporter,GAMImporter,SAVImporter}/*.js`.
- Gates run (read-only, allowed): `node scripts/check-oracle-cites.mjs` → _17 560 cites, no stale
  cites_; `node scripts/engine-purity.mjs` → _0 errors, 0 host-vocabulary warnings, 436 files_;
  `node scripts/port-methods.mjs` (whole-sweep + per-file) → _1305/1305 methods, 0 missing_.
  No test suite, no boot.

## §1 Verdict

**This slice is a faithful port of the world/map/persistence machinery. I found no P0 and no P1:
nothing here breaks boot, the BG2:EE default path, or a save round-trip.** The 1:1 structure is
intact — every oracle `.cpp`/`.h` in scope has a same-named JS home (seven are documented folds:
`Tile.h`, `OccupancyBitmap.h`, `BucketPriorityQueue.h`, `PathFinderRequest.h`, `SaveGame.h`,
`SaveGameMgr.h`, `Spawn`/`Searchmap` with no oracle file), and every upstream method name in scope
is present under camelCase or a documented fold; `Game.cpp` 97/97, `Map.cpp` 139/139,
`PathFinder.cpp` 22/22, `TileMap.cpp` 20/20 by the repo's own tool.

**The dominant failure class in this slice is not machinery but the IWD2/PST tail plus record
drift** — the same shape wave 13/14 described engine-wide. Five findings: one **P2** (the whole
`AREImporter::GetActor` `RULES_3ED` block is unported, so IWD2 area actors lose their MC flags and
the per-difficulty actor filter) and four **P3** (three narrow format/ledger asymmetries, one pair
of self-contradicting comments).

**Wave-14/15 fix hunks in scope re-verified against the oracle and they hold**: the ARE V9.1 body
(header +16, `OrigAreaDiff`, SCR_AREA stub, `FixIWD2DoorFlags` both directions), the PST automap
dword and 52-byte tail, the always-written section offsets/rest block, the defsound-row door-sound
revert, `AdjustPSTFlags`, and r1763's unconditional `applyGlobalTint`/`drawWeather` calls (both
methods exist upstream with the port's signatures, `Game.h:457–464`).

**Residual risk is bounded and named in §6**: `IniSpawn`'s PST nameless-death machinery, the
`WorldMap` BFS, the `WMP` writer, `Region.js`'s 174 extra lines, and the pathfinder's ray-cast /
fixup tables were censused, not re-read this wave.

## §2 Coverage

Method census = unique upstream definitions in the named oracle file(s) (C++ overloads collapse to
one name; `port-methods` counts its own way and is quoted where it covers the file). "js" = JS
methods + top-level functions. Depth: **deep** = branch-by-branch against the oracle; **medium** =
whole file read with targeted branch diffs; **mechanical** = names/offsets only.

| #   | Engine file (loc)                                              | Oracle file(s) (loc)                                   | Method census                                                                                                        | Depth                                                   | Result                                            |
| --- | -------------------------------------------------------------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------- |
| 1   | `core/Game.js` 2163                                            | `core/Game.cpp` 2622 + `Game.h` 507                    | 110 ↔ 117; tool 97/97                                                                                                | medium (rest/CanSave paths deep; body spot-checked)     | clean; wave-13 verified areas re-spot-checked     |
| 2   | `core/Map.js` 3359                                             | `core/Map.cpp` 3518 + `Map.h` 646                      | 162 ↔ 180; tool 139/139                                                                                              | deep on travel/spawn/rest/fog/blocked; medium elsewhere | clean except W16-S2-03 (writer neighbour)         |
| 3   | `core/MapMgr.js` 39                                            | `core/MapMgr.h` 37                                     | 4 ↔ 4                                                                                                                | deep (whole)                                            | clean                                             |
| 4   | `core/WorldMap.js` 626                                         | `core/WorldMap.cpp` 565 + `WorldMap.h` 202             | 28 ↔ 41                                                                                                              | medium (`FindNearestEntry` deep; BFS spot-checked)      | clean (census-level on `CalculateDistances`)      |
| 5   | `core/Calendar.js` 68                                          | `core/Calendar.cpp` 60 + `Calendar.h` 31               | 3 ↔ 2 (ctor folded to service rows)                                                                                  | deep (whole)                                            | clean; wired in `boot.js:4927`                    |
| 6   | `core/IniSpawn.js` 782                                         | `core/IniSpawn.cpp` 852 + `IniSpawn.h` 153             | 15 ↔ 20                                                                                                              | mechanical + `getDiffMode`/`selectSpawnPoints` read     | census only for `spawnCreature`/`respawnNameless` |
| 7   | `core/Spawn.js` 47                                             | _(no oracle file; `Map.h:163` `class Spawn`)_          | fold                                                                                                                 | medium                                                  | clean (record shape only)                         |
| 8   | `core/AreaAnimation.js` 248                                    | `core/AreaAnimation.cpp` 186 + `.h` 91                 | 9 ↔ 10                                                                                                               | medium (flags + PST mapping via ARE)                    | clean                                             |
| 9   | `core/FogRenderer.js` 576                                      | `core/FogRenderer.cpp` 430 + `.h` 126                  | 17 ↔ 18 (Vertices limb folded into `drawFogCellVertices`)                                                            | deep (whole)                                            | clean                                             |
| 10  | `core/TileMap.js` 354                                          | `core/TileMap.cpp` 363 + `.h` 94                       | 23 ↔ 27; tool 20/20                                                                                                  | medium (`addInfoPoint` r1763 hunk re-read)              | clean                                             |
| 11  | `core/Tile.js` 33                                              | `core/Tile.h` 55                                       | 2 ctors + 2 `GetAnimation` ↔ 1 (fold)                                                                                | deep (whole)                                            | clean                                             |
| 12  | `core/TileOverlay.js` 112                                      | `core/TileOverlay.cpp` 96 + `.h` 40                    | 6 ↔ 4                                                                                                                | medium                                                  | clean                                             |
| 13  | `core/TileProps.js` 311                                        | `core/TileProps.cpp` 246 + `.h` 160                    | 13 ↔ 14                                                                                                              | medium (elevation/light/paint)                          | clean                                             |
| 14  | `core/Searchmap.js` 208                                        | _(fold: `TileProps.h` + `AREImporter.cpp:60–111,250`)_ | fold                                                                                                                 | medium                                                  | clean; wave-13 S2-12 fix holds                    |
| 15  | `core/OccupancyBitmap.js` 120                                  | `core/OccupancyBitmap.h` 183                           | 9 ↔ 7 (bit helpers folded)                                                                                           | mechanical (wave-12 verified)                           | clean                                             |
| 16  | `core/TraversabilityCache.js` 313                              | `core/TraversabilityCache.cpp` 334 + `.h` 208          | 17 ↔ 20                                                                                                              | deep (whole)                                            | clean                                             |
| 17  | `core/PathFinder.js` 906                                       | `core/PathFinder.cpp` 1035 + `.h` 455                  | 33 ↔ 31; tool 22/22                                                                                                  | deep on `findPath`/A*; medium on queries                | clean                                             |
| 18  | `core/PathFinderRequest.js` 72                                 | `core/PathFinderRequest.h` 281                         | 8 ↔ 1 class + id seq                                                                                                 | deep (enums, ids)                                       | clean                                             |
| 19  | `core/PathFinderScheduler.js` 400                              | `core/PathFinderScheduler.cpp` 1067 + `.h` 416         | 29 ↔ 19 (thread limbs folded)                                                                                        | medium (`Sync` deep)                                    | clean                                             |
| 20  | `core/PathFinderWorker.js` 92                                  | _(fold: scheduler worker step)_                        | fold                                                                                                                 | medium                                                  | clean                                             |
| 21  | `core/BucketPriorityQueue.js` 244                              | `core/BucketPriorityQueue.h` 316                       | 10 ↔ 10                                                                                                              | mechanical (wave-10/12 verified)                        | clean                                             |
| 22  | `core/Geometry.js` 249                                         | `core/Geometry.cpp` 253 + `.h` 79                      | 4 ↔ 15                                                                                                               | mechanical (wave-14 verified)                           | clean                                             |
| 23  | `core/Polygon.js` 182                                          | `core/Polygon.cpp` 370 + `.h` 84                       | 11 ↔ 9 (`RecalcBBox`/`Count`/flags folded)                                                                           | deep (raster + bbox)                                    | clean                                             |
| 24  | `core/Region.js` 443                                           | `core/Region.cpp` 269 + `.h` 267                       | 14 ↔ 37                                                                                                              | mechanical (extra ops not diffed)                       | census only                                       |
| 25  | `core/Light.js` 83                                             | `core/Light.cpp` 68 + `.h` 16                          | 3 ↔ 2                                                                                                                | deep (whole)                                            | clean                                             |
| 26  | `core/SaveGame.js` 115                                         | `core/SaveGame.h` 76                                   | 14 ↔ 15                                                                                                              | deep (whole)                                            | clean                                             |
| 27  | `core/SaveGameAREExtractor.js` 159                             | `core/SaveGameAREExtractor.cpp` 161 + `.h`             | 10 ↔ 8                                                                                                               | deep (whole)                                            | clean                                             |
| 28  | `core/SaveGameIterator.js` 679                                 | `core/SaveGameIterator.cpp` 715 + `.h`                 | 17 ↔ 32                                                                                                              | deep (whole)                                            | clean (two marked deviations)                     |
| 29  | `core/SaveGameMgr.js` 39                                       | `core/SaveGameMgr.h` 22                                | 3 ↔ 3                                                                                                                | deep (whole)                                            | clean                                             |
| 30  | `core/Rest.js` 114                                             | _(fold: `Game.cpp:2014–2134`)_                         | fold                                                                                                                 | deep (whole)                                            | clean                                             |
| 31  | `plugins/AREImporter/AREFormat.js` 1426 + `AREImporter.js` 943 | `plugins/AREImporter/AREImporter.cpp` 2621 + `.h`      | 51 ↔ 14 top-level fns + 2 classes (read/write folded into `parseAre`/`parseAreEntities`/`serializeAre`/`exportArea`) | deep (reader + writer, per record)                      | **W16-S2-01, -03, -04**                           |
| 32  | `plugins/WEDImporter/WEDImporter.js` 569                       | `WEDImporter.cpp` 414 + `.h`                           | 14 ↔ 17                                                                                                              | deep (header/polygon/door/groups)                       | clean                                             |
| 33  | `plugins/TISImporter/TISImporter.js` 327                       | `TISImporter.cpp` 217 + `.h`                           | 13 ↔ 12                                                                                                              | deep (paletted path)                                    | **W16-S2-05**                                     |
| 34  | `plugins/WMPImporter/WMPImporter.js` 284                       | `WMPImporter.cpp` 399 + `.h`                           | 13 ↔ 8                                                                                                               | mechanical (wave-14 verified readers)                   | census only for the writer                        |
| 35  | `plugins/GAMImporter/GAMImporter.js` 1342                      | `GAMImporter.cpp` 1262 + `.h`                          | 23 ↔ 34                                                                                                              | deep (all headers + writers)                            | **W16-S2-02**                                     |
| 36  | `plugins/SAVImporter/SAVImporter.js` 246                       | `SAVImporter.cpp` 129 + `.h`                           | 5 ↔ 12                                                                                                               | deep (archive + extractor)                              | clean (3 marked deviations)                       |
| —   | `core/Map.js` +3 generated headers                             | `port-manifest.json` readiness                         | —                                                                                                                    | mechanical                                              | **W16-S2-06**                                     |

## §3 Findings

| #         | Sev    | Kind   | Port (file:line)                                                                 | Oracle cite                                  | Finding                                                                                                                                                                                                                                                                                                                    | Evidence                                                                                                                                                                                                                                                        | Conf.  |
| --------- | ------ | ------ | -------------------------------------------------------------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| W16-S2-01 | **P2** | GAP    | `plugins/AREImporter/AREImporter.js:433–444`                                     | `AREImporter.cpp:1138–1161`                  | `GetActor`'s `RULES_3ED` block is unported: `AF_SEEN_PARTY`/`AF_INVULNERABLE`/`AF_ENABLED` never become MC flags or `EA_EVILCUTOFF`, the `difficultyMargin & map->AreaDifficulty` `DestroySelf()` gate never runs, and the `ar6104`/`Troll_11` workaround is absent                                                        | read both sides; `grep RULES_3ED\|AF_SEEN_PARTY\|MC_SEENPARTY\|ar6104\|Troll_11` over `packages/engine/src` hits only `RULES_3ED` outside this importer; no ledger row names it (only `docs/engine/mechanics/resources/are-entities.md:105` mentions the flags) | high   |
| W16-S2-02 | P3     | PARITY | `plugins/GAMImporter/GAMImporter.js:1248, 1287, 1333`                            | `GAMImporter.cpp:653–658, 820–824`           | `SavedLocOffset` is written as the section cursor for every non-PST version. Upstream writes `game->HOFMode` (0/1) for IWD2, and `0` for BG/IWD/GemRB when `SavedLocCount == 0`                                                                                                                                            | summed the writer: `savedOffset = pst ? 0 : cursor`, then `w.u32(savedOffset)` as the SavedLoc dword and again as `FamiliarsOffset2`                                                                                                                            | high   |
| W16-S2-03 | P3     | PARITY | `plugins/AREImporter/AREFormat.js:1393`                                          | `Map.h:470` + `AREImporter.cpp:2523–2527`    | The song list defaults to `0xffffffff` per missing entry; upstream's `std::array<ieDword, MAX_RESCOUNT> SongList {}` is zero-initialised, so an area written without a source song block gets 10 × `0xffffffff` instead of 10 × 0                                                                                          | field default on `Map.h:470` vs the `?? 0xffffffff` in the writer                                                                                                                                                                                               | high   |
| W16-S2-04 | P3     | STALE  | `plugins/AREImporter/AREImporter.js:576`, `plugins/AREImporter/AREFormat.js:237` | `AREImporter.cpp:483–520`, `:301–320`        | two self-contradicting port comments: (a) “ambients (GetSongs/Ambient objects are not ported)” while `setupMainAmbients`/`getSongs` are ported (`AREImporter.js:53–107`) and ambients _are_ exported (`:835`); (b) “The port dropped the dword as ‘phase C’” immediately above the code that reads it (`AREFormat.js:238`) | read both sites and the code they describe                                                                                                                                                                                                                      | high   |
| W16-S2-05 | P3     | PARITY | `plugins/TISImporter/TISImporter.js:320–324`                                     | `TISImporter.cpp:29–49`, `:144–148`          | a `TIS V1  ` tile with `TilesSectionLen != 0xc && != 0x1400` is refused; upstream only _reads_ the field (to detect the PVR variant) and strides paletted tiles at a fixed `1024+4096` regardless, so it loads such a file                                                                                                 | compared `Open()` with `GetTilePaletted`'s fixed stride                                                                                                                                                                                                         | medium |
| W16-S2-06 | P3     | STALE  | `core/Game.js:5`, `core/Map.js:5`, `core/PathFinder.js:5`, `core/TileMap.js:5`   | `port-methods` census + `port-manifest.json` | generated `Readiness:` lines still print the pre-fix percentages (`81 %`, `90 %`, `85 %`, `92 % (partial)`) that the repo's own census now reports as `was=` superseded values (100 % each, 0 missing)                                                                                                                     | ran `node scripts/port-methods.mjs` and diffed its `was=` column against the four headers                                                                                                                                                                       | high   |

Severity distribution: **0 P0 · 0 P1 · 1 P2 · 5 P3**.
Kinds: `GAP` 1 · `PARITY` 3 · `STALE` 2.

## §4 Detail

### W16-S2-01 — the IWD2 half of `AREImporter::GetActor` is missing (P2, GAP)

Oracle, `plugins/AREImporter/AREImporter.cpp:1138–1161` (after the area entry's scripting name is
copied into the actor):

```cpp
if (core->HasFeature(GFFlags::RULES_3ED)) {
    if (flags & AF_SEEN_PARTY) { act->SetMCFlag(MC_SEENPARTY, BitOp::OR); }
    if (flags & AF_INVULNERABLE) { act->SetMCFlag(MC_INVULNERABLE, BitOp::OR); }
    if (flags & AF_ENABLED) {
        act->BaseStats[IE_EA] = EA_EVILCUTOFF;
        act->SetMCFlag(MC_ENABLED, BitOp::OR);
    } else {
        // 1 - area difficulty 1, 2 - area difficulty 2, 4 - area difficulty 3
        if (difficultyMargin && !(difficultyMargin & map->AreaDifficulty)) {
            act->DestroySelf();
        }
    }
    // temporary hack while ar6104 causes pathfinding problems
    if (act->GetScriptName() == "Troll_11" && map->GetScriptName() == "ar6104") {
        act->DestroySelf();
    }
}
```

Port, `plugins/AREImporter/AREImporter.js:433–444` — the flags dword is consumed for
`AF_NAME_OVERRIDE` only, and `difficultyMargin` is stored for the save writer but never compared to
the area's difficulty:

```js
if (ent.flags & 8 /* AF_NAME_OVERRIDE */ || hasFeature?.(GFFlags.IWD2_SCRIPTNAME)) { … }
actor.setOrientation(clampToOrientation(ent.orientation), false);
…
actor.ignoredFields.difficultyMargin = ent.difficultyMargin ?? 0;
```

Consequence: on IWD2 (the only `RULES_3ED` game) an area that authors several per-difficulty actor
variants spawns **all** of them, `MC_SEENPARTY` (3ed visibility), `MC_INVULNERABLE` and
`MC_ENABLED` are never set from the area entry, and the shipped `ar6104` workaround does not
exist. `AreaDifficulty` itself _is_ computed correctly (`AREImporter.js:197–206`, including
upstream's unshifted `orig & 0xff00` quirk), so only the consumer is missing. Not reachable on
BG2:EE/BG2 (no `RULES_3ED`) — which is why it is P2, not P1. No ledger row covers it.

## §5 Verified clean (wave 17 need not re-read)

**Area reader — field-by-field against `AREImporter.cpp:271–1675`.**
Header: signature gate (`AREAV1.0`/`AREAV9.1`), `wedResRef`, `LastSave`, `AreaFlags`, the
`Seek(0x48)` over the BG1 link fields, the five weather words, `WUnknown`, the V9.1
`OrigAreaDifficulty` + `Seek(0x54 + 16)` (`AREVersion::V9_1 = 16`, `includes/versions.h:30`),
every offset/count pair through `NoteOffset`/`TrapCount`/`Dream1/2`, and the PST-only dword behind
`GFFlags::AUTOMAP_INI` (`AREFormat.js:222–281` ↔ `:283–360`). `AreaDifficulty` derivation
(`:197–206` ↔ `:301–320`) including `orig & 0xff00` compared unshifted.

Entity strides and every field, all confirmed by summing the oracle's own `Write*` calls:
actor stub **0x110** (`:1055–1100`: 32+8+4+2+1+1+4+4+4+2+2+4+4+8+6×8+8+4+4+128), info point
**0xC4**, container **0xC0**, door **0xC8**, spawn **0xC8**, vertex 4, ambient **0xD4**, variable
**0x54**, item **0x14**, note **0x34**, tile **0x6C**, trap **0x1C**. Special cases re-read and
matched: the door `V9_1 → FixIWD2DoorFlags(…, false)` then `AT_OUTDOOR → DOOR_TRANSPARENT`
(`AREImporter.cpp:842–845` ↔ `AREFormat.js:553–560`), the `INT` vs `WORD` signedness of the WED
bounding-rect scalars, the info-point `vertexCount<=1` bbox approximation
(`:615–640` ↔ `AREFormat.js:437–444`), the container pile-bbox approximation (`:748–762` ↔
`AREFormat.js:502–509`), `ReadRegion(asPoints)` → `max corner` conversion on both sides.

**Area writer — `/PutArea` limb for limb.** `serializeAre` reproduces `GetStoredFileSize` +
`PutArea` (`AREImporter.cpp:1686–2620`): header `0x11c + version`, `SongHeader = header`,
`RestHeader = Song + 4·10 + 0x68`, `ExploredBitmap`, effects-then-traps ordering via
`GetSortedTraps` (walk forward, `reverse()` — `AREFormat.js:872–889` ↔ `:2430–2443`), and each
record's bytes as summed above. The vertex pool order is upstream's (containers → per-door open,
closed, `open_ib`, `closed_ib` → regions, `PutVertices :1993–2033`), and `PutRegions`' “no outline ⇒
1 vertex at `BBox.origin`” is kept (`:2137–2145` ↔ `AREFormat.js:614–620`). Door sound sanitising
covers only `DEF_HOPEN/DEF_OPEN` and `DEF_HCLOSE/DEF_CLOSE` (`:1930–1941` ↔ `AREImporter.js:669–678`)
— wave-14 **S3-06 confirmed fixed**; empty-section offsets are written unconditionally while
`EntrancesOffset` is 0 when empty (`:1830–1838`, `:1786–1788`) — **S3-04/S3-03 confirmed fixed**;
the V9.1 body (16-byte-longer header, `origAreaDiff` + 12 fill, SCR_AREA + 120-byte stub,
`FixIWD2DoorFlags(…, true)`) — **S3-02 confirmed fixed**; `AdjustPSTFlags` maps
`BLEND→BlendBlack`, `NO_WALL→NoWall`, forces `Sync`, keeps `originalFlags` for the resave
(`AREImporter.cpp:1637–1675` ↔ `AREFormat.js:191–196`) — **S3-11 confirmed fixed**.

**WED** (`WEDImporter.cpp` ↔ `WEDImporter.js`): 24-byte overlay entry, `0x12` polygon header with
`minX,maxX,minY,maxY` (unsigned scalars) then `w-=x,h-=y`, the `<3 vertices` skip, the `WF_HOVER`
decomposition (two baseline points consumed _before_ the remaining `count-2`), the
`WF_BASELINE`-from-`points[0..1]` promotion, the `PST_STATE_FLAGS → WF_COVERANIMS` force, door
entry `0x1A` with `DoorClosed/tileStart/tileCount/open/closed poly count+offset`, and
`GetWallGroups`' `ceil(w/10)·ceil(2h/15)` buckets over the PLT with null-polygon filtering applied
at the consumer (`Map.js:1968–1970`). `GetDoorPolygonCount`'s round-up sizing is reproduced as
`Math.max(count, ceil(delta/0x12)+size)`.

**TIS** (paletted path): `TIS V1  ` gate, `TileSize` dword, `1024 + 4096` stride, AR1700 green-key
detection (`c.r<=4 && c.b<=4 && c.g>=78`, first match at index 0 _not_ latching because `ck == 0`,
`:168–176`), palette swap `b↔r` + `a ? a : 255`, one “Corrupt WED file” log per importer
(`:156–162`).

**GAM**: all seven signatures and `PCSize` values (`GAMEV0.0/1.0/1.1/2.0/2.1/2.2`, 0x160/0x168/
0x180/0x340), the PST `Formations[0] ↔ WhichFormation` swap (`:96–99`), the PST vs classic header
layout incl. the 64/52-byte tails and the EE suffix (`zoomLevel`, `RandomEncounterArea`,
`CurrentWorldMap`, `CurrentCampaign`, `FamiliarOwner`, `FixedSizeString<20>`), the bestiary-in-the-
familiar-block quirk including the deliberate 4-byte-early read (`:262–288`), the 1720-byte PST
maze, 84-byte globals/journal 12, and `FAMILIAR_SIZE = 9·8+4+324 = 400` (`:1177–1182`).
`GetStoredFileSize`'s offsets and the writer's section order agree. EE zoom is written from
`services.scalePercent` = `GameControl::GetScalePercent()` (`GAMImporter.cpp:839` ↔
`boot.js:6550`, `GAMImporter.js:355`) — not the stale `game.zoomLevel`.

**SAV + extractor**: `SAV V1.0`, `fnlen`(incl. NUL)/`declen`/`complen` per entry, `.are` suffix
detection and `registerLocation`, `copyRetainedAREs`' `relativeLocation` arithmetic
(`4+nameLength`, then `8+complen`), `updateSaveGame`'s rebase, `createCacheBlob`'s `ares.blb`,
`extractByEntry`'s erase-after-extract and stream close (`SaveGameIterator.cpp:162–165` hands out a
fresh stream). Three stricter-than-upstream checks (printable names, duplicate rejection,
`declen == inflated size`) are **marked** deviations in-file.

**SaveGameIterator**: `ParseGameDate` (BG1 `GameTime -= 2100` + `CHAPTER0` from the last journal
entry, `:52–71`; the `Day == Days` short-circuit and the `a b c` join, `:84–110`), `formatSaveDate`'s
`"%a %Od %b %T %EY"`, `CanSave`'s ten result codes in upstream order (incl. `GetNextTrap(pIter, 1)`
for the AOE guard and the `DisableRest` opcode with `Parameter2 != 0`), `CreateSaveGame`'s
savegame.2da row read and note-on-index-from-7 (`:659–686`), `PruneQuickSave`'s `GetHole` +
shift order with two recorded deviations (no process abort; no out-of-bounds `myslots[size]` read).

**Map/travel/spawn/rest laws**: `MoveToNewArea` direction math
(`XCellCount*32/64`, `-64`), the `±2*16` entrance offset by facing, `LeaveArea("area",[x.y],face)`,
party-vs-NPC fan-out with the `EA_GOODCUTOFF` filter; `UseExit`'s `CT_*` switch and
`Flags &= ~TRAP_RESET` on `EveryoneStopped()`; `InfoPoint::CheckTravel`'s `_TRAVEL_NONPC` guard and
`ENP::CanMove|Familars` / `OnlySelect` split. `SpawnCreature` (group ordering, `level >= cpl || sg ||
first`, `*difficulty -= cpl` only for non-groups, `-= sg->Level()` at the end) and `TriggerSpawn`
(day/night chance inversion, index rotation, `SPF_ONCE`/`SPF_NOSPAWN` disable) and `UpdateSpawns`
(`SPF_NOSPAWN|SPF_WAIT`, `NextSpawn < time`, invisible, `SPAWN_RANGE*2`). `CheckRestInterruptsAndPassTime`
keeps the RNG call _behind_ the header guard (JS `||` short-circuit reproduces upstream's early
`return`), the IWD `step = 1` arm with `max(1, Maximum + RAND(-2,2)) + HOFMode`, and the shared
`difficulty`/`count` budget; `Game.#restPartyInternal` matches `RestPartyInternal`
(`Game.cpp:1849–1911`) including the partial-rest `hp` rescale and `!slept` early bail.

**Fog**: `drawFog`'s coalescing queues, `DrawVisibleCell`/`DrawExploredCell` direction bits (incl.
the explored arm passing `Direction::O` as `adjacentDir`), `DrawFogCellVertices`' `halvingBits`/
`fillBits` masks and the `0xDB6` rule, `DrawFogSmoothing`'s four corner pairs, `DrawVPBorders` with
`FUZZ_AMT = 8` and upstream's own `x < r.w` comparison quirk, `FogMapSize` = `XCellCount*2 +
LargeFog`, `FogPoint`'s truncating `/32`.

**Pathfinding**: `findPath`'s generation stamps, `HEURISTIC_WEIGHT 1.5`, `floor(1.5·d·256+0.5)`
cost, the 25-iteration `15 000 ms` abandon (uint8 counter ↔ `% 25`), the `minDistance` sight-gated
early exit, the Theta* candidate / A* fallback with `bestDistance = 0xffffffff` reset. Scheduler:
60-frame `requestExpirationFrames`, the zero-worker pass, `DrainCompletedPathsEarly` first in
`Sync`, traversability snapshot only when the cache changed. `FindPathRequestPriority` values 0–3
and the 1…65534 id sequence with the 65535 wrap.

**Small modules**: `Tile` (tileIndex fallback), `Light` (`hypot` truncated to `uint8_t`, `dist`,
`Clamp`, palette alpha = index), `Calendar` (both month quirks), `Polygon` (bbox,
`rasterData = BBox.h-1`, relative clamps _after_ `-= BBox.x`, segment merge + sort), `TileProps`
(`val*14/255 - 7`), `MapMgr`/`SaveGameMgr` abstract contracts, `TraversabilityCache` whole
(footprint, `ClearOldPosition`/`MarkNewPosition` add/subtract with `uint8` wrap, the
`alive·(bumpable+1)` cell-state index).

**r1763 hunks re-checked in this slice**: `Map.js:2188/2244/2267/2298` now call
`game.applyGlobalTint(tint, flags)` unconditionally and `Map.js:2332` `game.drawWeather(viewport,
updateScripts)` — upstream calls both unconditionally (`Map.cpp:1004,1064,1153`) and both exist on
`Game` with the port's signatures (`Game.h:457–464`); the fog-missing log (`Map.js:2337–2358`) is a
rule-12 addition over a state upstream cannot reach. `TileMap.addInfoPoint(record, map,
outlineOrServices)` now passes the outline for the upstream form and the services object for the
decoded-ARE form (`TileMap.cpp:242–269`).

**Deferred row honoured, not re-reported**: IA-7's info-point half — IWD2 `AltPoint`
(`AREImporter.cpp:597–601` read, `:2143–2146` write) is still unread/unwritten
(`AREFormat.js:413–417` seeks 36 for every game). Recorded in
`found-issues-archive.md` (wave-4 IA-7, “deferred”); it stays deferred here rather than becoming a
new row.

## §6 Blind spots

1. **`core/IniSpawn.js:634–770`** (`spawnCreature`, `respawnNameless`, `setNamelessDeathParty`):
   ~140 lines vs `IniSpawn.cpp:628–786`. PST/IWD encounter spawning + the Nameless-One death dance;
   census only this wave. Needs a dedicated read with a PST dataset.
2. **`core/WorldMap.js`** `calculateDistances`/`updateAreaVisibility`/`updateReachableAreas`
   (`WorldMap.cpp:248–430`, BFS with the ×4 scale and `worlde.2da`): spot-checked, not re-derived.
   Travel _display_ is BG2:EE-visible, so this deserves the next slot after #1.
3. **`plugins/WMPImporter` writer** (`PutLinks`/`PutAreas`/`PutMaps`, `WMPImporter.cpp:220–398`) and
   the dual-stream read quirk: reader verified in wave 14, writer not re-read.
4. **`core/Region.js`** — 443 JS lines vs 269 oracle: ~20 extra helpers (`maximum`, `center`,
   `size`, `toNavmapCenter`, spans…) were not diffed against `Region.h`'s inline set; a wrong
   `Center()`/`maximum()` would leak into Light/Fog/polygon math.
5. **`core/Geometry.js`** and **`core/BucketPriorityQueue.js`**: census only this wave (both were
   read clean in waves 10/12/14); not re-derived.
6. **`PathFinder.h`'s fixup tables and ray-cast** (`MakeSearchMapFixupTable`,
   `MakeRadiusFixupTable`, `GridRayCast`/`AccumulateAlongTheLine`, `PathFinder.h:166–300`,
   `PathFinder.cpp:120–330`): the A* loop was read, these were not. Wave 14 declared them clean.
7. **`plugins/GAMImporter` `putActor`**'s PST quick-slot arm and the extended (`0x340`) PCStats
   block: the header/tables were read, the per-actor byte tail was wave-14 territory.
8. **No live probe.** Per the brief nothing was booted, so every impact statement above is a
   code-path argument. In particular W16-S2-01's IWD2 symptom (all difficulty variants spawning)
   and W16-S2-02's HOF-flag loss want a real IWD2 save to demonstrate.
9. **`core/AreaAnimation.js`** (248 JS vs 186) was read only through the ARE importer's view
   (flags, PST mapping); its own update/draw entry points were not diffed.
