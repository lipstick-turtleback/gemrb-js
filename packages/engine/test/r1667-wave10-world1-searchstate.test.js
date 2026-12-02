// r1667 (w10-WORLD-1) — FindPath's scratch storage. Upstream keeps the open set and the three
// per-cell arrays in a per-thread `SearchState` "so a search allocates nothing"
// (PathFinder.cpp:101–131, 347–366): the arrays are only resized when the map changes, the open
// set is only `Clear()`ed, and every cell carries a generation stamp so a stale cell reads as its
// default (unvisited / infinitely far) without any of the three memsets the old code did. The
// port allocated a fresh queue plus three typed arrays and `fill`ed the distance array on every
// call — ~1.6 MB per request on a 160×160 map, discarded immediately.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { findPath, getSearchState } from "../src/core/PathFinder.js";
import { PATH_MAP_FLAGS as F } from "../src/core/Searchmap.js";
import { Point, SearchmapPoint, Size } from "../src/index.js";

const { IMPASSABLE, PASSABLE, SIDEWALL } = F;
const TILE_W = 16;
const TILE_H = 12;

function drawn(rows) {
	const w = Math.max(...rows.map((r) => r.length));
	const grid = rows.map((r) =>
		r
			.padEnd(w, "#")
			.split("")
			.map((c) => (c === "#" ? SIDEWALL : PASSABLE)),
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

const rows = [
	"#####################",
	"#..S................#",
	"#.........#.........#",
	"#.........#.........#",
	"#.........#.........#",
	"#.........#......E..#",
	"#...................#",
	"#####################",
];

function pixelOf(glyph) {
	for (let y = 0; y < rows.length; y++) {
		const x = rows[y].indexOf(glyph);
		if (x >= 0) return new Point(x * TILE_W + TILE_W / 2, y * TILE_H + TILE_H / 2);
	}
	throw new Error(`no ${glyph}`);
}

function run(props = drawn(rows)) {
	return findPath(
		new Uint8Array(props.width * props.height),
		props,
		pixelOf("S"),
		pixelOf("E"),
		{ circleSize: 1, selfBumpable: true },
		0,
	);
}

test("r1667: a second search on the same map reuses the same scratch arrays (PathFinder.cpp:347–366)", () => {
	const props = drawn(rows);
	const first = run(props);
	assert.ok(first.length > 0, "the drawing has a route");
	const before = getSearchState();
	const arrays = {
		isClosed: before.isClosed,
		parents: before.parents,
		distFromStart: before.distFromStart,
		genOf: before.genOf,
		open: before.open,
	};
	const genBefore = before.searchGen;
	const second = run(props);
	const after = getSearchState();
	assert.ok(genBefore !== after.searchGen, "each search bumps the generation");
	for (const key of Object.keys(arrays)) {
		assert.equal(after[key], arrays[key], `${key} was reused, not reallocated`);
	}
	// the route is unchanged: reusing the storage must not leak state between searches
	assert.deepEqual(
		second.map((w) => `${w.point.x},${w.point.y}`),
		first.map((w) => `${w.point.x},${w.point.y}`),
	);
});

test("r1667: only the stamp decides freshness — poisoned values under a stale stamp are ignored", () => {
	const props = drawn(rows);
	const reference = run(props);
	const state = getSearchState();
	// Leave the previous search's values in place *and* poison them, then make every cell stale:
	// a search that read the arrays without consulting genOf would walk nonsense (or loop).
	state.distFromStart.fill(0xffffff00);
	state.parents.fill(0);
	state.isClosed.fill(1);
	for (let i = 0; i < state.genOf.length; i++) state.genOf[i] = 0;
	const path = run(props);
	assert.deepEqual(
		path.map((w) => `${w.point.x},${w.point.y}`),
		reference.map((w) => `${w.point.x},${w.point.y}`),
		"the stale values are invisible: every cell reads as fresh (PathFinder.cpp:488–500)",
	);
});

test("r1667: the generation wrap clears the stamps instead of trusting them (PathFinder.cpp:370–376)", () => {
	const props = drawn(rows);
	run(props);
	const state = getSearchState();
	// Force the wrap: the next bump lands on 0, which must not be a live generation.
	state.searchGen = 0xffffffff;
	const path = run(props);
	assert.ok(path.length > 0, "a wrapped generation still finds the route");
	assert.equal(state.searchGen, 1, "the wrap resets the counter to 1");
	assert.ok(
		state.genOf.every((gen) => gen === 0 || gen === 1),
		"a wrapped generation clears every stale stamp",
	);
});

test("r1667: a map-size change resizes the storage once (PathFinder.cpp:350–366)", () => {
	const small = drawn(rows);
	run(small);
	const smallSize = getSearchState().genOf.length;
	const bigRows = [
		"##############################",
		`#${"S"}${".".repeat(26)}E#`,
		"##############################",
	];
	const big = drawn(bigRows);
	const state = getSearchState();
	// simulate the new map's size without touching the internal arrays
	big.size = new Size(30, 3);
	const path = findPath(
		new Uint8Array(30 * 3),
		big,
		pixelOf("S"),
		pixelOf("E"),
		{ circleSize: 1, selfBumpable: true },
		0,
	);
	assert.ok(path.length > 0);
	assert.notEqual(getSearchState().genOf.length, smallSize, "the arrays follow the map size");
});
