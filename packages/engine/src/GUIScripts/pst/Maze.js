// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/pst/Maze.py + GUIScripts/maze_defs.py — PST's modron maze generator.
//
// The maze is not a window script: it fills the engine's maze block (Game.h's 64-entry table) with a
// randomly grown spanning tree and then rewrites each maze area's exits to match it the first time the
// player steps into it. Everything it touches is a `GemRB.*` binding, so the port calls them under
// their upstream names — `guiScriptSvc` runs through `installPythonBindings` (GUIScript.js), which puts
// every name from the module table on the facade.
//
// Two laws are worth stating because they are easy to get subtly wrong:
//  - positions are packed `x * MAZE_MAX_DIM + y` everywhere *except* the area-name conversion, which is
//    the reversed `ConvertPos` (`((pos & 7) << 3) | (pos >> 3)`);
//  - `ME_WALLS` records the wall **on that side of the room**, so growing into `pos + 1` sets the *south*
//    wall while growing into `pos - 1` sets the *north* one.
//
// Upstream's three `while` loops have no explicit bound (the trap probe wraps to 0, the main-room fit
// retries until it lands, the foyer x re-rolls until it differs). Each is given the bound its own
// search space implies — 64 entries, the room count, and one full re-roll sweep — and logs when the
// bound is hit instead of spinning (rule 21).

import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";

/* ---- maze_defs.py: the header and entry indices (Game.h) ---- */
const MH_POS1X = 0;
const MH_POS1Y = 1;
const MH_POS2X = 2;
const MH_POS2Y = 3;
const MH_POS3X = 4;
const MH_POS3Y = 5;
const MH_POS4X = 6;
const MH_POS4Y = 7;
const MH_TRAPCOUNT = 8;
const MH_INITED = 9;

const ME_OVERRIDE = 0;
const ME_TRAP = 3;
const ME_WALLS = 4;
const ME_VISITED = 5;

const WALL_SOUTH = 1;
const WALL_NORTH = 2;
const WALL_EAST = 4;
const WALL_WEST = 8;

const MAZE_ENTRY_COUNT = 64; // maze_defs.py:37
const MAZE_MAX_DIM = 8; // maze_defs.py:38

/* ---- Maze.py:12–30 — the module globals and the direction tables ---- */
let rooms = []; // Maze.py:12 — the FIFO the growth loop drains
let dims = 0; // :14
let entries = null; // :15 — the 64-cell occupancy map

const OFFX = [0, 0, 1, 0, -1]; // :16
const OFFY = [0, -1, 0, 1, 0]; // :17
// :20 — index 1 = north, 2 = east, 3 = south, 4 = west (the axis-driven order, not WALL_*'s bit order).
const WALLBITS = [0, WALL_NORTH, WALL_EAST, WALL_SOUTH, WALL_WEST];
const ENTRANCES = ["", "Entry3", "Entry4", "Entry1", "Entry2"]; // :21
const DOORS = ["", "northdoor", "eastdoor", "southdoor", "westdoor"]; // :22
const ANIMS = ["", "a13xxdn", "a13xxde", "a13xxds", "a13xxdw"]; // :23
const APOSX = [0, 1012, 1005, 505, 380]; // :24
const APOSY = [0, 524, 958, 996, 562]; // :25
const CPOSX = [686, 886, 497]; // :26
const CPOSY = [498, 722, 726]; // :27

/** The module globals, for tests and the host's state projection. */
export function getMazeState() {
	return { rooms, dims, entries };
}

/** Reset the module globals — test isolation only (upstream keeps them forever). */
export function resetMazeState() {
	rooms = [];
	dims = 0;
	entries = null;
}

/**
 * Possible (Maze.py:29–36) — the packed index of a cell, or -1 when it is already taken.
 * @param {number} posx
 * @param {number} posy
 * @returns {number} the index, or -1
 */
export function possible(posx, posy) {
	const pos = posx * MAZE_MAX_DIM + posy; // :33
	if (entries[pos]) return -1; // :35–36
	return pos;
}

