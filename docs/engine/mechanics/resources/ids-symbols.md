# IDS symbol tables

[Parser and lookup fixtures](../../../tests/resources/ids-symbols.test.js) · [Highest-value seed and bitfield sizing](../../../tests/resources/ids-symbols.max.test.js) · [Installation census](../../../tests/resources/ids-symbols.census.test.js) · [Specification](../index.md) · [2DA and shared stream rules](2da-format.md) · [BCS interpreter](../scripting/bcs-interpreter.md) · [Game profiles](../runtime/game-profiles.md)

An IDS file is an ordered sequence of signed integer and symbol pairs. It is not a bijection. Preserve duplicate names, duplicate values, text after the first token and insertion order. A script compiler may need a prototype, an engine query may need the first matching symbol, and a debugger may need the last matching row.

## Loading

Use `plugins/IDSImporter/IDSImporter.cpp:13–37`, `core/Streams/DataStream.cpp:110–145`, `core/Strings/String.h:121–156` and `includes/globals.h:168–192` in that order of responsibility.

1. Apply the [shared byte and line rules](2da-format.md#shared-input-stream-for-2da-and-ids), including the encryption check and tab conversion. The tab conversion happens in the stream, before the importer sees the text, which is why the first row of the port table below binds in GemRB. The [stream and line fixtures](../../../tests/resources/2da-format.streams.test.js) pin that conversion and the nine-byte probe on the real `MemoryStream`/`DataStream` pair.
2. Probe with ReadLine(line,10). If the first byte is uppercase I, retain the resulting stream position. Otherwise rewind to logical position zero. This is a nine-byte payload limit, not a full signature test. For a standard eight-character IDS V1.0 header the next read begins after its terminator. For a longer first line the unread tail can become a data row.
3. Read until EOF. Skip empty lines and lines whose first byte is #. An indented hash is not a raw first-byte comment. Slash is not an IDS comment delimiter in this importer. A standalone optional count line is ignored because it has no second part.
4. Split on the first space after leading whitespace. Skip the run of separators at the split and right-trim the remaining symbol. The split limit is one. Preserve internal spaces and the entire prototype. Skip fewer than two parts. A literal tab in the physical file has already become a space.
5. Convert the first token using signed base-zero conversion into an int. For 32-bit int clamp outside [−2147483648,2147483647]. Accept an initial numeric prefix. Unlike 2DA numeric search, there is no success test. A nonnumeric token becomes zero. Lowercase the entire symbol, append the pair and continue. Empty input yields an empty table.

A value token of 010 means eight. In GemRB the line "4 Name // suffix" stores "name // suffix"; the port stores "name" (see the deviation under Port boundaries). The line "// comment" creates value zero with the symbol "comment". A raw line "# comment" creates nothing. These are parser outcomes, not recommendations for authoring data.

## Which occurrence wins

GemRB `IDSImporter.cpp:39–115`. Match names case-insensitively. Prefix length is the length of the requested prefix. Return positions in the ordered array, including duplicate rows.

| API                   | Direction and comparison                                               | Missing or empty                                                |
| --------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------- |
| GetValue(text)        | First exact full symbol → number                                       | −1, ambiguous with a legitimate −1                              |
| GetValue(number)      | First exact number → stored symbol                                     | Empty string                                                    |
| GetStringIndex(i)     | Pair i → stored symbol                                                 | Empty string outside range                                      |
| GetValueIndex(i)      | Pair i → number                                                        | Precondition i less than pair count. C++ asserts it.            |
| FindString(text)      | Last case-insensitive prefix match → row index                         | −1. An empty prefix matches the last row of a nonempty table.   |
| FindValue(number)     | Last exact value → row index                                           | −1                                                              |
| AddSymbol(text,value) | Append exactly the caller's spelling. Do not lowercase this new entry. | No lookup or replacement                                        |
| GetHighestValue()     | Start with the last actual value and compare every earlier one         | −1 only as the empty-table fallback. Negative maxima are valid. |

`GetHighestValue()` is the last row of this table the port came round to, and it took a ledger row to do it: [`IDSImporter.js:100–108`](../../../../packages/engine/src/plugins/IDSImporter/IDSImporter.js) now starts from the last pair and scans backwards, exactly `int max = pairs[i].first;` (`IDSImporter.cpp:103–105`), so −1 is only the empty-table fallback. Until 2026-12-14 the port seeded the maximum at −1 and answered −1 for a table whose values all sat below it; ledger row `TBLR-2` recorded that deviation, and the case which pinned it is now flipped — [`ids-symbols.max.test.js`](../../../tests/resources/ids-symbols.max.test.js) and [`ids-symbols.test.js`](../../../tests/resources/ids-symbols.test.js) both expect −2 for `-9 LOW` / `-2 HIGH`. The deviation was inert on everything that ships: all **241** IDS tables measured (72 in BG2:EE's KEY, the rest across BG:EE and IWD:EE, plus the 27 vendored `unhardcoded/*/*.ids`) return the same maximum under both seeds, because every one holds a value at or above zero. The [seed and sizing pins](../../../tests/resources/ids-symbols.max.test.js) re-derive that census and the one consumer: BG2:EE `splstate.ids` has 133 pairs and its maximum is **255** (`cynicism_equipped`; `diseased` is 250), so `Actor.cpp:2290–2301` gives an 8-word spell-state bitfield.

A dictionary can accelerate both forward lookups if it preserves the first insertion and the ordered pairs remain available. Never infer the next free ID from the last inserted pair. An explicit −1 must be disambiguated by checking membership or a matching row.

### Executable duplicate and prefix example

```js
const pairs = [
  [16, "fire"],
  [8, "fire"],
  [16, "flame"],
  [31, "fireball"],
];
const firstNumber = (name) =>
  pairs.find(([, s]) => s.toLowerCase() === name.toLowerCase())?.[0] ?? -1;
const firstName = (id) => pairs.find(([n]) => n === id)?.[1] ?? "";
function lastIndex(test) {
  for (let i = pairs.length - 1; i >= 0; --i) {
    if (test(pairs[i])) return i;
  }
  return -1;
}
const prefix = (text) => lastIndex(([, s]) => s.toLowerCase().startsWith(text.toLowerCase()));
console.assert(firstNumber("FIRE") === 16);
console.assert(firstName(16) === "fire");
console.assert(lastIndex(([n]) => n === 16) === 2);
console.assert(prefix("FiRe") === 3);
pairs.push([2, "FireMist"]);
console.assert(prefix("fire") === 4 && firstName(2) === "FireMist");
console.assert(firstNumber("fir") === -1);
```

The first three rows can be obtained from "0x10 Fire", "010 FIRE" and "16 Flame". The fourth is "31 Fireball". After insertion, the maximum remains 31. For a table containing only −9 and −2 the maximum is −2. The [fixtures](../../../tests/resources/ids-symbols.test.js) run these lines and every row of both tables through the port parser; the C++ column of the port table is a source reading, not something the test can execute.

## Port boundaries

The [JS parser](../../../../packages/engine/src/plugins/IDSImporter/IDSImporter.js) exposes pairCount for the ordered list and size for distinct normalized names. valueOf, symbolOf, symbolAt and valueAt use undefined for missing entries. findString and findValue preserve the negative index sentinel. For prototypes, preserve the complete symbol for ordinary lookup. The additional prototype index uses an uppercase bare name before the first opening parenthesis and lowercase argument text with one final closing parenthesis removed. A later prototype for the same bare name replaces the previous prototype. This does not change the first exact symbol lookup.

The scheduler decrypts requested IDS bytes before [boot's loadIds](../../../../packages/engine/src/boot.js) decodes Windows-1252. The text parser reproduces `DataStream::ReadLine` (`core/Streams/DataStream.cpp:110–146`, the law `2DAImporter.js` and `INIImporter.js` already apply): a line ends at `\r\n`, at a lone `\r` or at `\n`, and every tab becomes a space as the buffer fills (`:138–140`), a lone `\r` ends it (`:124–133`); nothing is trimmed. It skips an entire first line beginning with I, tests the empty line and the `#` comment on the **raw** first character (`IDSImporter.cpp:21–23` — an indented `#` is data, value 0), splits with `Explode(line, ' ', 1)` (`core/Strings/String.js`, mirroring `String.h:121–164`) and seeds the highest value from the last pair (`IDSImporter.js`, mirroring `IDSImporter.cpp:103–105`), leaving −1 as the empty-table fallback. The linked [audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-table-readers-2026-12-13.md) records TBLR-1 and TBLR-2, both closed; the line law was fixed as PARS-1 on 2026-12-14 ([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-binary-parsers-writers-2026-12-14.md)): 302 of the 303 keyed IDS files in the four installs then match `IDSImporter::Open` pair for pair, the exception being the documented PSTEE-2 `//` row. The [tab test](../../../../packages/engine/test/ids-decode.test.js) and [the physical-shape fixture](../../../tests/resources/ids-symbols.test.js) pin these rows. Its earlier interpretation of GemRB omitted the caller's line normalization. [Oracle fixture tests](../../../../packages/engine/test/gemrb-oracle-ids.test.js) cover the ordinary accessors.

| Physical input, escapes denote bytes | GemRB source trace                                            | Direct JS parse observed  |
| ------------------------------------ | ------------------------------------------------------------- | ------------------------- |
| `5\tFIVE`                            | One pair, 5 and five                                          | One pair                  |
| `1 One\r` at end of file             | One pair                                                      | One pair                  |
| `4 Four\r2 Two`                      | Two pairs                                                     | Two pairs                 |
| ` # note`                            | Zero and note                                                 | Zero and note             |
| `IDS V1.0 5 FIVE\n`                  | Nine-byte probe consumes the header and space, leaving 5 FIVE | Entire first line skipped |
| `-9 LOW\n-2 HIGH`                    | Maximum −2                                                    | Maximum −2                |
| `4 Name // suffix`                   | 4 and `name // suffix`                                        | 4 and `name`              |

The tab row is an agreement, not a divergence, and so is the negative-maximum row: `W17-S4-03` read `Explode(line, ' ', 1)` without its caller and concluded the opposite, and the port then bound **no** row of the vendored tab-separated `unhardcoded/{iwd2,pst}/effects.ids` where GemRB binds 370 of iwd2's 375 and 215 of pst's 215 (measured 2026-12-14). `parseIds` converts tabs first, so TBLR-1 is closed; `highestValue` seeds from the last pair, so TBLR-2 is closed too, and every row of the table above is an agreement except the two named below (the header probe and the `//` cut). The `//` row is a deliberate deviation (owner directive 2026-12-12, AGENTS.md rule 25; PSTEE-2): PST:EE's `projectl.ids` comments 76 of its 81 rows (`23  spwi101  // chromatic orb …`), GemRB does not support PST:EE, and upstream's reading leaves `spwi101 ` with a trailing space after `ResRef` truncation, matching no `.PRO`. NearInfinity and WeiDU both cut the comment, so the port cuts the symbol at `//` and trims. No IDS file in BG:EE, BG2:EE, IWD:EE or GemRB's own tables contains `//`, so nothing else changes. A whole-line `// comment` is unaffected: there `//` is the value token ([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-pstee-projectl-2026-12-14.md)). Both carriage-return rows agree: a CR that ends the file terminates the final row, and a CR _between_ two rows separates them in both readers (PARS-1; the port used to split on `\r?\n` only, which also emptied the table of a CR-only file). The header row stays a divergence — upstream's nine-byte probe (`ReadLine(line, 10)`, `IDSImporter.cpp:16–20`) leaves the rest of that line to bind as a pair — and it is unreachable in the four installs, whose headers are `IDS V1.0` plus an optional count.

## Independent evidence

IESDP `file_formats/ie_formats/ids.htm` describes the optional header and count and the two logical fields. NearInfinity `src/org/infinity/util/IdsMap.java` lines 168–202 accepts either spaces or tabs, strips trailing // text and selects decimal or explicit hexadecimal parsing. WeiDU `src/idslexer.mll` lines 20–52 recognizes tabs and comment syntax as well as prototype punctuation. Both cut a trailing `//` comment, and that is the one point where the port follows them over GemRB's two-part runtime split (PSTEE-2, above).

For each [profile sample](../runtime/game-profiles.md#cross-checks-and-measured-installations), count KEY type 0x03F0 and inspect the first two bytes of each raw payload before applying any override. Counts measured 2026-12-13.

| Installation | IDS entries | FF FF marker |
| ------------ | ----------: | -----------: |
| BG2 demo     |          44 |           18 |
| BG:EE        |          71 |           15 |
| BG2:EE       |          72 |           10 |
| IWD:EE       |          71 |           11 |

After decoding, no indexed line matched the [audit's narrow tab-only predicate](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-table-readers-2026-12-13.md). The separate GemRB defaults include hundreds of such rows in the BG1, IWD and HoW effects tables. A raw installation census cannot establish that an effective runtime binding exists. Check [source precedence](resource-search.md) before attributing a missing opcode to its numeric ID.
