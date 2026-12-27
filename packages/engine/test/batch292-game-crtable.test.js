// Round 669 (Batch 292): Game LoadCRTable (moncrate.2da).
// Faithful pin for LoadCRTable (Game.cpp:1190–1207) and its integration with the
// already-ported GetXPFromCR (Game.cpp:1209–1226).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Game, MAX_CRLEVEL, MAX_LEVEL, Table } from "../src/index.js";

// 2 rows × 3 cols; the last row/column must extend to fill the 128×32 grid.
const moncrate = new Table("2DA V1.0\n0\nC1 C2 C3\n0 10 20 30\n1 40 50 60");
const mkPC = (level) => ({ getStat: () => 0, getXPLevel: () => level });
const gameWith = (table) => new Game({ loadTable: (name) => (name === "moncrate" ? table : null) });

test("LoadCRTable: fills MAX_LEVEL × MAX_CRLEVEL, clamping row/col (Game.cpp:1534–1551)", () => {
	const g = gameWith(moncrate);
	assert.ok(g.crtable, "the constructor reads it (Game.cpp:118; CRTABLE-2)");
	assert.equal(g.crtable.length, MAX_LEVEL);
	assert.equal(g.crtable[0].length, MAX_CRLEVEL);
	assert.equal(g.crtable[0][0], 10);
	assert.equal(g.crtable[0][1], 20);
	assert.equal(g.crtable[0][2], 30);
	assert.equal(g.crtable[0][31], 30, "column clamps to the last");
	assert.equal(g.crtable[1][0], 40);
	assert.equal(g.crtable[1][31], 60);
	assert.equal(g.crtable[127][0], 40, "row clamps to the last");
	assert.equal(g.crtable[127][31], 60);
});

test("LoadCRTable: missing table leaves crtable null (Game.cpp:1536)", () => {
	const g = gameWith(null);
	g.loadCRTable();
	assert.equal(g.crtable, null);
});

test("GetXPFromCR: party-average level indexes the CR table, halved (Game.cpp:1553–1571)", () => {
	const g = gameWith(moncrate);
	g.loadCRTable();
	g.pcs = [mkPC(4)]; // party level 4 → row index 3 (clamped to last row)
	assert.equal(g.getXPFromCR(1), 20, "crtable[3][0]=40 / 2");
	assert.equal(g.getXPFromCR(2), 25, "crtable[3][1]=50 / 2");
	assert.equal(g.getXPFromCR(3), 30, "crtable[3][2]=60 / 2");
	assert.equal(g.getXPFromCR(99), 30, "cr clamps to MAX_CRLEVEL → last col");
});

test("GetXPFromCR: no table / empty party → 0 (Game.cpp:1554–1560)", () => {
	const noTable = gameWith(null);
	noTable.pcs = [mkPC(4)];
	assert.equal(noTable.getXPFromCR(2), 0, "no crtable");
	const g = gameWith(moncrate);
	g.loadCRTable();
	g.pcs = [];
	assert.equal(g.getXPFromCR(2), 0, "everyone dead / empty party");
});
