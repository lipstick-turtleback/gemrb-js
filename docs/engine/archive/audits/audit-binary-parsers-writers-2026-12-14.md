# Audit — binary struct parsers and their writers (2026-12-14)

Scope: the layer under the 2026-12-14 parser census — the parsers whose _content_ had never been
differentially checked (TLK, 2DA, IDS, INI, BAM, MOS/TIS, PVRZ block tables) and the writers and
round-trips (`serializeAre`/`exportArea`, `serializeCre`/`putActor`, `serializeGam`). Method: for
each format I transcribed the oracle's reader (`_refs_/gemrb-master`) as literally as the JS allows
(`DataStream::ReadLine`, `Explode`, `p2DAImporter::Open`, `IDSImporter::Open`, `KeyValueGroup::AddLine`,
`StringMap::Set`) and diffed its output against the port's parser on **every** payload of that type
in the four EE installs; for the writers I did a write→read cycle over every real ARE. Everything
below is measured, not inferred. Corpora: BG2:EE (423 ARE / 611 2DA / 72 IDS / 468 INI / 455 MOS V1 /
1027 BAM V2), BG:EE (520 / 604 / 71 / 468 / 410 / 1117), IWD:EE (173 / 496 / 71 / 431 / 202 / 119),
PST:EE (208 / 146 / 89 / 286 / 249 / 218) plus all 26 `lang/*/dialog.tlk` files and the 29 vendored
`.ids` payloads. Two new defects (both P4, neither reachable from shipped data, both reproducible);
the rest of the sweep is clean and is listed at the end so it is not re-audited.

## Findings

