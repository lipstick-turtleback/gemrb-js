# Audit — game-loading pipeline and the virtual filesystem (2026-12-14)

Scope: `chitin.key` parsing and its per-game key-type table (`includes/SClassID.js`, `plugins/KEYImporter`),
BIF access (`plugins/BIFImporter`), the directory-vs-BIF source precedence and the resource lookup order
(`core/ResourceManager.js`, `core/Resources/game-sources.js`, `core/Interface.js` `initializeSearchPath`,
`core/System/VFS.js`, `plugins/DirectoryImporter`), plain-vs-EE name handling (case, extensions, missing
entries), then the boot path itself (`boot.js` `bootEngine` / `createGameSources` / `createResourceCache` /
`createGameDataServices`, `core/Game.js`, `core/Map.js`, `core/TileMap.js`, `plugins/WEDImporter`,
`plugins/MOSImporter`, `plugins/PVRZImporter`, `core/Video/AreaView.js`) with the travel edges
(`core/WorldMap.js`, `Map.moveToNewArea`) that gate area loading.

How checked — three empirical passes plus a code-vs-oracle read:

1. **Full `chitin.key` resolution census** per install: every indexed `(resref, type)` resolved through the
   search path `bootEngine` builds (first source wins, exactly `ResourceManager::Exists` /
   `GetResourceStream`, `core/ResourceManager.cpp:120–183`), and each KEY locator checked against the entry
   table of the archive it names (tile locators against the `0xFC000` mask, `BIFImporter.cpp:137–157`).
2. **Headless boot of all four installs** through `bootEngine` with a logger at DEBUG, recording every
   WARNING/ERROR/FATAL and every thrown exception.
3. **Area sweep per install**: `Game.loadMap` → `loadMapResource` (`boot.js:5213`) → `importArea` +
   `loadAreaTerrain` for every ARE in the KEY (`Game.cpp:847–903`), recording throws, ERRORs, WED/TIS/overlay
   presence, tileProps presence and heap/RSS retention; then a WED→TIS and TIS→PVRZ binding census and a
   MOS V2→PVRZ page census over every resource of each install.

Corpora: `_blobs_/Baldur's Gate II Enhanced Edition` (62,574 key entries, 192 BIFs, 423 AREs),
`_blobs_/Baldur's Gate Enhanced Edition` (37,342 / 83 / 520), `_blobs_/Icewind Dale Enhanced Edition`
(37,683 / 168 / 173), `_blobs_/Planescape Torment Enhanced Edition` (14,586 / 250 / 208).

## Findings

| id     | severity | subsystem · port location                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | oracle cite                                                                                                                                                                                                                                                                                                                                                                             | finding + evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | proposed fix                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------ | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| LOAD-1 | P0       | load pipeline · `packages/engine/src/plugins/CREImporter/CREImporter.js:674–675` (slot count) + `:711–712` (`QuerySlot(i+1)` → `setSlotItem`), `packages/engine/src/core/Inventory.js:888–889` (`slot >= Slots.length` → `invalidSlot`), `packages/engine/src/core/Logging/Logging.js:227–230` (FATAL log + throw), profile `packages/engine/src/data/unhardcoded/pstee.js:20` (composes `UNHARDCODED_PST`, whose `slottype.2da` is `pst.js:2477`), `core/Resources/game-sources.js:313` (`pstee: UNHARDCODED_PSTEE`) | `plugins/CREImporter/CREImporter.cpp:892–899` (V1.2 → 46 item slots, V1_0/V1_1 → 38), `:1129` (`int Slot = core->QuerySlot(i + 1)`), `core/Interface.cpp:2740–2752` (`slotTypes[row].slot = strtounsigned(GetRowName(row))`), `core/Inventory.cpp:586–590` (`SetSlotItem`: `slot >= Slots.size()` → `InvalidSlot`), `core/Inventory.cpp:45–49` (`[[noreturn]] InvalidSlot` → `error()`) | **PST:EE cannot load 1,066 of its 1,093 creatures and 112 of its 208 areas.** PST:EE CREs are `CRE V1.0`, so `creItemSlotCount` returns 38 → `setSlotCount(39)` (valid slots 0–38). The `pstee` profile mounts classic PST's `slottype.2da`, which has **55** data rows whose row names run to **46**; `QuerySlot(10)` is therefore **43**, and every creature with an item in item-slot index 9 hits `SetSlotItem(43)` → `InvalidSlot` → FATAL log **plus a thrown `Error`** that escapes `GameData.getCreature` → `importArea` → `Game.loadMap` → `updateGameLoop` (no `try`/`catch` anywhere on that path — `AREImporter.js:411` calls `gameData.getCreature` bare, so the `Couldn't read actor` arm at `AREImporter.js:412–415` is bypassed — and a host tick dies). Evidence: `areas 208, threw 112`, `first failing areas: AR0100 AR0101 AR0102 AR0103 AR0103C AR0104A AR0104C AR0106 …`, stack `at invalidSlot (core/Inventory.js:292) ← at Inventory.setSlotItem (core/Inventory.js:888) ← at importCreature (CREImporter.js:712) ← at GameData.getCreature ← at importArea (AREImporter.js:411) ← at loadMapResource (boot.js:5217)`; whole-corpus CRE pass: `CREs 1093: built 27, failed 1066` (every failure `Invalid slot: 43!`). Upstream cannot arbitrate (no `pstee` game type exists in the oracle), but the port declares PST:EE supported and its own profile makes the pairing impossible. | Give `pstee` its own `slottype.2da` whose row names stay inside the 38-item table — `unhardcoded/bg2ee/slottype.2da` is exactly that (39 rows, names `10,6,1,9,5,7,8,0,2,3,35,…,34`, max 38), the same EE item table PST:EE saves. Size-from-the-table (`setSlotCount(47)`) is not the fix: `QuerySlot` would then address PST's slot ids, not the EE ones the UI and the CRE's 38-word table use. Pin it with a PST:EE census (build all 1,093 CREs + load AR0100) in the guarded test set, and record the profile change in `decisions.md` (PST:EE row). |

## Reproduce

```sh
# LOAD-1 — 112/208 PST:EE areas unloadable (FATAL + throw), with the stack
npm run mem:guard -- --label pstee-throw --limit 4G -- \
  node --expose-gc --max-old-space-size=1024 grb-tmp/load-pstee-throw.mjs \
  "_blobs_/Planescape Torment Enhanced Edition"
