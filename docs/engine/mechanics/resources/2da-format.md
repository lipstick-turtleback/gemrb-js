# 2DA files and table queries

[Byte and query fixtures](../../../tests/resources/2da-format.test.js) · [Stream and line fixtures](../../../tests/resources/2da-format.streams.test.js) · [Table boundaries](../../../tests/resources/2da-format.tables.test.js) · [Byte fixtures](../../../tests/resources/2da-format.bytes.test.js) · [Installation census](../../../tests/resources/2da-format.census.test.js) · [Resource selection](resource-search.md) · [IDS symbols](ids-symbols.md) · [GameData consumers](game-data-tables.md) · [Specification](../index.md)

A 2DA maps a row label and a column label to text. Keep its ordered names, ragged cell arrays and table default separate. For example, an absent cell, a literal star and a literal zero can have three different meanings to an editor and the same value to the game. Store strings until the consumer selects a conversion.

## Shared input stream for 2DA and IDS

GemRB `core/Streams/DataStream.cpp:11–45`, `DataStream.cpp:110–146`, `DataStream.h:188`. Both importers check encryption before reading a line. Test the first two bytes of the complete resource. For FF FF, hide the marker, reduce logical length by two and XOR each payload byte at logical
position p with key[p modulo 64]. The hide and the XOR both live inside the read itself: `MemoryStream::Read`
copies from `data + Pos + (Encrypted ? 2 : 0)` and decrypts with `(Pos + i) & 63` (`core/Streams/MemoryStream.cpp:31–45`),
so `Pos` stays a logical position and a payload byte at p always meets key[p modulo 64]. For other inputs rewind to the start without changing the length. A one-byte FF is ordinary data. Read the marker only once. A slice starting 17 bytes into the decoded stream starts with key index 17, even if it is the first read from that slice: the index is the _transport's_ own position, and a `SlicedStream` leaves the decryption to its parent, whose position is absolute (`SlicedStream.cpp:34–52`; the ≤16 KiB window copies plaintext into a fresh stream instead, `:82–99`).