/**
 * GetPossible (Maze.py:38–60) — the free neighbours of a packed position, built by *prepending* so the
 * list comes out in the reverse of the check order (west, south, east, north). That order matters: the
 * caller picks one at random with `Roll(1, len, -1)`, so a different list would grow a different maze.
 * @param {number} pos packed position
 * @returns {number[]} the free neighbours
 */
export function getPossible(pos) {
	const posx = Math.trunc(pos / MAZE_MAX_DIM); // :40
	const posy = pos - posx * MAZE_MAX_DIM; // :41
	const possibleList = [];
	if (posx > 0) {
		const newpos = possible(posx - 1, posy); // :46
		if (newpos !== -1) possibleList.unshift(newpos); // :49
	}
	if (posy > 0) {
		const newpos = possible(posx, posy - 1); // :51
		if (newpos !== -1) possibleList.unshift(newpos);
	}
	if (posx < dims - 1) {
		const newpos = possible(posx + 1, posy); // :55
		if (newpos !== -1) possibleList.unshift(newpos);
	}
	if (posy < dims - 1) {
		const newpos = possible(posx, posy + 1); // :58
		if (newpos !== -1) possibleList.unshift(newpos);
	}
	return possibleList;
}

/**
 * LoadMazeFrom2da (Maze.py:64–101) — build the maze from a 2da (`easymaze`) instead of growing one: the
 * table's `(-1, -1)` cell is the size, its row *names* are areas (`AR13nn`, whose digits are the
 * position), and each row carries OVERRIDE/TRAPTYPE/WALLS/VISITED. The foyer goes at the bottom middle
 * and the engine room at the bottom right; the two special rooms are disabled.
 * @param {object} svc the GUI-script facade
 * @param {string} tablename
 */
export function loadMazeFrom2da(svc, tablename) {
	const mazeTable = svc.LoadTable?.(tablename) ?? null; // :66
	if (!mazeTable) {
		// The port names the miss; upstream returns silently (rule 12).
		Log(LogLevel.WARNING, "pst/Maze", "LoadMazeFrom2da: table {} is unavailable", tablename);
		return;
	}
	const size = mazeTable.GetValue(-1, -1); // :69
	svc.SetupMaze?.(size, size); // :70
	let traps = 0;
	for (let i = 0; i < mazeTable.GetRowCount(); i++) {
		const area = mazeTable.GetRowName(i); // :74
		const override = mazeTable.GetValue(area, "OVERRIDE"); // :75
		const trapType = mazeTable.GetValue(area, "TRAPTYPE"); // :76
		const walls = mazeTable.GetValue(area, "WALLS"); // :77
		const visited = mazeTable.GetValue(area, "VISITED"); // :78
		// :79 — the row name's digits are the 1-based reversed position.
		const pos = convertPos(Number(String(area).slice(4)) - 1);
		svc.SetMazeEntry?.(pos, ME_OVERRIDE, override); // :80
		svc.SetMazeEntry?.(pos, ME_TRAP, trapType); // :81
		svc.SetMazeEntry?.(pos, ME_WALLS, walls); // :82
		svc.SetMazeEntry?.(pos, ME_VISITED, visited); // :83
		if (trapType >= 0) traps++; // :84–85
	}
	// :88–91 — the two special rooms are not used in a table-driven maze.
	svc.SetMazeData?.(MH_POS1X, -1);
	svc.SetMazeData?.(MH_POS1Y, -1);
	svc.SetMazeData?.(MH_POS2X, -1);
	svc.SetMazeData?.(MH_POS2Y, -1);
	svc.SetMazeData?.(MH_POS3X, Math.trunc(size / 2)); // :93–94 foyer, bottom middle
	svc.SetMazeData?.(MH_POS3Y, size - 1);
	svc.SetMazeData?.(MH_POS4X, size - 1); // :96–97 engine room, bottom right
	svc.SetMazeData?.(MH_POS4Y, size - 1);
	svc.SetMazeData?.(MH_TRAPCOUNT, traps); // :99
	svc.SetMazeData?.(MH_INITED, 1); // :101
}

