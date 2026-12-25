# Resolving a KEY resource to BIFF bytes

[KEY/BIFF fixtures](../../../tests/resources/resource-archives.test.js) · [BG2:EE archive census](../../../tests/resources/resource-archives.bg2ee.test.js) · [Specification](../index.md) · [Boot](../runtime/boot-order.md) · [Bitmap consumers](bitmap-resources.md) · [Evidence register](../proposals.md)

See [resource search](resource-search.md) for the choice between loose files, overrides and KEY sources.

**Contract.** Given a mounted KEY V1 index, an eight-byte resource name and a 16-bit type, return a bounded byte stream or absence. This chapter covers a single KEY source, including its archive search. Selection between directory, override, DLC and KEY sources belongs to the resource manager. A positive index lookup does not promise a readable stream.

## Decode the index

Read unsigned little-endian integers at byte offsets. All table and payload offsets below are absolute from the beginning of their own decoded file. No native alignment. Preserve the two spaces after V1 in each eight-byte signature. Sizes and counts are independent.

| Structure              | Byte layout in increasing order                                                                                               |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| KEY header, 24 bytes   | 0 signature `KEY V1  `, 8 archive count u32, 12 resource count u32, 16 archive table offset u32, 20 resource table offset u32 |
| Archive row, 12 bytes  | 0 advertised file length u32, 4 name offset u32, 8 name length u16, 10 location flags u16                                     |
| Resource row, 14 bytes | 0 name byte[8], 8 type u16, 10 locator u32                                                                                    |

1. Reject the index if the archive plugin is unavailable, the file cannot be opened or the signature differs. For each archive ordinal i seek to archiveOffset + 12 × i, then read the name separately. Seeking again for each row matters because the names can sit between the two tables.
2. Remove one initial backslash if present. Translate backslashes and colons to host separators. Treat a trailing NUL as termination for filesystem access. Preserve archive order even for missing files. The advertised length and location flags do not choose the search order.
3. At each root try the named path first, then its .cbf alternative. Search GamePath, then GamePath joined with GameDataPath, then configured CD path lists in order. Record found/path and CD index. A missing file leaves a hole at its ordinal. Never compact the array.
4. For each resource row at resourceOffset + 14 × i read the name up to NUL or eight bytes. Trim trailing LF, tab, CR and space. Skip empty names. Index case-insensitively by (name, type). First insertion wins. Identical names of different types remain distinct.
5. On a language merge, enumerate .bif files in the incoming directory. For each name compare `data/` plus that name to the original archive name resized to the comparison length. Replace the first match's path and entry in place. This prefix comparison accommodates a trailing NUL. Do not rebuild resource locators.

GemRB `plugins/KEYImporter/KEYImporter.cpp:52–75` (FindBIF), `KEYImporter.cpp:77–166` (Open), `KEYImporter.cpp:170–195` (MergeBifsFromPath), `KEYImporter.cpp:197–205` (HasResource). The [JS importer](../../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js) has both a table reader and the plugin path. The latter explicitly normalizes resource keys and preserves the first locator. The [KEY/BIFF fixture test](../../../tests/resources/resource-archives.test.js) drives the table reader over a synthetic KEY, then mounts the same rows as a real BIFF so that each row of the conformance table below is an observed byte range rather than a restatement of the paragraph.

## Decode the archive

Read eight signature bytes. All three paths converge at an uncompressed BIFF header. Offsets in the resulting directory address decoded bytes, even when the storage file was compressed.

