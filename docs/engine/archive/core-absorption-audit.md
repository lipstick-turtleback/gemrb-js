# Core → Engine absorption audit

Date: 2026-11-17 · Status snapshot for the GemRB-faithful consolidation.

## Target (owner directive)

One engine that mirrors the C++ GemRB sources **as closely as possible** — original
file names, structure, and methods. **No duplications, no scattered files.** The
only permitted deviations are the end-user platform interfaces: drawing (video),
sound (audio), mouse/keyboard (input), filesystem read/write, time. The legacy
`@grb/sim` behavioral port is archived (`_archive_/sim`, hints-only); its leftover
decoders in `@grb/core` are being absorbed into the engine and the duplicates
removed. `packages/engine/src/core/` ↔ GemRB `core/`, `packages/engine/src/plugins/`
↔ GemRB `plugins/` (the plugin tree already matches GemRB's 1:1).

Gate: **2203/2203** unit tests pass with `GRB_TEST_DATA=1`; biome + web build clean.

## ✅ Done — absorbed into the engine (GemRB homes)

Format decoders moved out of `@grb/core` into their GemRB plugin/module homes,
core files deleted, consumers re-pointed, barrel exports added:

| Symbol(s)                                    | Engine home                        | GemRB source                      |
| -------------------------------------------- | ---------------------------------- | --------------------------------- |
| `parseSto`                                   | `plugins/STOImporter`              | `STOImporter.cpp`                 |
| `parseChu`                                   | `plugins/CHUImporter`              | `CHUImporter.cpp`                 |
| `parsePro` + flags                           | `plugins/PROImporter`              | `PROImporter.cpp`                 |
| `parseIds`/`IdsTable`                        | `plugins/IDSImporter`              | `IDSImporter.cpp`                 |
| `parseCre`/`Cre`/`serializeCre`/effects      | `plugins/CREImporter`              | `CREImporter.cpp`                 |
| `readEffectV1`/`parseEff`                    | `plugins/EFFImporter`              | `EFFImporter.cpp`                 |
| `parseItm`                                   | `plugins/ITMImporter`              | `ITMImporter.cpp`                 |
| `parseSpl`                                   | `plugins/SPLImporter`              | `SPLImporter.cpp`                 |
| `parseIni`/`IniFile`                         | `plugins/INIImporter`              | `INIImporter.cpp`                 |
| `parseWmp`                                   | `plugins/WMPImporter`              | `WMPImporter.cpp`                 |
| `parseGam`/`serializeGam`                    | `plugins/GAMImporter`              | `GAMImporter.cpp`                 |
| `parseTlk`/`Tlk`                             | `plugins/TLKImporter`              | `TLKImporter.cpp`                 |
| `parse2da`/`Table2da`                        | `plugins/2DAImporter`              | `2DAImporter.cpp`                 |
| `parseBcs` + records                         | `core/GameScript/BCS.js`           | `GameScript.cpp`/`ParseBCS.cpp`   |
| `parseAre`/`parseAreEntities`/`serializeAre` | `plugins/AREImporter/AREFormat.js` | `AREImporter.cpp`                 |
| `parseDlg` + flags                           | `plugins/DLGImporter`              | `DLGImporter.cpp`                 |
| `parseSav`/`serializeSav`                    | `plugins/SAVImporter`              | `SAVImporter.cpp`                 |
| `parseChitinKey`/`ChitinKey`                 | `plugins/KEYImporter`              | `KEYImporter.cpp`                 |
| `parseSearchmap`/`PATH_MAP_FLAGS`            | `core/Searchmap.js`                | `TileProps.h`/`AREImporter.cpp`   |
| avatar table law                             | `core/Avatars.js`                  | `CharAnimations.cpp`              |
| unhardcoded tables                           | `data/unhardcoded/`                | GemRB `unhardcoded/`              |
| resource pipeline + contracts                | `core/Resources/`                  | `Interface.cpp`/`ResourceMgr.cpp` |
| `mainLogger` facade                          | `core/Logging/MainLogger.js`       | `Logging.cpp`                     |

**`boot.js` has ZERO `@grb/core` imports** — all 12 originally-flagged imports absorbed.

### Duplications removed (canonical GemRB home kept)

- `IE_ANI` + `MAX_ANIMS` → canonical `core/CharAnimations.js` (`CharAnimations.h:29–50`,
  incl. `RUN=HIDE` alias). `Avatars.js`/`Movable.js` import+re-export, no redefinition.
- `SEARCHMAP_TILE_WIDTH/HEIGHT/DIAGONAL` → canonical `core/Region.js` (`Region.h:88–90`);
  `Searchmap.js` re-exports; misnamed `SEARCHMAP_DIAGONAL` dropped.
- `typeExt` → canonical `core/ResourceSource.js` (`ResourceManager.cpp:64–68` returns
  `""` for unknown class ID). Redundant `Resources/resource-types.typeExt` removed;
  test updated to the faithful behavior.

## 🟡 Partial — transitional `@grb/core` imports inside the engine

34 engine files still import core **primitives** (not logic): `BinaryFormatError`
(11), `UnsupportedFormatError` (7), `BinaryReader` (2), `ByteWriter`/`writeFixed`,
`openBifArchive`, `GEM_ENCRYPTION_KEY`/`decryptIfEncrypted`, `decodeBmp`,
`decodeBase64`. These are the invented/decode-side primitives below; absorbing them
clears the remaining engine→core coupling.

The CRE/EFF/ITM/SPL cluster is fully on the faithful `DataStream`; the other folded
plugins (2DA/IDS/INI/WMP/GAM/TLK/KEY/ARE/DLG/BCS/STO/CHU/PRO/SAV) still decode via
`BinaryReader`/`DataView` transitionally — **transport conversion to `DataStream`
is pending** for those.

## ❌ Missing — still in `@grb/core` (to absorb)

Rendering/image formats (the largest coupled group, feeds `composeAreaView` + host
sprites): `bam`, `mos`, `tis`, `wed`, `bmp`, `pal`, `palette`, `paperdoll`, `pvrz`,
`png`, `rle`. GemRB homes: `BAMImporter`/`MOSImporter`/`TISImporter`/`WEDImporter`/
`BMPImporter`/`PLTImporter`/`PNGImporter`/`PVRZImporter` + `core/Palette.cpp`.

Audio/animation/font/misc: `acm` (`ACMReader`), `wav` (`WAVReader`), `vvc`/`wfx`/`vef`
(`core/ScriptedAnimation`/`VEFObject`), `fnt` (`TTFImporter`/`FontManager`), `var`
(`core` variables), `bif` (`BIFImporter`), `encr` (`core/Streams/DataStream` encryption).

Primitives: `binary/errors` (→ `includes/errors.h`), `binary/base64` (port utility),
`binary/reader` (`BinaryReader` — invented, retire), `binary/writer` (`ByteWriter` —
→ `DataStream` write side).

Host-side: `render/canvas.js` (`RgbaCanvas` — invented software canvas; the host
Video proxy is the GemRB seam), `world/area.js` (`composeAreaView` — area floor
composition; GemRB does this in `Map::DrawMap`/`TileOverlay` + WED/TIS), `world/areas.js`
(area census — host tooling).

## 🔁 Redo / reconcile — remaining dual ports

These exist because the sim-era decode port and the engine structural port overlap.
Per the directive, keep the GemRB-faithful structural version and remove the leftover:

1. **Palette** — `core/Palette.js` (Color-array, faithful `Palette.cpp`) vs
   `core/formats/palette.js` (rgba-buffer decode convenience) + `PalettedImageMgr.js`.
   The decoders (bmp/bam/mos/tis/pal) + `applyPalette` + host sprites use the rgba
   version. Reconcile onto the faithful `Palette` (or keep one decode-side helper in
   the engine, not core). **Largest reconciliation.**
2. **BCS** — `core/GameScript/ParseBCS.js` (faithful streaming reader) vs
   `core/GameScript/BCS.js` (`parseBcs`, sim-era). `boot.js` uses `parseBcs` for
   prefetch dependency scanning. Reconcile: make boot use `ParseBCS`, retire `BCS.js`
   (or fold its record classes into the faithful module).
3. **Logging** — `core/Logging/Logging.js`+`Logger.js` (faithful `Logging.cpp`) vs
   `MainLogger.js` (sim-era convenience facade). Reconcile `mainLogger` onto the
   faithful Logging API (or keep one facade in the engine).
4. **BinaryReader vs DataStream** — retire the invented `BinaryReader`; convert the
   remaining plugin decoders to the faithful `DataStream`/`MemoryStream` (already done
   for the CRE/EFF/ITM/SPL cluster). `ByteWriter` → `DataStream` write side.

## 🎛️ Platform interfaces — the permitted deviations

`@grb/platform-node` / `@grb/platform-web` implement the GemRB core contracts
(`RandomAccessFile`/`GameFilesystem`/`CompressionService`/`VideoService`/`AudioService`/
`InputService`/`TimeService`, now in `engine/core/Resources/contracts.js`). These are
the only host-specific layers (drawing/sound/mouse/fs/time). Movies skipped; audio is
a no-op seam (owner). The host `apps/game` is the interim mechanics harness; the real
CHU/BAM GUI is a later milestone.

## Suggested order

1. Reconcile the small dual ports (BCS, logging) — low risk, removes leftovers.
2. Absorb the primitives (`errors`/`base64`/`encr`/`bif`) + retire `BinaryReader`
   by converting plugin transport to `DataStream`.
3. Reconcile Palette, then absorb the rendering group (bmp/pal/bam/mos/tis/wed/
   pvrz/png/rle/paperdoll) into their plugins on the faithful Palette.
4. Move `composeAreaView`/`RgbaCanvas` to engine/host; absorb audio/animation/font/var.
5. Delete `@grb/core` once empty; update AGENTS.md rule 4 + port-plan; re-map the
   legacy sim ledger entries to engine; relocate transitional core tests.

## Progress update (2026-11-17, continued)

- Dedup landed: `IE_ANI`/`MAX_ANIMS` → `CharAnimations.js`; `SEARCHMAP_TILE_*` →
  `Region.js`; `typeExt` → `ResourceSource.js` (test asserts GemRB's `""`-on-unknown).
- `base64` codec absorbed into `core/Resources/base64.js` (core file deleted).
- AGENTS.md restated target: faithful GemRB mirror, no duplications/scattered files,
  only canvas/sound/mouse+keyboard/fs platform-dependent (web UI). Rule 4 marks
  `packages/core` transitional (do not add logic there).
- Remaining engine→core primitive imports: `BinaryFormatError`/`UnsupportedFormatError`
  (best absorbed after the rendering formats move, to avoid widespread transitional
  inversions), `BinaryReader`/`ByteWriter` (retire via DataStream conversion),
  `encr`/`bif`/`decodeBmp`.
- Next big block: Palette reconciliation (faithful Color-array `core/Palette.js` vs
  decode-side rgba `core/formats/palette.js`) then the rendering group
  (bmp/pal/bam/mos/tis/wed/pvrz/png/rle/paperdoll) into their plugins.

## Progress update (2026-11-17, rendering group)

- **Rendering group absorbed** (bee50df4): BMP/BAM/MOS/TIS/PAL/paperdoll → their
  GemRB Importer plugins on the canonical engine `Palette` (Color-array). The
  sim-era `core/formats/palette.js` (rgba-buffer) + `rle.js` **deleted** — Palette
  gained byte-loaders + `applyPalette` + `rgbaBytes`/`get`; RLE uses `core/Video/RLE.js`.
  Byte-identical palette output verified; browser travel probe PASS (AR0602 renders
  32 sprites + TIS floor + fog, travels to AR0601 and back).
- Remaining core: `wed`, `pvrz`, `png` (rendering); `acm`, `wav` (audio); `vvc`,
  `vef`, `wfx` (animation); `fnt` (font); `var` (variables); `bif`, `encr`
  (pipeline/crypto); `binary/errors`, `binary/reader`, `binary/writer` (primitives);
  `world/area` (composeAreaView), `world/areas`, `render/canvas` (RgbaCanvas).
- Dual ports still to reconcile: BCS (`ParseBCS.js` vs `BCS.js`), logging
  (`Logging.js`/`Logger.js` vs `MainLogger.js`), paperdoll (`Paperdoll.js` vs
  `CharAnimations.setupPaperdollColours`).

## Progress update (2026-11-17, all formats absorbed)

- **WED/PVRZ/PNG** → WEDImporter/PVRZImporter/PNGImporter (b6c69bc3).
- **BIF/ACM/WAV/VAR + IE encryption** → BIFImporter/ACMReader/WAVReader/core/VarFile.js
  - core/Streams/Encryption.js (DataStream.cpp:13–56 law) (5f8c61da).
- **FNT/WFX** → TTFImporter/FNT.js + core/ResourceManager.js; **redundant sim-era
  parseVef/parseVvc retired** (faithful VEFObject.loadVEF / ScriptedAnimation.loadVVC
  are canonical, batch14/17 cover them) (a04da72d).

**Every format decoder is now in the engine.** `@grb/core` is down to 7 files:
`binary/errors` (BinaryFormatError/UnsupportedFormatError), `binary/reader`
(BinaryReader — invented, to retire via DataStream), `binary/writer` (ByteWriter),
`render/canvas` (RgbaCanvas), `world/area` (composeAreaView), `world/areas` (census),
`index.js`. Remaining: absorb the primitives (errors/writer; convert plugin transport
off BinaryReader onto DataStream), move composeAreaView/RgbaCanvas to engine/host,
then delete `@grb/core`. Dual ports still to reconcile: BCS (ParseBCS vs BCS.js),
logging (Logging/Logger vs MainLogger), paperdoll (Paperdoll vs CharAnimations).

## Milestone (2026-11-17): @grb/core DELETED — engine self-contained

- **errors** (`BinaryFormatError`/`UnsupportedFormatError`) → `engine/core/errors.js`
  (includes/errors.h home) (3203c90b).
- **software-raster helpers** (`RgbaCanvas`/`composeAreaView`/`keyAreaNames`/
  `loadableAreas`) → `engine/core/Video/` (864d0fb4).
- **BinaryReader/ByteWriter/writeFixed** → `engine/core/Streams/BinaryReader.js` +
  `ByteWriter.js` (transitional stream utilities; the faithful DataStream/MemoryStream
  is the GemRB home — converting plugins off BinaryReader is the remaining refinement).
- **36 transitional core tests + helpers + fixtures relocated** to `engine/test/`.
- **`@grb/core` package deleted**; deps removed from engine/platform-node/platform-web/
  cli; workspaces updated; `npm install` clean. Packages now: engine, platform-node,
  platform-web (+ apps/cli, apps/game).

**The engine is now independent and portable**, mirroring GemRB's core/ + plugins/
tree. Gate 2195/2195 (GRB_TEST_DATA), check + build:web clean, browser travel probe
PASS (AR0602 renders + travels). Remaining refinements: retire BinaryReader onto
DataStream; reconcile BCS/logging/paperdoll dual ports; re-map legacy sim ledger
entries; archive superseded plan docs.

## Progress update (2026-11-17, BinaryReader retirement 13/15)

Retiring the invented BinaryReader onto the faithful MemoryStream/DataStream:

- **Converted (13):** BMP, PLT, WAV, MOS, TIS, PVRZ, KEY, WED, BAM, TLK, AREFormat,
  SAV, BIF. Mechanical renames (readU32→readDword, readU16→readWord, readI16→
  readWordSigned, readBytes→read, readFixed→readRTrimString, seek(v)→seek(v,
  GEM_STREAM_START), skip→seek(Pos+n), .pos→.Pos, .remaining→(size-Pos), .label→
  .filename); faithful __checkSig (absolute-offset signature, cursor unchanged) +
  __readText (windows-1252, no NUL) adapters; reader.slice(off,size).data→
  data.subarray. Fixed nested-paren seeks (undefined seek type → InvalidPos), chained
  readText, entity .pos vs reader .Pos, chainable seek refactors.
- **DONE: GAM, ACM converted; BinaryReader.js deleted.** GAM uses explicit bounds
  checks (throw BinaryFormatError on out-of-range); ACM BitReader .remaining→(size-Pos).
  readRTrimString fixed to windows-1252. reader.test.js removed (streams.test.js covers
  the faithful transport). The invented BinaryReader is fully retired — all 15 plugins
  ride GemRB MemoryStream/DataStream. consoleSink routes WARNING→console.warn.