/**
 * AddRoom (Maze.py:103–109) — append to the growth queue and mark the cell taken.
 * @param {number} pos
 */
export function addRoom(pos) {
	rooms.push(pos); // :107
	entries[pos] = 1; // :108
}

/**
 * MainRoomFits (Maze.py:111–125) — the wizard's lair takes a 2×1 slot, so it may not sit on the cell the
 * Nordom room occupies, nor one cell north or south of it. When it fits, the room cell gets its *south*
 * wall and both the room and the cell north of it are marked taken (the pair is authored as one place).
 * @param {object} svc the GUI-script facade
 * @param {number} pos1x
 * @param {number} pos1y
 * @param {number} pos the Nordom room's packed position
 * @returns {boolean} true when the slot is usable
 */
export function mainRoomFits(svc, pos1x, pos1y, pos) {
	const room = pos1x * MAZE_MAX_DIM + pos1y; // :114
	if (room === pos) return false; // :115–116
	if (room + 1 === pos) return false; // :118–120 (south)
	if (room - 1 === pos) return false; // :122–124 (north)
	svc.SetMazeEntry?.(room, ME_WALLS, WALL_SOUTH); // :126
	entries[room] = 1; // :127
	entries[room - 1] = 1; // :128
	return true;
}

/** zeros (Maze.py:130–131) — a fresh `size`-long zero array. */
function zeros(size) {
	return Array.from({ length: size }, () => 0);
}

/**
 * PrintMaze (Maze.py:133–173) — the debug ASCII dump. Upstream `print`s it; the port sends the same
 * lines through `Log` so a headless run keeps them (rule 12).
 * @param {object} svc the GUI-script facade
 */
export function printMaze(svc) {
	const header = svc.GetMazeHeader?.() ?? null; // :134
	if (!header?.Inited) {
		Log(LogLevel.MESSAGE, "pst/Maze", "There is no maze or it is not initialized!");
		return;
	}
	const mazeX = header.MazeX; // :139
	const mazeY = header.MazeY; // :140
	const mainX = header.Pos1X; // :141
	const mainY = header.Pos1Y; // :142
	const nordomX = header.Pos2X; // :143
	const nordomY = header.Pos2Y; // :144
	const foyerX = header.Pos3X; // :145

	Log(LogLevel.MESSAGE, "pst/Maze", "Maze size is {}X{}", mazeX, mazeY); // :147
	for (let y = 0; y < mazeY; y++) {
		let line = "";
		for (let x = 0; x < mazeX; x++) {
			const entry = svc.GetMazeEntry?.(MAZE_MAX_DIM * x + y) ?? null; // :152
			line += entry?.Walls & WALL_NORTH ? "+ " : "+-"; // :153–156
		}
		Log(LogLevel.MESSAGE, "pst/Maze", `${line}+`);
		line = "";
		for (let x = 0; x < mazeX; x++) {
			const entry = svc.GetMazeEntry?.(MAZE_MAX_DIM * x + y) ?? null; // :161
			line += entry?.Walls & WALL_WEST ? " " : "|"; // :162–165
			if (x === nordomX && y === nordomY)
				line += "N"; // :166–167
			else if (x === mainX && y === mainY)
				line += "W"; // :168–169
			else if (entry?.Trapped >= 0)
				line += String.fromCharCode(entry.Trapped + 65); // :170–171
			else line += " "; // :172–173
		}
		Log(LogLevel.MESSAGE, "pst/Maze", `${line}|`);
	}
	let line = "";
	for (let x = 0; x < mazeX; x++) line += foyerX === x ? "+ " : "+-"; // :176–181
	Log(LogLevel.MESSAGE, "pst/Maze", `${line}+`);
}

/**
 * ConvertPos (Maze.py:183–184) — the reversed packing the area names use (`AR13xx` counts across, then
 * down; the maze table counts down, then across).
 * @param {number} pos
 * @returns {number}
 */
