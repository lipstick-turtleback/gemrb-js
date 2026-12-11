# IWD:EE random treasure audit — 2026-12-11

Gameplay pass after r2278. A debug boot of IWD:EE AR7001 logged
`[boot:Interface] Nonexistent random item (bad table entry) detected: misc21 misc18`.
The live `RtRows` map (97 rows) held cells with spaces, such as `rndtre01 →
"arow01*8 arow01*8"` and `rndtre07 → "BootFox ShldRng"`. Each finding below was
checked against the oracle and the IWD:EE data.

## What the data says

- IWD:EE ships no `randitem.2da`. The r2275 profile (`data/unhardcoded/iwdee.js`)
  lays bg2ee's files over iwd's, so it takes bg2ee's `randitem.2da`: `RND 5`
  with the tables `RNDTREAS`, `RNDEQUIP`, `RNDMAGIC`, `RNDSCROL` and `RNDWEP`.
  GemRB's own `unhardcoded/iwd/randitem.2da` and `unhardcoded/how/randitem.2da`
  read `RND RNDTRES`, the single classic IWD table.
- IWD:EE ships both formats in `DEFAULT.BIF`:
  - `RNDTRES.2da` has 89 rows named `RNDTRE01`–`RNDTRE89` and 20 columns, with
    no malformed cell.
  - `RNDTREAS.2da` has 86 rows and 19 column headers, and every row line starts
    with a space (` Arow_P1 arow01*8 …`).
- A scan of every IWD:EE CRE, ARE and STO resource (`grb-tmp/rnd-scan.mjs`)
  finds only `RNDTRE01`–`RNDTRE89` as random items: 209 references. The other
  `RND*` matches (`RNDWWOLF`, `RNDSAWAR`, …) are creature names.

## Upstream behavior for those bytes

The port's 2DA reader matches upstream line for line, so this is not an
importer bug:

- `2DAImporter.cpp:56–73`: the row name is the line up to its first space. A
  leading space gives the empty name `""`.
- `String.h:121–160` `Explode(…, ' ', colNames.size() - 1)`: `Arow_P1` becomes
  cell 0, and the 18th and last cell keeps the rest of the line,
  `arow01*8 arow01*8`.

`ReadItemTable` (`Interface.cpp:3158–3183`) keys the rows `RNDTRE01`–`RNDTRE86`
by prefix and index. It stores each cell as a `ResRef`, which is
`FixedSizeString<8>` (`ie_types.h:104`), so upstream truncates
`misc21 misc18` to `misc21 m`. That still names no item, so upstream logs the
same error with the truncated name.

## Findings

| id    | severity | port location                                   | oracle                                                             | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----- | -------- | ----------------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| IRT-1 | P2       | `data/unhardcoded/iwdee.js` (r2275 composition) | `unhardcoded/iwd/randitem.2da`, `unhardcoded/how/randitem.2da`     | The composed IWD:EE profile takes bg2ee's `randitem.2da`, so random treasure reads the BG2-style `RNDTREAS` table. In IWD:EE that table is malformed: 101 of its cells hold two items, every row name is empty, and it has only 86 rows. A pick from one of the merged cells fails (`misc21 misc18`), and `RNDTRE87`–`RNDTRE89`, which IWD:EE's areas and creatures use, resolve to nothing. GemRB's IWD profiles read `RNDTRES`, which IWD:EE ships well formed with all 89 rows. |
| IRT-2 | P3       | `core/GameData.js` `readItemTable`              | `Interface.cpp:3158–3183`, `Interface.h:126–140`, `ie_types.h:104` | `ReadItemTable` stores the item list as `std::vector<ResRef>` and keys it by a `ResRef`. Both are 8-character `FixedSizeString`s. The port kept full strings, so an over-long cell or row name stayed whole: `misc21 misc18` where upstream has `misc21 m`.                                                                                                                                                                                                                        |

### Fix

- IRT-1: `iwdee.js` keeps iwd's `randitem.2da` over bg2ee's, so it reads
  `RND RNDTRES`. This is a choice in the port-composed profile, recorded in
  `decisions.md`. It follows upstream's own IWD profiles and the table IWD:EE's
  content is keyed to.
- IRT-2: `readItemTable` truncates the row key and every cell to
  `RESREF_SIZE` (8), as upstream's `ResRef` does.
