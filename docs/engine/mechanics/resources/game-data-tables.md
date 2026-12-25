# GameData table-driven lookups

[Table fixtures](../../../tests/resources/game-data-tables.test.js) · [BG2:EE tables](../../../tests/resources/game-data-tables.bg2ee.test.js) · [Install and pack census](../../../tests/resources/game-data-tables.census.test.js) · [TranslateStat pin](../../../tests/resources/game-data-tables.translatestat.test.js) · [2DA files and table queries](2da-format.md) · [Resource selection](resource-search.md) · [Specification](../index.md)

For byte decoding and the query contract, see [2DA files and table queries](2da-format.md).

`GameData` is the cached 2DA/resource facade (`core/GameData.cpp`). The table
transport is injected (`services.loadTable`); `loadTable` caches a `Table` per
resref. Upstream `static bool ignore` latches become per-instance `_ignore*`
fields (a missing table is remembered so a late-arriving table stays ignored).

Pinned by `batch283-gamedata-tables.test.js`.

## FindTableValue

Numeric searches resolve each cell's default and parse it with base-zero
`valid_signednumber` (`includes/globals.h:186-192`), including hexadecimal
and octal prefixes. Scanning
starts at the supplied row and stops at the first numeric match. String
searches compare the resolved text case-insensitively — `StringCompKey` is a
`stricmp` (`:12-15`) — over the same scan (`2DAImporter.cpp:158-179`).

### Character Record descriptions

The Records Kit Info button reads the class description from
`CLASTEXT.DESCSTR` and the kit description from `KITLIST.HELP`.
`GetKitIndex` decodes an indexed kit first and, for legacy kit values,
looks up the `UNUSABLE` flags (`GUIScripts/GUIREC.py:771–811`,
`GUIScripts/GUICommon.py:304–323`). The Records race label resolves
`RACETEXT.NAME` from the selected character's base race and clears
when the lookup has no match (`GUIScripts/GUIREC.py:191–195`,
`GUIScripts/GUICommon.py:249–261`).

## Where the tables come from

GemRB's `GameData` asks a resource source for a name; which source answers is
boot's business, and it decides which of these laws a given install can exercise
at all. Two measured facts on stock BG2:EE (a game KEY read plus the vendored
`unhardcoded/bg2ee` set, both pinned by
[the BG2:EE tables test](../../../tests/resources/game-data-tables.bg2ee.test.js)):

| Table      | BG2:EE game KEY                     | GemRB `unhardcoded/bg2ee/`                            | Consequence on stock BG2:EE                                                                                     |
| ---------- | ----------------------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `splprot`  | present, 146 rows, default `0xffff` | —                                                     | the game's rows are what `GetSpellProt` answers                                                                 |
| `monkfist` | present, 40 rows, default `MFIST8`  | —                                                     | reachable only without `fistweap` (see GetFist below)                                                           |
| `fistweap` | **absent**                          | present, row `20`, 41 columns, default `FIST`         | the row-20 monk table answers; `monkfist` is not read                                                           |
| `itemsnd`  | **absent**                          | present, 43 rows, default `*`                         | row 0 (`MISC`) is `GAM_21B GAM_21A * *`: two cells, so `GetSwingCount(0) = 0` and column ≥ 2 misses             |
| `colors`   | **absent**                          | present, 27 rows, `TOOLTIP` = `0x00000000`            | `PreloadColors` needs the overlay or nothing loads                                                              |
| `itemuse`  | **absent**                          | present, 4 rows (`KIT`, `ALIGNMENT`, `RACE`, `CLASS`) | `GetItemUse` needs the overlay; the game ships a differently-named `ITEM_USE.2DA` that GemRB does not read here |
| `wmaplay`  | absent (PST-only table)             | —                                                     | `GetAreaAlias` answers −1 for every area and latches                                                            |

A test that pins one of these laws must therefore say which source it stubs, and
a "the table is missing" result on a real install is not a port bug.

The split is a property of the shipped data, not of one install: BG:EE and IWD:EE key the same
seven tables the same way (the game holds `splprot`, `monkfist`, its differently-named
`ITEM_USE`, `clastext`, `kitlist` and `racetext`; `fistweap`, `itemsnd`, `colors`, `itemuse` and
`wmaplay` are absent), and the overlays differ among themselves — `fistweap` is vendored for bg2,
bg2ee, bgee, iwd2 and iwdee but not bg1, iwd or how; `colors` is missing from the iwd and how
packs. `wmaplay` is in no install and no pack at all, so `GetAreaAlias` answers −1 and latches on
every shipped game. All of that is measured, not asserted: the
[install and pack census](../../../tests/resources/game-data-tables.census.test.js) parses each
installed `chitin.key` and each vendored pack and compares the presence maps.