export function convertPos(pos) {
	return ((pos & 7) << 3) | (pos >>> 3);
}

/**
 * CreateMaze (Maze.py:187–295) — the generator. With `EnginInMaze` set it just loads the authored table;
 * otherwise the size and trap count come from `MazeDifficulty` (4/5, 6/12, 8/20), the out-of-bounds tail
 * of the 8×8 grid is blocked, the Nordom room and (at the top difficulty) the wizard's lair are placed,
 * the traps are scattered, and a random walk from the Nordom room carves the rest: each step pops a room,
 * re-queues it when it still has room to grow, and walls off the side it grew *away* from.
 * @param {object} svc the GUI-script facade
 */
export function createMaze(svc) {
	if (Number(svc.GetGameVar?.("EnginInMaze") ?? 0) > 0) {
		// :192
		loadMazeFrom2da(svc, "easymaze"); // :193
		return;
	}

	const mazedifficulty = Number(svc.GetGameVar?.("MazeDifficulty") ?? 0); // :197
	let traps; // :201/:204/:207
	if (mazedifficulty === 0) {
		dims = 4; // :200
		traps = 5;
	} else if (mazedifficulty === 1) {
		dims = 6; // :203
		traps = 12;
	} else {
		dims = 8; // :206
		traps = 20;
	}

	entries = zeros(MAZE_ENTRY_COUNT); // :209
	rooms = []; // :210

	svc.SetupMaze?.(dims, dims); // :212
	for (let x = dims; x < MAZE_MAX_DIM; x++) {
		for (let y = dims; y < MAZE_MAX_DIM; y++) {
			entries[x * MAZE_MAX_DIM + y] = 1; // :214–216 — the tail is not part of this size
		}
	}

	// :218–224 — the Nordom room, on a random cell, walled east; the room itself is one cell east of it.
	const nordomx = Number(svc.Roll?.(1, dims - 1, -1) ?? 0);
	const nordomy = Number(svc.Roll?.(1, dims, -1) ?? 0);
	let pos = nordomx * MAZE_MAX_DIM + nordomy;
	entries[pos] = 1;
	svc.SetMazeEntry?.(pos, ME_WALLS, WALL_EAST);
	pos = nordomx * MAZE_MAX_DIM + nordomy + MAZE_MAX_DIM;
	addRoom(pos); // :223
	if (mazedifficulty > 1) {
		svc.SetMazeData?.(MH_POS2X, nordomx); // :226
		svc.SetMazeData?.(MH_POS2Y, nordomy);
		const lair = placeMainRoom(svc, pos); // :228–235
		svc.SetMazeData?.(MH_POS1X, lair.x);
		svc.SetMazeData?.(MH_POS1Y, lair.y);
	} else {
		svc.SetMazeData?.(MH_POS1X, -1); // :237–240 — neither special room exists
		svc.SetMazeData?.(MH_POS1Y, -1);
		svc.SetMazeData?.(MH_POS2X, -1);
		svc.SetMazeData?.(MH_POS2Y, -1);
	}

	// :242–256 — the traps. The occupancy map is swapped out first: the probe walks forward from a random
	// cell until it finds a free one (wrapping at the end of the table), and the trap is written there.
	const oldentries = entries;
	entries = oldentries.slice();
	for (let i = 0; i < traps; i++) {
		const posx = Number(svc.Roll?.(1, dims, -1) ?? 0);
		const posy = Number(svc.Roll?.(1, dims, -1) ?? 0);
		let cand = posx * MAZE_MAX_DIM + posy;
		let probes = 0;
		while (entries[cand]) {
			if (++probes > MAZE_ENTRY_COUNT) {
				// Upstream would wrap for ever if every cell were taken; name it (rule 21).
				Log(LogLevel.WARNING, "pst/Maze", "CreateMaze: no free cell for trap {}", i);
				break;
			}
			cand++;
			if (cand >= MAZE_ENTRY_COUNT) cand = 0;
		}
		if (probes <= MAZE_ENTRY_COUNT) {
			svc.SetMazeEntry?.(cand, ME_TRAP, Number(svc.Roll?.(1, 3, -1) ?? 0)); // :255
		}
	}
	entries = oldentries; // :258

	// :259–283 — the growth walk.
	while (rooms.length > 0) {
		pos = rooms.shift(); // :261
		const posx = Math.trunc(pos / MAZE_MAX_DIM);
		const posy = pos - posx * MAZE_MAX_DIM;
		const possibleList = getPossible(pos); // :264
		const plen = possibleList.length;
		if (plen > 0) {
			let newpos;
			if (plen === 1) {
				newpos = possibleList[0]; // :270
			} else {
				addRoom(pos); // :272–273 the room can still grow, so it goes back in the queue
				newpos = possibleList[Number(svc.Roll?.(1, plen, -1) ?? 0)]; // :274
			}
			if (entries[newpos] === 0) {
				// :276–283 — the wall goes on the side of `pos` we are leaving through.
				if (newpos + 1 === pos) svc.SetMazeEntry?.(pos, ME_WALLS, WALL_NORTH);
				else if (pos + 1 === newpos) svc.SetMazeEntry?.(pos, ME_WALLS, WALL_SOUTH);
				else if (pos + MAZE_MAX_DIM === newpos) svc.SetMazeEntry?.(pos, ME_WALLS, WALL_EAST);
				else if (newpos + MAZE_MAX_DIM === pos) svc.SetMazeEntry?.(pos, ME_WALLS, WALL_WEST);
				else
					Log(
						LogLevel.WARNING,
						"pst/Maze",
						"CreateMaze: pos {} and newpos {} are not adjacent",
						pos,
						newpos,
					);
				addRoom(newpos); // :285
			}
		}
	}

	// :287–293 — the foyer, on the bottom row; the engine room is disabled (reachable from the foyer).
	svc.SetMazeData?.(MH_POS3X, Number(svc.Roll?.(1, dims, -1) ?? 0)); // :291
	svc.SetMazeData?.(MH_POS3Y, dims - 1); // :292
	svc.SetMazeData?.(MH_POS4X, -1); // :295
	svc.SetMazeData?.(MH_POS4Y, -1);
	svc.SetMazeData?.(MH_TRAPCOUNT, traps); // :297
	svc.SetMazeData?.(MH_INITED, 1); // :299
}

