// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/movement-and-pathfinding.md §4 "Formation points" — the law the
// page states from core/GUI/GameControl.cpp:41–76 (`FORMATIONSIZE = 10`; point j read from
// columns `j*2` / `j*2+1`; the row index clamped to the table; one all-zero row when the table
// is absent) and Game.h:255–256,400–406 (five stored slots; `WhichFormation > 4` reads as 0).
// Independent expectation: a synthetic table whose cell is `row * 100 + column` makes every
// pair literal — point j of row r is `(100r + 2j, 100r + 2j + 1)`.
import assert from "node:assert/strict";
import test from "node:test";
import { FORMATION_SIZE, getFormation } from "../../../packages/engine/src/core/GUI/GameControl.js";

/** A `formatio`-shaped table: `queryFieldSigned(row, col) === row * 100 + col`. */
const table = (rows) => ({
	getRowCount: () => rows,
	queryFieldSigned: (row, col) => row * 100 + col,
});
const pair = (point) => ({ x: point.x, y: point.y });

test("ten pairs per row, read from columns j*2 and j*2+1 (GameControl.cpp:41,52–66)", () => {
	assert.equal(FORMATION_SIZE, 10, "FORMATIONSIZE");
	const row = getFormation(table(2), 0);
	assert.equal(row.length, 10);
	for (let j = 0; j < 10; j++) {
		assert.deepEqual(pair(row[j]), { x: 2 * j, y: 2 * j + 1 }, `point ${j} of row 0`);
	}
});

test("the row index clamps to the last row, never past the table (GameControl.cpp:70–74)", () => {
	const three = table(3);
	assert.deepEqual(pair(getFormation(three, 0)[0]), { x: 0, y: 1 }, "row 0, point 0");
	assert.deepEqual(pair(getFormation(three, 99)[0]), { x: 200, y: 201 }, "row 2, point 0");
	assert.equal(getFormation(three, 99).length, 10, "the last row still holds ten pairs");
});

test("a missing formatio.2da yields one all-zero row (GameControl.cpp:52–57)", () => {
	const row = getFormation(null, 4);
	assert.equal(row.length, 10);
	for (const point of row) assert.deepEqual(pair(point), { x: 0, y: 0 });
});
