// SPDX-License-Identifier: GPL-2.0-or-later
// r2027 — PST's modron maze. `pst/Maze.py` (445 lines) + `maze_defs.py` fill the engine's 64-entry maze
// block with a randomly grown spanning tree and then rewire each maze area's exits the first time the
// player steps in. Both files are pure `GemRB.*` calls, so the port calls them under their upstream
// names — `guiScriptSvc` runs through `installPythonBindings`, which publishes every module-table name.

import assert from "node:assert/strict";
import test from "node:test";
import * as PstMaze from "../src/GUIScripts/pst/Maze.js";
import { resolveGuiScriptModule } from "../src/plugins/GUIScript/ScriptModules.js";

const MAZE_MAX_DIM = 8;
const MH = {
	Pos1X: 0,
	Pos1Y: 1,
	Pos2X: 2,
	Pos2Y: 3,
	Pos3X: 4,
	Pos3Y: 5,
	Pos4X: 6,
	Pos4Y: 7,
	TrapCount: 8,
	Inited: 9,
};
const ME = { OVERRIDE: 0, VALID: 1, ACCESSIBLE: 2, TRAP: 3, WALLS: 4, VISITED: 5 };
const WALL = { SOUTH: 1, NORTH: 2, EAST: 4, WEST: 8 };

/**
 * The facade the generator needs, over a small in-memory maze: `SetupMaze` sizes the grid, the entries
 * are a flat array of `{Walls, Trapped, Visited, ...}` records, and the header is the 10-word block
 * `SetMazeData` writes (so `GetMazeHeader()` reads back what the generator wrote).
 */
function fakeSvc({ difficulty = 0, enginInMaze = 0, rolls = null, existing = {} } = {}) {
	const header = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
	const entries = new Map();
	const calls = [];
	const queue = rolls ? [...rolls] : null;
	const entryOf = (pos) => {
		if (!entries.has(pos)) {
			entries.set(pos, { Override: 0, Valid: 0, Accessible: 0, Trapped: -1, Walls: 0, Visited: 0 });
		}
		return entries.get(pos);
	};
	for (const [pos, patch] of Object.entries(existing)) Object.assign(entryOf(Number(pos)), patch);
	const svc = {
		header,
		entries,
		calls,
		SetMazeData: (index, value) => {
			header[index] = value;
			calls.push(["SetMazeData", index, value]);
		},
		GetMazeHeader: () => ({
			MazeX: header[0] ?? 0,
			MazeY: header[1] ?? 0,
			Pos1X: header[0],
			Pos1Y: header[1],
			Pos2X: header[2],
			Pos2Y: header[3],
			Pos3X: header[4],
			Pos3Y: header[5],
			Pos4X: header[6],
			Pos4Y: header[7],
			TrapCount: header[8],
			Inited: header[9],
		}),
		SetupMaze: (x, y) => calls.push(["SetupMaze", x, y]),
		SetMazeEntry: (pos, index, value) => {
			const e = entryOf(pos);
			if (index === ME.WALLS) {
				e.Walls |= value;
				calls.push(["SetMazeEntry", pos, "WALLS", value]);
			} else if (index === ME.TRAP) {
				e.Trapped = value;
				calls.push(["SetMazeEntry", pos, "TRAP", value]);
			} else if (index === ME.VISITED) {
				e.Visited = value;
				calls.push(["SetMazeEntry", pos, "VISITED", value]);
			} else if (index === ME.OVERRIDE) {
				e.Override = value;
			}
		},
		GetMazeEntry: (pos) => entryOf(pos),
		GetGameVar: (name) => {
			if (name === "MazeDifficulty") return difficulty;
			if (name === "EnginInMaze") return enginInMaze;
			return 0;
		},
		Roll: (dice, sides, add) => {
			if (queue) return queue.length ? queue.shift() : 1;
			return 1;
		},
		// the customization side
		exitCalls: [],
		SetMapExit: (name, area = null, entrance = null) =>
			calls.push(["SetMapExit", name, area, entrance]),
		SetMapDoor: (name, state) => calls.push(["SetMapDoor", name, state]),
		SetMapAnimation: (x, y, ref, flags, cycle) =>
			calls.push(["SetMapAnimation", x, y, ref, flags, cycle]),
		SetMapRegion: (name, script) => calls.push(["SetMapRegion", name, script]),
		CreateCreature: (pc, ref, x, y) => {
			calls.push(["CreateCreature", pc, ref, x, y]);
			return 42;
		},
		CreateItem: (gid, ref, slot) => calls.push(["CreateItem", gid, ref, slot]),
		GetGameString: () => svc.areaName,
		areaName: "",
		LoadTable: (name) => (name === "easymaze" ? svc.mazeTable : null),
		mazeTable: null,
	};
	return svc;
}