#   areas 208, threw 112
#   first failing areas: AR0100 AR0101 AR0102 AR0103 AR0103C AR0104A AR0104C AR0106 AR0107 AR0108 AR0109 AR0110
#   ## x112 Inventory: Invalid slot: 43!
#      at error (core/Logging/Logging.js:229)
#      at invalidSlot (core/Inventory.js:292)
#      at Inventory.setSlotItem (core/Inventory.js:888)
#      at importCreature (plugins/CREImporter/CREImporter.js:712)
#      at Object.loadCreature (boot.js:2265)
#      at GameData.getCreature (core/GameData.js:437)
#      at importArea (plugins/AREImporter/AREImporter.js:411)
#      at Object.loadMapResource (boot.js:5217)

# LOAD-1 — whole-corpus blast radius: 1066 of 1093 creatures cannot be built
npm run mem:guard -- --label pstee-cre --limit 4G -- \
  node --max-old-space-size=1024 grb-tmp/load-pstee-cre.mjs \
  "_blobs_/Planescape Torment Enhanced Edition"
#   CREs 1093: built 27, failed 1066
#   first failures: 0201GD1 (Inventory: Invalid slot: 43!), 0201GD2 (...), 3PLANEA (...)

# LOAD-1 — the slot mapping the two tables give (55 rows vs 39)
npm run mem:guard -- --label pstee-slot --limit 4G -- \
  node --max-old-space-size=1024 grb-tmp/load-pstee-slot.mjs \
  "_blobs_/Planescape Torment Enhanced Edition"
#   slottype.2da rows: 55
#   row->slot id: 0->10 1->7 2->6 3->9 4->0 5->4 6->8 7->1 8->2 9->3 10->43 11->44 12->45 13->46 ...
#   AR0100 THREW: Inventory: Invalid slot: 43!

# area sweep (all areas of an install through the engine's own load path)
npm run mem:guard -- --label allareas --limit 4G -- \
  node --expose-gc --max-old-space-size=1024 grb-tmp/load-allareas.mjs "<install>"
```

Probes are throwaway (`grb-tmp/`, rule 16): `load-boot.mjs`, `load-key-census.mjs`, `load-missing.mjs`,
`load-graph.mjs`, `load-wedtis.mjs`, `load-mospages.mjs`, `load-allareas.mjs`, `load-stage.mjs`,
`load-pstee-throw.mjs`, `load-pstee-cre.mjs`, `load-pstee-slot.mjs`.

## Verified clean — do not re-audit

- **Every `chitin.key` entry resolves exactly once, from the source GemRB would pick.** BG2:EE 62,574
  entries → 62,532 `chitin.key`, 6 `GemRB Override`, 5 `shared GemRB Override`, 31 `Sounds i18n` (loose
  WAVs), 0 unresolved; BG:EE 37,342 → 37,335 / 2 / 5, 0 unresolved; IWD:EE 37,683 → 37,680 / 2 / 1, 0
  unresolved; PST:EE 14,586 → 14,584 / 1 / 1, 0 unresolved. No KEY ref is longer than 8 chars (so
  `ResRef`'s `FixedSizeString<8>` truncation, `ie_types.h:104`, is unreachable), no archive has a duplicate
  `locator & 0x3fff` or `0xfc000` key (so `KEYImporter`'s first-wins and `BifArchive`'s last-wins lookup
  cannot disagree), and every KEY locator is present in the entry table of the BIF it names (0 bad, 0
  beyond-BIF) — `grb-tmp/load-key-census.mjs`.
- **All four installs boot headlessly through `bootEngine` with 0 ERROR/FATAL**, and the built search path
  matches `Interface.cpp:333–425` order-for-order (e.g. BG2:EE `Cache > GemRB Override > shared GemRB
