// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the end-of-table and label boundary of docs/engine/mechanics/resources/2da-format.md: the
// phantom-row law both text readers share, the truncation the oracle survives on its stale line
// buffer (TBLR-4) and the label-less table the port substitutes an empty header for, including
// the wrapped split limit a blank column line produces (TBLR-3). The byte layer under both
// readers is pinned in 2da-format.streams.test.js.
import assert from "node:assert/strict";
import test from "node:test";
import { parse2da } from "../../../packages/engine/src/plugins/2DAImporter/2DAImporter.js";
import { parseIds } from "../../../packages/engine/src/plugins/IDSImporter/IDSImporter.js";

test("both text readers drop an empty final row and keep a label-only last row", () => {
	// 2DAImporter.cpp:41–47,56–75 with ReadLine's Error terminator: a trailing newline is one
	// terminator, not a second line; an empty line is skipped; a label with no space is a row
	// with no cells; the header width never pads storage.
	const table = parse2da("2DA V1.0\n0\nA B\nr1 1 2\nr2\n\n", "T");
	assert.deepEqual(
		[table.rowNames, table.rowValues],
		[
			["r1", "r2"],
			[["1", "2"], []],
		],
	);
	assert.deepEqual(table.queryField(1, 0), "0", "a row with no cells reads the default");
	const crlf = parse2da("2DA V1.0\r\n0\r\nA B\r\nr1 1 2\r\n", "T");
	assert.deepEqual(
		[crlf.rowNames, crlf.rowValues],
		[["r1"], [["1", "2"]]],
		"CRLF is one terminator",
	);
	const loneCr = parse2da("2DA V1.0\r0\rA B\rr1 1 2\r", "T");
	assert.deepEqual(
		[loneCr.rowNames, loneCr.rowValues],
		[["r1"], [["1", "2"]]],
		"CR-only splits too",
	);

	// The same three shapes through the IDS reader (its own tab/CR/probe divergences are
	// pinned in ids-symbols.test.js; this only fixes the end-of-table behaviour).
	assert.deepEqual(parseIds("1 One\n2 Two\n", "T").pairCount, 2);
	assert.deepEqual(parseIds("1 One\n2 Two", "T").pairCount, 2);
	assert.deepEqual(parseIds("1 One\n\n", "T").pairCount, 1);
	assert.deepEqual(parseIds("", "T").pairCount, 0);
});

test("a table truncated before its column line: the port has no labels, the oracle reuses the last line", () => {
	// Divergence (ledger TBLR-4), recorded on the page and never reached by the four installed
	// trees: 2DAImporter.cpp:23–24 allocates `line` before the first read and ReadLine only
	// clears it after its `Pos >= size` test (DataStream.cpp:112–116), so at EOF the buffer
	// keeps the *previous* line. A file truncated after its default line therefore takes its
	// column names from that default line. The port's readLine returns null and the caller
	// substitutes "".
	const truncated = parse2da("2DA V1.0\n0\n", "T");
	assert.deepEqual(
		[truncated.version, truncated.defaultValue, truncated.columns, truncated.rowCount],
		["2DA V1.0", "0", [], 0],
		"JS: no column labels (the C++ would report ['0'])",
	);
	const signatureOnly = parse2da("2DA V1.0\n", "T");
	assert.deepEqual(
		[signatureOnly.defaultValue, signatureOnly.columns],
		["", []],
		"JS: no default either",
	);
	const empty = parse2da("", "T");
	assert.deepEqual([empty.columns, empty.rowCount], [[], 0]);
	// A whole table with a star default: DataStream read of the last cell never overruns.
	const star = parse2da("2DA V1.0\n*\nA\nr *\n", "T");
	assert.deepEqual(
		[star.queryField(0, 0), star.columnCountHeader],
		["*", 1],
		"a null default line stays empty",
	);
});

test("a label-less table keeps its cells by index and sends every name lookup to the default", () => {
	// The page's TBLR-4 decision: no inherited labels, no refusal. Two shapes reach it.
	// (a) Truncated before the column line: the oracle inherits the previous line into colNames
	// (2DAImporter.cpp:32–52 + the stale buffer), the port reports none. There are no data rows
	// in this file, so nothing is mislabelled — only the reported column count differs.
	const truncated = parse2da("2DA V1.0\n-1\n", "T");
	assert.deepEqual(
		[truncated.columnCountHeader, truncated.rowCount],
		[0, 0],
		"no labels and no rows",
	);
	assert.deepEqual([truncated.columnIndex("-1"), truncated.columnNameAt(0)], [-1, ""]);
	assert.equal(truncated.queryField(0, 0), "-1", "an absent row reads the default");
	// The oracle's alternative would report one column named "-1" here.
	assert.notDeepEqual(truncated.columns, ["-1"], "the port never borrows the neighbour line");

	// (b) A blank *accepted* column line (TBLR-3): the header is zero names, the rows exist, and
	// the wrapped limit of one permits exactly one split, so a three-token row arrives as two
	// cells where the oracle's SIZE_MAX limit gives three. Cells stay addressable by index.
	const blank = parse2da("2DA V1.0\n-1\n\nA 1 2 3\nB 4 5 6\n", "T");
	assert.deepEqual([blank.columnCountHeader, blank.rowNames], [0, ["A", "B"]]);
	assert.deepEqual(
		blank.rowValues,
		[
			["1", "2 3"],
			["4", "5 6"],
		],
		"one split, then the tail",
	);
	assert.deepEqual([blank.queryField(0, 0), blank.queryField(1, 1)], ["1", "5 6"]);
	assert.equal(blank.queryField(0, 2), "-1", "a cell past the stored width is the default");
	assert.deepEqual([blank.columnIndex("A"), blank.columnIndex("")], [-1, -1]);
	assert.equal(blank.queryField("A", "A"), "-1");
	assert.equal(blank.findTableValue("A", "1 2", 0), -1, "an unknown column name misses at once");
});