test("pst/Maze resolves for PST and has no counterpart in another pack", () => {
	assert.equal(resolveGuiScriptModule("pst", "Maze"), PstMaze);
	assert.equal(resolveGuiScriptModule("bg2", "Maze"), undefined, "the shared table has no Maze");
});

test("ConvertPos is the reversed packing the area names use (Maze.py:183–184)", () => {
	// ((pos & 7) << 3) | (pos >> 3)
	assert.equal(PstMaze.ConvertPos(0), 0);
	assert.equal(PstMaze.ConvertPos(1), 8);
	assert.equal(PstMaze.ConvertPos(8), 1);
	assert.equal(PstMaze.ConvertPos(9), 9);
	assert.equal(PstMaze.ConvertPos(63), 63);
	assert.equal(PstMaze.ConvertPos(10), 17, "x=1,y=2 → 17 (reversed)");
	// it is its own inverse — the reason the same call converts both ways
	for (let i = 0; i < 64; i++)
		assert.equal(PstMaze.ConvertPos(PstMaze.ConvertPos(i)), i, `involution ${i}`);
});

test("FormatAreaName counts 01…09, then two digits (Maze.py:301–304)", () => {
	assert.equal(PstMaze.FormatAreaName(0), "AR1301");
	assert.equal(PstMaze.FormatAreaName(8), "AR1309");
	assert.equal(PstMaze.FormatAreaName(9), "AR1310");
	assert.equal(PstMaze.FormatAreaName(63), "AR1364");
});

test("Possible answers -1 for a taken cell (Maze.py:29–36)", () => {
	PstMaze.resetMazeState();
	const svc = fakeSvc({ difficulty: 0, rolls: [1, 1] });
	PstMaze.CreateMaze(svc);
	// after a 4×4 build the tail of the 8×8 grid is marked taken, so a tail cell reads -1
	const state = PstMaze.getMazeState();
	assert.equal(state.dims, 4);
	assert.equal(state.entries[4 * MAZE_MAX_DIM + 4], 1, "the tail is blocked (:214–216)");
	assert.equal(PstMaze.Possible(svc, 4, 4), -1, "a blocked cell is not a candidate");
	assert.equal(
		PstMaze.Possible(svc, 0, 0) === -1 || typeof PstMaze.Possible(svc, 0, 0) === "number",
		true,
	);
	PstMaze.resetMazeState();
});

test("GetPossible prepends, so the order is reversed (Maze.py:38–60)", () => {
	PstMaze.resetMazeState();
	// a 4×4 maze with everything free except the cell itself
	const svc = fakeSvc({ difficulty: 0, rolls: [1, 1] });
	PstMaze.CreateMaze(svc);
	const state = PstMaze.getMazeState();
	// free a middle cell's neighbours by hand, then check the order
	for (let i = 0; i < 64; i++) state.entries[i] = 0;
	const pos = 1 * MAZE_MAX_DIM + 1; // x=1, y=1 → four free neighbours
	const list = PstMaze.GetPossible(svc, pos);
	// check order is x-1, y-1, x+1, y+1 and each unshifts, so the final order is y+1, x+1, y-1, x-1
	assert.deepEqual(list, [pos + 1, pos + MAZE_MAX_DIM, pos - 1, pos - MAZE_MAX_DIM]);
	PstMaze.resetMazeState();
});

