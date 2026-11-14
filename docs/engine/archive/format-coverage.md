> Historical snapshot. See [port status](../port-status.md) for current progress.

# Game data format coverage — recursive audit

Date: 2026-11-12 (round 202) · Goal: every byte of every Infinity Engine resource
type reads correctly into well-named properties, with a usage scenario and a test,
cross-checked against the [reference sources](.././reference-sources.md) (GemRB =
behavior, NearInfinity/WeiDU/IESDP = structure).

Type IDs are the GemRB `SClassID.h` / `ResourceManager.cpp TypeExt()` table, ported
verbatim in `packages/core/src/resources/resource-types.js` (`TYPE_BY_EXT`).

Legend: ✅ parsed + unit-tested · 🟡 partial / host-inline · ❌ no parser ·
➖ not needed for the web engine (replaced by web tech or out of scope).

## Core gameplay formats (must be byte-exact)

| Ext | Type    | Parser                                      | Test                                              | Status | Usage scenario                                    | Structure authority                                     |
| --- | ------- | ------------------------------------------- | ------------------------------------------------- | ------ | ------------------------------------------------- | ------------------------------------------------------- |
| KEY | 0x20000 | `key.js`                                    | `key.test.js`                                     | ✅     | resource index → BIF lookup                       | IESDP + NI `key/`                                       |
| BIF | 0x20000 | `bif.js`                                    | `bif.test.js`                                     | ✅     | archive of resource bytes                         | IESDP + NI `key/`                                       |
| TLK | 0x60000 | `tlk.js`                                    | (resources)                                       | ✅     | dialog/strref text                                | IESDP + NI `text/`                                      |
| 2DA | 0x3f4   | `table-2da.js`                              | `gemrb-oracle-2da`                                | ✅     | engine tables (stats/XP/…)                        | IESDP + GemRB `unhardcoded/`                            |
| IDS | 0x3f0   | `ids.js`                                    | `ids.test.js`, `gemrb-oracle-ids`                 | ✅     | symbol↔id (EA/class/opcode)                       | IESDP + WeiDU `ids.ml`                                  |
| ARE | 0x3f2   | `are.js` (+`are-writer.js`)                 | `area.test.js`, `area-real-disc`                  | ✅     | area: actors/doors/containers/regions             | IESDP + NI `are/`                                       |
| WED | 0x3e9   | `wed.js`                                    | `wed.test.js`                                     | ✅     | tilemap / wall geometry                           | IESDP + NI `wed/`                                       |
| TIS | 0x3eb   | `tis.js`                                    | `tis.test.js`                                     | ✅     | tileset pixels                                    | IESDP + NI `graphics/`                                  |
| MOS | 0x3ec   | `mos.js`                                    | `mos.test.js`                                     | ✅     | background / map bitmap                           | IESDP + NI `graphics/`                                  |
| BAM | 0x3e8   | `bam.js`                                    | `bam.test.js`                                     | ✅     | sprites / animations / icons                      | NI `graphics/` (BAM)                                    |
| PAL | 0x6     | `pal.js`, `palette.js`                      | `pal.test.js`                                     | ✅     | BAM palettes                                      | NI `graphics/`                                          |
| BMP | 0x1     | `bmp.js`                                    | `bmp.test.js`                                     | ✅     | portraits / static images                         | NI `graphics/`                                          |
| PNG | 0x40b   | `png.js`                                    | `png.test.js`                                     | ✅     | EE images / encode                                | NI `graphics/`                                          |
| CRE | 0x3f1   | `cre.js`                                    | `cre.test.js`, `cre-real-disc`                    | ✅     | creature stats/inventory/spells                   | IESDP + NI `cre/` + WeiDU `cre.ml`                      |
| ITM | 0x3ed   | `itm.js`                                    | `itm.test.js`, `itm-real-disc`, `format-crossref` | ✅     | items / weapon headers / equipping fx             | IESDP + NI `itm/`                                       |
| SPL | 0x3ee   | `spl.js`                                    | `spl.test.js`, `format-crossref`                  | ✅     | spells / headers / effects                        | IESDP + NI `spl/`                                       |
| EFF | 0x3f8   | `effect.js` (V1 + standalone V2 `parseEff`) | `format-crossref`, `eff.test.js`                  | ✅     | effect record (embedded V1 + standalone .EFF V2)  | IESDP `eff_v1/v2` + NI `effects/` + GemRB `EFFImporter` |
| DLG | 0x3f3   | `dlg.js`                                    | `dlg.test.js`                                     | ✅     | dialogue state machine                            | IESDP + WeiDU `dlg.ml`                                  |
| BCS | 0x3ef   | `bcs.js`                                    | `bcs.test.js`, `bcs-real-disc`                    | ✅     | compiled scripts                                  | IESDP + WeiDU `bcsparser.mly`                           |
| STO | 0x3f6   | `sto.js`                                    | `sto.test.js`                                     | ✅     | stores / services                                 | IESDP + NI `sto/`                                       |
| WMP | 0x3f7   | `wmp.js`                                    | `wmp.test.js`                                     | ✅     | world map / travel                                | IESDP + NI `wmp/`                                       |
| PRO | 0x3fd   | `pro.js`                                    | `pro.test.js`, `pro-real-disc`                    | ✅     | projectiles                                       | IESDP + NI `pro/`                                       |
| GAM | 0x3f5   | `gam.js`                                    | `gam.test.js`                                     | ✅     | campaign / party state                            | IESDP + NI `gam/`                                       |
| SAV | 0x50000 | `sav.js`                                    | `sav.test.js`                                     | ✅     | save archive                                      | IESDP + NI `sav/`                                       |
| ACM | 0xfff   | `acm.js`                                    | `acm.test.js`                                     | ✅     | compressed audio                                  | NI `sound/`                                             |
| VVC | 0x3fb   | `vvc.js`                                    | `vvc.test.js`                                     | ✅     | spell-hit / overlay animation (full 0x1EC record) | IESDP `vvc_v1` + GemRB `ScriptedAnimation`              |
| CHU | 0x3ea   | `chu.js`                                    | `chu.test.js`                                     | ✅     | GUI windows + typed controls (full layout)        | IESDP `chu_v1` + NI `chu/`                              |