/**
 * The `while not MainRoomFits(...)` re-roll (Maze.py:229–235). Upstream retries until a random slot fits;
 * the port gives it one roll per cell of the grid (the room count is the natural bound) and, if the maze
 * is genuinely too crowded, falls back to the last slot and says so (rule 21).
 * @returns {{x: number, y: number}}
 */
function placeMainRoom(svc, nordomPos) {
	let pos1x = 0;
	let pos1y = 0;
	const limit = dims * dims;
	for (let attempt = 0; attempt < limit; attempt++) {
		pos1x = Number(svc.Roll?.(1, dims, -1) ?? 0);
		pos1y = Number(svc.Roll?.(1, dims - 2, 0) ?? 0);
		if (mainRoomFits(svc, pos1x, pos1y, nordomPos)) return { x: pos1x, y: pos1y };
	}
	Log(
		LogLevel.WARNING,
		"pst/Maze",
		"CreateMaze: no slot fits the wizard's lair after {} rolls",
		limit,
	);
	return { x: pos1x, y: pos1y };
}

/**
 * FormatAreaName (Maze.py:301–304) — `AR1301`…`AR1309`, then `AR1310`… for the two-digit positions.
 * @param {number} pos
 * @returns {string}
 */
export function formatAreaName(pos) {
	if (pos < 9) return `AR130${pos + 1}`; // :302–303
	return `AR13${pos + 1}`; // :304
}