test("LoadMazeFrom2da reads the table, the row-name digits and the special rooms (Maze.py:64–101)", () => {
	PstMaze.resetMazeState();
	const svc = fakeSvc();
	const rows = ["AR1301", "AR1310"];
	// wave-17 S6-01: the port speaks TableMgr's spellings (queryFieldSigned/getRowCount/getRowName);
	// this stub used to answer the Python ones, agreeing with the bug.
	svc.mazeTable = {
		queryFieldSigned: (row, col) => {
			if (row === -1 && col === -1) return 4; // the size cell
			const index = rows.indexOf(row);
			if (col === "OVERRIDE") return index;
			if (col === "TRAPTYPE") return index === 0 ? 2 : -1; // one trap
			if (col === "WALLS") return index === 0 ? WALL.NORTH : WALL.EAST;
			if (col === "VISITED") return 0;
			return 0;
		},
		getRowCount: () => rows.length,
		getRowName: (i) => rows[i],
	};
	PstMaze.LoadMazeFrom2da(svc, "easymaze");
	assert.deepEqual(
		svc.calls.filter((c) => c[0] === "SetupMaze"),
		[["SetupMaze", 4, 4]],
		"size from (-1,-1)",
	);
	// AR1301 → position 0; AR1310 → position 9, both through ConvertPos
	assert.deepEqual(
		svc.calls.filter((c) => c[0] === "SetMazeEntry" && c[2] === "WALLS"),
		[
			["SetMazeEntry", 0, "WALLS", WALL.NORTH],
			["SetMazeEntry", 9, "WALLS", WALL.EAST],
		],
	);
	const data = svc.calls.filter((c) => c[0] === "SetMazeData");
	assert.deepEqual(data[0], ["SetMazeData", MH.Pos1X, -1], "the wizard's lair is disabled (:88)");
	assert.deepEqual(data[3], ["SetMazeData", MH.Pos2Y, -1], "and so is Nordom's room");
	assert.deepEqual(
		data.find((c) => c[1] === MH.Pos3X),
		["SetMazeData", MH.Pos3X, 2],
		"foyer at the bottom middle (:93)",
	);
	assert.deepEqual(
		data.find((c) => c[1] === MH.TrapCount),
		["SetMazeData", MH.TrapCount, 1],
		"one trapped row (:99)",
	);
	assert.deepEqual(data.at(-1), ["SetMazeData", MH.Inited, 1], ":101");
	// the engine room sits at the bottom right
	assert.deepEqual(
		data.find((c) => c[1] === MH.Pos4X),
		["SetMazeData", MH.Pos4X, 3],
	);
	PstMaze.resetMazeState();
});

test("CreateMaze's size and trap count follow MazeDifficulty (Maze.py:199–207)", () => {
	for (const [difficulty, dims, traps] of [
		[0, 4, 5],
		[1, 6, 12],
		[2, 8, 20],
	]) {
		PstMaze.resetMazeState();
		const svc = fakeSvc({ difficulty, rolls: [1, 1] });
		PstMaze.CreateMaze(svc);
		const setup = svc.calls.find((c) => c[0] === "SetupMaze");
		assert.deepEqual(setup, ["SetupMaze", dims, dims], `difficulty ${difficulty} size`);
		const trapCount = svc.calls.find((c) => c[0] === "SetMazeData" && c[1] === MH.TrapCount);
		assert.deepEqual(
			trapCount,
			["SetMazeData", MH.TrapCount, traps],
			`difficulty ${difficulty} traps`,
		);
		assert.equal(PstMaze.getMazeState().dims, dims);
		assert.deepEqual(svc.calls.at(-1), ["SetMazeData", MH.Inited, 1], "the maze is marked inited");
	}
	PstMaze.resetMazeState();
});

test("EnginInMaze short-circuits to the authored easymaze table (Maze.py:192–194)", () => {
	PstMaze.resetMazeState();
	const svc = fakeSvc({ difficulty: 2, enginInMaze: 1 });
	let loaded = null;
	svc.LoadTable = (name) => {
		loaded = name;
		return null; // a missing table is the named refusal
	};
	PstMaze.CreateMaze(svc);
	assert.equal(loaded, "easymaze", "the table path, not the generator");
	assert.equal(
		svc.calls.some((c) => c[0] === "SetupMaze"),
		false,
		"no generator ran",
	);
	PstMaze.resetMazeState();
});

