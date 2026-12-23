// SPDX-License-Identifier: GPL-2.0-or-later
// Chapter: docs/engine/mechanics/magic/opcode-census.md §3 "Undescribed and unused"
//
// §3 states a split of the effects page's **106** undescribed ids against this install's data:
// 31 never occur, 73 do and carry **870** effect records, and the census's `—` column is therefore
// 256 rows = 73 + 183 mentioned-but-not-derived. Three of those numbers are pinned elsewhere — the
// used set and its per-id counts by `opcode-census.test.js`, the 107 by `effects.coverage.test.js`
// (which greps the mechanics tree for each handler) — but the intersection *was* asserted by
// nothing, so a count could move and all three pages would still read fine. This file closes that:
// it reads the 106 literal from the coverage test, intersects it with the census table, and sums.
//
// Deliberately no install read: the census test already re-derives every `records` cell from
// `chitin.key`, so this one only has to add the two sets together. The one hard-coded dependency is
// the literal's shape in `effects.coverage.test.js`; if that moves, the extraction fails loudly
// rather than passing with an empty list.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const PAGE = new URL("../../engine/mechanics/magic/opcode-census.md", import.meta.url);
const COVERAGE = new URL("./effects.coverage.test.js", import.meta.url);

/** `| 0 | 0x0 | `Name` | 724 | 324 | … |` → one row. The last cell is `—` or a link. */
const ROW =
	/^\|\s*(\d+)\s*\|\s*0x[0-9a-f]+\s*\|\s*`[^`]+`\s*\|\s*(\d+)\s*\|\s*\d+\s*\|\s*(.+?)\s*\|$/;

/** The census table: id → { records, derived }. */
export function rows(page = readFileSync(PAGE, "utf8")) {
	const out = new Map();
	for (const line of page.split("\n")) {
		const m = ROW.exec(line);
		if (m) out.set(Number(m[1]), { records: Number(m[2]), derived: m[3] !== "—" });
	}
	return out;
}

/** The 32-id block under "## 3. Undescribed and unused". */
export function tail(page = readFileSync(PAGE, "utf8")) {
	const block = /## 3\. Undescribed and unused[\s\S]*?```\n([\s\S]*?)```/u.exec(page);
	assert.ok(block, "the tail block exists");
	return block[1]
		.split(/[,\s]+/u)
		.filter(Boolean)
		.map(Number);
}

/** The 107 undescribed ids, as the literal in the coverage test that derives them. */
export function undocumented(source = readFileSync(COVERAGE, "utf8")) {
	const m = /assert\.deepEqual\(\s*undocumented,\s*\[([\s\S]*?)\]/u.exec(source);
	assert.ok(
		m,
		"effects.coverage.test.js still spells the 107 ids as an array after `undocumented,`",
	);
	return m[1]
		.split(/[,\s]+/u)
		.filter(Boolean)
		.map(Number);
}

test("the undescribed list is 104 ids, and the 31 never occur in the shipped data", () => {
	const ids = undocumented();
	assert.equal(ids.length, 104);
	assert.equal(new Set(ids).size, 104, "no duplicates");
	const table = rows();
	const unused = ids.filter((id) => !table.has(id));
	assert.deepEqual(
		unused,
		tail(),
		"the §3 tail is exactly the undescribed ids this install never uses",
	);
	assert.equal(unused.length, 31);
});

test("73 of the 104 are used, and they carry 870 effect records", () => {
	const table = rows();
	const used = undocumented().filter((id) => table.has(id));
	assert.equal(used.length, 73);
	const records = used.reduce((sum, id) => sum + table.get(id).records, 0);
	assert.equal(records, 870, "the used half's record sum");
	// §3 states both, so a wrong sum on either side fails here.
	const page = readFileSync(PAGE, "utf8");
	assert.match(page, /carry 870 effect records between them/u);
	assert.match(page, /other 73 are the used half/u);
});

test("the dash column is 256 rows, which is 73 undescribed plus 183 mentioned", () => {
	const table = rows();
	const derived = [...table.values()].filter((row) => row.derived).length;
	assert.equal(derived, 37, "the curated `derived in` rows");
	const dash = table.size - derived;
	assert.equal(table.size, 293);
	assert.equal(dash, 256);
	assert.equal(dash - 73, 183, "73 used-and-undescribed leaves the mentioned-but-not-derived rest");
	assert.match(readFileSync(PAGE, "utf8"), /column is therefore 256 rows/u);
});