The fixed 64-byte format constant, in hexadecimal, agrees with IESDP `file_formats/ie_formats/encryption.htm` and the [port's byte decoder](../../../../packages/engine/src/core/Streams/Encryption.js).

```text
88 a8 8f ba 8a d3 b9 f5 ed b1 cf ea aa e4 b5 fb
eb 82 f9 90 ca c9 b5 e7 dc 8e b7 ac ee f7 e0 ca
8e ea ca 80 ce c5 ad b7 c4 d0 84 93 d5 f0 eb c8
b4 9d cc af a5 95 ba 99 87 d2 9d e3 91 ba 90 ca
```

**Check.** FF FF BA EC CE 9A decodes to the four ASCII bytes for "2DA ". At logical offsets 63 and 64, two ciphertext bytes CA 88 decode to two zero bytes. Decode bytes before splitting lines. The [JS resource scheduler](../../../../packages/engine/src/core/Resources/game-sources.js) decrypts IDS and 2DA bytes, then uses Windows-1252 for text. GemRB's line reader works on bytes. Do not apply a Unicode case conversion to binary data.

ReadLine returns an error when called at EOF. It consumes LF or CRLF as a single terminator. On CR followed by a non-LF byte, leave that byte for the next call. Replace each horizontal tab by one ASCII space. Exclude terminators from line text. Return the final unterminated line if present. A positive read limit L permits up to L − 1 bytes before a further call is required. With the default zero the unsigned bound permits ordinary reads to the next terminator or EOF. The [IDS header probe](ids-symbols.md#loading) uses a limit of 10.

The byte layer under both readers has no partial reads: a request whose last byte would pass the size is refused whole, writes nothing and leaves the position where it was (`core/Streams/MemoryStream.cpp:31–45`), so a scalar that straddles the end is an error rather than a short value. A zero-length request returns 0 and moves nothing, and that 0 stays distinguishable from the −1 error sentinel. `Seek` from the stream-end base computes size − offset (`:59–82`), so offset 0 is the first byte past the data and offset 1 is the last byte; an offset that would land past the end is refused _without_ restoring the position, and only a later legal seek recovers the stream. A stream whose final byte is a bare CR ends there rather than yielding an empty last line. The [stream and line fixtures](../../../tests/resources/2da-format.streams.test.js) pin each of these boundaries — a read exactly at the end, one past it, a zero-length read, the nine-byte probe and the refused seek — against the port's `MemoryStream` and `DataStream` rather than against a copy of the arithmetic. [The table fixtures](../../../tests/resources/2da-format.tables.test.js) pin what both readers do with the same boundaries: no phantom row, an empty last row dropped, a label-only last row kept.

## Parsing a table

Follow `plugins/2DAImporter/2DAImporter.cpp:19–79`, the whitespace set in `core/Strings/String.h:21–25` and the shared splitter `Explode` in `String.h:120–157`. Number rows and columns from zero. The first field of a data row is its label and consumes no data-column index.

1. Consume one line, remove leading space, tab, CR and LF and compare the first eight bytes with `2DA V1.0`. Warn on mismatch and continue. A bad signature still consumes that line. Do not search ahead for a valid header.
2. Consume the next line without left trimming or comment filtering. The default is the prefix before its first space, or the whole line if there is no space. A leading tab, already converted to space, gives an empty default.
3. For each subsequent line skip it only if its first character is # or /. A space before either changes the meaning. The first accepted line supplies column labels. Split without a field limit. Preserve label case. A trailing separator can produce a final empty column label. A blank or all-whitespace line leaves the header empty, so the table has no column names at all and every row is split with the wrapped limit of step 5.
4. For each accepted data line, split at the first literal space. If none exists, skip a zero-length line but retain any nonempty label as a row with no cells. Otherwise the entire prefix is the row name, possibly empty. In particular an indented row has an empty name and its apparent name enters the data.
5. Split the remainder on spaces, skipping leading and repeated whitespace. Use a split limit of max(1, N − 1) for N ≥ 1 column labels. After that many splits, preserve the remaining text as a single final cell with its outer whitespace trimmed. Do not interpret quotes or inline comments. Remove one empty final cell from the row, leaving the header unchanged.
6. Append even a duplicate row. The importer asserts fewer than 4,294,967,295 rows. Retain the actual length of every row. Do not pad physical storage to the width of the header.

The [byte fixtures](../../../tests/resources/2da-format.bytes.test.js) write these rules as exact bytes:
the same table under LF, CRLF and a lone CR, a Windows-1252 cell, two rows sharing a label
(`GetRowCount` two, `GetRowIndex` the first), the split limit at N = 1 and at N = 0, and three
malformed files that must parse rather than throw.

For N = 1 the splitter permits two cells. For N = 0 the C++ subtraction wraps to SIZE_MAX before max, so the split limit is effectively unbounded for a finite input. JS computes a limit of one. See [TBLR-3](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-table-readers-2026-12-13.md). No indexed table in the four samples has an empty column line — 0 of 1 951, measured 2026-12-14 — so the difference is malformed-input only. An empty header is a useful diagnostic case.

A table that ends before its column line is the one truncation that changes the reported shape. GemRB declares the line buffer before its first read, and `ReadLine` clears that buffer only after its end-of-stream test (`DataStream.cpp:112–116`), so at end of stream it still holds the previous line: a file truncated after its default line takes its column labels from that default line, and one truncated after its signature takes both the default and the labels from the signature (`2DAImporter.cpp:23–34,49–52`). The JS importer keeps no stale buffer: its splitter ends a newline-terminated text with an empty element, its reader returns null past the end, and the caller substitutes an empty string — so what it explodes for the column line is empty, and it reports no column names at all. No installed table reaches this: all 1 951 indexed 2DA payloads across the four samples carry at least three accepted lines (240 demo, 604 BG:EE, 611 BG2:EE, 496 IWD:EE), so the divergence is malformed-input only. Ledger TBLR-4; pinned by [the stream fixtures](../../../tests/resources/2da-format.streams.test.js).

**Port deviation (owner decision, wave 9): the substituted empty line stays.** The port does not inherit the previous line, and it does not refuse the file. Refusing would reject a table GemRB loads — upstream's `NextLine()` failure is not fatal (`2DAImporter.cpp:49–52` runs unconditionally) — and a label-less table is still addressable: cells keep their index, `GetColumnCount` reports the row's stored width, and every name lookup falls through to the default. What the deviation costs is discoverability, so the port addition it does need is a warning on that path (rule 12); the substitution itself stays, because guessing the neighbour's labels would invent a header the file does not contain. The contract is pinned by [the table fixtures](../../../tests/resources/2da-format.tables.test.js) — no labels, index access intact, every name lookup on the default — and the reachability numbers by [the census](../../../tests/resources/2da-format.census.test.js), which re-derives the 0 and the 1 951 from the four KEYs.

## Query operations

GemRB `core/TableMgr.h:32–54`, `2DAImporter.cpp:81–193`. The table index type is u32. Its missing index is 0xFFFFFFFF. The [JS importer](../../../../packages/engine/src/plugins/2DAImporter/2DAImporter.js) exposes −1. Translate at the boundary before indexing a native array.

| Operation                        | Exact result                                                                                                                                                             |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GetRowCount / GetColNamesCount   | Number of physical rows / header names, respectively                                                                                                                     |
| GetColumnCount(r)                | Stored cell count in row r, zero outside the table. Omitted r means row zero.                                                                                            |
| GetRowName / GetColumnName       | Authored spelling, empty string for invalid index                                                                                                                        |
| GetRowIndex / GetColumnIndex     | First case-insensitive exact match in file order or missing index                                                                                                        |
| QueryField(r,c)                  | Default when row or cell is absent or the cell equals exactly one star. Otherwise return the stored text. The header width does not bound numeric cell access.           |
| QueryField(name,name)            | Resolve both labels to indices then use the same numeric query. A missing label therefore gives the default.                                                             |
| FindTableValue(name,value,start) | Unknown column name returns missing immediately. Otherwise delegate to numeric-column search.                                                                            |
| FindTableValue(c,value,start)    | Scan from start **inclusive** to the row count, resolving each cell before comparison. Stop at the first match. If c is beyond every row, each candidate is the default. |

Numeric search uses a signed long and C base-zero prefix conversion (`includes/globals.h:167–192`). Accept optional sign, 0x hexadecimal, leading-zero octal or decimal. A converted prefix suffices. For example 010 yields eight, 09 yields zero and 12xp yields twelve. A token with no numeric prefix cannot match numeric zero. The result saturates at the destination range. Record the platform long width for extreme inputs. JavaScript Number cannot represent every 64-bit integer exactly. String search instead compares the complete resolved text case-insensitively. It will distinguish "010" from "8".

## Reproducible example

Each string below is one logical line. The final row label starts with one space. The second row differs from the first only in label case.

```js
const lines = [
  "2DA V1.0",
  "7 default",
  "# ignored",
  " Cost Tier Caption",
  "A 010 * Bright blue",
  "a 0x10 4 Plain",
  "Blank",
  " Z 4 5",
];
const rows = [
  ["A", ["010", "*", "Bright blue"]],
  ["a", ["0x10", "4", "Plain"]],
  ["Blank", []],
  ["", ["Z", "4", "5"]],
];
function field(r, c) {
  const raw = rows[r]?.[1][c];
  return raw === undefined || raw === "*" ? "7" : raw;
}
console.assert(field(0, 1) === "7");
console.assert(field(0, 2) === "Bright blue");
console.assert(field(2, 0) === "7");
console.assert(field(3, 0) === "Z");
```

A reader should reproduce these rows from lines joined by LF, CRLF or CR. Looking up "a" returns index 0. Numeric Cost 8 matches row 0, text Cost "8" has no match. Starting at row 1, numeric Tier 7 matches row 2. Searching a missing column by name for 7 fails, while searching numeric column 99 for 7 returns row 0. Replacing the default line with " 7" changes both star and missing-cell reads to the empty string. A literal double star remains two characters.

## Comparison and data observations

IESDP `file_formats/ie_formats/2da.htm` describes the four-part structure and missing-value default. NearInfinity `src/org/infinity/util/Table2da.java` lines 126–132 and 189–255 uses trimmed whitespace tokens and has a zero fallback for an empty default. WeiDU `src/tppatch.ml` lines 153–176 implements READ_2DA_ENTRY by filtering lines on the required number of tokens, then indexing the token array including the row label. The editor and patcher are useful for inspecting bytes. Runtime indexing, split limits and comment handling follow GemRB.

On 2026-12-13 the [profile installations](../runtime/game-profiles.md#cross-checks-and-measured-installations) gave the following physical KEY counts. For type 0x03F4, resolve the [BIFF payload](resource-archives.md), remove the marker if present, normalize tabs and split lines. Check the first eight characters after left trim, then inspect the raw beginning of line two. No indexed 2DA in these four inputs carried the FF FF marker. Signature mismatches count warnings under this comparison, including nonstandard spacing. They do not prove corruption or a failed game load. The [census test](../../../tests/resources/2da-format.census.test.js) re-derives every cell of the table, including the marker check, from the four installed KEYs.

| Installation | 2DA rows in KEY | Signature mismatch | Default line begins with space or tab |
| ------------ | --------------: | -----------------: | ------------------------------------: |
| BG2 demo     |             240 |                  0 |                                     9 |
| BG:EE        |             604 |                225 |                                     7 |
| BG2:EE       |             611 |                251 |                                     8 |
| IWD:EE       |             496 |                152 |                                     8 |

Compare the [oracle fixture tests](../../../../packages/engine/test/gemrb-oracle-2da.test.js) and [table consumers](game-data-tables.md) separately. A parser can return the right string while a rule applies the wrong conversion.
