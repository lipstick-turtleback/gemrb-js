# Talk tables and string references

[Byte fixtures and result law](../../test/resources/talk-tables.test.js) · [Token vectors](../../test/resources/talk-tables.tokens.test.js) · [Installation census](../../test/resources/talk-tables.install.test.js) · [Specification](../index.md) · [Game profiles](../runtime/game-profiles.md) · [2DA lookup](2da-format.md) · [Save-local strings](../persistence/save-files.md#save-local-talk-table)

A resource can carry a 32-bit string reference (strref) instead of localized text. Keep that number until the point of use. The same number can produce different names as speakers change, and reading a line of dialogue can initiate playback. Separate physical row access, selection of the active string source, and presentation. A table viewer needs the first operation even for rows that gameplay bypasses.

## Opening the right file

GemRB `core/Interface.cpp:499–534,1612–1667`, `plugins/TLKImporter/TLKImporter.cpp:72–98,426–430`.

1. Select the encoding before reading strings. A game type ending in `ee` selects multibyte UTF-8. Otherwise consult the configured encoding INI, section `encoding`. The TLKEncoding key falls back to the existing encoding and NoSpaces defaults to false. The language number alone cannot select the decoder. Autodetection proposes seven game types plus the engine's own `test` type, one hint per script: `bg1` (`GUIScripts/bg1/Autodetect.py:17`), `bg2` (`bg2/Autodetect.py:27`), `demo` (`demo/Autodetect.py:17`), `how` and `iwd` (`iwd/Autodetect.py:25`, `:27`), `iwd2` (`iwd2/Autodetect.py:24`), `pst` (`pst/Autodetect.py:21`) and `test` (`test/Autodetect.py:16`). No `ee` type is among them, so an EE install takes the UTF-8 branch only when the configuration names an `ee` type; otherwise the encoding INI decides.
2. Try dialog.tlk in the game root, then in the configured language directory if the first open failed. Failure to open the main table is fatal in GemRB. The second location is a file-open fallback. A bad signature in a file already opened fails the importer.
3. For nonzero language try dialogf.tlk in the same order. GemRB reports a missing alternative and reuses the main manager. A zero language word means English and skips this search.
4. Each importer checks the header and probes the **resolved** string at index 1. If its last character is LF, enable trailing LF trimming for this table. The C++ probe calls back() without first proving the result nonempty. The result on an empty probe is unspecified. Do not infer this setting from the host operating system.

## TLK V1 byte contract

All integers are little-endian. Offsets in the second table are relative to the beginning of a directory record. Count includes row zero.

| File offset | Width in bytes | Field                                                                   |
| ----------- | -------------- | ----------------------------------------------------------------------- |
| 0           | 8              | Signature in hex, 54 4C 4B 20 56 31 20 20. Both trailing spaces matter. |
| 8           | 2              | Unsigned language                                                       |
| 10          | 4              | Unsigned record count N. GemRB rejects N ≥ 450000.                      |
| 14          | 4              | Absolute byte position B of the string pool                             |
| 18          | 26 × N         | Fixed directory. Physical row i starts at 18 + 26 × i.                  |

| Row offset | Width | Meaning                                                                                       |
| ---------- | ----- | --------------------------------------------------------------------------------------------- |
| 0          | 2     | Flags. Mask 1 enables text, 2 marks sound, 4 requests tag expansion. Test each independently. |
| 2          | 8     | Sound resource name, fixed-width ResRef, no extension                                         |
| 10         | 4     | Volume variance. Read and discard in this GemRB path.                                         |
| 14         | 4     | Pitch variance. Also ignored here.                                                            |
| 18         | 4     | Unsigned start s relative to B                                                                |
| 22         | 4     | Unsigned length n in encoded bytes                                                            |

Read the half-open interval [B + s, B + s + n). Do not scan for a terminator, multiply n by a character width or derive one row's length from the next. Check bounds in widened arithmetic before allocating. A valid row can reference the same bytes as another row.

**Evidence.** GemRB `plugins/TLKImporter/TLKImporter.cpp:72–98,357–398` supplies the read sequence. IESDP `file_formats/ie_formats/tlk_v1.htm:45–65,94–130` documents the layout and the tagged bit for BG2 and EE. NearInfinity `src/org/infinity/util/StringTable.java:1225–1255` and WeiDU `src/tlk.ml:123–169` corroborate the directory and pool arithmetic. The importer limit, newline heuristic and playback order are GemRB behaviors. Format agreement alone cannot establish those behaviors in the original executable.

### Executable byte example

This example uses the bounds of a well-formed directory and throws on an invalid span as a diagnostic. GemRB checks stream seeks in GetString and does not explicitly compare the requested index with N there. The JavaScript port returns null for an out-of-range physical entry. The example stops before tag expansion or sound playback. The [byte fixtures](../../test/resources/talk-tables.test.js) pin the same numbers through the importer, including the pool-relative span and both decoders.

```js
function readRow(bytes, i, encoding) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u32 = (pos) => view.getUint32(pos, true);
  const magic = [84, 76, 75, 32, 86, 49, 32, 32];
  if (bytes.length < 18 || magic.some((v, k) => bytes[k] !== v)) throw Error("TLK header");
  const count = u32(10),
    base = u32(14);
  if (count >= 450000 || base < 18 + 26 * count || base > bytes.length) throw Error("directory");
  if (!Number.isInteger(i) || i < 0 || i >= count) return null;
  const p = 18 + 26 * i;
  const flags = view.getUint16(p, true);
  const start = base + u32(p + 18),
    end = start + u32(p + 22);
  if (end > bytes.length) throw Error("outside pool");
  const text = flags & 1 ? new TextDecoder(encoding).decode(bytes.subarray(start, end)) : "";
  return { flags, text, soundBytes: bytes.slice(p + 2, p + 10) };
}

const file = new Uint8Array(76);
file.set([84, 76, 75, 32, 86, 49, 32, 32]);
const header = new DataView(file.buffer);
header.setUint32(10, 2, true);
header.setUint32(14, 70, true);
header.setUint16(44, 1, true);
header.setUint32(62, 3, true);
header.setUint32(66, 3, true);
file.set([65, 195, 169], 73);
if (readRow(file, 1, "utf-8").text !== "Aé") throw Error("byte length");
if (readRow(file, 2, "utf-8") !== null) throw Error("index");
```

Row 1 begins at 44, the pool begins at 70 and text occupies bytes 73 through 75 inclusive; the test asserts exactly these offsets, the 26-byte stride and the three-character Windows-1252 reading. Changing the length at 66 to four must fail the example's span check. Decoding the original three bytes under Windows-1252 instead yields three characters.

## From a request to a result

GemRB `includes/ie_types.h:28–42,61–62,103` (a slice: the typedefs and the `ieStrRef` prologue), `core/StringMgr.h:40–47`, `core/Interface.cpp:1355–1374`, `plugins/TLKImporter/TLKImporter.cpp:346–446`.

**Caller options** occupy a separate word from row flags. In particular 4 in this word means SPEECH. In a row it means expand tags.

| Mask | Caller option | Consequence                                          |
| ---- | ------------- | ---------------------------------------------------- |
| 1    | STRREFON      | Show the decimal reference before the resolved text  |
| 2    | SOUND         | Permit attached audio                                |
| 4    | SPEECH        | Use the speech player when audio is permitted        |
| 8    | ALLOW_ZERO    | Allow base row zero and suppress speech interruption |
| 16   | RESOLVE_TAGS  | Expand even when the row lacks bit 4                 |
| 256  | STRREFOFF     | Skip importing the global Strref On preference       |

1. Begin with the caller options. Unless STRREFOFF is set, OR in the dictionary value of Strref On, default zero. Explicit STRREFON survives STRREFOFF. The ALL_STRINGS_TAGGED feature adds RESOLVE_TAGS, important for BG1 and IWD strings lacking per-row marks.
2. Treat the reference as unsigned. Select the alternative manager only when present, the reference differs from 0xFFFFFFFF and mask 0x00100000 is set. Interface forwards the entire value. In this path 0x00100001 still exceeds 450000 at the importer. Masking it into base row 1 would change the result.
3. Route zero without ALLOW_ZERO, biography references 62016 through 62021 inclusive and all references ≥ 450000 to the auxiliary table. Use empty text if unavailable. Clear row type and sound name. This branch still reaches caller-requested formatting. Updating a string without an auxiliary table logs an error and returns the invalid reference. See the [override formats](../persistence/save-files.md#save-local-talk-table) for save scope and the port's combined EE lookup.
4. For other values read the base entry. Failed seek or zero byte length returns empty immediately, even with SOUND and STRREFON. Otherwise read and decode the span only when row mask 1 is set.
5. Expand tags when either the request or the row enables them. Then play audio only when SOUND, row mask 2 and a nonempty sound name all hold. Names beginning with ERROR use Narrator, others use Dialog. SPEECH calls PlaySpeech with interrupt equal to the inverse of ALLOW_ZERO and clears the stored handle. Ordinary playback saves the returned handle.
6. If STRREFON is enabled prepend the decimal reference followed by a colon and space. Finally, when the opening probe enabled trimming, strip trailing LF characters. A CR immediately before LF survives.

GetStringBlock handles zero without ALLOW_ZERO by returning an empty block. Otherwise it seeks the base record for its sound name and pairs that metadata with the result of GetString. An available sound name in the block does not prove a playback call occurred.

## Token resolution

GemRB `plugins/TLKImporter/TLKImporter.cpp:24–48,104–344`, `core/Strings/CString.h:87–90`. Scan from left to right. Ordinary characters append literally.

- At a less-than sign collect the token through the next greater-than sign, excluding delimiters. Consume at most 32 source characters in the name. ASCII spaces count against that budget but are omitted from the key. Resume one character beyond the stopping position. With an overlong name this can skip a character that is not the delimiter.
- First try BuiltinToken. If empty try ExternalToken. If that too is empty append the token dictionary value if present. A missing key contributes nothing. Appended text is not scanned again by this pass. A built-in may itself perform a nested string lookup.
- Skip square brackets and their contents through the first closing bracket. An unmatched opening bracket ends output. Replace each %d with {}. Other percent sequences pass through unchanged.

### Which actor supplies a value

Slot −1 means current dialogue speaker. Slot 0 calls GetPC(0, false). Other slots call FindPC(slot). CharName falls back to the first selected actor and then a question mark. Gabber goes directly from missing speaker to a question mark.

| Built-in lookup               | Result                                                                                                                                                                        |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| gender.2da row named by token | Checked before hardcoded names. Column 0 gives the slot. Use the reference in column 2 only for an existing actor with SEX_FEMALE, otherwise column 1.                        |
| CHARNAME, GABBER              | CharName(0), or CharName(−1) with CHARNAMEISGABBER. GABBER calls Gabber.                                                                                                      |
| PLAYER10, other PLAYER names  | Special case CharName(10) first. Otherwise subtract the character code of 1 from the seventh character. PLAYER1 selects slot 0, PLAYER2 slot 1.                               |
| CLASS, PRO_CLASS              | Speaker or slot 0 respectively. Search classes.2da ID for the active class and resolve NAME_REF.                                                                              |
| RACE, PRO_RACE                | Same slots. Search racetext.2da ID for IE_RACE and resolve NAME. Class and race searches use ID zero for an absent actor and return an invalid reference for a missing table. |
| DAYANDMONTH                   | Read the dictionary number with default zero, call GetMonthName, then resolve 15981 with tag expansion.                                                                       |
| FIGHTERTYPE, MAGESCHOOL       | Resolve 10174 for FIGHTERTYPE. For MAGESCHOOL use the dictionary row, default zero, in magesch.2da column 2.                                                                  |
| TM                            | U+0099                                                                                                                                                                        |

Port deviation (owner directive, rule 25; TOKEN-DAY-1). BG2:EE's text uses tokens GemRB does not know, and they vanished from the sentence. The port answers them when the game supplies its day words (`dayParts` in `boot.js`: 4388–4392 in BG2:EE, 24572–24576 in BG1:EE), and stays empty like GemRB in every other game. The hours are those of IESDP's token list (`appendices/token_lists/bgeetokens.htm`).

| Enhanced Edition token | Result                                                                                                                           |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| DAYNIGHTALL            | morning from 6:00, afternoon from 12:00, evening from 18:00, night from 22:00                                                    |
| DAYNIGHT               | day or night, by the engine's own IsDay                                                                                          |
| PRO_CHARNAME           | the protagonist's name. Not in IESDP's list. One line uses it (8229)                                                             |
| DOTS1 to DOTS5         | the five weapon-rank lines, 32116–32120. Set by the proficiency page, not built in ([progression](../characters/progression.md)) |

ExternalToken scans tokentxt.2da in file order. Column 0 matches the key. Column 1 selects speaker at zero or protagonist otherwise. Skip a match with no actor. Read the actor stat identified by column 2. Compare with the signed threshold in column 3 using strict less-than when column 4 is nonzero and equality otherwise. Return column 5 on success or 6 on failure as UTF-8. Empty output permits dictionary fallback.

### Test vectors

| Setup                                                                                           | Expected observation                                            |
| ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Unknown token X with dictionary value Ada, tags enabled, input `[soft]< X >: %d %s<Z>` and no Z | `Ada: {} %s`                                                    |
| Dictionary X contains `<Y>`, input `<X>[cut`                                                    | Literal `<Y>`                                                   |
| Matching external row, stat and threshold both 12                                               | Comparison mode 1 selects column 6. Mode 0 selects column 5.    |
| Base row 7, mask 3, sound ERROR01, zero bytes, options 7                                        | Empty string, no prefix and no playback                         |
| Same row with one byte A and options 15                                                         | `7: A`, Narrator speech, interrupt false, stored handle cleared |
| Same nonempty row with options 4                                                                | A with no playback                                              |

## Installation observations

English main tables only. Read dialog.tlk at the classic demo root or lang/en_US/dialog.tlk for EE. Iterate all physical rows, including zero and reserved biographies. Count masks independently. The final column requires mask 2, a name remaining after stripping trailing NULs and spaces, and zero byte length.

| Installation |      N |       B | Sound bit | Tag bit | Zero bytes | Named sound with zero bytes |
| ------------ | -----: | ------: | --------: | ------: | ---------: | --------------------------: |
| BG2 demo     |  61393 | 1596236 |     61393 |       0 |        338 |                           0 |
| BG:EE        |  34000 |  884018 |      5345 |    4485 |        837 |                         194 |
| BG2:EE       | 103599 | 2693592 |     16035 |    6733 |       4764 |                        1545 |
| IWD:EE       |  41288 | 1073506 |      4656 |    5694 |       8747 |                           6 |

Every header had language zero and B = 18 + 26 × N. Every span ended within the file. No row 1 byte span ended in LF. The demo sets the sound bit on every row, so counting that bit cannot measure voiced lines. Across the EE samples 1745 rows had a named sound with zero bytes. GemRB's early return matters even on shipped data. These counts describe the following files, with no inference about other languages, classic BG1 or classic IWD. The [install census](../../test/resources/talk-tables.install.test.js) re-derives every number and hash in both tables from the four files.

| Installation | SHA-256 of dialog.tlk                                            |
| ------------ | ---------------------------------------------------------------- |
| BG2 demo     | 4b1a7babd464480a9d242f81ae5b1feca874bdb21407dfc1b9990013a306a453 |
| BG:EE        | 1560daed5c26ba9fee774afc9fb04429a610e15e5ecf06b8006bb32c5e1f25a7 |
| BG2:EE       | 9e685225ff3c3436a8a35fa7022550620d24a92efe35436a062c02955d9f0952 |
| IWD:EE       | d7fd154738fffe00f5d5956324603dfc558af46ee57a76886cd5516b914126c7 |

GemRB's own `unhardcoded/bgee/strings.2da` is a row-to-strref map rather than authored text: 200 rows, one numeric cell each, and 28 of those cells are at or above the base table's 34 000 entries (the largest is 73 545). Those strings live in SoD's `dlc/sod-dlc.zip`, which ships `mod.key` and a per-language `dialog.tlk`; GemRB does not mount it, the port does ([ADDON-1](resource-search.md#expansions-in-an-archive-addon-1)). They are no texts for these messages: the numbers are those of BG2, and in the expansion's table they are lines of dialogue. The port takes the game's own numbers, all 28 between 24106 and 24550 or none (`data/unhardcoded/bgee-texts.js`, BGEE-STRINGS-1).

## Port boundaries

The [JavaScript importer](../../../formats/src/plugins/TLKImporter/TLKImporter.js) separates parseTlkSync, getEntrySync, getStringSync and resolved getString. The parser checks directory and base bounds. The raw decoder defaults to Windows-1252 when called without an encoding. The resolved base path tests entry.text for emptiness where C++ tests byte length. A synthetic sound-only row of positive length with mask 2 can distinguish these conditions if the service supplies empty text. No sampled row combined a named sound, mask 2, positive length and a clear text bit. The [byte fixtures](../../test/resources/talk-tables.test.js) build that synthetic row and pin the port's early return, so the deviation is visible the day the engine stops having it.

[Boot](../../../engine/src/boot.js) bounds its raw memoization by default at 4096 entries. Preserve actor and dictionary changes across reads of the same reference. Exercise the [binary reader](../../../formats/test/tlk.test.js), [tag resolver](../../../engine/test/tlk-tags.test.js) and [save overrides](../../../engine/test/tlk-override.test.js) separately.