## Secondary / save / EE formats

**Policy (user, round 202): every original parser is wanted for preservation, even
if the web host does not use it yet.** ❌ below means "to implement", not "skip".
The web UI may replace CHU/FNT at runtime, but the bytes must still parse + test.

| Ext          | Type            | Status | Notes                                                                                    |
| ------------ | --------------- | ------ | ---------------------------------------------------------------------------------------- |
| VAR          | 0x90000         | ✅     | `var.js` + test — script variable records (scope/name/value); IESDP `var`                |
| CHR          | 0x3f9           | ❌     | exported character; NI `cre/` (CHR variant)                                              |
| VEF          | 0x3fc           | ✅     | `vef.js` + test — visual-effect composite (primary/secondary components); IESDP `vef_v1` |
| WFX          | 0x5             | ✅     | `wfx.js` + test — wave playback variation (NOT weather); IESDP `wfx_v1`                  |
| MUS          | 0xffe           | 🟡     | music list (host audio); NI `sound/`                                                     |
| WAV          | 0x4             | 🟡     | PCM audio (host `sound.js`); NI `sound/`                                                 |
| FNT          | 0x400           | ✅     | `fnt.js` + `fnt.test.js` — EE bitmap font (sizes/glyphs/kerning/coords); IESDP `fnt_v1`  |
| MVE/WBM      | 0x2             | ❌     | movies (container parse); NI `video/`                                                    |
| BIO/RES      | 0x3fe           | ❌     | biography text; NI `text/`                                                               |
| INI/SRC      | 0x802/0x803     | ❌     | config / EE script source (text)                                                         |
| OGG/PVRZ/TTF | 0x7/0x404/0x40a | ❌     | EE audio/texture/font                                                                    |
| TOH/TOT      | 0x70000/0x80000 | ❌     | talk tables; NI `to/`                                                                    |
| PLT          | 0x6             | ✅     | = PAL (palette)                                                                          |

## Gaps to close (priority order)

1. ✅ **VVC core parser** (round 202): `vvc.js` decodes the full 0x1EC record with
   named fields + `vvc.test.js`. Authority: IESDP `vvc_v1`, GemRB
   `ScriptedAnimation.cpp`. (Host `loadSpellHit` can now project it.)
2. ✅ **CHU parser** (round 202): `chu.js` decodes header/windows/control table +
   typed controls (button/slider/textedit/textarea/label/scrollbar) + `chu.test.js`.
   Authority: IESDP `chu_v1`, NI `chu/`.
3. ✅ **Standalone EFF V2** (round 203): `parseEff` reads the 8-byte header + the
   264-byte V2 body (via `decodeCreEffect`) + `eff.test.js`. Authority: IESDP
   `eff_v2`, GemRB `EFFImporter.cpp:29–73`.
4. ✅ **FNT** (round 203): `fnt.js` decodes the EE bitmap font (header counts →
   char codes / size metrics / glyph metrics / kerning / coordinates) + `fnt.test.js`.
   Authority: IESDP `fnt_v1`.
5. ✅ **VEF** (round 204): `vef.js` decodes the header + primary/secondary
   component tables (0xe0 records: start/loop ticks, resource type/name, cycles) +
   test. Authority: IESDP `vef_v1`, NI `vef/`.
6. ✅ **VAR** (round 204): `var.js` decodes the 40-byte variable records
   (scope/name/value) + test. Authority: IESDP `var`. **CHR** still ❌ (NI `cre/`).
7. ✅ **WFX** (round 204): `wfx.js` decodes the 0x108 wave-variation header + test.
   Authority: IESDP `wfx_v1`. **MUS / WAV** still 🟡 (host audio; NI `sound/`).
8. **TOH/TOT, BIO, INI/SRC, MVE/WBM, OGG/PVRZ/TTF, CHR** (❌): remaining
   preservation parsers (text/container/EE).

## Test strategy

- Every core format has a synthetic-byte unit test (sentinel values at documented
  offsets) **and** a gated real-disc test (`GRB_TEST_DATA=1`) over the demo's
  shipped resources. `format-crossref.test.js` pins the gameplay-critical records
  (effect/ITM/SPL) explicitly to NearInfinity/IESDP/GemRB offsets.
- New parsers follow the same pattern: named properties, offset cites in JSDoc,
  synthetic + real-disc tests, and a row in this table.