| Signature  | Procedure after the signature                                                                                                                                                                                                       |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BIFFV1  ` | Continue to the directory counts.                                                                                                                                                                                                   |
| `BIF V1.0` | Read u32 filename byte length, skip that many bytes, read u32 decoded length and u32 compressed length. Inflate the compressed span with zlib and restart at byte 0 of the result.                                                  |
| `BIFCV1.0` | Read u32 total decoded size. Until output reaches that size, read a pair of u32 values (decoded chunk length, compressed chunk length), inflate that compressed span and append the result. Restart at byte 0 of the concatenation. |
| Other      | Reject. Reject a decoded wrapper whose inner signature is not BIFF.                                                                                                                                                                 |

GemRB `plugins/BIFImporter/BIFImporter.cpp:26–135` (DecompressBIFC, DecompressBIF, OpenArchive) uses output position for chunk progress. The [JS byte reader](../../../../packages/engine/src/plugins/BIFImporter/BIFImporter.js) also checks decoded chunk lengths and refuses zero progress. Preserve that distinction when diagnosing corrupt files. The table reader and plugin API have different failure surfaces.

Upstream opens an archive and reads its directory again for every resource (`KEYImporter.cpp:230–236`). The port keeps the opened archive, one per file the key names, and a large resource still gets a stream of its own (`SlicedStream.cpp:82–99`). A start of the engine opens 15 archives instead of 307 (ARCHIVE-1). An archive that would not open is tried again, and logged again, at the next request.

| Structure                            | Byte layout                                                                                                 |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| BIFF header, 20 bytes                | 0 signature byte[8], 8 ordinary count F u32, 12 tileset count T u32, 16 directory offset D u32              |
| Ordinary row i at D + 16 × i         | 0 locator u32, 4 payload offset u32, 8 byte length u32, 12 type u16, 14 auxiliary u16                       |
| Tileset row j at D + 16 × F + 20 × j | 0 locator u32, 4 payload offset u32, 8 tile count u32, 12 bytes per tile u32, 16 type u16, 18 auxiliary u16 |

Reject an archive with both counts zero. Ordinary-only and tileset-only archives are valid. Do not assume the first payload follows the directory. Keep the underlying storage alive for the lifetime of a borrowed slice. A range-reading implementation can fetch the directory first and defer payload I/O.

**Port note — `{ lazy: true }` reads the header and the tables, as upstream does.** `openBifArchive(file, { lazy: true })` reads an 8-byte signature probe (`BIFImporter.js:317`), then the 20-byte header, then only `[directoryAt, directoryAt + 16 × F + 20 × T)` and defers payload I/O per entry ([BIFImporter.js](../../../../packages/engine/src/plugins/BIFImporter/BIFImporter.js), `openBifArchive`). That is the read set of `ReadBIF`, which opens the archive as a stream — a mapped file or a cached stream, `BIFImporter.cpp:76–135` — reads the header, **seeks** to the directory offset (`:165`) and reads `16 × F + 20 × T` bytes. Measured on stock BG2:EE (192 archives): every one of them puts its directory at EOF — `directoryAt + 16 × F + 20 × T == file.size` for **all 192** — so the prefix `[0, directoryAt + …)` _is_ the whole file: `data/Patch24.bif` is 575 992 440 bytes (549 MiB), its old lazy open requested 575 992 468 bytes, and all 192 added up to **2 183 817 460 bytes (2.03 GiB)** at **1.15 GiB peak RSS** (ARC-1). Reading only the header and the two tables requests **1 008 416 bytes (0.96 MiB)** for the same 192 archives with identical tables (62 115 ordinary rows, 460 tileset rows, checksum-verified), so the tables now stay the only resident part and a truncated directory is a refusal rather than a clamp. The [census test](../../../tests/resources/resource-archives.bg2ee.test.js) still reads each directory with a direct `file.read(directoryAt, 16 × F + 20 × T)` and opens exactly one archive through the engine (`data/GUIDesc.bif`, 73 MiB) as a cross-check.

## Lookup algorithm

GemRB `KEYImporter.cpp:207–244` (GetStream) and `KEYImporter.cpp:246–250` (GetResource), `BIFImporter.cpp:137–188` (GetStream and ReadBIF). Read shifts as logical on a 32-bit unsigned word. The type selects the table. The inner comparison does not additionally test the row type.

1. For a stream request return absent for type zero or a missing key. For locator L compute archive ordinal (L >> 20) AND 0xFFF. Return absent if that ordinal is outside the archive list, including a BIFF-less demo index. Report a missing or unopenable archive and return absent.
2. For TIS (0x03EB) select the first tileset row whose locator AND 0xFC000 equals L AND 0xFC000. Its byte length is tile count × bytes per tile. Return raw tile bytes without synthesizing a TIS header.
3. For every other type select the first ordinary row whose locator AND 0x3FFF equals L AND 0x3FFF. Use its byte length directly. Both searches end after the declared row count. A missing match returns absent.
4. Expose exactly the selected range as a stream starting at position zero. Name it with the lowercased requested name and type extension. A miss does not search a different archive ordinal inside this KEY.

### PROPOSED-0001

**Proposed defensive policy for malformed files, all profiles.** Reject a malformed directory atomically before making any entry visible. For a table or payload at offset O, count C, positive stride S in N bytes require O ≤ N and C ≤ floor((N − O) / S). Check spans before narrowing, multiplying or allocating. Use the same rule for names and tile products. Reject an inconsistent decoded length or a non-progressing chunk. Log the failing archive and span. Discard partial state so a failed lazy load cannot expose different entries from an eager load.

Some checks already exist. Atomic rejection of the entire directory when an unrelated payload is bad is an authored choice. GemRB's matching loop alone does not establish that behavior. Counterexample: a valid first item followed by a truncated second item. Compare eager and lazy reads of both items in GemRB and GemRB.js and decide whether compatibility requires isolating only the second failure. [Track the decision](../proposals.md).

## Evidence and disagreement

1. GemRB compares stored masks. Its ordinary mask uses **14 bits**.
2. IESDP `file_formats/ie_formats/key_v1.htm`, resource indices, lists bits 13–0 but says 12 bits in prose. The range and the mask agree. See also `bif_v1.htm` for the directory.
3. NearInfinity `src/org/infinity/resource/key/BIFFResourceEntry.java` lines 73–79 and 191 extracts the KEY name and type and the archive ordinal. Its `BIFFReader.java` lines 138–159 synthesizes ordinary locators from i and tile locators from (j + 1) shifted left 14. This agrees on conventionally ordered archives. Keep the stored comparison for a reordered directory.
4. WeiDU `src/key.ml` lines 164–198 uses 12-byte and 14-byte rows, a 16383 ordinary mask and a 63 tile mask after shifting 14. This settles the width independently. [Port reader tests](../../../../packages/engine/test/key.test.js) exercise signature checks, sentinels, truncated tables and the BIFF-less case. [Archive tests](../../../../packages/engine/test/bif.test.js) cover masks, compression, lazy reads and refusal.

## Reproducible installation observations

On 2026-12-12, read each local chitin.key and the data directory archives it names. For each uncompressed archive check directory bounds and every payload extent, compare stored masked indices with the ordinal conventions above, then join each KEY row to its matching table. Counts below are physical entries before overrides, localization or filtering. No retail executable was run.

| Local profile | Archives | KEY rows | Ordinary | Tile sets | Ordinary indices above 4095 | Unmatched |
| ------------- | -------: | -------: | -------: | --------: | --------------------------: | --------: |
| BG2:EE        |      192 |    62575 |    62115 |       460 |                        1942 |         0 |
| IWD:EE        |      168 |    37684 |    37450 |       234 |                        2042 |         0 |

All 360 archives used BIFFV1. All checked extents fit. Both ordinal conventions matched all observed rows. The installations distinguish 12 from 14 bits but cannot distinguish ordinal lookup from stored-locator lookup. They do not test compressed wrappers.

Two properties of the join matter and both are measured, not assumed. Exactly one BG2:EE archive is tile-only: `data/25ArMisc.bif` has zero ordinary rows and 16 tile rows, and all 16 KEY rows that point into it are TIS rows, so they resolve only through the tile table. Separately, 444 TIS rows match a tile row _and_ an ordinary row under the masks above; only the type check of the lookup algorithm keeps those on the tile table, so the stored-mask rule and the type dispatch are not interchangeable. The remaining 62114 rows resolve on ordinary tables, and the empty-name sentinel accounts for the one declared row the reader skips (62575 declared, 62574 indexed). The [BG2:EE census test](../../../tests/resources/resource-archives.bg2ee.test.js) re-measures every number in this table, both digests, the tile-only archive and the 16/444/62114 split, decoding each directory from the byte layouts above and joining rows with the masks above. It reads directories only, so it exercises no payload extraction and no compressed wrapper.

- BG2:EE KEY SHA-256 `1818ffebb2424992fb39fb13509e7f629ac819b08a553c2dd4ac25f2e40a979f`
- IWD:EE KEY SHA-256 `2c16c07b3de69bcea935c2c68cafc01f08d85dc74056ec5d40e4a2aa24013461`

## Synthetic conformance cases

Use a decoded archive of 256 bytes with D = 20, F = 2, T = 1. Its ordinary rows start at 20 and 36. Store locators 0x1001 and 1, respectively, and payloads [96,99) and [100,104). At 52 put a tile row with locator 0x8000, offset 128, count 2 and tile size 32. Mount at ordinal 3 of four archives. Each query uses a distinct nonempty KEY name unless specified.

| Request or change                                             | Expected observation                                                                |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| ITM locator 0x00301001                                        | First ordinary payload, three bytes. A 12-bit mask aliases the two rows.            |
| ITM locator 0x00300001                                        | Second ordinary payload, four bytes. A 12-bit search incorrectly chooses the first. |
| ITM locator 0x00300000                                        | Absent even though ordinary row zero exists.                                        |
| TIS locator 0x00308001                                        | Ignore the low 14 bits. Return [128,192), exactly 64 bytes.                         |
| TIS locator 0x00304000                                        | Absent. Ordinal reconstruction would return the only tile row.                      |
| ITM locator 0x00400001                                        | Key present, stream absent. The ordinal is one past the last archive.               |
| Duplicate the first KEY name and type with locator 0x00300001 | First insertion still selects three bytes.                                          |
| Shorten storage to 191 bytes                                  | PROPOSED-0001 rejects publication. The last tile extends one byte past EOF.         |

The [KEY/BIFF fixture test](../../../tests/resources/resource-archives.test.js) builds exactly this archive and mounts it through the real table reader, so every row above is an observed byte range: masking, ordinal bounds, the tile-only table, first-wins dedupe and the both-counts-zero refusal are checked against literal payloads rather than against the reader's own arithmetic. The 191-byte row above is **not** pinned: that shortening belongs to PROPOSED-0001, which the port has not adopted — the file's payload arm clamps the last tile rather than refusing it (see [the proposal register](../proposals.md)).