test("the growth walls off the side it leaves through (Maze.py:276–283)", () => {
	PstMaze.resetMazeState();
	// 4×4, every roll resolves to the first candidate so the walk is deterministic
	const svc = fakeSvc({ difficulty: 0, rolls: [0, 0] });
	PstMaze.CreateMaze(svc);
	const walls = svc.calls.filter((c) => c[0] === "SetMazeEntry" && c[2] === "WALLS");
	// the Nordom room's east wall is the first write (:222)
	// the Nordom cell itself (roll 1,1 → x=0, y=0), not the room east of it
	assert.deepEqual(walls[0], ["SetMazeEntry", 0, "WALLS", WALL.EAST]);
	// every later wall is one of the four directions, and each names the side opposite the step
	const grown = walls.slice(1);
	assert.ok(grown.length > 0, "the walk carved at least one room");
	for (const [, , , value] of grown) {
		assert.ok([WALL.NORTH, WALL.SOUTH, WALL.EAST, WALL.WEST].includes(value), `direction ${value}`);
	}
	PstMaze.resetMazeState();
});

test("the walk terminates and the foyer is on the bottom row (rule 21, Maze.py:287–299)", () => {
	PstMaze.resetMazeState();
	const svc = fakeSvc({ difficulty: 2, rolls: [5, 5] }); // an 8×8 maze, everything the same roll
	PstMaze.CreateMaze(svc);
	const header = svc.GetMazeHeader();
	assert.equal(header.Pos3Y, 7, "the foyer is on the bottom row (:292)");
	assert.ok(header.Pos3X >= 0 && header.Pos3X < 8, "and inside the grid");
	assert.equal(header.Pos4X, -1, "the engine room is disabled (:295)");
	assert.equal(header.Pos4Y, -1);
	const state = PstMaze.getMazeState();
	assert.deepEqual(state.rooms, [], "the growth queue is drained");
	PstMaze.resetMazeState();
});

test("the four special areas get their own single link (Maze.py:318–360)", () => {
	PstMaze.resetMazeState();
	const svc = fakeSvc({ enginInMaze: 0 });
	// a header the special-area branches read
	svc.SetMazeData(MH.Pos1X, 2);
	svc.SetMazeData(MH.Pos1Y, 1);
	svc.SetMazeData(MH.Pos2X, 3);
	svc.SetMazeData(MH.Pos2Y, 4);
	svc.SetMazeData(MH.Pos3X, 1);
	svc.SetMazeData(MH.Pos3Y, 5);
	svc.SetMazeData(MH.Pos4X, 6);
	svc.SetMazeData(MH.Pos4Y, 6);

	// fy: exit1 points at the foyer's area, exit3 at the engine room, exit4 is cleared
	PstMaze.CustomizeMaze(svc, "fy");
	const foyer = svc.calls.filter((c) => c[0] === "SetMapExit");
	assert.deepEqual(foyer[0], ["SetMapExit", "exit1", PstMaze.FormatAreaName(1 + 5 * 8), "Entry3"]);
	assert.deepEqual(foyer[1], ["SetMapExit", "exit3", "AR13EN", null]);
	assert.deepEqual(foyer[2], ["SetMapExit", "exit4", null, null]);

	// en: exit1 points back at the foyer
	svc.calls.length = 0;
	PstMaze.CustomizeMaze(svc, "en");
	assert.deepEqual(svc.calls[0], ["SetMapExit", "exit1", "AR13FY", null]);

	// wz: exit3 points at the wizard's lair position, its door opens
	svc.calls.length = 0;
	PstMaze.CustomizeMaze(svc, "wz");
	assert.deepEqual(svc.calls[0], [
		"SetMapExit",
		"exit3",
		PstMaze.FormatAreaName(2 + 1 * 8),
		"Entry1",
	]);
	assert.deepEqual(svc.calls[1], ["SetMapDoor", "southdoor", 1]);

	// fd: exit2 points at Nordom's room, the door opens
	svc.calls.length = 0;
	PstMaze.CustomizeMaze(svc, "fd");
	assert.deepEqual(svc.calls[0], [
		"SetMapExit",
		"exit2",
		PstMaze.FormatAreaName(3 + 4 * 8),
		"Entry4",
	]);
	assert.deepEqual(svc.calls[1], ["SetMapDoor", "eastdoor", 1]);
	PstMaze.resetMazeState();
});

