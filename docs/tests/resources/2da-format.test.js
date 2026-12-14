// SPDX-License-Identifier: GPL-2.0-or-later
// Pins docs/engine/mechanics/resources/2da-format.md: the XOR marker law with the page's printed
// 64-byte key, the shared line rules, the two split limits (N = 1 and N = 0), the six-step parse,
// and every row of the query table (default/star, case-insensitive lookup, numeric prefix search).
import assert from "node:assert/strict";
import test from "node:test";
import {
	decryptEncrypted,
	GEM_ENCRYPTION_KEY,
	isEncrypted,
} from "../../../packages/engine/src/core/Streams/Encryption.js";
import { parse2da } from "../../../packages/engine/src/plugins/2DAImporter/2DAImporter.js";

const hex = (text) =>
	Uint8Array.from(
		text
			.trim()
			.split(/\s+/)
			.map((byte) => Number.parseInt(byte, 16)),
	);

const KEY_TEXT = `
88 a8 8f ba 8a d3 b9 f5 ed b1 cf ea aa e4 b5 fb
eb 82 f9 90 ca c9 b5 e7 dc 8e b7 ac ee f7 e0 ca
8e ea ca 80 ce c5 ad b7 c4 d0 84 93 d5 f0 eb c8
b4 9d cc af a5 95 ba 99 87 d2 9d e3 91 ba 90 ca`;

const table = (...lines) => parse2da(lines.join("\n"), "TEST");
const COMPLETE = (...lines) => table("2DA V1.0", "0", ...lines);

test("the printed 64-byte key and the FF FF marker law", () => {
	assert.deepEqual([...GEM_ENCRYPTION_KEY], [...hex(KEY_TEXT)]);
	assert.equal(GEM_ENCRYPTION_KEY.length, 64);
	assert.equal(isEncrypted(Uint8Array.from([0xff])), false, "one FF is ordinary data");
	assert.equal(isEncrypted(Uint8Array.from([0xff, 0xff])), true);
	// FF FF BA EC CE 9A is the page's vector: the body at logical 0..3 is "2DA ".
	const body = decryptEncrypted(Uint8Array.from([0xff, 0xff, 0xba, 0xec, 0xce, 0x9a]));
	assert.equal(new TextDecoder().decode(body), "2DA ");
	// key[p mod 64]: logical 63 is the last key byte, logical 64 wraps to the first.
	const cipher = new Uint8Array(67);
	cipher[0] = cipher[1] = 0xff;
	cipher[2 + 63] = GEM_ENCRYPTION_KEY[63];
	cipher[2 + 64] = GEM_ENCRYPTION_KEY[0];
	const plain = decryptEncrypted(cipher);
	assert.deepEqual([plain[63], plain[64]], [0, 0]);
});

test("line endings, signature warning, default line and the raw comment test", () => {
	const lf = COMPLETE("C", "A 1");
	assert.deepEqual(
		[
			table("2DA V1.0", "0", "C", "A 1").columns,
			parse2da(["2DA V1.0", "0", "C", "A 1"].join("\r\n")).columns,
			parse2da(["2DA V1.0", "0", "C", "A 1"].join("\r")).columns,
		],
		[["C"], ["C"], ["C"]],
	);
	assert.deepEqual([lf.columns, lf.rowNames, lf.rowValues], [["C"], ["A"], [["1"]]]);
	// A bad signature warns and still consumes exactly its own line.
	const warned = table(" 2DA V2.0", "0", "C", "A 1");
	assert.deepEqual([warned.version, warned.columns, warned.rowNames], ["2DA V2.0", ["C"], ["A"]]);
	// The default is the text before the first space of the raw second line.
	assert.deepEqual(
		[
			COMPLETE("C").defaultValue,
			table("2DA V1.0", " 7").defaultValue,
			table("2DA V1.0", "\t7").defaultValue,
		],
		["0", "", ""],
	);
	// '#' and '/' in column one are comments; a leading space makes the line data.
	const comments = COMPLETE("C", "# gone", "/ gone", " #row 1", "A 2");
	assert.deepEqual(comments.rowNames, ["", "A"]);
	assert.deepEqual(comments.rowValues[0], ["#row", "1"]);
});

