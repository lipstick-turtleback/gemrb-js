// SPDX-License-Identifier: GPL-2.0-or-later
// Byte-level fixtures for docs/engine/mechanics/resources/2da-format.md: the same hand-written
// table as LF, CRLF and lone-CR bytes, a Windows-1252 cell, the duplicate-row rule the page
// states in step 6 ("Append even a duplicate row"), the ragged row the page says must not be
// padded, and three malformed files the page says warn and continue rather than throw.
//
// The bytes are decoded the way the scheduler hands text to the importer (2da-format.md
// "Shared input stream": Windows-1252), then parsed by the real parser — the assertions are on
// the parsed shape, never on a copy of the splitter.
import assert from "node:assert/strict";
import test from "node:test";
import { parse2da } from "../../../packages/engine/src/plugins/2DAImporter/2DAImporter.js";

const cp1252 = new TextDecoder("windows-1252");
const parse = (bytes, name = "T") => parse2da(cp1252.decode(Uint8Array.from(bytes)), name);
/** ASCII text with the given line terminator, as bytes. */
const bytes = (text, eol) => [...text.split("\n").join(eol)].map((c) => c.charCodeAt(0));

const TABLE = ["2DA V1.0", "0", "A B", "x 1 2", "y 3 4"].join("\n");

test("one table written with LF, CRLF and a lone CR parses to one shape", () => {
	const shapes = ["\n", "\r\n", "\r"].map((eol) => {
		const table = parse(bytes(TABLE, eol));
		return {
			version: table.version,
			defaultValue: table.defaultValue,
			columns: table.columns,
			rows: [...table.rowNames],
			cells: table.rowValues.map((cells) => [...cells]),
			columnCounts: [table.columnCount(0), table.columnCount(1)],
		};
	});
	assert.deepEqual(shapes[1], shapes[0], "CRLF is one terminator");
	assert.deepEqual(shapes[2], shapes[0], "a lone CR is one terminator");
	assert.deepEqual(shapes[0].columns, ["A", "B"]);
	assert.deepEqual(shapes[0].cells, [
		["1", "2"],
		["3", "4"],
	]);
});

test("a Windows-1252 cell keeps its character and a trailing separator adds no cell", () => {
	// 0xE9 is 'é' in cp1252 and invalid alone in UTF-8: the text path is not UTF-8.
	const table = parse([...bytes("2DA V1.0\n0\nA\nx \xE9 \r\n", "\n")]);
	assert.deepEqual(table.rowValues[0], ["é"], "one cell, trailing space trimmed by the splitter");
	assert.equal(table.columnCount(0), 1);
});

test("a duplicate row is appended, not merged: two rows, first index wins", () => {
	// 2DAImporter.cpp:54–84 appends every row; GetRowIndex (:121–129) stops at the first match.
	const table = parse(bytes(["2DA V1.0", "0", "A", "x 1", "x 2", "y 3"].join("\n"), "\n"));
	assert.equal(table.rowCount, 3, "the duplicate is a physical row");
	assert.deepEqual([...table.rowNames], ["x", "x", "y"]);
	assert.equal(table.rowIndex("X"), 0, "first case-insensitive match");
	assert.equal(table.queryField(0, 0), "1");
	assert.equal(table.queryField(1, 0), "2", "the second row keeps its own cells");
	assert.equal(table.rowNameAt(1), "x", "the spelling is authored, not folded");
});

test("the split limit is max(1, N−1): one label keeps a remainder cell, no labels keep all", () => {
	// N = 2: exactly one split, so three cells collapse into two and the remainder keeps its
	// space — the law that separates max(1, N−1) from max(1, N).
	const two = parse(bytes(["2DA V1.0", "0", "A B", "x 1 2 3"].join("\n"), "\n"));
	assert.deepEqual(two.rowValues[0], ["1", "2 3"], "limit 1 → two cells, not three");

	// N = 1: one split, then the rest of the line is a single final cell (the page's step 5).
	const one = parse(bytes(["2DA V1.0", "0", "A", "x 1 2 3"].join("\n"), "\n"));
	assert.equal(one.columnCountHeader, 1);
	assert.equal(one.columnCount(0), 2, "limit 1 → two cells");
	assert.deepEqual(one.rowValues[0], ["1", "2 3"], "the remainder keeps its inner space");

	// N = 0 (a blank column line) is the page's named divergence: C++ computes max(1, 0−1) = 1
	// after the size_t wrap to SIZE_MAX, so the oracle stores all three cells; the port computes
	// max(1, −1) = 1 and keeps two. Malformed-input only — no indexed table has an empty column
	// line (0 of 1 951).
	const none = parse(bytes(["2DA V1.0", "9", "", "x 1 2 3"].join("\n"), "\n"));
	assert.deepEqual([none.columnCountHeader, none.columnCount(0)], [0, 2], "port: limit one");
	assert.deepEqual(none.rowValues[0], ["1", "2 3"]);
	assert.equal(none.queryField(0, 2), "9", "past the row: the default");
});

test("malformed files parse without throwing: bad signature, NUL byte, truncated column line", () => {
	// Step 1 of the page: a bad signature warns and continues, and still consumes its line.
	const badSignature = parse(bytes(["NOT A 2DA", "0", "A", "x 1"].join("\n"), "\n"));
	assert.equal(badSignature.version, "NOT A 2DA", "the line is kept as read");
	assert.deepEqual(badSignature.columns, ["A"], "the next lines are read normally");
	assert.equal(badSignature.queryField(0, 0), "1");

	// A NUL inside a cell is ordinary text for a byte reader.
	const nul = parse([...bytes("2DA V1.0\n0\nA\nx 1\u00002\n", "\n")]);
	assert.equal(nul.queryField(0, 0), "1\u00002");

	// Truncated before the column line: no labels, no rows, no exception (the page's TBLR-4).
	const truncated = parse(bytes(["2DA V1.0", "0"].join("\n"), "\n"));
	assert.deepEqual([truncated.columns, truncated.rowCount], [[], 0]);
	assert.deepEqual([truncated.version, truncated.defaultValue], ["2DA V1.0", "0"]);
});
