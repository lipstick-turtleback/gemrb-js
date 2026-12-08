# S2 — the world: Game, Map, area formats, pathfinding, spawns, persistence, viewport raster

- Tree state when the audit ran: `44c07ab9` (r2175) + the uncommitted WIP the brief describes
  (`core/GUI/GameControl.js`, `core/Scriptable/Scriptable.js`, their four tests,
  `docs/engine/decisions.md`, `docs/engine/port-status.md`, `port-manifest.json`). **That WIP was
  committed as `6e79864a` while this audit was in progress** (its only source files are the two
  above + four tests + the three docs/manifest), and **its file set is disjoint from S2's scope**,
  so every finding and every §5 verdict here still describes the current tree. No finding in this
  slice lands in that WIP.
- Oracle: `_blobs_/gemrb-master/gemrb/` @ `cf82209b9b668ffb3ff888dc64080214044cc304`,
  cited relative to `gemrb/`.
- Scope (owned files, all read-only here): `core/{Game,Map,MapMgr,WorldMap,Tile,TileMap,
TileOverlay,TileProps,Searchmap,OccupancyBitmap,TraversabilityCache,PathFinder,
PathFinderRequest,PathFinderScheduler,PathFinderWorker,Spawn,IniSpawn,Rest,Calendar,Light,
FogRenderer,AreaAnimation,SaveGame,SaveGameAREExtractor,SaveGameIterator,SaveGameMgr}.js`,
  `core/Video/AreaView.js`, and `plugins/{AREImporter/{AREFormat,AREImporter},WEDImporter,
TISImporter,WMPImporter,GAMImporter,SAVImporter}/*.js`.
  `core/Video/AreaCensus.js` **does not exist** in the tree (see §2 note 1).
  Not mine: `core/GameData.js` (S4), `core/GlobalTimer.js` (S5), `core/GUI/*` (S5).

## §1 Verdict

**This slice is a faithful port and I found no P0 and no P1.** Nothing here breaks boot, the
BG2:EE default path, a save round-trip on the default target, or the raster order. The 1:1
shape holds: every oracle `.cpp`/`.h` in scope has a same-named JS home (seven documented folds),
`port-methods` reports `Map.cpp 139/139`, `Game.cpp 97/97`, `PathFinder.cpp 22/22` and
`1 259/1 259` overall with 0 missing, `check-oracle-cites` finds **no stale cites** in 21 137
and its nine name-off-definition rows are all _outside_ this slice (GameControl ×5,
Scriptable ×2, `boot.js`, one test), and `port-depth` lists only `Inventory.cpp`, `Actor.cpp`
and `FXOpcodes.cpp` below threshold — no S2 file.

**The one real gap is a half-finished IWD2 field: the info-point `AlternatePoint` is decoded and
stored but can never be written back** (W17-S2-01), because the save-side record builder never
carries it and the writer's IWD2 switch is a flag nothing sets. Everything else this wave is
**truthfulness debt** — a false claim about the port's own history, a dead `UseAsLibrary` seam, one
missing debug-only pathfinder log, a hard-coded WMP header offset, an undocumented spawn-group
guard, one bare-cite notation that trips the repo's own instrument, and a module header that
undersells its own code.

**The dominant failure class is exactly the wave-16 one, one level down**: correct machinery whose
_consumer_ is missing a link (the `altPoint` triple: reader → InfoPoint → exporter), plus
comments that describe a different tree than the one they live in.

**Residual risk is bounded and named in §6**: `IniSpawn`'s PST nameless machinery, the
`GAMImporter`/`WEDImporter`/`SAVImporter` bodies (only their diffs were read this wave),
`Region.js`'s extra ops, and `SaveGameIterator`/`SaveGameAREExtractor` (inherited, not re-derived).

## §2 Coverage

Method census = unique upstream definitions in the named oracle file(s), C++ overloads collapsed;
where a row says "tool", the repo's `port-methods.mjs` covers the file. Depth: **deep** =
branch-by-branch against the oracle this wave; **medium** = the changed regions plus their callers
read against the oracle; **mechanical** = diff/name/offset census only, no body read this wave
(most of these files are **unchanged** since `c5339b1c`, which is stated explicitly).

**Note 1 — the scope-item `core/Video/AreaCensus.js` does not exist** and the oracle has no
`AreaCensus` either (`_blobs_/gemrb-master/gemrb/core/Video/` holds only `Pixels`, `RLE`, `Video`).
The nearest thing is the tool `scripts/area-census.mjs`. Not a gap — a phantom scope entry.

**Note 2 — the WIP (now `6e79864a`) is outside this slice** (`git show --stat 6e79864a` touches
only `GameControl.js`, `Scriptable.js`, four tests, `decisions.md`, `port-status.md`,
`port-manifest.json`), so no §3 row cites it.

