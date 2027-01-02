// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the engine's PathFinder against GemRB's own test suite: the drawn-map
// cases of tests/core/Test_PathFinder.cpp, replayed on the JS port. The oracle is
// upstream's expected answer, not a re-derivation, so these pin the *laws* the
// upstream authors chose those maps to prove (segment walks vs Bresenham, door
// sight rules, actor size, minDistance). Rounds: 1503.
//
// Glyph→flag mapping is upstream's SearchMapBuilder.h:104–110: '#' SIDEWALL,
// '.' PASSABLE, 'D' PASSABLE|DOOR_IMPASSABLE, 'O' +DOOR_OPAQUE.
import assert from "node:assert/strict";
import test from "node:test";
import {
	clearSearchMapFor,
	findPath,
	getBlockedInLine,
	getBlockedInLineTile,
	isVisibleLOS,
	isWalkableTo,
} from "../src/core/PathFinder.js";
import { PATH_MAP_FLAGS as F } from "../src/core/Searchmap.js";
import { Point, SEARCHMAP_TILE_DIAGONAL, SearchmapPoint, Size } from "../src/index.js";

const { IMPASSABLE, PASSABLE, SIDEWALL, DOOR_IMPASSABLE, DOOR_OPAQUE } = F;
const TILE_W = 16;
const TILE_H = 12;

/** SearchMapBuilder.h:104–110 glyph flags; a rejected glyph is a plain wall. */
function glyphFlags(c) {
	switch (c) {
		case ".":
		case "S":
		case "E":
			return PASSABLE;
		case "D":
			return PASSABLE | DOOR_IMPASSABLE;
		case "O":
			return PASSABLE | DOOR_IMPASSABLE | DOOR_OPAQUE;
		default:
			// SearchMapBuilder.h ParseSearchMapChar: "actors stand on plain floor", and a digit is an actor of that size
			return /[1-9]/.test(c) ? PASSABLE : IMPASSABLE;
	}
}

/** A TileProps-shaped read-only stub over an ASCII drawing. */
function drawn(rows) {
	const w = Math.max(...rows.map((r) => r.length));
	const grid = rows.map((r) =>
		r
			.padEnd(w, "#")
			.split("")
			.map((c) => (c === "#" ? SIDEWALL : glyphFlags(c))),
	);
	return {
		rows,
		width: w,
		height: rows.length,
		size: new Size(w, grid.length),
		querySearchMap(p) {
			if (p.x < 0 || p.y < 0 || p.x >= w || p.y >= grid.length) return SIDEWALL;
			return grid[p.y][p.x];
		},
	};
}

/** The navmap pixel at the centre of a drawing's glyph (SearchMapBuilder.h Start/End). */
function pixelOf(rows, glyph) {
	for (let y = 0; y < rows.length; y++) {
		const x = rows[y].indexOf(glyph);
		if (x >= 0) return new Point(x * TILE_W + TILE_W / 2, y * TILE_H + TILE_H / 2);
	}
	throw new Error(`drawn map has no ${glyph}`);
}

function tileOf(rows, glyph) {
	return new SearchmapPoint(pixelOf(rows, glyph));
}

/** The engine's slowest query: no actor marks anywhere (a bumpable, empty cache). */
function noActors(props) {
	return new Uint8Array(props.width * props.height);
}

function route(rows, fromGlyph, toGlyph, circleSize, minDistance = 0) {
	const props = drawn(rows);
	return findPath(
		noActors(props),
		props,
		pixelOf(rows, fromGlyph),
		pixelOf(rows, toGlyph),
		{ circleSize, selfBumpable: true },
		minDistance,
	);
}

/** Tiles a waypoint chain sweeps, so a route can be judged against the drawing. */
function sweptTiles(rows, fromGlyph, path) {
	const start = tileOf(rows, fromGlyph);
	const tiles = [start];
	let previous = start;
	for (const waypoint of path) {
		const to = new SearchmapPoint(waypoint.point);
		const steps = Math.max(Math.abs(to.x - previous.x), Math.abs(to.y - previous.y)) * 4 + 1;
		for (let i = 0; i <= steps; i++) {
			const x = Math.round(previous.x + (to.x - previous.x) * (i / steps));
			const y = Math.round(previous.y + (to.y - previous.y) * (i / steps));
			if (!tiles.some((t) => t.x === x && t.y === y)) tiles.push({ x, y });
		}
		previous = to;
	}
	return tiles;
}