| id     | severity | subsystem · port location                                                                                                                                                  | oracle cite                                                                                                                                         | finding + evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | proposed fix                                                                                                                                                                                                                                                                                                      |
| ------ | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PARS-1 | P4       | resources · `plugins/IDSImporter/IDSImporter.js:187–205` (`parseIds`)                                                                                                      | `plugins/IDSImporter/IDSImporter.cpp:21–33`, `core/Streams/DataStream.cpp:110–153`                                                                  | `parseIds` does not implement `DataStream::ReadLine`: it splits on `/\r?\n/` (so a **lone `\r` never ends a line** — `ReadLine` ends the line there, `DataStream.cpp:116–134`) and it `trim()`s each line before the two tests `ReadLine` feeds (`line.length()==0`, `line[0]=='#'`), so a **whitespace-indented comment** is dropped by the port and bound by upstream as `(0, "# …")`. Reproduce: `node grb-tmp/pars/ids-law.mjs` → `CR-only line endings: Open: (5,"five") (6,"six") / parseIds: (empty)` and `indented comment line: Open: (5,"five") (0,"a comment line") (6,"six") / parseIds: (5,"five") (6,"six")`. Both are silent (no log) and the CR-only case loses the **whole table** (every symbol lookup then misses, so every caller's `GetValue` answer turns into `undefined`/`-1`). Not reachable from shipped data: the port's parse equals `IDSImporter::Open` on 302 of the 303 keyed IDS files, the one exception being PST:EE `PROJECTL` (the documented PSTEE-2 `//` comment deviation) and on all 29 vendored `.ids` (0 indented-comment lines, 0 CR-only files).                                                                                                                                                                                                                                               | Route IDS text through the same `ReadLine` law the other two text importers already use (`2DAImporter.js:88–90`, `INIImporter.js:135–136`: `/\r\n                                                                                                                                                                 | \r  | \n/`+ tab→space) and move the comment test back onto the **raw** first character (no`trim`before it); trim only the symbol tail, as upstream's`Explode`already does. Pin both with a synthetic case next to`ids-decode.test.js`. |
| PARS-2 | P4       | resources · `plugins/2DAImporter/2DAImporter.js:156–161` (`Table2da.getFieldInt`), reached live from `core/Core.js:297` (`timeStructFrom2da`) and `:321` (`bg2TimeStruct`) | `core/TableMgr.h:60–70` (`QueryFieldUnsigned`/`QueryFieldSigned`), `includes/globals.h:166–204`, `core/Interface.cpp:896–904` (`ReadGameTimeTable`) | `getFieldInt` is not the oracle's typed accessor: (i) it parses `Number.parseInt(cell, 10)` where upstream is `strtoul`/`strtol` with **base 0** (`globals.h:168`, `:195–200` — `0x` hex, leading-`0` octal), (ii) a `"*"` or missing cell yields the **caller's fallback** where `QueryField` maps `"*"` to the table's **default value** (`2DAImporter.cpp:110–112`) and the caller then parses _that_ (`TableMgr.h:62`, `:68`) — the two agree only when the default parses to the fallback, as `gametime.2da`'s `0` does with `fallback = 0`, and (iii) no clamp to the destination type. The one live reader of this path is `TimeStruct.readGameTimeTable`, whose oracle form is `QueryFieldUnsigned<unsigned int>` (`Interface.cpp:896–904`), so the port runs two different numeric laws for the same law: `boot.js:3012` uses the correct `queryFieldUnsigned`, `Core.js:297/:321` use `getFieldInt`. No shipped value differs today: there is no `gametime.2da` in any of the four `chitin.key`s (probe `grb-tmp/pars/find2da.mjs` prints no `*TIME*` 2DA), so the vendored `unhardcoded/bg2/gametime.2da` is the live table and all five `DURATION` cells are plain decimals (`ROUND_SECONDS 6`, `TURN_SECONDS 60`, `ATTACK_ROUND 100`, `FADE_RESET 150  # …`, `FADE_DEFAULT 20` — `parseInt` and `strtoul` agree on all five). | Delete `getFieldInt` from `Core.js:297/:321` in favour of `Table` (`new Table(table2da).queryFieldUnsigned(row, col)`), i.e. one accessor home for the law; or make `getFieldInt` delegate to `queryField` + `strtosigned`. Pin a `*` cell and a `0x10` cell in `docs/tests/resources/2da-format.tables.test.js`. |

## Reproduce

```sh
# PARS-1 — the IDS line law, three synthetic inputs
npm run mem:guard -- --label pars-idslaw --limit 4G -- \
  node --max-old-space-size=1024 grb-tmp/pars/ids-law.mjs
#   CR-only line endings (classic-Mac text)
#     IDSImporter::Open: (5, "five") (6, "six")
#     parseIds        : (empty)          <-- the whole table is lost, silently
#   indented comment line
#     IDSImporter::Open: (5, "five") (0, "a comment line") (6, "six")
#     parseIds        : (5, "five") (6, "six")
#   and the real-corpus differential that shows shipped data is unaffected:
npm run mem:guard -- --label pars-ids --limit 4G -- \
  node --max-old-space-size=1024 grb-tmp/pars/ids-rows.mjs "_blobs_/Planescape Torment Enhanced Edition"
#   === …: 89 IDS files, 1 parse differently from IDSImporter::Open
#      PROJECTL: upstream [23,"spwi101  // chromatic orb …"] vs port [23,"spwi101"]   (PSTEE-2, documented)

# PARS-2 — the 2DA typed accessor: is there a gametime.2da to trigger it, and would it differ?
npm run mem:guard -- --label pars-gt --limit 4G -- \
  node --max-old-space-size=1024 grb-tmp/pars/find2da.mjs "_blobs_/Baldur's Gate II Enhanced Edition"
#    | total 2DA 611          <-- no gametime.2da in the key, the vendored table is live
cat packages/engine/src/data/unhardcoded/bg2/gametime.2da   # all five DURATION cells are decimal
```

## Needs owner decision (not defects)

- **`hasAltTLK()` is false for every installed language pack.** All 26 `lang/*/dialog.tlk` files —
  `de_DE`, `fr_FR`, `ko_KR`, `zh_CN`, `ja_JP`, … included — carry `language = 0` in their header
  (probe `grb-tmp/pars/tlk-langs.mjs`). `TLKImporter::HasAltTLK()` is literally `return Language`
  (`TLKImporter.cpp:426–431`) and the port mirrors it (`TLKImporter.js:242–261`), so both agree — and
  no install ships a `dialogf.tlk`, so nothing is lost. The question is only whether the ALTREF
  routing should be widened for localized installs; the oracle gives no basis, so it stays as is.
- **Three cite numbers in the ARE rest/song comments point at unrelated lines** (CIT-1 class, noted for the
  next docs pass, not a finding): `AREFormat.js:1099–1101` says the 228-byte rest block is
  `AREImporter.cpp:1696–1697` — it is `:1692–1693`; `AREFormat.js:1432` says `PutRestHeader` is
  `:2538–2566` — it is `:2536–2556`; and `AREFormat.js:1101` says `PutHeader` writes the offset at
  `:1867–1868`, which is correct. Every other cite checked in this sweep matched its line.
- **A saved area gains a 144 B song block and a 228 B rest block even when the original had
  `SongHeader`/`RestHeader` = 0** (`AREFormat.js:1098–1100`, `:1431–1435`). This is upstream:
  `CalculateHeaderSize` reserves both unconditionally (`AREImporter.cpp:1689`, `:1692`) and `PutArea`
  calls `PutRestHeader`/`PutMapAmbients` unconditionally (`:2565–2573`). Measured: BG:EE `AR0608`
  1 872 → 2 100 B, `AR9901` 284 → 656 B, and 16 BG:EE areas differ in `restHeader` after one
  write→read cycle. The read-side counterpart (a zero `RestHeader` makes upstream decode the block
  from file offset 32) is already PRST-2, with the proof that all 17 such areas decode to
  `Enabled = 0`; the `SongHeader = 0` half is the same class and equally inert. Nothing to fix —
  recorded so the next round does not read it as a regression.

## Verified clean — do not re-audit

- **2DA parsing is byte-faithful to `p2DAImporter::Open`.** 1 857 keyed 2DA payloads (611 BG2:EE,
  604 BG:EE, 496 IWD:EE, 146 PST:EE) compared field-by-field — default value, column names, every
  row name, every row's value vector, duplicates and ragged rows included — against a literal
  transcription of `2DAImporter.cpp:19–79` + `Explode` (`String.h:122–156`) + `ReadLine`
  (`DataStream.cpp:110–153`): **0 differences** (`grb-tmp/pars/2da-diff.mjs`). The ported suffixes
  (PST:EE's padded `2DA      V1.0` first line, signature-less tables) all land in the same rows.
  TBLR-3/TBLR-4 stay as recorded (both unreachable on this corpus).
- **INI parsing is byte-faithful to `INIImporter::Open` + `KeyValueGroup::AddLine`.** 1 653 keyed INI
  payloads (468 BG2:EE, 468 BG:EE, 431 IWD:EE, 286 PST:EE) compared section-by-section and
  key-by-key against a literal transcription of `INIImporter.cpp:12–59`, `DataFileMgr.h:64–95` and
  `StringMap.h:54–67`: **0 differences** (`grb-tmp/pars/ini-diff.mjs`). That covers the
  empty-section drop (the `pst ar0502.ini` `[guard5]` garbage — the warning fires 4× per PST:EE
  area INI), duplicate keys keeping the first spelling, section reuse resolving to the first
  section, and the `;`-comment rule.
- **IDS parsing matches `IDSImporter::Open` on all shipped data** — 303 keyed files over the four
  installs, 1 difference, PST:EE `PROJECTL`, which is the documented PSTEE-2 `//`-comment deviation
  (`grb-tmp/pars/ids-rows.mjs`). Also: 29/29 vendored `.ids` payloads contain no indented comment
  line and no CR-only line ending, which is why PARS-1 is P4 (`grb-tmp/pars/vendored-ids.mjs`).
- **TLK header and entry table hold every invariant, in 26 files.** For every `lang/*/dialog.tlk`
  in the four installs: signature ok, `stringsOffset == 18 + 26·count` **exactly**, the maximum
  `stringsOffset + entry.offset + entry.length` equals the **file size exactly**, 0 entries out of
  range, 0 entries with the SOUND bit but no text (so `GetString`'s early return for `l == 0`
  cannot swallow a narrator line, `TLKImporter.cpp:386–388`), and every non-empty text decodes as
  strict UTF-8 — which is what the port's `textEncodingLabelFor` selects for the `…ee` game types
  (`boot.js:1219–1232`, `Interface.cpp:1606–1613`) and is the one thing an EE-era TLK could break
  (`grb-tmp/pars/tlk-langs.mjs`). `hasEndingNewline` is wired before first use (`boot.js:5849`).
- **`serializeAre` round-trips every real area.** `parseAre` → `parseAreEntities` → `serializeAre` →
  parse again, comparing every decoded section record field by field: BG2:EE 422/423, BG:EE 502/520,
  IWD:EE 173/173, PST:EE 208/208 stable (`grb-tmp/pars/are-stable.mjs`; features supplied per
  install). The BG:EE residue is _not_ a port loss: 16 areas are the `restHeader` arm and 1 the
  `songs` arm of the owner-decision note above, and the one throw in each of BG2:EE/BG:EE is an
  actor stub with `creSize == 0` (`OH8100` "Lounge Guard 1", BG2:EE `AR2200` "HunterN"), which
  upstream also refuses — `SliceStream(str, 16060, 0)` is an empty stream, so
  `actorMgr->Open` fails and `GetActor` returns false with "Couldn't read actor"
  (`AREImporter.cpp:1102–1128`). Section **byte lengths are preserved exactly** for all 423 BG2:EE
  areas, i.e. no section is dropped on write.
- **The ARE header writer's field conditions match `PutHeader` one for one** — `Count ? Offset : 0`
  vs unconditional per field (`AREFormat.js:1137–1165` ↔ `AREImporter.cpp:1830–1875`), the
  `AUTOMAP_INI` extra dword and the 52-byte tail, the V9.1 16-byte header, `lastSave` =
  `UseAsLibrary ? map->LastSaveTime : GameTime` (`AREImporter.js:936–939` ↔ `:1812`). The 8 header
  fields that differ between a file and its rewrite are the _offsets_ of stale/aliased original
  sections (`AR0700`: file `spawnOffset 21028` with `spawnCount 0`, `itemsOffset == ambiOffset`),
  which upstream recomputes too — offsets are not an oracle, contents are.
- **MOS V1 decoding is structurally identical to `MOSImporter::GetSprite2Dv1`** (palette per 64×64
  block at `PalOffset + blockIdx·1024`, the offset table, the `bw`/`bh` edge rule, the green-mask
  colour key, `ReadRGBA`'s `Amask == 0` → `word == GreenMask ? 0 : 255`), and the data supports it:
  1 316 MOS V1 files over the four installs have **every** palette block, every offset-table entry
  and every block's `bw·bh` pixel range inside the file, and `cols·64 ≥ width`, `rows·64 ≥ height`
  everywhere (`grb-tmp/pars/mosv1-extent.mjs`). Header field order re-verified against
  `MOSImporter.cpp:32–36` (size is two `ieWord`s, then two `ieWord`s, then two `ieDword`s).
- **Every MOS V2 / BAM V2 block table obeys both bounds `PvrzBlockReader` enforces.** 4 installs,
  742 MOS V2 files / 10 315 blocks and 2 481 BAM V2 files / 8 735 frames / 28 319 blocks: **0**
  blocks exceed the bitmap (`destX+w > width`, `destY+h > height`), **0** frames exceed the block
  table (`idx+cnt > blockCount`), **0** block records past EOF (`grb-tmp/pars/pvrz-blocks.mjs`).
  `PVRZ_BLOCK_SIZE` is 28 = `sizeof(BAMV2DataBlock)`/`MOSV2DataBlock`.
- **`parseItm` reads the V1/V1.1/V2.0 header in exactly `ITMImporter::GetItem`'s order**, so every
  file-absolute offset matches IESDP: 0x10 replacement, 0x18 flags, 0x1c type, 0x1e usability,
  0x22 animation (2 B), 0x2a…0x2f min-ability bytes + kit bytes, 0x34 price, 0x38 stack, 0x3a icon,
  0x42 lore, 0x44 ground icon, 0x4c weight, 0x50/0x54 descriptions, 0x58 desc icon, 0x60 enchantment,
  0x64 ext-header offset, 0x68 count, 0x6a feature offset, 0x6e/0x70 equipping pair — and the PST
  dialog/wield/26-byte block sits exactly where `ITMImporter.cpp:197–206` reads it. The load-time
  hacks live in `importExtHeader` and match `:291–333` (finesse XOR, `pa--`, melee → 78, the
  arrow/xbow/bullet qualifier, the BOW/BOLT and `(1<<ProjectileType)>>1` fallbacks), and
  `MELEEHEADER_USESPROJECTILE` is 0 in every game's `gemrb.ini`, so the melee arm is the live one.
- **`GFFlags` is index-for-index equal to `enum class GFFlags` (`includes/globals.h:37–132`)** —
  91 entries, `count` last; the four constants other findings depend on are the right ones
  (`HAS_EE_EFFECTS 13`, `AUTOMAP_INI 16`, `INFOPOINT_DIALOGS 67`, `MELEEHEADER_USESPROJECTILE 73`).
  `index_t` really is `uint16_t` (`Animation.h:23`), so `readFlt`'s `& 0xffff` on
  `firstFrame + framesCount` and the 65 535-entry FLT of an empty cycle at `FirstFrame 0xFFFF` are
  upstream's own numbers, not a wrap bug.
- **BAM V1 frame/FLT/palette handling matches the oracle**, including the two documented
  deviations (`readFlt`'s identity fallback for `FLTOffset == 0` and its logged out-of-range table
  vs upstream's silent garbage read; `Palette.fromBGRA`'s `a ? a : 255` is `BAMImporter.cpp:119`
  verbatim); `getPalette()` publishes the palette-only format (`:286`) while frames publish
  `HasColorKey + CompressedColorIndex` (`:170`).
- **`SAVImporter` matches `SAVImporter.cpp` structurally** (`SAV V1.0` + `fnlen/name(declen)/complen`
  records, `registerLocation` at the _declen_ dword, `.are` detected at `len-4`, the `0xcdcdcdcd`
  complen placeholder patched after the zlib stream). Its extra checks are marked port deviations
  (rule 12) and none of them is reachable from the data — no install ships a `.sav`
  (`find _blobs_ -iname '*.sav'` → empty), so there was no real savegame corpus to diff against.
- **`gamStoredFileSize` cannot disagree with the writer**: it returns
  `serializeGam(exportGame(…)).length` (`GAMImporter.js:1385–1404`), so the upstream
  sizing/writer skews (GAM-1/GAM-2/GAM-3, UE-RES-12) cannot be reintroduced by the port's own
  arithmetic.