Override > Movies > Sounds i18n > Scripts > Data > chitin.key > GemRB Unhardcoded data > shared GemRB
Unhardcoded data`); no BIF named by a KEY is missing (`bifs missing: []` for all four). The remaining
  warnings are upstream's own (`Invalid path given: …` for absent optional dirs, `2DAImporter Bad
signature`, `Couldn't find PRO 'SPCONEFI'`, TLK strref gaps) — `grb-tmp/load-boot.mjs`.
- **`SClassID` is byte-identical to `includes/SClassID.h`** (all 52 defines, read side by side), and
  `EXTENSIONS_BY_TYPE` matches `ResourceManager.cpp:17–70` incl. the `IE_BS_CLASS_ID` high-bit quirk.
  `typeExt(IE_BIO_CLASS_ID)`'s `bio`/`res` row (`ResourceManager.cpp:61`) is inert here: `HasFeature
(BIOGRAPHY_RES)` is **false** in bg2ee, bgee, iwdee and pstee (measured by booting each and reading
  `fxServices.hasFeature(GFFlags.BIOGRAPHY_RES)`), so the port's `bio` default equals upstream's answer on
  all four installs.
- **WED→TIS binding**: 1,040 WEDs / 5,200 overlays over the four installs — BG2:EE 400/2,000, BG:EE
  344/1,720, IWD:EE 173/865, PST:EE 123/615. Zero real misses (two BG2:EE hits were my probe's own
  case-sensitive set: `AR0041n`/`AR0045n` resolve case-insensitively, as `ResRef`/`keyMapKey` do). The only
  dangling reference in the corpus is BG:EE's orphan `AR7200.WED` (no `AR7200.TIS` **and** no `AR7200.ARE`
  in the KEY), so it is never loaded — `grb-tmp/load-wedtis.mjs`.
- **TIS→PVRZ binding**: 1,037 PVR-backed tilesets and 1,298,680 tiles over the four installs, **0 pages
  missing** from any KEY (`A100000`-style names, `TISImporter.cpp:112–121`); the night-page deviation is
  the documented r2208 one.
- **MOS V2→PVRZ binding**: 742 MOS V2 files, 10,315 blocks, **0 missing pages** in any install (BG2:EE 162,
  PST:EE 235, IWD:EE 176, BG:EE 169). IWD:EE's 67 out-of-page blocks are the already-documented EE-CHU-2
  legacy GUI set (found-issues-archive), not a new defect — `grb-tmp/load-mospages.mjs`.
- **Area sweep**: BG2:EE **423/423** areas load, 0 throws (every one with a WED, overlays, doors 1,095,
  tileProps); BG:EE **520/520**, 0 throws, 15 areas without WED/overlays — `AR2622 AR2623 AR2624 AR2634
AR2635 AR2636 AR2637 AR2638 …`, which is correct: only `AR2631` of that block ships a WED/TIS/MOS, and
  the port logs `ERROR [AREImporter] No tile map available (AR2622).` and keeps the area; IWD:EE **173/173**,
  0 throws; PST:EE 96/208 (LOAD-1 only).
- **No retention across the sweep** (rule 21): IWD:EE's 173 areas keep the heap at 100–144 MiB with
  `delMap`/`forgetMapTerrain` per area and `maps still resident: 1`; BG2:EE's 423 areas peak at 1.33 GiB
  tree RSS (guarded, limit 4 GiB) with 4 resident maps; no growth trend in either.
- **Missing/corrupt resources fail like GemRB and say so**: a missing ARE returns `null`/`-1` from
  `getMap`/`loadMap` with `WARNING [ResourceManager] Couldn't find area 'X'` (`gdb` two-sided:
  `ResourceManager.cpp:180–182` ERROR, port WARNING) and `ERROR [ARE] X: area resource not found anywhere
in this install` from `composeAreaView`; a missing 2DA logs the caller chain; a missing WED logs
  `No tile map available (ref)`; a missing PVRZ page is refused with its name — nothing throws into the
  loop except LOAD-1.
- **Data facts, not defects**: BG2:EE's `AR2900` has a travel region whose `Destination` is `AR2906`, which
  exists only as a **BCS** (`0x3ef`) — upstream fails identically (`ERROR [Map] Invalid map: AR2906`, the
  port's `Map.moveToNewArea` logs it once per destination); `Game.getMap`'s `placePersistents` extra call and
  the memoized-null log dedup are recorded deviations (r1622).

## Needs owner decision

- **`OverrideMaterialMap` / `smoverri.2da` is unported** (`AREImporter.cpp:167–190`, called from
  `MakeTileProps` at `:213`, repaints a searchmap cell's material for diagonal-only transitions). Inert on
  every corpus here: `smoverri.2da` ships in none of the four installs **and in no `unhardcoded/` set** in
  `_refs_/gemrb-master/gemrb/unhardcoded/`, so upstream's `LoadTable("smoverri", true)` returns null and the
  function returns immediately. It becomes live only for a mod supplying the table. Port the hook or record
  the omission — the call site is `core/Video/AreaView.js` `loadAreaSearchmap` (after the SR decode).
