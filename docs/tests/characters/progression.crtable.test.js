// SPDX-License-Identifier: GPL-2.0-or-later
// mechanics/characters/progression.md, the "IWD2 challenge-rating XP" paragraph. The law
// the page states in one sentence — "clamping row/column lookups so the last row/column
// extends to fill it" — is a 128 x 32 grid built with two `min` idioms, and the column
// bound is read **per row** (`GetColumnCount(row)`), so a short row clamps earlier than a
// long one. Nobody pinned the fill; `progression.test.js` pins the lookup on a hand-built
// grid. Oracle: `Game.cpp:1190–1207` (`LoadCRTable`), `Game.h:195` (`MAX_CRLEVEL 32`)
// and `Actor.h:42` (`MAX_LEVEL 128`).
import assert from "node:assert/strict";
import test from "node:test";
import { Game, MAX_CRLEVEL } from "../../../packages/engine/src/core/Game.js";
import { MAX_LEVEL } from "../../../packages/engine/src/core/Scriptable/Actor.js";

/** A moncrate.2da stand-in: rows of differing width, cell value = row*10 + col. */
function moncrate(rows) {
	const calls = [];
	return {
		calls,
		getRowCount: () => rows.length,
		getColumnCount: (row) => rows[row].length,
		queryFieldSigned: (row, col) => {
			calls.push([row, col]);
			return rows[row][col];
		},
	};
}

const load = (table) => {
	const game = {
		services: { gameData: { loadTable: (name) => (name === "moncrate" ? table : null) } },
	};
	Game.prototype.loadCRTable.call(game);
	return game;
};

test("the grid is MAX_LEVEL x MAX_CRLEVEL and every row repeats its own last value", () => {
	// three rows of width 4, 2, 3 — the middle row clamps two columns earlier
	const table = moncrate([
		[0, 1, 2, 3],
		[10, 11],
		[20, 21, 22],
	]);
	const game = load(table);
	assert.equal(MAX_LEVEL, 128); // Actor.h:42
	assert.equal(MAX_CRLEVEL, 32); // Game.h:195
	assert.equal(game.crtable.length, MAX_LEVEL);
	for (const row of game.crtable) assert.equal(row.length, MAX_CRLEVEL);
	// row 0 and row 1 are the table's own rows, padded with their last column
	assert.deepEqual(game.crtable[0].slice(0, 5), [0, 1, 2, 3, 3]);
	assert.deepEqual(game.crtable[1].slice(0, 4), [10, 11, 11, 11]);
	// row 2 is the last table row, and rows 3..127 repeat it
	assert.deepEqual(game.crtable[2].slice(0, 4), [20, 21, 22, 22]);
	assert.deepEqual(game.crtable[3], game.crtable[2]);
	assert.deepEqual(game.crtable[127], game.crtable[2]);
	// the per-row bound is what makes row 1 differ from row 0 at column 2
	assert.notEqual(game.crtable[1][2], game.crtable[0][2]);
});

test("the reader asks for clamped (row, col) pairs, never out of bounds", () => {
	const table = moncrate([
		[7, 8],
		[9, 10],
	]);
	load(table);
	// 128 rows x 32 columns of queries, every one inside the 2 x 2 table
	assert.equal(table.calls.length, MAX_LEVEL * MAX_CRLEVEL);
	assert.deepEqual(
		table.calls.filter(([row, col]) => row > 1 || col > 1),
		[],
	);
	// i < maxrow ? i : maxrow — rows past the table read the last row
	assert.deepEqual(table.calls.slice(0, 4), [
		[0, 0],
		[0, 1],
		[0, 1],
		[0, 1],
	]);
	assert.deepEqual(table.calls.slice(32 * 63, 32 * 63 + 2), [
		[1, 0],
		[1, 1],
	]);
});

test("a missing moncrate table leaves no grid, so the lookup answers 0 (Game.cpp:1213)", () => {
	const game = load(null);
	assert.equal(game.crtable, undefined);
	assert.equal(
		Game.prototype.getXPFromCR.call({ crtable: undefined, getPartySize: () => 1 }, 3),
		0,
	);
});

test("the grid is read level-first: a transposed table would answer the same numbers only if square", () => {
	// 2 levels x 3 ratings; level 2 / rating 3 is the last cell of the second row
	const game = {
		crtable: [
			[100, 200, 300],
			[400, 500, 600],
		],
		getPartySize: () => 1,
		getTotalPartyLevel: () => 2,
	};
	assert.equal(Game.prototype.getXPFromCR.call(game, 3), 300); // 600 / 2
	assert.equal(Game.prototype.getXPFromCR.call(game, 1), 200); // 400 / 2
});

test("the halving is C++ int division: a negative cell truncates toward zero (CRTABLE-1)", () => {
	// `crtable[level-1][cr-1] / 2` on an int (Game.cpp:1225, CRRow is int[MAX_CRLEVEL],
	// Game.h:200) truncates toward zero, so -7 halves to -3 and -1 to 0 — not to -4
	// and -1 as Math.floor would. The shipped tables are non-negative, so this is a
	// synthetic cell, and the pin is the literal vector.
	const game = {
		crtable: [[-7, -1, 7, -9]],
		getPartySize: () => 1,
		getTotalPartyLevel: () => 1,
	};
	const xp = (cr) => Game.prototype.getXPFromCR.call(game, cr);
	// -7 → -3 (Math.floor would say -4), -1 → 0 (-1), 7 → 3, -9 → -4 (-5)
	assert.deepEqual([xp(1), xp(2), xp(3), xp(4)], [-3, 0, 3, -4]);
	// the -1 cell must not leave a negative zero behind: C++ int division has none,
	// and Object.is is what would notice
	assert.ok(Object.is(xp(2), 0), "-1 / 2 is +0, not -0");
	assert.equal(xp(5), -4, "a rating past the row re-reads the last column (-9)");
});