test("Test_PathFinder.cpp:1435 — both line queries follow the real segment through the wall gap", () => {
	// The old NormalizeDeltas() walk was lifted four rows above the segment and hit
	// the wall instead of its one gap.
	const rows = [
		"#####################",
		"#.........#.........#",
		"#.........#.........#",
		"#..S......#.........#",
		"#.........#.........#",
		"#...................#",
		"#.........#.........#",
		"#.........#......E..#",
		"#.........#.........#",
		"#.........#.........#",
		"#####################",
	];
	const map = drawn(rows);
	const s = pixelOf(rows, "S");
	const e = pixelOf(rows, "E");
	assert.equal(isVisibleLOS(map, s, e), true);
	assert.equal(isVisibleLOS(map, new SearchmapPoint(s), new SearchmapPoint(e)), true);
	assert.equal(Boolean(getBlockedInLine(map, s, e, false, 0) & SIDEWALL), false);
	assert.equal(isWalkableTo(map, s, e, true, 0), true);
});

test("Test_PathFinder.cpp:1457 — navmap pixel LOS walks the same tiles as tile LOS", () => {
	const blocked = drawn(["##########", "#S...#...#", "#....#...#", "#....#..E#", "##########"]);
	assert.equal(
		isVisibleLOS(blocked, pixelOf(blocked.rows, "S"), pixelOf(blocked.rows, "E")),
		false,
	);

	const clear = drawn(["##########", "#S.......#", "#........#", "#.......E#", "##########"]);
	assert.equal(isVisibleLOS(clear, pixelOf(clear.rows, "S"), pixelOf(clear.rows, "E")), true);
});

test("Test_PathFinder.cpp:1486/1511 — a shallow line sees past a stair-step wall but reports the wall under it", () => {
	// Same segment, wall moved from the 45° staircase it never crosses onto the line.
	const beside = [
		"####################",
		"#.................E#",
		"#........#.........#",
		"#..................#",
		"#..................#",
		"#..................#",
		"#..................#",
		"#..................#",
		"#S.................#",
		"####################",
	];
	const outside = drawn(beside);
	const s = pixelOf(beside, "S");
	const e = pixelOf(beside, "E");
	assert.equal(isVisibleLOS(outside, new SearchmapPoint(s), new SearchmapPoint(e)), true);
	assert.equal(
		Boolean(
			getBlockedInLineTile(outside, new SearchmapPoint(s), new SearchmapPoint(e), false, 0) &
				SIDEWALL,
		),
		false,
	);
	assert.equal(isVisibleLOS(outside, s, e), true);
	assert.equal(isWalkableTo(outside, s, e, true, 0), true);

	const under = [
		"####################",
		"#.................E#",
		"#..................#",
		"#..................#",
		"#.........#........#",
		"#..................#",
		"#..................#",
		"#..................#",
		"#S.................#",
		"####################",
	];
	const on = drawn(under);
	const so = pixelOf(under, "S");
	const eo = pixelOf(under, "E");
	assert.equal(isVisibleLOS(on, new SearchmapPoint(so), new SearchmapPoint(eo)), false);
	assert.equal(
		Boolean(
			getBlockedInLineTile(on, new SearchmapPoint(so), new SearchmapPoint(eo), false, 0) & SIDEWALL,
		),
		true,
	);
	assert.equal(isWalkableTo(on, so, eo, true, 0), false);
});

test("Test_PathFinder.cpp:1533 — the corner region between the endpoints is three tiles, and the wall is in the middle", () => {
	// y, x, y crossing order: Bresenham takes both axes a step early and never
	// enters the middle tile.
	const rows = ["#####", "#S..#", "#.#.#", "#.E.#", "#####"];
	const map = drawn(rows);
	const s = new SearchmapPoint(pixelOf(rows, "S"));
	const e = new SearchmapPoint(pixelOf(rows, "E"));
	assert.equal(isVisibleLOS(map, s, e), false);
	assert.equal(Boolean(getBlockedInLineTile(map, s, e, false, 0) & SIDEWALL), true);
	assert.equal(isWalkableTo(map, pixelOf(rows, "S"), pixelOf(rows, "E"), true, 0), false);
});

