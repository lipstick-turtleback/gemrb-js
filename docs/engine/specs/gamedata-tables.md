# Spec: GameData table-driven lookups

`GameData` is the cached 2DA/resource facade (`core/GameData.cpp`). The table
transport is injected (`services.loadTable`); `loadTable` caches a `Table` per
resref. Upstream `static bool ignore` latches become per-instance `_ignore*`
fields (a missing table is remembered so a late-arriving table stays ignored).

Ported round 660 (Batch 283), pinned by `batch283-gamedata-tables.test.js`.

## ReadResRefTable — `GameData.cpp:620–641`

Fills the caller's array with column 0 of a 2DA, one resref per row, clearing it
first; returns false when the table is missing. A `*` cell resolves to the table
**default** via `QueryField` (`2DAImporter.cpp:107–118`), so the `IsStar` reset to
`""` fires when the default itself is `*` (the usual case for resref tables).

## GetFist — `GameData.cpp:791–818`

The class/level unarmed weapon from `fistweap.2da` (row = class id, column =
level); a level past the last column clamps to the last column ("extend the last
level value to infinity"). EEs (`HAS_EE_EFFECTS`) instead use a transposed,
monk-only `monkfist.2da` keyed by level row / `RESREF` column, and only for class
20 (monk); other classes get the `"FIST"` default. A missing `fistweap` sets the
`_ignoreFist` latch and returns `"FIST"`.

## GetAreaAlias — `GameData.cpp:689–714`

PST worldmap area-name mapping from `wmaplay.2da` (row name → column-0 unsigned
value), cached into `AreaAliasTable`; returns the mapped value or −1. A missing
table sets `_ignoreAreaAlias` and returns −1.

## ReadSpellProtTable / GetSpellProt — `GameData.cpp:643–668`

`splprot.2da` into `{ stat, value, relation }` entries (the IWD IDS-targeting
conditions consumed by `EffectQueue.checkIWDTargeting`). Column 0 is a stat NAME
resolved by `TranslateStat` (`Interface.cpp:4154`); column 1 the unsigned value;
column 2 the `DiffMode` relation. `GetSpellProt` lazily loads the table and
returns a zeroed `badEntry` for an out-of-range index (unsigned upstream, so
negatives miss too).

**TranslateStat deviation (same as `readDamageTypeTable`):** the `stats` symbol
is compiled from `ie_stats.h` and not shipped as a table, so the port resolves
against the transcribed `IE` registry — a numeric cell is the index, a name tries
the bare then `IE_`-prefixed key, and anything unresolved → 0 (exactly what
`TranslateStat`'s unknown-name path yields).
