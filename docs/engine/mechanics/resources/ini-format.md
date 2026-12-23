# INI resources and typed lookups

[Reader and typed-lookup fixtures](../../../tests/resources/ini-format.test.js) · [Installation census](../../../tests/resources/ini-format.census.test.js) · [Byte fixtures](../../../tests/resources/ini-format.bytes.test.js) · [Specification](../index.md) · [Resource search](resource-search.md) · [Game features](../runtime/game-features.md) · [Area spawn rules](../world/area-spawns.md#the-spawnini-pipeline-inispawn)

Use this grammar for GemRB's INIImporter. The engine's [startup CFG](../runtime/configuration.md), the EE engine.lua probe and scripts that rewrite installation paths have separate grammars. A generic settings library that merges sections or removes trailing comments will change the result.

The one key a boot cares about is not in a game INI at all. `GameType` is the startup CFG string
that selects the [profile](../runtime/game-profiles.md) (`core/InterfaceConfig.cpp:249`, with the
`demo` fallbacks at `:276–284`). `GameName` is **not** a CFG key: it is a `CoreSettings` field
defaulting to `GEMRB_STRING` (here "GemRB.js", VERNAME-1) (`core/InterfaceConfig.h:65`) that `Interface.cpp:1546–1553`
composes into the window title from the `[resources] WindowTitle` line — which is this reader,
since `LoadGemRBINI` mounts `gemrb` through the INI class and reads `[resources]` from it
(`Interface.cpp:1497–1604`, the whole of `LoadGemRBINI`). `GameType`'s own law belongs to the CFG page, not here (rule 25).

## Reader state

GemRB `plugins/INIImporter/INIImporter.cpp:12–101`, `plugins/INIImporter/INIImporter.h:28–44`, `core/DataFileMgr.h:31–95`, `core/Strings/StringMap.h:37–59,84–92` (a slice: the template prologue and `Set`/`SetAs`).

Maintain an ordered list of sections. Each has an original name and a case-insensitive key map. For each Open start with no current section and pending = false. The implementation appends to the object's list, so use a fresh object for each independent file. The pending bit means the most recent header has not yet been followed by an accepted assignment. It cannot be computed by testing map size.

1. Read a line using the [shared stream rules](2da-format.md#shared-input-stream-for-2da-and-ids). LF, CR and CRLF end lines and each tab becomes one space. Skip an empty line or a semicolon in column one. Preserve leading spaces for classification.
2. An opening bracket in column one starts a section. Take everything between it and the first closing bracket, or through end of line if the bracket is missing. Preserve interior spaces. Ignore text after the bracket. If pending, log a warning and remove the previous section. Append this one and set pending.
3. Ignore all other input before the first section. Within a section, a line without an equals sign logs an error and leaves pending unchanged. Continue parsing.
4. Split at the first equals sign. Remove leading and trailing spaces around the key and value separately. Preserve internal spaces, quotes, additional equals signs and inline comment characters. An empty key needs the `=` to be the line's first non-space character (`" =v"`). In `"=value"`
   upstream's key length is `equalsPos - keyStart` with both unsigned, so it wraps to `npos` and
   `SubStr` reads the key as the whole value text (`DataFileMgr.h:73–78`, `Strings/String.h:160–165`);
   the port's `slice` yields `""` there instead — a marked deviation (`INIImporter.js:62`). A blank value clears pending without changing the map. A nonblank value replaces the previous value for that key, retaining the original key spelling. Clear pending.
5. On EOF return success, even after recoverable diagnostics. There is no final pending-section removal. Section iteration preserves duplicates and order. The C++ map inside each section is unordered.
6. Find the **first** section matching the requested name case-insensitively. Look only in that section. A missing key falls back to the caller's default even if a later section has the key.

## Type conversions

GemRB `core/DataFileMgr.h:97–149`. Defaults apply to missing keys or sections. An invalid but present value participates in conversion.

| Request | Rule                                                                      | Examples                                                                |
| ------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| String  | Stored value, including any surrounding quote characters                  | `a=b` after the delimiter remains one value                             |
| Integer | C atoi, signed decimal prefix                                             | 010 → 10, 0x10 → 0, −7 represented by ASCII `-7x` → −7                  |
| Float   | C atof followed by conversion to float                                    | 1.25e2 → 125, invalid text → 0                                          |
| Boolean | Case-insensitive whole word true or false, otherwise atoi unequal to zero | TRUE → true, yes → false, -2 → true, true followed by a comment → false |

Do not extrapolate integer overflow behavior from a JavaScript number. The [port](../../../../packages/engine/src/plugins/INIImporter/INIImporter.js) uses parseInt with radix 10 and parseFloat. Its float getter retains double precision. For `16777217` a binary32 result rounded to nearest is 16777216, while the JavaScript result is 16777217. The narrowing also bites below 2^24, where it is easy to miss: `CharAnimations.cpp:89–92` turns `walkscale` into `(int)(1000.0f / walkscale)`, and `0.3333333333333333` gives 2999 through a float but 3000 through a double — one animation tick on the walk scale the [port](../../../../packages/engine/src/core/Avatars.js) reads at `core/Avatars.js:172–175`.

### Executable section example

The example uses ASCII names and normalized text. It returns sections and diagnostic categories in encounter order.

```js
function parseSections(text) {
  const sections = [],
    diagnostics = [];
  let current,
    pending = false;
  const trim = (x) => x.replace(/^ +| +$/g, "");
  for (const raw of text.split(/\r\n|\r|\n/)) {
    const line = raw.replaceAll("\t", " ");
    if (!line || line.startsWith(";")) continue;
    if (line.startsWith("[")) {
      if (pending) {
        diagnostics.push("empty");
        sections.pop();
      }
      const close = line.indexOf("]");
      current = { name: line.slice(1, close < 0 ? undefined : close), values: new Map() };
      sections.push(current);
      pending = true;
      continue;
    }
    if (!current) continue;
    const eq = line.indexOf("=");
    if (eq < 0) {
      diagnostics.push("bad");
      continue;
    }
    pending = false;
    const key = trim(line.slice(0, eq)).toLowerCase();
    const value = trim(line.slice(eq + 1));
    if (value) current.values.set(key, value);
  }
  return { sections, diagnostics };
}
const input = "x=0\r[A]\r// bad\r[B]\nx=1\nX\t=2=3\nx= \n[b]\ny=4\n[C]\nz=\n[D";
const { sections, diagnostics } = parseSections(input);
if (sections.map((s) => s.name).join() !== "B,b,C,D") throw Error("section order");
if (diagnostics.join() !== "bad,empty") throw Error("diagnostics");
const first = sections.find((s) => s.name.toLowerCase() === "b");
if (first.values.get("x") !== "2=3" || first.values.has("y")) throw Error("scope");
```

The [fixtures](../../../tests/resources/ini-format.test.js) run this exact input and the type table below through the port, and the [byte fixtures](../../../tests/resources/ini-format.bytes.test.js) write the same laws as exact bytes — one
file under LF, CRLF, a lone CR and mixed endings, a bare CR at EOF, a Windows-1252 value, the
tab/quote/comment rules, and malformed shapes that must log and continue, and the [census test](../../../tests/resources/ini-format.census.test.js) re-derives the installation table. The example folds keys for lookup only. A writer must keep the original spelling separately. C survives because z received a blank assignment. D survives because EOF follows its header. A line containing a space followed by a semicolon is data here and can generate a bad-line diagnostic. A line `//x=1` inside a section stores the key //x.

## Why different tools report different values

IESDP `file_formats/ie_formats/ini.htm:7–26` describes double-slash comments in game resources. NearInfinity `src/org/infinity/util/IniMap.java:65–100,185–209` trims the line before classification and stops at double slashes when comment processing is enabled. Its `IniMapSection.java:80–87` finds the first matching key. GemRB accepts the last nonempty assignment within the first matching section. WeiDU `src/tolower.ml:110–126` scans installation path lines and splits at equals signs and semicolons for path conversion. That specialized reader supplies no general rule about inline comments.

For a concrete disagreement put `k=one` and then `k=two//note` under the same header. GemRB returns two//note. NearInfinity's first-match lookup returns one. With only the second assignment the comment-aware tool returns two. For scripts reproducing GemRB apply the reader state above.

## Installed resource check

Walk [KEY and BIFF](resource-archives.md#reproducible-installation-observations) for type 0x0802 (`includes/SClassID.h:40`). Match the archive type against the directory entry, split raw lines at CRLF, LF or CR, and count files containing a double slash in column one. Match area-style names against AR followed by exactly four decimal digits, case-insensitive. These counts exclude loose files and profile overlays.

| Installation | Indexed INI | At least one line starting // | Area-style names |
| ------------ | ----------: | ----------------------------: | ---------------: |
| BG2 demo     |           0 |                             0 |                0 |
| BG:EE        |         468 |                           468 |                0 |
| BG2:EE       |         468 |                           468 |                0 |
| IWD:EE       |         431 |                           409 |               22 |

No sampled INI began with FF FF. None had a semicolon in column one on any line. A double slash before the first section is already ignored by GemRB because no section is active. The counts alone say nothing about how many diagnostics a game emits.

Regression coverage includes [INI decoding](../../../../packages/engine/test/ini-decode.test.js) and [upstream cases](../../../../packages/engine/test/upstream-ini-pins.test.js).