## ReadResRefTable — `GameData.cpp:620–641`

Fills the caller's array with column 0 of a 2DA, one resref per row, clearing it
first; returns false when the table is missing. A `*` cell resolves to the table
**default** via `QueryField` (`2DAImporter.cpp:102-114`), so the `IsStar` reset to
`""` fires when the default itself is `*` (the usual case for resref tables).

## GetFist — `GameData.cpp:791–817`

The class/level unarmed weapon from `fistweap.2da` (row = class id, column =
level); a level past the last column clamps to the last column ("extend the last
level value to infinity"), and a class with no row reads the table's **default**
cell.

Two fallbacks sit behind that, in this order:

1. `fistweap` missing **and** `HAS_EE_EFFECTS` → a transposed, monk-only
   `monkfist.2da` keyed by level row / `RESREF` column, and only for class 20
   (monk); every other class gets `"FIST"`. A level with no row here reads the
   table default too, so `monkfist`'s `MFIST8` answers every level past 40.
   Upstream does not null-check that second `LoadTable` (`GameData.cpp:801–805`): an install
   with neither `fistweap` nor `monkfist` dereferences null. The port logs and answers `FIST`
   instead (`packages/engine/src/core/GameData.js:1485–1489`), which is the only place
   the two disagree on this path.
2. `fistweap` missing and no EE flag → set `_ignoreFist` and return `"FIST"`
   for the rest of the boot.

**Which branch runs is a data question, not a game question.** GemRB ships
`unhardcoded/bg2ee/fistweap.2da` (and `bg2`'s own copy): one row `20`, 41 level
columns, default `FIST`. Boot mounts that directory as the lowest-priority source,
so on a stock BG2:EE install `fistweap` **exists** and the `monkfist` branch is not
reached — the game's own `MONKFIST.2DA` is dead weight there. Only an install
without the unhardcoded overlay reads it. Both branches are pinned
([fixture](../../../tests/resources/game-data-tables.test.js),
[BG2:EE tables](../../../tests/resources/game-data-tables.bg2ee.test.js)).

## The caches are ResRefMaps

`GameData`'s per-resource caches are `ResRefMap`s (`GameData.h:237–254`, `Resource.h:28`),
which hash and compare their keys without case (`CstrHashCI`). So one resource under two
spellings is one entry: `LoadTable("wmaplay")` and `LoadTable("WMAPLAY")` read the 2DA once,
and `GetAreaAlias`/`GetItemAnimation` find a row whatever case the 2DA wrote it in. The port
keys all six (`tables`, `EffectCache`, `PaletteCache`, `stores`, `AreaAliasTable`, `itemAnims`)
through `resRefCacheKey`, upper case; `ItemCache`/`SpellCache` go through `RCCache` with the
same key (UE-RES-4, r2172, pinned by `batch283-gamedata-tables.test.js` "UE-RES-4").

## GetAreaAlias — `GameData.cpp:689–715`

PST worldmap area-name mapping from `wmaplay.2da` (row name → column-0 unsigned
value), cached into `AreaAliasTable`; returns the mapped value or −1. A missing
table sets `_ignoreAreaAlias` and returns −1.

## ReadSpellProtTable / GetSpellProt — `GameData.cpp:643-657`

`splprot.2da` into `{ stat, value, relation }` entries (the IWD IDS-targeting
conditions consumed by `EffectQueue.checkIWDTargeting`). Column 0 is a stat NAME
resolved by `TranslateStat` (`Interface.cpp:4154`); column 1 the unsigned value;
column 2 the `DiffMode` relation. `GetSpellProt` lazily loads the table and
returns `badEntry` for an out-of-range index (`GameData.cpp:660-670`); the index
is a `uint16_t` upstream (`GameData.h:130`), so a negative argument wraps and
misses too. `badEntry` is **not zeroed**: the
`IWDIDSEntry` default member initialiser sets `stat = 0xffff`
(`GameData.h:41–45`), which is the value `checkIWDTargeting`'s
`STI.INVALID` guard depends on (value and relation stay 0).

**TranslateStat deviation (shared helper):** the `stats` symbol is compiled from
`ie_stats.h` and not shipped as a table, so the port resolves against the
transcribed `IE` registry — a numeric cell is the index, a name tries the bare
then `IE_`-prefixed key. A name that resolves nowhere logs a WARNING and yields
`0xffffffff`, which is upstream's `~0` from `Symbol::GetValue`
(`Interface.cpp:4163-4170`), **not** 0: callers compare against the sentinel.
The same module-level `translateStat` serves `readDamageTypeTable`,
`readSpellProtTable`, `getItemUse` and `resolveStatBonus`
(`packages/engine/src/core/GameData.js:804,1176,1574,1892`).

## Item sounds — ReadItemSounds / GetItemSound / GetSwingCount

Pinned by `batch284-gamedata-itemsnd.test.js`:

- `ReadItemSounds` (`GameData.cpp:412–429`) reads `itemsnd.2da` into `ItemSounds`
  (row index → sound resrefs), stopping each row at the first `*` cell. As with
  `ReadResRefTable`, `QueryField` resolves `*` to the table default, so this works
  because `itemsnd.2da`'s default is `*`.
- `GetSwingCount` (`GameData.cpp:456–464`) is the row's sound count minus the 2
  preceding non-swing columns (`DROP`, `TAKE` — the file's own order). Upstream indexes the row unchecked
  (`ItemSounds[ItemType].size()`, with no `empty()` or range guard), so a type
  past the table's end is undefined behaviour there; the port substitutes an
  empty row and reports −2. The −2 is the port's guard, not GemRB's arithmetic,
  and `batch284-gamedata-itemsnd.test.js` pins it as current behaviour.
- `GetItemSound` (`GameData.cpp:431–454`) returns the sound at `(itemType, col)`.
  The upstream `ResRef& Sound` out-param + bool become a returned `{ sound, ok }`.
  PST item-animation ids `'1A'..'4A'` remap `itemType` to the last four rows
  (`size − 4 + digit`). The col bound is checked against the **original**
  `itemType` before the remap (upstream quirk kept).

## GetItemUse — `GameData.cpp:962–993`

`itemuse.2da` into `{ stat, table, mcol, vcol, which }` usability rows (column 0 a
stat name via `TranslateStat`), cached; `which` is clamped to 0/1 (1 = kit) "to
avoid crashes". A missing table returns `[]` and sets the `_ignoreItemUse` latch.

## GUI color palette

Pinned by `batch294-gamedata-colors.test.js`:

- `PreloadColors` (`GameData.cpp:554–562`) reads `colors.2da` into the
  name → `Color` map; column 0 is the packed RGBA value (`r<<24 | g<<16 | b<<8 | a`,
  decoded by the single-arg `Color` constructor). Upstream only `assert`s the
  table exists and then dereferences it; the port logs an ERROR and keeps the
  (empty) map, so every lookup stays `ColorRed`.
- `GetColor(row)` (`GameData.cpp:564–571`) returns the named color, defaulting
  to `ColorRed` when absent (including before preload).
- `ModifyColor(idx, newColor)` (`GameData.cpp:573–576`) overrides a GUI color by
  index; the name comes from `DisplayMessage.GetColorName` (injected as the
  `getColorName` service).

## INI files: `KeyValueGroup` keys are case-insensitive

INI parsing is `plugins/INIImporter/INIImporter.cpp` over `KeyValueGroup`
(`core/DataFileMgr.h:31-95`; the `GetAs` specialisations follow at `:97-149`). The laws upstream's own suite
(`tests/INIImporter/Test_INIImporter.cpp`) pins, all replayed in
`packages/engine/test/upstream-ini-pins.test.js`:

- **Sections** (`INIImporter.cpp:21-47`): a `[name]` line starts a section; when the next
  section starts and the previous one got no key/value line, the previous is popped and a
  WARNING logged ("ignore empty sections" — pst `ar0502.ini` garbage). So a keyless section
  never appears, `[]` (empty name) never appears, but a _repeated_ name does — `find()` takes
  the first (`:60–65`, `stricmp`), so a later same-named section is unreachable by name.
- **Lines** (`KeyValueGroup::AddLine`, `DataFileMgr.h:66-94`): no `=` → bad line, ERROR logged;
  the key is left-trimmed and right-trimmed, the value is trimmed on both sides; a key whose
  value is empty (`noValue=`) is _consumed but stores nothing_; blank and `;` lines are
  skipped by the reader before it reaches `AddLine` (`INIImporter.cpp:18-20`).
- **Keys are case-insensitive** (`StringMap<std::string>` with `CstrHashCI`/`CstrEqCI`,
  `core/Strings/StringMap.h:39–42`, a slice: the template prologue): `GetKeyAsString("SectionA", "Stringvalue")` finds
  `stringValue`, and two keys differing only in case are ONE entry. `StringMap::Set`
  (`:48–59`) updates the value in place and **keeps the first spelling**, which is what
  `Interface`'s SaveConfig writes back. The port used a plain `Map` (exact match), so such
  reads silently returned the default — the port now keeps an upper-cased index.
- **A repeated key keeps the last value** (same `Set` path).
- **`GetAs<T>`** (`DataFileMgr.h:97-149`): `StringView` returns the stored text or the
  default; `int` is `atoi` (`"abc"` → 0, not the default; `"2.5"` → 2); `float` is `atof`;
  `bool` compares `stricmp(str,"true")` / `"false"` first, else `atoi != 0`.
