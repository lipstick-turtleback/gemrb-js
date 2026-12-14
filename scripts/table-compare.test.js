// SPDX-License-Identifier: GPL-2.0-or-later
// The padding-blind comparison the file-index gate runs on. Prettier pads a
// table to its column widths, so the generator's raw page and the committed one
// differ only in spaces — and a raw `!==` made `port-files --check` fail on every
// run until it was dropped from the gate. These cases pin what the comparison
// must ignore (padding, rule widths) and what it must still see (a changed cell,
// a missing row, a changed prose line).
import assert from "node:assert/strict";
import test from "node:test";
import { comparable, paddedTable } from "./table-compare.mjs";

const RULE_WIDE = "| --- | -------- | ------- |";
const RULE_NARROW = "| --- | --- | --- |";

test("table padding and rule widths are formatting, not content", () => {
	const raw = ["| a | b |", RULE_NARROW, "| 1   | 2 |"].join("\n");
	const padded = ["| a      | b        |", RULE_WIDE, "| 1      | 2        |"].join("\n");
	assert.equal(comparable(raw), comparable(padded));
});

test("a changed cell is still a difference", () => {
	const raw = "| a | b |\n| --- | --- |\n| 1 | 2 |";
	const changed = "| a | b |\n| --- | --- |\n| 1 | 3 |";
	assert.notEqual(comparable(raw), comparable(changed));
});

test("a missing row and an extra row are differences", () => {
	const three = "| a |\n| --- |\n| 1 |\n| 2 |";
	const two = "| a |\n| --- |\n| 1 |";
	assert.notEqual(comparable(three), comparable(two));
});

test("prose is compared verbatim apart from its surrounding indentation", () => {
	assert.equal(comparable("# Title\n\ntext"), comparable("  # Title  \n\ntext"));
	assert.notEqual(comparable("# Title"), comparable("# Titel"));
});

test("a cell that only holds a link keeps its link", () => {
	const left = "| x |\n| --- |\n| [a.js](../../a.js) |";
	const right = "| x |\n| --- |\n| [b.js](../../a.js) |";
	assert.notEqual(comparable(left), comparable(right));
	assert.equal(comparable(left), comparable("| x   |\n| --- |\n|  [a.js](../../a.js)  |"));
});

test("port-files' own page compares equal to itself", () => {
	const page = [
		"| [core/Inventory.cpp](https://example/gemrb/core/Inventory.cpp) | [Inventory.js](../../packages/engine/src/core/Inventory.js) |",
	];
	assert.equal(comparable(page.join("\n")), comparable(page.join("\n")));
});

test("paddedTable pads every cell and widens the rule line to match", () => {
	const lines = paddedTable(
		["id", "finding"],
		[
			["A-1", "short"],
			["B-22", "a longer one"],
		],
	);
	assert.deepEqual(lines, [
		"| id   | finding      |",
		"| ---- | ------------ |",
		"| A-1  | short        |",
		"| B-22 | a longer one |",
	]);
	// The point of the padding: prettier's own output for this table is what a bare
	// generator run now produces, so `prettier --check` cannot fail on a page nobody
	// edited (the reason docs/engine/README.md carried a "follow it with prettier" note).
	assert.equal(
		comparable(lines.join("\n")),
		comparable(lines.map((l) => l.replace(/ +/g, " ")).join("\n")),
	);
});

test("paddedTable fills a short row and a missing cell rather than shifting columns", () => {
	const lines = paddedTable(["a", "b", "c"], [["1"], ["2", "3", "4"]]);
	assert.deepEqual(lines, ["| a | b | c |", "| - | - | - |", "| 1 |   |   |", "| 2 | 3 | 4 |"]);
});

test("paddedTable of a header only is a valid empty table", () => {
	assert.deepEqual(paddedTable(["only"], []), ["| only |", "| ---- |"]);
});
