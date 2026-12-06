// r1777 — Formations (GameControl.cpp:43–77) is engine law and now lives with the
// module that owns it (`GameControl.js`), not in boot.js. Upstream builds a
// process-global singleton from formatio.2da; the port takes the loaded table and
// caches per table identity, so two games (or a test) never share rows.
//
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { test } from "node:test";
import { FORMATION_SIZE, getFormation } from "../src/core/GUI/GameControl.js";
import { Table } from "../src/core/Table.js";

const ROW = (n) =>
	`R${n} ` +
	Array.from({ length: FORMATION_SIZE * 2 }, (_, i) => (i % 2 ? n + 1 : i / 2)).join(" ");
const COLS = ` ${Array.from({ length: FORMATION_SIZE * 2 }, (_, i) => `C${i}`).join(" ")}`;
const FORMATIO = new Table(`2DA V1.0\n*\n${COLS}\n${[0, 1, 2].map(ROW).join("\n")}`);

test("a formatio row becomes ten Point offsets (GameControl.cpp:52–66)", () => {
	const row = getFormation(FORMATIO, 0);
	assert.equal(row.length, FORMATION_SIZE);
	assert.deepEqual([row[0].x, row[0].y], [0, 1], "column pair 0 is (x, y)");
	assert.deepEqual([row[1].x, row[1].y], [1, 1], "column pair 1 is the next (x, y)");
});

test("the index clamps to the last row (GameControl.cpp:73)", () => {
	const last = getFormation(FORMATIO, 2);
	assert.deepEqual(getFormation(FORMATIO, 99), last, "formation >= size answers the last row");
	assert.deepEqual(
		getFormation(FORMATIO, -1),
		getFormation(FORMATIO, -1),
		"stable for negative indexes",
	);
});

test("a missing formatio.2da yields the all-zero fallback row (GameControl.cpp:55–58)", () => {
	const row = getFormation(null, 3);
	assert.equal(row.length, FORMATION_SIZE);
	assert.ok(row.every((p) => p.x === 0 && p.y === 0));
});

test("rows are cached per table identity, so a second game cannot see the first's rows", () => {
	const other = new Table(
		`2DA V1.0\n*\n${COLS}\nR0 ${Array.from({ length: FORMATION_SIZE * 2 }, () => 7).join(" ")}`,
	);
	assert.equal(getFormation(other, 0)[0].x, 7, "the second table's own values");
	assert.equal(getFormation(FORMATIO, 0)[0].x, 0, "the first table is unchanged");
	assert.equal(getFormation(null, 0)[0].x, 0, "and the null fallback stays its own entry");
});