test("Test_PathFinder.cpp:1254/1266 — a plain door is seen through wherever it stands, an opaque one never", () => {
	// CorridorsWithADoorAt(): the door tried on every corridor tile between the endpoints.
	for (let door = 2; door <= 7; door++) {
		const build = (glyph) => {
			const cells = "#S......E#".split("");
			cells[door] = glyph;
			return [cells.join("")];
		};
		const plainRows = build("D");
		const plain = drawn(plainRows);
		assert.equal(
			isVisibleLOS(
				plain,
				new SearchmapPoint(pixelOf(plainRows, "S")),
				new SearchmapPoint(pixelOf(plainRows, "E")),
			),
			true,
			`a shut wooden door on tile ${door} stopped sight`,
		);

		const opaqueRows = build("O");
		const opaque = drawn(opaqueRows);
		assert.equal(
			isVisibleLOS(
				opaque,
				new SearchmapPoint(pixelOf(opaqueRows, "S")),
				new SearchmapPoint(pixelOf(opaqueRows, "E")),
			),
			false,
			`sight passed through an opaque door on tile ${door}`,
		);
	}
});

test("Test_PathFinder.cpp:1230 — a shut door blocks the only corridor until it opens", () => {
	for (const glyph of ["D", "O"]) {
		const closedRows = [["#", "S", ".", ".", glyph, ".", ".", ".", "E", "#"].join("")];
		const closed = route(closedRows, "S", "E", 1);
		assert.deepEqual(closed, [], `no way round a ${glyph} door filling a one tile corridor`);

		const openRows = ["#S......E#"];
		const open = route(openRows, "S", "E", 1);
		assert.ok(open.length > 0, "with the door open the corridor is just floor");
	}
});

test("Test_PathFinder.cpp:658 — an open corridor yields one waypoint on the goal", () => {
	const rows = ["##########", "#S......E#", "##########"];
	const path = route(rows, "S", "E", 1);
	assert.equal(path.length, 1);
	assert.ok(path[0].point.equals(pixelOf(rows, "E")));
});

test("Test_PathFinder.cpp:684 — a barrier is walked around, never through", () => {
	const rows = [
		"###########",
		"#...2#...2#",
		"#....#....#",
		"#....#....#",
		"#.........#",
		"###########",
	];
	const props = drawn(rows);
	const start = pixelOf(rows, "2");
	const second = new Point(
		rows[1].indexOf("2", rows[1].indexOf("2") + 1) * TILE_W + TILE_W / 2,
		TILE_H + TILE_H / 2,
	);
	const path = findPath(noActors(props), props, start, second, {
		circleSize: 2,
		selfBumpable: true,
	});
	assert.ok(path.length > 1, "the route has to come round the open bottom row");
	const tiles = sweptTiles(rows, "2", path);
	assert.ok(
		tiles.some((t) => t.y === 4),
		"the open row is the only way across",
	);
	assert.ok(
		tiles.every((t) => rows[t.y]?.[t.x] !== "#"),
		"the route crossed a wall",
	);
});

test("Test_PathFinder.cpp:710 — an unreachable destination produces no route", () => {
	const rows = [
		"###########",
		"#....#....#",
		"#.S..#..E.#",
		"#....#....#",
		"#....#....#",
		"###########",
	];
	assert.deepEqual(route(rows, "S", "E", 1), []);
});

test("Test_PathFinder.cpp:731 — a big actor cannot use the one-tile slit a small one fits through", () => {
	const rows = [
		"#####################",
		"#.........#.........#",
		"#.........#.........#",
		"#.........#.........#",
		"#.........#.........#",
		"#1...3.........E....#",
		"#.........#.........#",
		"#.........#.........#",
		"#.........#.........#",
		"#.........#.........#",
		"#####################",
	];
	const small = route(rows, "1", "E", 1);
	assert.ok(small.length > 0, "a one tile wide actor fits through a one tile wide slit");
	const tiles = sweptTiles(rows, "1", small);
	assert.ok(
		tiles.some((t) => t.x === 10 && t.y === 5),
		"there is nowhere else to cross, so it took the slit",
	);
	assert.ok(
		tiles.every((t) => rows[t.y]?.[t.x] !== "#"),
		"the small actor crossed a wall",
	);

	assert.deepEqual(
		route(rows, "3", "E", 3),
		[],
		"a three tile wide actor cannot fit through the slit",
	);
	assert.ok(route(rows, "3", "1", 3).length, "it still walks within its own hall");
});

