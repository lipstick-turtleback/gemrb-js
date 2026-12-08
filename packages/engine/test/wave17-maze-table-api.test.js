// SPDX-License-Identifier: GPL-2.0-or-later
// wave 17 S6-01 — `pst/Maze.LoadMazeFrom2da` spoke the Python table API.
//
// The port called `MazeTable.GetValue(...)` / `GetRowCount()` / `GetRowName()` on a `core/Table.js`
// instance, whose methods are `queryField*` / `getRowCount` / `getRowName` (the C++ spellings,
// TableMgr.h). `EF_CREATEMAZE` (Interface.cpp:783–786 → `Maze.CreateMaze`) reaches it whenever
// `EnginInMaze` is set, so the authored easymaze path died with a TypeError — and the sweep found
// the file alone.
//
// The interesting half of the fix is `GetValue (-1, -1)`: GUIScript's binding casts -1 to
// `TableMgr::index_t`, `QueryField` then fails its bounds test and answers the 2DA's DEFAULT cell
// (GUIScript.cpp:639–658, 2DAImporter.cpp:102–108), and the binding hands it back as a number when
// it parses (:671–677). `easymaze` carries the maze dimension there, so the cell is the size.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Table } from "../src/core/Table.js";
import { convertPos, loadMazeFrom2da } from "../src/GUIScripts/pst/Maze.js";

/** An `easymaze`-shaped 2DA: the DEFAULT line holds the dimension, rows are areas. */
const EASYMAZE = [
	"2DA V1.0",
	"5",
	"          OVERRIDE  TRAPTYPE  WALLS  VISITED",
	"AR1301    1         0         0      1",
	"AR1302    0         3         2      0",
	"AR1303    0         -1        0      0",
].join("\n");

/** Records every seam `LoadMazeFrom2da` reaches. */
function makeSvc(table) {
	const calls = { setup: [], entries: [], data: [] };
	return {
		calls,
		svc: {
			LoadTable: (name) => {
				assert.equal(name, "easymaze");
				return table;
			},
			SetupMaze: (w, h) => calls.setup.push([w, h]),
			SetMazeEntry: (pos, type, value) => calls.entries.push([pos, type, value]),
			SetMazeData: (slot, value) => calls.data.push([slot, value]),
		},
	};
}

test("LoadMazeFrom2da reads the DEFAULT cell as the size and walks the rows", () => {
	const { svc, calls } = makeSvc(new Table(EASYMAZE, "easymaze"));
	loadMazeFrom2da(svc, "easymaze");

	assert.deepEqual(calls.setup, [[5, 5]], ":67–68 GetValue(-1,-1) → SetupMaze(size, size)");

	// :71–80 — one SetMazeEntry per cell, with the row name's trailing digits reversed into the grid
	// position (`ConvertPos`). AR1301 → 1 → (1 & 7) << 3 | 1 >>> 3 = 8.
	assert.equal(calls.entries[0][0], convertPos(0), "AR1301 is the pos-0 cell");
	assert.deepEqual(calls.entries.slice(0, 4), [
		[convertPos(0), 0, 1], // ME_OVERRIDE
		[convertPos(0), 3, 0], // ME_TRAP
		[convertPos(0), 4, 0], // ME_WALLS
		[convertPos(0), 5, 1], // ME_VISITED
	]);
	assert.equal(calls.entries.length, 12, "three rows × four cells");

	// :81–82, then the special-room block (:84–98): a trap type of 0 and of -1 (`>= 0`) count, 3 does
	// not — upstream counts `TRAPTYPE >= 0`, and the third row carries -1.
	const data = new Map(calls.data);
	assert.equal(data.get(8), 2, ":96 MH_TRAPCOUNT counts the two non-negative trap types");
	assert.equal(data.get(0), -1, ":85 the foyer/engine pair is disabled in a table-driven maze");
	assert.equal(data.get(4), 2, ":90–91 MH_POS3X = size // 2");
	assert.equal(data.get(9), 1, ":98 MH_INITED");
});

test("a missing easymaze is named, not thrown (rule 12)", () => {
	const { svc, calls } = makeSvc(null);
	loadMazeFrom2da(svc, "easymaze");
	assert.deepEqual(calls.setup, [], "no maze was set up");
});

test("the module never touches the Python table spellings again", () => {
	const source = readFileSync(new URL("../src/GUIScripts/pst/Maze.js", import.meta.url), "utf8");
	for (const pythonName of [".GetValue(", ".GetRowCount(", ".GetRowName(", ".GetColumnIndex("]) {
		assert.equal(source.includes(pythonName), false, `Maze.js still calls ${pythonName}`);
	}
});
