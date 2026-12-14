// SPDX-License-Identifier: GPL-2.0-or-later
// Pins docs/engine/mechanics/resources/ids-symbols.md: the loading rules (probe, comments, the
// two-part split, base-zero values, lower-casing), the "which occurrence wins" table, and the
// six-row port table that records where the JS text parser diverges from the C++ stream reader
// (and the one carriage-return case where it does not).
import assert from "node:assert/strict";
import test from "node:test";
import { parseIds } from "../../../packages/engine/src/plugins/IDSImporter/IDSImporter.js";

const ids = (...lines) => parseIds(lines.join("\n"), "TEST");

test("loading: the probe, the two-part split, comments and base-zero values", () => {
	// "0x10 Fire", "010 FIRE", "16 Flame", "31 Fireball" are the page's four rows.
	const table = ids("IDS V1.0 5", "0x10 Fire", "010 FIRE", "16 Flame", "31 Fireball");
	assert.deepEqual(
		table.entries.map((e) => [e.value, e.symbol]),
		[
			[16, "fire"],
			[8, "fire"],
			[16, "flame"],
			[31, "fireball"],
		],
	);
	assert.deepEqual([table.pairCount, table.size], [4, 3], "duplicates stay; size counts names");
	// "4 Name // suffix" drops the suffix (rule-25 deviation, PSTEE-2: GemRB keeps it, NearInfinity
	// and WeiDU cut it); "// comment" is a value-0 pair; "# comment" is skipped.
	const odd = ids("4 Name // suffix", "// comment", "# comment", "garbage Nine");
	assert.deepEqual(
		odd.entries.map((e) => [e.value, e.symbol]),
		[
			[4, "name"],
			[0, "comment"],
			[0, "nine"],
		],
	);
	// A line with fewer than two parts is skipped, including a standalone count line.
	assert.deepEqual([ids("5").pairCount, ids("").pairCount], [0, 0]);
	// Leading whitespace is skipped, the first token is the value and the rest is the symbol
	// with its internal spaces (the split limit is one).
	assert.deepEqual(ids("  spaced   With   gaps ").entries[0], { value: 0, symbol: "with   gaps" });
	assert.deepEqual(ids("0007 Seven").entries[0], { value: 7, symbol: "seven" });
	// A tab is not a separator, but a space BEFORE it splits and the tab then trims away.
	assert.deepEqual(ids("1 \ttab").entries[0], { value: 1, symbol: "tab" });
});

test("which occurrence wins: first for lookups, last for the index scans", () => {
	const table = ids("0x10 Fire", "010 FIRE", "16 Flame", "31 Fireball");
	assert.deepEqual(
		[table.valueOf("FIRE"), table.valueOf("flame"), table.symbolOf(16), table.symbolOf(99)],
		[16, 16, "fire", undefined],
	);
	assert.deepEqual(
		[table.valueAt(1), table.symbolAt(1), table.valueAt(-1), table.symbolAt(99)],
		[8, "fire", undefined, undefined],
	);
	assert.deepEqual(
		[table.findValue(16), table.findValue(99), table.findString("FiRe")],
		[2, -1, 3],
	);
	assert.equal(table.findString("fir"), 3, "a prefix match, not an exact one");
	assert.equal(table.findString(""), 3, "an empty prefix matches the last row");
	assert.deepEqual([table.valueOf("fir"), table.valueOf("nope")], [undefined, undefined]);
	assert.equal(table.highestValue, 31);
});

test("AddSymbol appends the caller's spelling and never re-lower-cases", () => {
	const table = ids("1 One");
	table.addSymbol("Two(i:int)", 2);
	assert.deepEqual(
		table.entries.map((e) => [e.value, e.symbol]),
		[
			[1, "one"],
			[2, "Two(i:int)"],
		],
	);
	assert.equal(table.valueOf("TWO"), undefined, "the bare name is not the stored symbol");
	assert.equal(table.valueOf("TWO(I:INT)"), 2, "lookup stays case-insensitive");
	assert.equal(table.prototypeOf("two"), "i:int");
	table.addSymbol("ONE", 9);
	assert.deepEqual([table.valueOf("ONE"), table.pairCount, table.highestValue], [1, 3, 9]);
});

test("prototypes: bare upper-case key, lower-case arguments, later one wins", () => {
	const table = ids("300 Name(i:int*,o:object*)", "301 Name(i:int*)", "0 Other(x:point)");
	assert.equal(table.prototypeOf("Name"), "i:int*", "the second row replaces the first prototype");
	assert.equal(table.prototypeOf("NAME(i:int*)"), "i:int*", "the key is the text before '('");
	assert.deepEqual(
		[table.valueOf("Name(i:int*,o:object*)"), table.valueOf("Name"), table.prototypeOf("other")],
		[300, undefined, "x:point"],
	);
	// The page's executable example, over the port: duplicates, then a prefix and a new maximum.
	const pairs = ids("16 Fire", "8 FIRE", "16 Flame", "31 Fireball");
	assert.deepEqual(
		[pairs.valueOf("FIRE"), pairs.symbolOf(16), pairs.findValue(16), pairs.findString("FiRe")],
		[16, "fire", 2, 3],
	);
	pairs.addSymbol("FireMist", 2);
	assert.deepEqual([pairs.findString("fire"), pairs.symbolOf(2)], [4, "FireMist"]);
	assert.equal(pairs.highestValue, 31, "insertion does not change the maximum");
});

test("the six-row port table: every recorded JS divergence", () => {
	const [tabbed, trailingCr, loneCr, spacedHash, header, negatives] = [
		ids("5\tFIVE"),
		ids("1 One\r"),
		ids("4 Four\r2 Two"),
		ids(" # note"),
		ids("IDS V1.0 5 FIVE"),
		ids("-9 LOW", "-2 HIGH"),
	];
	// `ReadLine` rewrites TAB to SPACE (`DataStream.cpp:140–142`), so a tab row is an
	// ordinary row upstream and here: wave-17 `W17-S4-03`'s "no pair" reading was inverted.
	assert.deepEqual([tabbed.pairCount, tabbed.highestValue], [1, 5], "tab row: one pair");
	assert.deepEqual(
		[loneCr.pairCount, loneCr.symbolAt(0)],
		[1, "four\r2 two"],
		"lone CR: one pair with an embedded CR",
	);
	// The one agreeing row: a CR that ends the file terminates the last row in both readers.
	assert.deepEqual(
		[trailingCr.pairCount, trailingCr.symbolAt(0)],
		[1, "one"],
		"a trailing CR: one pair",
	);
	assert.equal(spacedHash.pairCount, 0, "an indented hash is trimmed away, so it is skipped");
	assert.equal(header.pairCount, 0, "a first line starting with I is dropped whole");
	assert.equal(
		negatives.highestValue,
		-2,
		"the scan seeds from the last pair, so the largest negative wins",
	);
	// The C++ GetHighestValue seeds from the last pair and would answer -2 here (IDSImporter.cpp:100–115).
});
