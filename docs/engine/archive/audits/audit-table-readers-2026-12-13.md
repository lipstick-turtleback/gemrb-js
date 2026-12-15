# Table reader audit, 2026-12-13

Scope: GemRB stream-to-importer path against GemRB.js at e12c7993. No runtime change. [Open findings](../../found-issues.md) · [IDS contract](../../mechanics/resources/ids-symbols.md) · [2DA contract](../../mechanics/resources/2da-format.md)

## Reproduction evidence

- **TBLR-1.** The conclusion of W17-S4-03 omitted the stream conversion. Trace `DataStream.cpp:110–145` into `IDSImporter.cpp:13–33`. A synthetic decimal 5, horizontal tab and FIVE should bind. Running parseIds returned an empty list, whereas space gave one pair. The existing `ids-decode.test.js` test for W17-S4-03 pins the former result. CR-only input containing two rows gave one combined symbol in JS. On a first line longer than the nine-byte probe, the JS path discarded the entire line. A leading space before a hash also changes the outcome. Include all four cases in any future fix.
- **TBLR-2.** For two rows with values −9 and −2, the JS highestValue probe returned −1. Compare `IDSImporter.cpp:100–115`. A valid maximum below −1 must remain distinguishable from the empty table result.
- **TBLR-3.** A synthetic 2DA with an empty header and row X followed by 1, 2, 3 and 4 returned the second cell "2 3 4" in JS. `2DAImporter.cpp:69` subtracts one from an unsigned zero. The resulting limit is SIZE_MAX. The JS signed calculation uses 1. This is a malformed-header difference.

The GemRB outcomes above are source traces. JS outcomes came from direct guarded parser calls. No C++ executable or retail binary was run.

## Data check

Walk each installation's raw KEY, read the matching BIFF payloads for types 0x03F0 and 0x03F4, decode the FF FF marker and split on CRLF, LF or CR. For the IDS tab census trim both ends and count lines consisting of a signed decimal or hexadecimal token, one or more tabs and a symbol with no spaces or tabs. This deliberately excludes prototypes with internal spaces. Across 258 indexed IDS files in the demo and three EE installs, zero lines met that narrow predicate. In GemRB's unhardcoded effects.ids the same probe counted 313 for bg1, 292 each for iwd and how, 370 for iwd2 and 215 for pst. Counts do not establish which effective overrides load or how many opcodes execute.