| #   | Engine file (loc)                         | Oracle file(s) (loc)                                | Method census                                         | Depth                                                                                                                                                               | Result                                             |
| --- | ----------------------------------------- | --------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| 1   | `core/Game.js` 2228                       | `core/Game.cpp` 2621 + `Game.h` 507                 | tool 97/97                                            | medium (restmov trio + GetDream/DayNightMovie/getRestMovie/playRestDream deep; rest inherited)                                                                      | clean; W17-S2-02 neighbour                         |
| 2   | `core/Map.js` 3479                        | `core/Map.cpp` 3517 + `Map.h` 646                   | tool 139/139                                          | deep on travel/actors/spawns/fog/debug-raster/stencil/draw order; **not** read: getNextAreaAnimation, playAreaSong, purgeArea, moveVisibleGroundPiles, loadIniSpawn | **W17-S2-04**; otherwise clean                     |
| 3   | `core/MapMgr.js` 38                       | `core/MapMgr.h` 37                                  | 4 ↔ 4 (wave-16)                                       | mechanical (unchanged since `c5339b1c`)                                                                                                                             | clean                                              |
| 4   | `core/WorldMap.js` 626                    | `core/WorldMap.cpp` 564 + `WorldMap.h` 202          | 28 ↔ 41 (wave-16)                                     | **deep (whole file)**                                                                                                                                               | clean (W16 blind spot #2 closed)                   |
| 5   | `core/Tile.js` 33                         | `core/Tile.h` 55                                    | fold (wave-16)                                        | mechanical (unchanged)                                                                                                                                              | clean                                              |
| 6   | `core/TileMap.js` 356                     | `core/TileMap.cpp` 362 + `.h` 94                    | tool 20/20                                            | medium (`cleanupContainer` + constructor + services read)                                                                                                           | **W17-S2-03**                                      |
| 7   | `core/TileOverlay.js` 111                 | `core/TileOverlay.cpp` 96 + `.h` 40                 | 6 ↔ 4 (wave-16)                                       | mechanical (unchanged)                                                                                                                                              | clean                                              |
| 8   | `core/TileProps.js` 310                   | `core/TileProps.cpp` 245 + `.h` 160                 | 13 ↔ 14 (wave-16)                                     | mechanical (unchanged); `queryMaterial`/`queryLighting` semantics checked for #2's debug raster                                                                     | clean                                              |
| 9   | `core/Searchmap.js` 208                   | fold (`TileProps.h` + `AREImporter.cpp:59–111,250`) | fold                                                  | mechanical (unchanged)                                                                                                                                              | clean                                              |
| 10  | `core/OccupancyBitmap.js` 120             | `core/OccupancyBitmap.h` 183                        | 9 ↔ 7 fold (wave-16)                                  | mechanical (unchanged)                                                                                                                                              | clean                                              |
| 11  | `core/TraversabilityCache.js` 312         | `core/TraversabilityCache.cpp` 333 + `.h` 208       | 17 ↔ 20 (wave-16)                                     | mechanical (unchanged)                                                                                                                                              | clean                                              |
| 12  | `core/PathFinder.js` 974                  | `core/PathFinder.cpp` 1034 + `.h` 455               | tool 22/22                                            | medium (scale/normalize deltas, both fixup tables, radius-0 branch, debug-log helper, FindPath entry/exit)                                                          | clean                                              |
| 13  | `core/PathFinderRequest.js` 72            | `core/PathFinderRequest.h` 281                      | 8 ↔ 1 (wave-16)                                       | mechanical (unchanged)                                                                                                                                              | clean                                              |
| 14  | `core/PathFinderScheduler.js` 399         | `core/PathFinderScheduler.cpp` 1066 + `.h` 416      | 29 ↔ 19 fold (wave-16)                                | mechanical (unchanged)                                                                                                                                              | clean (debug-log thread limbs folded, see §5)      |
| 15  | `core/PathFinderWorker.js` 92             | fold (scheduler worker step)                        | fold                                                  | mechanical (unchanged)                                                                                                                                              | clean                                              |
| 16  | `core/Spawn.js` 47                        | `Map.h:50–53,164–200` + `Map.cpp:49–84,2548–2556`   | fold                                                  | medium (SPF bits, Spawn ctor, `readSpawnGroups` vs `Spawns()`)                                                                                                      | **W17-S2-06**                                      |
| 17  | `core/IniSpawn.js` 782                    | `core/IniSpawn.cpp` 851 + `.h` 153                  | 15 ↔ 20 (wave-16)                                     | mechanical (unchanged)                                                                                                                                              | clean; **still wave-16 blind spot #1**             |
| 18  | `core/Rest.js` 114                        | fold (`Game.cpp:1936–2010,2027–2134`)               | fold                                                  | mechanical (unchanged)                                                                                                                                              | clean                                              |
| 19  | `core/Calendar.js` 67                     | `core/Calendar.cpp` 60                              | 3 ↔ 2 (wave-16)                                       | mechanical (unchanged)                                                                                                                                              | clean                                              |
| 20  | `core/Light.js` 82                        | `core/Light.cpp` 68 + `.h` 16                       | 3 ↔ 2 (wave-16)                                       | mechanical (unchanged)                                                                                                                                              | clean                                              |
| 21  | `core/FogRenderer.js` 575                 | `core/FogRenderer.cpp` 429 + `.h` 126               | 17 ↔ 18 fold (wave-16)                                | mechanical (code **unchanged** since `c5339b1c` — diff is comment churn only)                                                                                       | clean (inherited wave-16 deep read)                |
| 22  | `core/AreaAnimation.js` 247               | `core/AreaAnimation.cpp` 185 + `.h` 91              | 9 ↔ 10 (wave-16)                                      | mechanical (code unchanged); header/cite notation read                                                                                                              | **W17-S2-07**                                      |
| 23  | `core/SaveGame.js` 115                    | `core/SaveGame.h` 76                                | 14 ↔ 15 (wave-16)                                     | mechanical (code unchanged)                                                                                                                                         | clean                                              |
| 24  | `core/SaveGameAREExtractor.js` 191        | `core/SaveGameAREExtractor.cpp` 160 + `.h`          | 10 ↔ 8 (wave-16)                                      | mechanical (diff only: five new rule-12 logs)                                                                                                                       | clean                                              |
| 25  | `core/SaveGameIterator.js` 683            | `core/SaveGameIterator.cpp` 714 + `.h`              | 17 ↔ 32 (wave-16)                                     | mechanical (diff only: two helpers exported for tests)                                                                                                              | clean (inherited)                                  |
| 26  | `core/SaveGameMgr.js` 38                  | `core/SaveGameMgr.h` 22                             | 3 ↔ 3 (wave-16)                                       | mechanical (unchanged)                                                                                                                                              | clean                                              |
| 27  | `core/Video/AreaView.js` 575              | `core/TileOverlay.cpp` (`Draw`) + host compositor   | n/a (port-side module; `composeAreaView` = host seam) | medium (header claim vs body, exports/consumers)                                                                                                                    | **W17-S2-08**                                      |
| —   | `core/Video/AreaCensus.js`                | —                                                   | —                                                     | —                                                                                                                                                                   | **no such file** (see note 1)                      |
| 28  | `plugins/AREImporter/AREFormat.js` 1455   | `plugins/AREImporter/AREImporter.cpp` 2620 + `.h`   | 51 ↔ 14 fold (wave-16)                                | deep on the changed hunks + the whole info-point read/write pair + writer preamble                                                                                  | **W17-S2-01**                                      |
| 29  | `plugins/AREImporter/AREImporter.js` 970  | same                                                | same                                                  | deep on GetActor/RULES_3ED, FORCE_AREA_SCRIPT, `exportArea`                                                                                                         | **W17-S2-01, -02**                                 |
| 30  | `plugins/WEDImporter/WEDImporter.js` 568  | `plugins/WEDImporter/WEDImporter.cpp` 413 + `.h`    | 14 ↔ 17 (wave-16)                                     | mechanical (unchanged since wave-16)                                                                                                                                | clean (inherited deep read)                        |
| 31  | `plugins/TISImporter/TISImporter.js` 334  | `plugins/TISImporter/TISImporter.cpp` 216 + `.h`    | 13 ↔ 12 (wave-16)                                     | medium (the changed `TilesSectionLen` branch, W16-S2-05 fix)                                                                                                        | clean                                              |
| 32  | `plugins/WMPImporter/WMPImporter.js` 283  | `plugins/WMPImporter/WMPImporter.cpp` 398 + `.h`    | 13 ↔ 8 (wave-16)                                      | deep on the **writer** (`PutMap`/`PutAreas`/`PutLinks`/`PutWorldMap`); reader header medium                                                                         | **W17-S2-05** (W16 blind spot #3 closed otherwise) |
| 33  | `plugins/GAMImporter/GAMImporter.js` 1345 | `plugins/GAMImporter/GAMImporter.cpp` 1261 + `.h`   | 23 ↔ 34 (wave-16)                                     | mechanical (diff only + the writer's game-family gate)                                                                                                              | clean (inherited; W16 blind spot #7 remains)       |
| 34  | `plugins/SAVImporter/SAVImporter.js` 245  | `plugins/SAVImporter/SAVImporter.cpp` 128 + `.h`    | 5 ↔ 12 (wave-16)                                      | mechanical (unchanged)                                                                                                                                              | clean (inherited)                                  |

**What I did not read this wave** (state honestly): the bodies of `IniSpawn`, `FogRenderer`,
`TileOverlay`, `TraversabilityCache`, `OccupancyBitmap`, `TileProps`, `Searchmap`, `WEDImporter`,
`GAMImporter`, `SAVImporter`, `SaveGame*`, `PathFinderScheduler`, `Rest`, `Calendar`, `Light`,
`Region.js` — all unchanged since `c5339b1c` except the three files whose diffs I list as
"medium". Their wave-16 verdicts are inherited, not re-derived, and are marked "(wave-16)" above.
Map.js's six unread functions are listed in row 2 and in §6.

## §3 Findings

| #         | Sev    | Kind                   | Port (file:line)                                                                   | Oracle cite                                                  | Finding                                                                                                                                                                                                                                                                                                                                                                                                                 | Evidence                                                                                                                                                                                                                                                             | Conf. |
| --------- | ------ | ---------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| W17-S2-01 | **P2** | GAP                    | `plugins/AREImporter/AREImporter.js:746–770`, `:934`; `AREFormat.js:1025`, `:1233` | `AREImporter.cpp:2150–2153`, `:597–600`, `:670`              | The IWD2 info-point `AlternatePoint` is decoded (`AREFormat.js:421–424`) and stored on the live object (`InfoPoint.js:115`) but **can never be written back**: `exportArea` builds each info record without `altPoint` and sets only `hasInfopointDialogs`, so `AREFormat.js:1025`'s `hasIwd2Scriptname` switch is false for every production call and `:1233` writes `0,0`                                             | read all four sites; `grep -rn altPoint packages/engine/src` → 6 hits, none in the exporter; only `test/r1962-iwd2-are-branches.test.js:113` sets `hasIwd2Scriptname`; `swapoutArea` → `putArea` (Interface.js:1634–1670) is live on every area change (Game.js:556) | high  |
| W17-S2-02 | P3     | STALE                  | `plugins/AREImporter/AREImporter.js:445`                                           | `AREImporter.cpp:1137–1161`                                  | A comment claims wave-16's missing-`RULES_3ED` row "was stale — the body landed in r1702". It is not: the body first appears in **r1766** (the commit that closed the wave-16 row), i.e. after wave 16's snapshot `6c98bad5` (r1763). Ledger row W16-S2-01 says "fixed r1766" and is right                                                                                                                              | `git log --oneline -S AF_SEEN_PARTY -- packages/engine/src` → exactly one commit, `6cb2a787 r1766`; no earlier hit anywhere in the tree                                                                                                                              | high  |
| W17-S2-03 | P3     | DEAD                   | `core/TileMap.js:237`                                                              | `TileMap.cpp:224–238` (gate at `:228`)                       | `CleanupContainer`'s `UseAsLibrary` gate can never be true: the only construction site is `new TileMap({})` (`boot.js:4893`), so `this.services.useAsLibrary` is always `undefined`; r215x additionally removed the `services.config?.UseAsLibrary` fallback that was the only remaining path. In library mode an emptied ground pile is therefore deleted where upstream keeps it                                      | `grep -rn "new TileMap(" packages/engine/src` → one hit; `grep -n "this.services\." core/TileMap.js` → only line 237; the same config is read _both_ ways elsewhere (`AREImporter.js:272` keeps `map.services.config?.UseAsLibrary`)                                 | high  |
| W17-S2-04 | P3     | GAP                    | `core/Map.js:958–964`                                                              | `Map.cpp:530–537`                                            | `Map::UpdateScripts`'s debug-mode log — `LogDebugPathfinder("Map::UpdateScripts", "{}: backoff expired at {}, re-pathing to {}")` — is absent: the port calls `#newPath` straight from the backoff branch. Only visible with `DebugMode::PATHFINDER` on, but it is the one Map-side site of the helper                                                                                                                  | read both branches; `grep -rn logDebugPathfinder packages/engine/src` → 3 (PathFinder) + 2 (Actor) + 2 (Movable); the oracle has 16 in `core/*.cpp` (12 of them folded thread limbs)                                                                                 | high  |
| W17-S2-05 | P3     | PARITY                 | `plugins/WMPImporter/WMPImporter.js:230`                                           | `WMPImporter.cpp:229–245`, `:235–243`                        | The WMP writer hard-codes the first map header's file offset as `16`; upstream writes the `WorldMapsOffset1`/`WorldMapsOffset2` it memorised in `Open()`. The port's own reader _does_ honour the stored offset (`:78–90`), so a file whose declared offset is not 16 round-trips asymmetrically                                                                                                                        | read `putMap` and `parseWmpFile`; every legal `WMP V1.0` header is 8+4+4 = 16, so this only bites a hand-built/modded file                                                                                                                                           | med   |
| W17-S2-06 | P3     | DEVIATION-UNDOCUMENTED | `core/Spawn.js:34–38`                                                              | `Map.cpp:56–84`                                              | `readSpawnGroups` skips a `spawngrp` column whose every row is the table default (`if (last <= 0) continue`). Upstream does not: `TableMgr::index_t j` is unsigned, so `while (j--)` on an all-default column leaves `j == 0u - 1` and the `for (; j; j--) resrefs[j-1] = …` loop writes far out of bounds. The port's guard is the only sane behaviour, but it is neither logged nor marked as a deviation (rule 1/12) | read both; the port's own comment ("Preserve the table order and default entries inside a group") does not mention the guard                                                                                                                                         | high  |
| W17-S2-07 | P3     | STALE                  | `core/AreaAnimation.js:19–20`                                                      | `AreaAnimation.cpp:61` (the claim itself is correct)         | The two-sided `area:line → :portLine` notation makes the repo's own instrument bind a bare `:119` to `AreaAnimation.cpp:119` (blank) — the only `check-bare-cites` suspect in this slice and part of why the suite sits at its 32-suspect ceiling. The underlying claim is right; the notation is what fails                                                                                                            | `node scripts/check-bare-cites.mjs --check` → `core/AreaAnimation.js:15 blank AreaAnimation.cpp,AreaAnimation.h:119`; port line 119 is the "Will not load empty animation" log citing `AreaAnimation.cpp:61` correctly                                               | med   |
| W17-S2-08 | P3     | STALE                  | `core/Video/AreaView.js:1–10`                                                      | `core/TileOverlay.cpp` (`Draw`), `AREImporter.cpp:1432–1436` | The module header still says "Phase scope: day tilesets only, frame 0 of every animation (animated tiles are static for now …), wall occlusion/stencils deferred with the WED geometry commit", while the same file implements night tilesets (`:105–115`), animated-water cells recomposited at 15 fps (`:55–70` typedef) and `doorArt` secondary art. A reader trusting the header will re-port what is already there | read the header and the three features it disclaims, all in one file                                                                                                                                                                                                 | high  |

Severity distribution: **0 P0 · 0 P1 · 1 P2 · 7 P3**.
Kinds: `GAP` 2 · `STALE` 3 · `DEAD` 1 · `PARITY` 1 · `DEVIATION-UNDOCUMENTED` 1.

## §4 Detail

### W17-S2-01 — the IWD2 info-point `AlternatePoint` cannot round-trip (P2, GAP)

Oracle, `plugins/AREImporter/AREImporter.cpp:2150–2153` (writer):

```cpp
		if (core->HasFeature(GFFlags::IWD2_SCRIPTNAME)) {
			stream->WriteDword(ip->AltPoint.x);
			stream->WriteDword(ip->AltPoint.y);
			stream->WriteFilling(28); //unknown
```

and the reader it mirrors, `:597–600` + `:670`:

```cpp
	if (core->HasFeature(GFFlags::IWD2_SCRIPTNAME)) { // all iwds have the alt point
		str->ReadPoint(usePoint); // OverridePoint in NI
		str->ReadScalar(altPoint.x); // AlternatePoint in NI
		str->ReadScalar(altPoint.y);
		…
	ip->AltPoint = altPoint;
```

The port decodes and stores it — `AREFormat.js:421–424` then `InfoPoint.js:115`
(`info.AltPoint = toPoint(record.altPoint)`) — but the writer's record builder never carries it:

```js
// AREImporter.js:746
const infoRecords = infoPoints.map((ip, i) => ({
	…
	usePoint: point(ip.UsePoint),
	// PutArea's INFOPOINT_DIALOGS tail (:2149–2160).
	talkPos: point(ip.TalkPos),
```

and the export object passes the dialogs feature but not the IWD2 one:

```js
// AREImporter.js:934
	hasInfopointDialogs: hasFeature(GFFlags.INFOPOINT_DIALOGS),
```

so `AREFormat.js:1025` (`input.hasIwd2Scriptname === true || e.hasIwd2Scriptname === true`) is
false for every production call (`grep` finds the name only in
`test/r1962-iwd2-are-branches.test.js:113`) and `:1233` writes `ip.altPoint?.x ?? 0`.

Consequence: on IWD2 (the only `IWD2_SCRIPTNAME` game) every area resave drops the field. The
resave is not hypothetical — `Interface.js:1634–1670 swapoutArea` → `putArea` runs on **every area
change** (`Game.js:556`, `boot.js:4874`) and on every save (`SaveGameIterator.js:652`), and
`Interface::SwapoutArea` writes into `CachePath`, which the loader prefers over the BIF. Record
size is unaffected (`WriteFilling(28)` and the 36-byte BG2 fill are both 36 bytes), so this is
field loss, not offset corruption. Not reachable on BG2:EE/BG2 — hence P2, not P1.

Relations to the ledger: the archived wave-4 row **IA-7** covers the _read_ half of this field
(`AREImporter.cpp:597–601`) and that half is now ported; the write half (`:2150–2153`) is not in
IA-7's text. Three links are missing, so this is not a re-report.

### W17-S2-02 — a false claim about the port's own history (P3, STALE)

`plugins/AREImporter/AREImporter.js:443–445`:

```js
// AREImporter.cpp:1137–1161 — IWD2 specific hacks (RULES_3ED): MC flags from the entry's
// area flags, EA_EVILCUTOFF + MC_ENABLED for an enabled actor, and the difficulty margin
// that destroys every variant the area's AreaDifficulty does not select (r1962 pins it).
// W16-S2-01's note that this was unported was stale — the body landed in r1702.
```

`git log --oneline -S AF_SEEN_PARTY -- packages/engine/src` returns exactly one commit,
`6cb2a787 r1766: parity wave 16 closed — the 45 open rows`. Wave 16 read the tree at `6c98bad5`
(r1763) and its row said the block was absent; r1766 then added it. So wave 16 was right and the
claim is wrong twice (the body is r1766, not r1702). This matters because the ledger's
`found-issues-archive.md:310` row and the code comment now disagree, and a wave-18 auditor
following the comment would distrust a correct ledger row.

### W17-S2-03 — `TileMap`'s `UseAsLibrary` gate is dead (P3, DEAD)

Oracle, `core/TileMap.cpp:224–238`:

```cpp
int TileMap::CleanupContainer(Container* container)
{
	if (container->containerType != IE_CONTAINER_PILE) return 0;
	if (container->inventory.GetSlotCount()) return 0;
	if (core->config.UseAsLibrary) return 0;
```

Port, `core/TileMap.js:233–238`:

```js
	cleanupContainer(container) {
		if (container.containerType !== IE_CONTAINER_PILE) return 0;
		if (container.inventory.getSlotCount()) return 0;
		if (this.services.useAsLibrary) return 0;
```

`this.services` is the object handed to the constructor, and the only construction site in the
engine is `boot.js:4893`:

```js
				tileMap: new TileMap({}),
```

`grep -n "this.services\." core/TileMap.js` returns that one line and nothing else, so the bag has
no other consumer to justify keeping it empty. The r21xx change also _removed_ the
`?? this.services.config?.UseAsLibrary` fallback, which was the last way the gate could have been
true. Effect: in library mode (the CLI/web "load an area and inspect it" path) an emptied ground
pile disappears where upstream deliberately keeps it for the tool to see.

### W17-S2-04 — the missing `Map::UpdateScripts` debug log (P3, GAP)

Oracle, `core/Map.cpp:530–537`:

```cpp
		if (actor->GetRandomBackoff()) {
			actor->DecreaseBackoff();
			if (!actor->GetRandomBackoff() && actor->GetSpeed() > 0) {
				LogDebugPathfinder("Map::UpdateScripts", "{}: backoff expired at {}, re-pathing to {}",
						   actor->GetScriptName(), actor->Pos, actor->Destination);
				actor->NewPath();
			}
		}
```

Port, `core/Map.js:958–964`:

```js
	#updateMovement(actor, time, game, control) {
		if (actor.getRandomBackoff()) {
			actor.decreaseBackoff();
			if (!actor.getRandomBackoff() && actor.getSpeed() > 0) this.#newPath(actor);
			return;
		}
```

The helper itself is faithfully ported (`PathFinder.js:48–50` ↔ `PathFinder.h:33–38`, including
the `InDebugMode(DebugMode::PATHFINDER)` gate) and used at the three `FindPath` sites; only this
Map-side site is absent. Debug-mode observability only — no gameplay effect — but the slice's job
includes "every upstream log site".

### W17-S2-05 — the WMP writer's hard-coded header offset (P3, PARITY)

Oracle writes what `Open()` memorised (`WMPImporter.cpp:37–43` reads `WorldMapsCount1`/
`WorldMapsOffset1`, `:222–224` recomputes them on write, and `:235–243` writes each stream's own
count+offset pair after the 8-byte `"WMAPV1.0"` signature). Port, `WMPImporter.js:229–230`:

```js
fixed(w, WMP_V1, 8);
w.u32(maps.length).u32(16);
```

while its own reader (`WMPImporter.js:82–90`) reads `mapsOffset` and seeks by it. For every legal
`WMP V1.0` file that value _is_ 16 (8 signature + 4 count + 4 offset), so the divergence is
unreachable on shipped data; it becomes real for a hand-built or modded file whose declared offset
differs, where the port would silently relayout the whole file. Low impact, but it is a dropped
field in a writer whose comments claim limb-for-limb parity.

### W17-S2-06 — the undocumented spawn-group guard (P3, DEVIATION-UNDOCUMENTED)

Oracle, `core/Map.cpp:68–78`:

```cpp
		TableMgr::index_t j = tab->GetRowCount();
		std::vector<ResRef> resrefs(j);
		while (j--) {
			if (tab->QueryField(j, i) != tab->QueryDefault()) break;
		}
		if (j > 0) {
```

`TableMgr::index_t` is unsigned, so an all-default column leaves `j == 0u - 1`; `if (j > 0)` is then
true and the fill loop `for (; j; j--) resrefs[j - 1] = …` writes far out of bounds. Port,
`Spawn.js:34–38`:

```js
let last = table.getRowCount() - 1;
while (last > 0 && table.queryField(last, col) === table.queryDefault()) last--;
if (last <= 0) continue;
```

The guard is right and the mapping is otherwise exact (index `row-1 ← row`, `level` from row 0,
`QueryField` vs `QueryDefault`, case-folded key). What is missing is the note: rule 1 asks for a
documented reason when the port deviates, and rule 12 for a log when it refuses. Here it silently
skips a whole spawn group column.

## §5 Verified clean (wave 18 need not re-read)

**`core/WorldMap.js` — whole file, branch by branch.** `GetArea`'s three passes
(`WorldMap.js:265–282` ↔ `WorldMap.cpp:168–199`) including the `FLEXIBLE_WMAP`
`areaID > curID && areaID - curID < 100` round-down; `GetArea(name, index)` **without** that
fallback (`:286–297` ↔ `:202–218`) and the port's deliberate split into `getAreaIndex` /
`getAreaIndexFlexible` (`:405–415`); `FindNearestEntry` (`:300–313` ↔ `:222–245`, the
`%4d` parse, the `{:.2}{:04d}` format, the `value % 1000 == 0` stop); `CalculateDistances`
(`:316–371` ↔ `:248–316`) including the `(unsigned)` cast on `Distances[i]` **and** on the
relaxation comparison, `al.DistanceScale * 4`, the `seen_entry` per-hop reset (the oracle's
`std::vector<int>` default-0 is immediately overwritten by the `fill(-1)`), the
`(size_t)k > area_links.size()` corrupt-file log + `break`, and the FIFO `pending` list;
`SetEncounterArea` (`:451–503` ↔ `:401–463`) including `DistanceScale /= 2`, `EncounterChance = 0`,
`AreaLinksCount[dir] = 2` for every direction and `encounterArea = area_entries.size()`;
`ClearEncounterArea`'s unsigned compare (`:505–516` ↔ `:465–481`); `GetDistance` (`:518–523` ↔
`:483–490`); `UpdateAreaVisibility` (`:525–556` ↔ `:492–511`); `UpdateReachableAreas`
(`:565–581` ↔ `:520–541`, `worlde.2da` columns 0/1 exactly as the code reads them);
`WMPAreaEntry::GetMapIcon`'s frame table + `GetCycleSize < 5` single-frame rule + the
`IconSeq == -1` sentinel (`:86–141` ↔ `:42–76`); `GetAreaStatus(saving)`'s `KNOW_WORLD`
force-VISITED (`:131–141` ↔ `:78–86`); `WorldMapArray::FindAndSetCurrentMap` (`:617–625` ↔
`:548–557`). This closes wave-16 blind spot #2.

**`core/Map.js` travel.** `resolveEntrance` (`:1102–1136` ↔ `Map.cpp:284–330`): every direction
formula is the oracle's (`XCellCount*32`, `*64`, `-64`), the invalid-direction warning, the
`face > W && face < E ? X -= 2*16 : face < W || face > E ? X += 2*16` entrance nudge (with
`Orient.W/E`), and `face = -1` on the fallback. `moveToNewArea` (`:1137–1172` ↔ `:258–354`):
`CT_GO_CLOSER`-only world-map entry + autosave, `AF_NOSAVE` via `isNoSave()` (`AF_NOSAVE == 1`,
`Map.h:56`), the party-then-NPC fan-out with `EA_GOODCUTOFF` and `CT_SELECTED` filters, and the
single-actor `LeaveArea("…",[x.y],face)` command string. `useExit` (`:1181–1203` ↔ `:357–395`):
the `CT_*` switch order, `LastGoCloser + Time.round_size`, `Flags &= ~TRAP_RESET` under
`EveryoneStopped()`, and the trigger/`ExecuteScript(1)`/`ProcessActions()` tail. The
`_unavailableDestinations` one-log-per-destination is a **marked** port addition (`Map.js:1147–1155`).

**`core/Map.js` actors.** `deleteActor` (`:425–440` ↔ `:1773–1795`), `addActor` (`:1229–1246` ↔
`:1742–1753`, incl. `markVisited`), `removeActor` (`:1248–1262` ↔ `:2588–2604`, incl. the
"actor not found?" warning), `canFree` (`:1212–1227` ↔ `:2607–2636`, `AF_CHASE` + `MC_LIMBO_CREATURE`

- cutscene runner), and `getActorInRadius`'s checker semantics (`:1419–1425` ↔ `:1935–1949`; the
  4th argument is a `Scriptable* checker` on both sides, not a predicate).

**`core/Map.js` spawns/rest.** `spawnCreature` (`:1628–1657` ↔ `:2819–2866`): the group-vs-CRE
branch, `first = *creCount == 0`, `level >= cpl || sg || first`, `*difficulty -= cpl` for
non-groups only, `-= sg->Level()` at the end, and the reverse walk over the group's refs.
`triggerSpawn` (`:1661–1691` ↔ `:2868–2913`): the `SPF_NOSPAWN|SPF_WAIT` gate, `Schedule`, the
**RNG draw before the day/night compare** (one `RAND(0,99)` either way), the `difficulty >= 0 &&
count < Maximum` loop with `(i+1) % size`, and the `SPF_ONCE`/`!SPF_NOSPAWN` disable. Empty
creature lists skip the draw — **marked** (`:1673–1674`). `#waitForSpawn` (`:1694–1697`) reproduces
`NextSpawn = time + Frequency * defaultTicksPerSec * 60` as a `>>> 0` wrap. `updateSpawns`
(`:1775–1790` ↔ `:2915–2932`) + `spawnsAlive` (`:3413–3420` ↔ `:2210–2220`).
`checkRestInterruptsAndPassTime` (`:1717–1773` ↔ `:2943–3005`): the header gate with the RNG
_behind_ it, `IWD_REST_SPAWNS`'s `advanceTime(hour_size)` + `max(1, maximum + RAND(-2,2)) + HOFMode`,
the shared `difficulty`/`count` budget, and `hours - slept`.

**`core/Map.js` fog/explored.** `fogMapSize` (`:1475–1484` ↔ `:711–717`),
`isVisible`/`isExplored` (`:1486–1500` ↔ `:2711–2719`), `fillExplored`/`exploreTile`
(`:1502–1539` ↔ `:3012–3030`), `exploreMapChunk` (`:1541–1591` ↔ `:3032–3084`) with the
`Pass`-counter double-block, the sidewall latch, the outdoor-door `fogOnly` heuristic and
`Math.min(range, MAX_VISIBILITY)`, `updateFog` (`:1599–1626` ↔ `:3086–3118`) incl. the
cutscene-only visible-bitmap reset and `SPAWN_RANGE = 400`, `changeMap` (`:1516–1530` ↔
`:3449–3468`) with the night-lightmap fallback.

**`core/Map.js` render.** `drawMap`'s nine phases (`:2215–2478` ↔ `Map.cpp:920–1181`): background
override + `BgDuration`, GREY/SEPIA, `rain = GetPhase() - P_EMPTY`, reticles **before** the wall
stencil, `ANI_PRI_BACKGROUND` animations, `drawHighlightables` only when `!bgoverride`, the
`SelectObject` painter loop (actor `DNJ_BIRD`/`REALLYDIED` visibility, `TRIGGER_AP` NAND +
`HibernateIfAble`, pile highlight, VEF `UpdateDrawingState`, projectile `Draw`, spark
`gametime > oldGameTime` + erase), `SetStencilBuffer(null)`, weather, the
`DEBUG_SHOW_LIGHTMAP|HEIGHTMAP|MATERIALMAP|SEARCHMAP` overlay gate (values identical to
`Map.h:228–245`), the fog data pair with the two debug flags, `drawOverheadText` last (`:2635–2649` ↔ `:1183–1201`), then
`DrawWallPolygons` under `DEBUG_SHOW_WALLS_ALL|DEBUG_SHOW_DOORS_DISABLED`.
`drawDebugOverlay` (`:2100–2150` ↔ `:1464–1584`): the lazily-built palettes reproduce all three
upstream quirks (the `buffer[SIDEWALL]` write, the 16-entry material copy, the 0–254 height ramp),
`w/h = trunc(vp.w/16)+2`, `SearchmapPoint(vp.origin)`'s truncating divide, `HALFTRANS` only for
LIGHTMAP, and the waypoint limb gated on `selected.length === GetPartySize(true)`.
`drawWallPolygons` (`:2675–2704` ↔ `:1203–1236`): the `WF_DISABLED` + `DEBUG_SHOW_DOORS_DISABLED`
limb, the `WF_COVERANIMS` darkening (`c.r -= 0x80` == 255-128), and the `WF_BASELINE` magenta
line. `wallsIntersectingRegion` (`:3442–3478` ↔ `:1238–1289`): the negative-origin clamp, the
640×480 pitch, and the `PointBehind` split. `setDrawingStencilForObject` /
`ForScriptable` / `ForAreaAnimation` (`:2479–2600` ↔ `:1292–1415`): the cached-pair
`RectInside` reuse, the `DISPLAY_ALPHA` buffer, the debug colours, and the
`STENCIL_DITHER → ALPHA|BLUE|ALPHA|RED` ladder with `Always Dither` / `DitherSprites`.

**`core/Game.js` restmov trio (the r1775 hunk).** The constructor's eight-row table with the
`"********"` fill and columns 0/1/2 (`Game.js:188–207` ↔ `Game.cpp:86–97`); `getRestMovie`
(`:891–894` ↔ `:1979–1985`, `dream == 0 || dream > 7` → `GetDream`); `getDayNightMovie`
(`:897–903` ↔ `:1504–1511`, **the day→`nightmovies` inversion kept and documented**),
`getDream` (`:1326–1346` ↔ `:1694–1703`, `area->Dream[IsDay()]` then
`(AreaType & (FOREST|CITY|DUNGEON)) >> 3`), `playRestDream` (`:907–922` ↔ `:1969–1988`,
`player1d` before `drmtxt2`). The short-table `Math.min(8, rowCount)` clamp is marked in-file.

**`core/PathFinder.js` changed hunks.** `scaleDeltas` (`:154–159` ↔ `PathFinder.cpp:611–630`):
`STEP_RADIUS = 2.0`, the tile-space `hypot`, `(2/16)/length`, `min(q*factor, 1)`;
`normalizeDeltas` (`:162–164` ↔ `:633–638`) with `copysign`/`ceil` semantics equal for ±0;
`fixup`/`radiusFixup` (`:594–612` ↔ `PathFinder.h:164–218`) as the two composed 256-entry tables;
`getBlockedTile` two-arg = plain `SearchMapFixupTable` (`:625–628` ↔ `PathFinder.h:296–303`) **not**
the radius table; `getBlockedInRadiusTile` (`:630–660` ↔ `PathFinder.cpp:703–760`) with the
`Clamp(size,2,MAX_CIRCLESIZE)` → `r = size - 2`, the new `r == 0` tile-only branch, the
`stopOnImpassable` early return, and the shared `postProcessRadiusFlags` tail;
`getChildBlockedStatusForBigSize/SmallSize` (`:613–623` ↔ `PathFinder.h:245–256`).

**ARE importer.** The info-point record read (all 20 fields + the `IWD2_SCRIPTNAME` 8+26 vs
`INFOPOINT_DIALOGS` 36-then-24 tail, `AREFormat.js:395–443` ↔ `AREImporter.cpp:545–612`);
`FORCE_AREA_SCRIPT` (`AREImporter.js:268–275` ↔ `AREImporter.cpp:1501–1512`, incl.
`!core->config.UseAsLibrary` and the last-slot `MAX_SCRIPTS-1` rule); the `RULES_3ED` block
**body** (`AREImporter.js:439–462` ↔ `AREImporter.cpp:1137–1161`: `AF_SEEN_PARTY` 2 /
`AF_INVULNERABLE` 4 / `AF_ENABLED` 8, `EA_EVILCUTOFF`, `difficultyMargin & AreaDifficulty`, the
`Troll_11`/`ar6104` hack) — it sits at the right nesting level (inside the per-actor loop, not
behind the area-script gate); `AreaDifficulty` derivation (`AREImporter.js:233–236` ↔
`:301–320`); the writer preamble's `hasInfopointDialogs`, `hasAutomapIni`, the
`ARE_V9_1`-selects-`0x11c+16` header rule and the documented read-26/write-28 asymmetry note
(`AREFormat.js:1020–1060` ↔ `:1686–1690,2149–2160`).

**WMP writer, limb for limb** (this closes wave-16 blind spot #3). `putMap`
(`WMPImporter.js:227–275` ↔ `WMPImporter.cpp:296–398`): the map-header dwords in upstream order
(`AreaName` as a strref, `unknown1/2`, the entry count/offset, the link offset/count,
`MapIconResRef`, `Flags`, `endGarbage` 124 B → 60+124 = 184 per header), the
`entries::240`/`links::216` offset arithmetic, `PutAreas`' 240-byte record (`WriteResRefUC` for
`AreaName`/`AreaResRef` vs plain `WriteResRef` for `LoadScreenResRef`, `GetAreaStatus(true)`
so the saved status is the un-forced one, `pos.x/y` as dwords, 4×(index,count), 128 fill) and
`PutLinks`' 216-byte record (5 × `WriteResRefUC` `EncounterAreaResRef` + 128 fill).
`putWorldMap`'s single-vs-two-stream split (`:279–283` ↔ `:229–245`).

**Spawn records.** `SPF` bits `NOSPAWN 1 / ONCE 2 / WAIT 4 / BGT 8` (`Spawn.js:14` ↔
`Map.h:50–53`); the `SPF_BGT → Difficulty /= 100` and `Frequency || 1` rules are the reader's
(`AREFormat.js:680` ↔ `AREImporter.cpp:1017–1023`, "this value is used in a division, better make
it nonzero now"); `Spawn`'s field set matches `Map.h:164–185`; `readSpawnGroups`' index mapping
`resrefs[row-1] = QueryField(row, col)` and `level = QueryFieldSigned(0, col)`
(`Spawn.js:31–47` ↔ `Map.cpp:56–84`), the guard being W17-S2-06.

**Wave-16 rows, spot-checked (2–4 rows as the brief asks — I checked five):**

- **W16-S2-01** (`RULES_3ED` actor block) — **confirmed fixed**, `AREImporter.js:439–462` vs
  `AREImporter.cpp:1137–1161`, right nesting level; only its history comment is wrong
  (W17-S2-02).
- **W16-S2-03** (song list default) — **confirmed fixed**,
  `AREFormat.js:1422` now writes `?? 0` and `Map.h:470`'s array is zero-initialised.
- **W16-S2-05** (odd `TilesSectionLen`) — **confirmed fixed**, `TISImporter.js:323–332` logs a
  WARNING and loads with the fixed `1024+4096` stride, matching `TISImporter.cpp:39–41,144–148`.
- **W16-S2-04** (two self-contradicting comments) — **confirmed fixed**: neither the
  "ambients … are not ported" nor the "dropped the dword as phase C" text survives
  (`grep "not ported\|phase C\|dropped the dword"` finds only unrelated, accurate
  AUTOMAP_INI notes at `AREFormat.js:809,1103,1110`).
- **W16-S2-02** (GAM `SavedLocOffset`) and **W16-S2-06** (readiness labels) — closed as
  _unreachable_ / _mislabel_; both closures still hold: `GAMImporter.js:384–390` still documents
  that only the BG2/ToB/PST layouts are written (so the IWD2 HOF limb stays unreachable), and the
  `Readiness:` lines are a reviewed estimate, now `99 %` in the files I touched.

## §6 Blind spots

1. **`core/IniSpawn.js:634–770`** (`spawnCreature`, `respawnNameless`, `setNamelessDeathParty`) —
   ~140 JS lines vs `IniSpawn.cpp:628–786`. Unchanged since wave 16 and still census-only. Needs a
   PST dataset and a dedicated read; it is the largest unread body in this slice.
2. **`core/Map.js` unread functions**: `getNextAreaAnimation` (`:2797–2836`, the height-ordered
   animation walk), `playAreaSong` (`:3099–3145`), `purgeArea` (`:3147–3195`),
   `moveVisibleGroundPiles`/`#mergePiles` (`:3027–3098`), `loadIniSpawn` (`:3003–3025`),
   `getCursor`/`getReverbProperties`/`getNextTrap`. All unchanged since `c5339b1c`; none was
   re-derived this wave.
3. **`plugins/SAVImporter`, `GAMImporter`, `WEDImporter` bodies** — only their diffs (empty or
   comment-only) were read; wave-16's deep reads are inherited. The SAV/ARE store-order and the
   "every field the oracle writes that the port drops" question for those three is therefore
   **not** freshly answered here; only the ARE info-point path was re-derived (which is where
   W17-S2-01 came from). A wave-18 slice that owns the save path should re-derive
   `SaveGameIterator::CreateSaveGame`'s field order once.
4. **`core/Region.js`** — 443 JS lines vs a 269-line oracle with ~20 extra inline helpers
   (`maximum`, `center`, `size`, `toNavmapCenter`, spans). Not in this wave's scope list, and a
   wrong `Center()`/`maximum()` would leak straight into the stencil/fog/polygon math I verified.
   Wave-16 flagged it; still open.
5. **`FogRenderer.js` and `Video/AreaView.js`'s composition math** — neither changed in code since
   `c5339b1c`, so I inherited wave-16's deep FogRenderer read and only checked AreaView's
   header/exports. The raster _law_ itself (fog coalescing, overlay blending) was not re-derived.
6. **`check-bare-cites` semantics for `→ :N`** — I inferred from its report shape that it binds a
   bare `:N` to the first file named earlier in the comment. I did not read the tool's source or
   `--help` body, so W17-S2-07's _diagnosis_ is medium-confidence even though the underlying cite
   is correct.
7. **No live probe.** Per the brief nothing was booted. Every impact statement above is a
   code-path argument. In particular W17-S2-01's IWD2 symptom (an `AltPoint` of 0 after an area
   change) and W17-S2-03's library-mode pile deletion want a real IWD2 area / a `UseAsLibrary`
   run to demonstrate.
8. **Cross-slice hand-off (not a row here).** `LogDebugPathfinder` has 19 call sites in
   `Movable.cpp` and 2 in `Actor.cpp`; the port has 2 + 2. The rest are S3's files (`Movable`,
   `Actor`) and belong in that slice's census rather than mine — mentioned so the coordinator can
   route it.