test("Test_PathFinder.cpp:860 — minDistance ends the route short of the goal, and only then", () => {
	// minDistance is in navmap pixels; upstream's tests measure it in tiles of
	// SEARCHMAP_TILE_DIAGONAL (SearchMapBuilder.h:531).
	const rows = ["#####################", "#S.................E#", "#####################"];
	const onto = route(rows, "S", "E", 1);
	assert.equal(onto.length, 1);
	assert.ok(
		onto.at(-1).point.equals(pixelOf(rows, "E")),
		"with no distance to keep the walk ends on the goal",
	);

	const keepAway = 5 * SEARCHMAP_TILE_DIAGONAL;
	const shortOf = route(rows, "S", "E", 1, keepAway);
	assert.ok(shortOf.length > 0);
	const last = shortOf.at(-1).point;
	const goal = pixelOf(rows, "E");
	assert.equal(
		new SearchmapPoint(last).equals(new SearchmapPoint(goal)),
		false,
		"it was told to keep its distance",
	);
	assert.ok(
		Math.hypot(last.x - goal.x, last.y - goal.y) < keepAway,
		"it stops closer than the ordered minDistance",
	);
});

// ── r1621: ClearSearchMapFor's neighbour-restore radius is MAX_CIRCLE_SIZE
// (Interface.h:196 = 3), NOT TileProps.h's MAX_CIRCLESIZE (8) — PathFinder.cpp:660/686 ──

test("PathFinder.cpp:686 — pixel overload repaints only actors within 3*3*16 = 144 px", () => {
	const paints = [];
	const tileProps = { paintSearchMap: (p, size, v) => paints.push({ p, size, v }) };
	const mk = (x, identity) => ({
		identity,
		pos: new Point(x, 0),
		smPos: new SearchmapPoint(),
		circleSize: 1,
		isPC: false,
		blocksSearchMap: () => true,
	});
	const near = mk(100, "near");
	const far = mk(200, "far"); // 200 px: inside the old 8-circle radius (384), outside 144
	clearSearchMapFor(tileProps, [near, far], "self", new Point(0, 0), new SearchmapPoint(), 1);
	const repaints = paints.filter((p) => p.v === F.NPC);
	assert.equal(repaints.length, 1, "only the 100 px neighbour is re-marked");
	assert.equal(repaints[0].p, near.smPos);
});

test("PathFinder.cpp:660 — actor-list overload: 9 ft (≈144 px axis-aligned), not 24 ft", () => {
	const paints = [];
	const tileProps = { paintSearchMap: (p, size, v) => paints.push({ p, size, v }) };
	const mk = (x, y) => ({
		Pos: new Point(x, y),
		SMPos: new SearchmapPoint(),
		circleSize: 1,
		isPC: () => false,
		validTarget: () => true,
		blocksSearchMap: () => true,
	});
	const self = mk(0, 0);
	const near = mk(100, 0); // within 9 ft (feet2Pixels(9, π) = 144)
	const far = mk(200, 0); // 200 px: beyond 9 ft, inside the old 24 ft (384 px)
	clearSearchMapFor(tileProps, [self, near, far], self, {});
	const repaints = paints.filter((p) => p.v === F.NPC);
	assert.equal(repaints.length, 1, "only the 9-ft neighbour is re-marked");
	assert.equal(repaints[0].p, near.SMPos);
});

test("NARROW-1: a large creature that stands where it does not fit finds its way out as a small one", () => {
	const gap = ["#########", "#S.....E#", "#########"];
	const wide = ["#########", "#...#...#", "#.S...E.#", "#...#...#", "#########"];
	assert.ok(route(gap, "S", "E", 3).length, "pinned between rocks");
	assert.equal(route(wide, "S", "E", 3).length, 0, "who stands free keeps out of narrow gaps");
	assert.ok(route(wide, "S", "E", 2).length, "a small one walks through");
});