/**
 * CustomizeMaze (Maze.py:306–432) — rewrite one maze area's exits to match the generated maze. The four
 * special areas (`fy`, `en`, `wz`, `fd`) each get their own single link; a numbered room gets its four
 * sides walked, the exits cleared where the generated maze has no wall and pointed at the neighbour's
 * area name where it has one, and its doors/animations matched to that. The first visit also spawns
 * CLOW/CMOD/CHIGH and the treasure, arms the trap, and records `ME_VISITED` — which is what makes this
 * run exactly once per room.
 * @param {object} svc the GUI-script facade
 * @param {string} areaName the area name's tail (the part after `ar13`)
 */
export function customizeMaze(svc, areaName) {
	const header = svc.GetMazeHeader?.() ?? null; // :308
	if (!header) {
		Log(LogLevel.WARNING, "pst/Maze", "CustomizeMaze: no maze to customize");
		return;
	}
	const mainX = header.Pos1X; // :310
	const mainY = header.Pos1Y;
	const nordomX = header.Pos2X; // :312
	const nordomY = header.Pos2Y;
	const foyerX = header.Pos3X; // :314
	const foyerY = header.Pos3Y;
	const engineX = header.Pos4X; // :316
	const engineY = header.Pos4Y;
	const enginInMaze = Number(svc.GetGameVar?.("EnginInMaze") ?? 0);

	// :318–331 — the foyer.
	if (areaName === "fy") {
		const tmp = foyerX + foyerY * MAZE_MAX_DIM; // :321
		svc.SetMapExit?.("exit1", formatAreaName(tmp), "Entry3"); // :322
		if (enginInMaze === 1) {
			svc.SetMapExit?.("exit3"); // :326 — no engine room
			svc.SetMapDoor?.(DOORS[3], 0);
			svc.SetMapAnimation?.(APOSX[3], APOSY[3], ANIMS[3]);
		} else {
			svc.SetMapExit?.("exit3", "AR13EN"); // :330
		}
		svc.SetMapExit?.("exit4"); // :332
		svc.SetMapAnimation?.(APOSX[4], APOSY[4], ANIMS[4]); // :333
		return;
	}

	// :335–342 — the engine room.
	if (areaName === "en") {
		if (enginInMaze === 1) {
			const tmp = engineX + (engineY - 1) * MAZE_MAX_DIM; // :337
			svc.SetMapExit?.("exit1", formatAreaName(tmp), "Entry3"); // :338
		} else {
			svc.SetMapExit?.("exit1", "AR13FY"); // :340
		}
		return;
	}

	// :344–351 — the wizard's lair.
	if (areaName === "wz") {
		const tmp = mainX + mainY * MAZE_MAX_DIM; // :347
		svc.SetMapExit?.("exit3", formatAreaName(tmp), "Entry1"); // :348
		svc.SetMapDoor?.(DOORS[3], 1); // :349
		return;
	}

	// :353–360 — Nordom's room.
	if (areaName === "fd") {
		const tmp = nordomX + nordomY * MAZE_MAX_DIM; // :356
		svc.SetMapExit?.("exit2", formatAreaName(tmp), "Entry4"); // :357
		svc.SetMapDoor?.(DOORS[2], 1); // :358
		return;
	}

	// :362–367 — a numbered room.
	const tmp = Number(areaName) - 1;
	if (!(tmp >= 0) || tmp > 63) {
		Log(LogLevel.WARNING, "pst/Maze", "CustomizeMaze: bad area name {}", areaName);
		return;
	}
	const pos = convertPos(tmp); // :369
	const entry = svc.GetMazeEntry?.(pos) ?? null; // :370
	if (!entry) {
		Log(LogLevel.WARNING, "pst/Maze", "CustomizeMaze: no maze entry at {}", pos);
		return;
	}
	if (entry.Visited) return; // :374–376 — already customized

	// :378–389 — the spawn: CLOW/CMOD/CHIGH, one to three of them, each carrying the treasure.
	const difficulty = Number(svc.GetGameVar?.("MazeDifficulty") ?? 0);
	let loot = "RNDTRE06"; // :382
	let name;
	if (difficulty === 0)
		name = "CLOW"; // :384
	else if (difficulty === 1)
		name = "CMOD"; // :386
	else {
		name = "CHIGH"; // :388
		loot = "RNDTRE07"; // :389
	}
	const ccount = Number(svc.Roll?.(1, 3, 0) ?? 1); // :391
	for (let i = 0; i < ccount; i++) {
		const gid = svc.CreateCreature?.(0, name, CPOSX[i], CPOSY[i]); // :394
		svc.CreateItem?.(gid, loot, 30); // :395
	}

	// :397–401 — the trap, keyed by its letter.
	const trapped = entry.Trapped; // :397
	if (trapped >= 0) {
		const roll = Number(svc.Roll?.(1, 4, 0) ?? 1); // :399
		svc.SetMapRegion?.(`Trap${String.fromCharCode(trapped + 65)}`, `1300trp${roll}`); // :400
	}

	svc.SetMazeEntry?.(pos, ME_VISITED, 1); // :403

	// :404–431 — the four sides.
	const walls = entry.Walls; // :404
	const y = Math.trunc(tmp / MAZE_MAX_DIM); // :405
	const x = tmp - y * MAZE_MAX_DIM; // :406
	for (let i = 1; i < 5; i++) {
		let newArea = null;
		let unsetExit = 0;
		if (WALLBITS[i] & walls) {
			const x2 = x + OFFX[i]; // :410
			const y2 = y + OFFY[i]; // :411
			if (x2 === nordomX && y2 === nordomY)
				newArea = "AR13FD"; // :413–414
			else if (x2 === mainX && y2 === mainY)
				newArea = "AR13WZ"; // :415–416
			else if (x2 === foyerX && y2 === foyerY + 1)
				newArea = "AR13FY"; // :417–418
			else if (x2 === engineX && y2 === engineY)
				newArea = "AR13EN"; // :419–420
			else if (x2 >= 0 && x2 < MAZE_MAX_DIM && y2 >= 0 && y2 < MAZE_MAX_DIM) {
				newArea = formatAreaName(x2 + y2 * MAZE_MAX_DIM); // :424–425 — reversed coordinates
			} else unsetExit = 1; // :427–428 — past the maximum dimensions
		} else unsetExit = 1; // :429–430

		if (unsetExit) {
			// :432–436 — remove the exit, close the door, show the closed animation.
			svc.SetMapExit?.(`exit${i}`);
			svc.SetMapDoor?.(DOORS[i], 0);
			svc.SetMapAnimation?.(APOSX[i], APOSY[i], ANIMS[i]);
		} else {
			// :437–441 — point the exit at the neighbour, open the door, drop the animation.
			svc.SetMapExit?.(`exit${i}`, newArea, ENTRANCES[i]);
			svc.SetMapDoor?.(DOORS[i], 1);
			svc.SetMapAnimation?.(-1, -1, "", 0, 0);
		}
	}
}

/**
 * CustomizeArea (Maze.py:434–443) — the area-load hook: only `ar13*` areas are the maze; everything else
 * is left alone (upstream's TODO notes the non-maze customization it never wrote).
 * @param {object} svc the GUI-script facade
 */
export function customizeArea(svc) {
	const area = String(svc.GetGameString?.(0) ?? ""); // :435 STR_AREANAME
	if (area.slice(0, 4).toLowerCase() === "ar13") customizeMaze(svc, area.slice(4).toLowerCase()); // :436–438
}

/** The names as the Python module spells them (the dispatcher resolves by name). */
export const Possible = (svc, posx, posy) => possible(posx, posy);
export const GetPossible = (svc, pos) => getPossible(pos);
export const LoadMazeFrom2da = loadMazeFrom2da;
export const AddRoom = addRoom;
export const MainRoomFits = mainRoomFits;
export const PrintMaze = printMaze;
export const ConvertPos = convertPos;
export const CreateMaze = createMaze;
export const FormatAreaName = formatAreaName;
export const CustomizeMaze = customizeMaze;
export const CustomizeArea = customizeArea;