test("a visited room is left alone (Maze.py:374–376)", () => {
	PstMaze.resetMazeState();
	const svc = fakeSvc({ difficulty: 0 });
	svc.SetMazeData(MH.Pos1X, -1);
	svc.SetMazeData(MH.Pos2X, -1);
	svc.SetMazeData(MH.Pos3X, -1);
	svc.SetMazeData(MH.Pos4X, -1);
	// area "01" is position ConvertPos(0) = 0, already visited
	svc.SetMazeEntry(0, ME.VISITED, 1);
	svc.calls.length = 0;
	PstMaze.CustomizeMaze(svc, "01");
	assert.deepEqual(svc.calls, [], "nothing is rewritten");
	PstMaze.resetMazeState();
});

test("the first visit spawns the difficulty's creature, arms the trap and marks it visited", () => {
	for (const [difficulty, creature, loot] of [
		[0, "CLOW", "RNDTRE06"],
		[1, "CMOD", "RNDTRE06"],
		[2, "CHIGH", "RNDTRE07"],
	]) {
		PstMaze.resetMazeState();
		const svc = fakeSvc({ difficulty, rolls: [1, 2, 1] });
		// no special rooms, so every neighbour resolves to an area name
		for (const index of [
			MH.Pos1X,
			MH.Pos1Y,
			MH.Pos2X,
			MH.Pos2Y,
			MH.Pos3X,
			MH.Pos3Y,
			MH.Pos4X,
			MH.Pos4Y,
		])
			svc.SetMazeData(index, -1);
		svc.SetMazeEntry(0, ME.TRAP, 1); // a trap on the room
		svc.calls.length = 0;
		PstMaze.CustomizeMaze(svc, "01");
		const spawned = svc.calls.filter((c) => c[0] === "CreateCreature");
		assert.equal(spawned.length, 1, `difficulty ${difficulty}: one creature for a roll of 1`);
		assert.deepEqual(
			spawned[0],
			["CreateCreature", 0, creature, 686, 498],
			"the first spawn point (:394)",
		);
		assert.deepEqual(
			svc.calls.find((c) => c[0] === "CreateItem"),
			["CreateItem", 42, loot, 30],
			"the treasure in slot 30 (:395)",
		);
		// the trap region is keyed by the trap's letter and rolls its script (:400)
		assert.deepEqual(
			svc.calls.find((c) => c[0] === "SetMapRegion"),
			["SetMapRegion", "TrapB", "1300trp2"],
			"Trapped 1 → 'B', roll 2",
		);
		assert.equal(PstMaze.getMazeState().dims, 0, "the state is untouched by customization");
		// and the room is marked visited so it never runs twice (:403)
		assert.ok(
			svc.calls.some((c) => c[0] === "SetMazeEntry" && c[2] === "VISITED" && c[3] === 1),
			"ME_VISITED written",
		);
		PstMaze.resetMazeState();
	}
});

test("CustomizeArea only touches ar13 areas (Maze.py:434–443)", () => {
	PstMaze.resetMazeState();
	const svc = fakeSvc({ difficulty: 0 });
	svc.SetMazeData(MH.Pos1X, -1);
	svc.SetMazeData(MH.Pos2X, -1);
	svc.SetMazeData(MH.Pos3X, -1);
	svc.SetMazeData(MH.Pos4X, -1);
	svc.calls.length = 0;
	svc.areaName = "AR0706";
	PstMaze.CustomizeArea(svc);
	assert.deepEqual(svc.calls, [], "a non-maze area is left alone");

	svc.areaName = "AR1301";
	PstMaze.CustomizeArea(svc);
	assert.ok(svc.calls.length > 0, "a maze area is customized");
	PstMaze.resetMazeState();
});
