// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the end-of-table and label boundary of docs/engine/mechanics/resources/2da-format.md: the
// phantom-row law both text readers share, the truncation the oracle survives on its stale line
// buffer (TBLR-4) and the label-less table the port substitutes an empty header for, including
// the wrapped split limit a blank column line produces (TBLR-3). The byte layer under both
// readers is pinned in 2da-format.streams.test.js.
import assert from "node:assert/strict";
import test from "node:test";
import { timeStructFrom2da } from "../../../packages/engine/src/core/Core.js";
import { Table } from "../../../packages/engine/src/core/Table.js";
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

test("the typed accessors are QueryFieldSigned/Unsigned: base 0 over the table default", () => {
	// PARS-2 (2026-12-14) — `TableMgr.h:60–70`: `QueryFieldUnsigned`/`QueryFieldSigned` are
	// `strtoul`/`strtol` with base 0 (`globals.h:166–204`) applied to `QueryField`, and
	// `QueryField` maps a `"*"`/out-of-range cell to the table's default (`2DAImporter.cpp:110–112`).
	// `getFieldInt` used to be a base-10 `parseInt` with a caller fallback; the live
	// `ReadGameTimeTable` caller (`Interface.cpp:896–904`) reads it as unsigned.
	const table = parse2da(
		["2DA V1.0", "0", "HEX OCT TEXT STAR NONE", "R0 0x10 010 7 3 *"].join("\n"),
		"typed.2da",
	);
	// Base 0: `0x10` is hex 16 and `010` is octal 8 (base 10 would answer 0 and 10).
	assert.equal(table.getFieldInt("R0", "HEX"), 16);
	assert.equal(table.getFieldInt("R0", "OCT"), 8);
	assert.equal(table.getFieldInt("R0", "TEXT"), 7);
	// "*" and an out-of-range cell read the table's default "0", never a caller fallback —
	// the STAR column holds `3`, the STAR-named `*` cell is the last column.
	assert.equal(table.getFieldInt("R0", "STAR"), 3);
	assert.equal(table.getFieldInt("R0", "NONE"), 0, "the '*' cell → default");
	assert.equal(table.getFieldInt("NOPE", "HEX"), 0, "an unknown row is out of range too");
	// The mirror under upstream's names, over the same cells (`core/Table.js`).
	const mirror = new Table(table);
	assert.deepEqual(
		[mirror.queryFieldSigned("R0", "HEX"), mirror.queryFieldUnsigned("R0", "OCT")],
		[16, 8],
	);
	// A non-numeric default is 0, not a throw (strtoul has no failure mode).
	const named = parse2da("2DA V1.0\nNone\nA\nr1 *", "named.2da");
	assert.equal(named.getFieldInt("r1", "A"), 0);
});

test("the live game-time reader takes the unsigned accessor, not getFieldInt", () => {
	// `Interface::ReadGameTimeTable` (`Interface.cpp:896–904`) reads all five DURATION cells with
	// `QueryFieldUnsigned<unsigned int>`. PARS-2: the port's `timeStructFrom2da`/`bg2TimeStruct`
	// went through `Table2da.getFieldInt` (signed, base 10) — the same cells through the signed
	// accessor would answer -1 for a huge value and a `*` would take the caller's 0.
	const text = [
		"2DA V1.0",
		"0",
		"DURATION",
		"ROUND_SECONDS 0x6",
		"TURN_SECONDS 0x3c",
		"ATTACK_ROUND 100",
		"FADE_RESET *",
		"FADE_DEFAULT 20",
	].join("\n");
	const time = timeStructFrom2da(text, "gametime.2da");
	assert.deepEqual(
		[time.round_sec, time.turn_sec, time.attack_round_size, time.fade_reset, time.fade_default],
		[6, 60, 100, 0, 20],
		"hex/octal cells parse base 0; the '*' cell is the default",
	);
});