test("column labels, split limits and ragged rows", () => {
	// A blank header line leaves NO column names (the C++ `end == npos` branch).
	const blank = COMPLETE("", "A 1 2 3 4");
	assert.deepEqual([blank.columnCountHeader, blank.getRowByIndex(0)], [0, ["1", "2 3 4"]]);
	// N = 1 permits two cells; N = 0 lets the JS limit fall to one (the page's TBLR-3 note).
	const one = COMPLETE("Only", "A 1 2 3 4");
	assert.deepEqual([one.columnCountHeader, one.getRowByIndex(0)], [1, ["1", "2 3 4"]]);
	// Header labels keep the authored case and a trailing separator can add an empty one.
	const wide = COMPLETE(" Cost Tier Caption", "A 1 2 3");
	assert.deepEqual(wide.columns, ["Cost", "Tier", "Caption"]);
	const trailing = COMPLETE("A B ", "r 1 2");
	assert.deepEqual(trailing.columns, ["A", "B", ""]);
	// No space: a nonempty label is a row with no cells; an empty line is skipped.
	const rows = COMPLETE("C", "Blank", "", "A 1", "A 2");
	assert.deepEqual(rows.rowNames, ["Blank", "A", "A"]);
	assert.deepEqual(rows.rowValues, [[], ["1"], ["2"]]);
	// A space-only line is a row whose name is empty (the first literal space splits at 0).
	const spaced = COMPLETE("C", " ", "A 1");
	assert.deepEqual(
		[spaced.rowNames, spaced.rowValues],
		[
			["", "A"],
			[[], ["1"]],
		],
	);
	// One trailing empty cell is dropped from a data row, never from the header.
	assert.deepEqual(COMPLETE("C", "A 1 ").rowValues[0], ["1"]);
	assert.deepEqual(COMPLETE("C", "A 1  ").columnCount(0), 1);
});

test("the page's reproducible example, through the real parser", () => {
	const parsed = table(
		"2DA V1.0",
		"7 default",
		"# ignored",
		" Cost Tier Caption",
		"A 010 * Bright blue",
		"a 0x10 4 Plain",
		"Blank",
		" Z 4 5",
	);
	assert.deepEqual(parsed.columns, ["Cost", "Tier", "Caption"]);
	assert.deepEqual(parsed.rowNames, ["A", "a", "Blank", ""]);
	assert.deepEqual(parsed.rowValues, [
		["010", "*", "Bright blue"],
		["0x10", "4", "Plain"],
		[],
		["Z", "4", "5"],
	]);
	assert.equal(parsed.defaultValue, "7");
	// field(r, c): a star and a missing cell both read as the default.
	assert.deepEqual(
		[
			parsed.queryField(0, 1),
			parsed.queryField(0, 2),
			parsed.queryField(2, 0),
			parsed.queryField(3, 0),
		],
		["7", "Bright blue", "7", "Z"],
	);
	// The header width does not bound numeric access, and a null default line empties star reads.
	assert.equal(parsed.queryField(0, 99), "7");
	assert.equal(table("2DA V1.0", " 7", "C", "A *").queryField(0, 0), "");
	assert.equal(
		COMPLETE("C", "A **").queryField(0, 0),
		"**",
		"a literal double star stays two characters",
	);
});

test("the query table: lookups, first match and numeric prefix search", () => {
	const parsed = table(
		"2DA V1.0",
		"7 default",
		"Cost Tier",
		"A 010 *",
		"a 0x10 4",
		"Blank",
		" Z 4 5",
		"B 09 12xp",
		"C abc -7x",
	);
	assert.deepEqual([parsed.rowCount, parsed.columnCountHeader], [6, 2]);
	assert.equal(parsed.columnCount(), 2, "omitted row means row zero");
	// The third row has no space, so it stores no cells at all; the fourth keeps two.
	assert.deepEqual(
		[parsed.columnCount(2), parsed.columnCount(3), parsed.getRowByIndex(3)],
		[0, 2, ["Z", "4 5"]],
	);
	assert.equal(parsed.columnCount(99), 0);
	assert.deepEqual(
		[parsed.rowNameAt(0), parsed.rowNameAt(99), parsed.columnNameAt(1), parsed.columnNameAt(99)],
		["A", "", "Tier", ""],
	);
	// Case-insensitive, first match in file order (row "A" wins over "a").
	assert.deepEqual(
		[parsed.rowIndex("a"), parsed.columnIndex("COST"), parsed.rowIndex("nope")],
		[0, 0, -1],
	);
	assert.deepEqual([parsed.rowNameAt(1), parsed.columnNameAt(0)], ["a", "Cost"]);
	// Numeric search: base-zero prefix, no success test for zero, first row from `start` inclusive.
	assert.deepEqual(
		[
			parsed.findTableValue("Cost", 8, 0),
			parsed.findTableValue("Cost", 16, 0),
			parsed.findTableValue("Cost", 0, 0),
			parsed.findTableValue("Tier", -7, 0),
			parsed.findTableValue("Tier", 12, 0),
			parsed.findTableValue("Cost", 9, 0),
		],
		[0, 1, 4, 5, 4, -1],
	);
	assert.equal(
		parsed.findTableValue("Cost", 8, 1),
		-1,
		"start is inclusive, not a lower bound on value",
	);
	assert.equal(
		parsed.findTableValue("Nope", 7, 0),
		-1,
		"unknown column name returns missing immediately",
	);
	assert.equal(parsed.findTableValue(99, 7, 0), 0, "every candidate is the default");
	// String search is a full case-insensitive compare, so "010" and "8" differ.
	assert.deepEqual(
		[
			parsed.findTableValue("Cost", "010", 0),
			parsed.findTableValue("Cost", "8", 0),
			parsed.findTableValue("tier", "12XP", 0),
		],
		[0, -1, 4],
	);
	// A star cell reads as the default, which the numeric search then parses ("7").
	assert.equal(parsed.findTableValue("Tier", 7, 1), 2);
});
