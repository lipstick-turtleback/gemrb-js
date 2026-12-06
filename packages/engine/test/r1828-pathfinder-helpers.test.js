// SPDX-License-Identifier: GPL-2.0-or-later
// r1828 (plan §7.1 step 2): the PathFinder's geometry helpers carried `verified, unit-tested`
// markers with no suite behind them, so the tier was a false record. These are the six laws:
// ScaleDeltas / NormalizeDeltas (PathFinder.cpp:612–638), the big/small child-blocked status
// (PathFinder.h:245–256) and AdjustPositionX / AdjustPositionY (PathFinder.cpp:869–933).

import assert from "node:assert/strict";
import test from "node:test";
import {
	adjustPositionX,
	adjustPositionY,
	getChildBlockedStatusForBigSize,
	getChildBlockedStatusForSmallSize,
	normalizeDeltas,
	scaleDeltas,
} from "../src/core/PathFinder.js";
import { PATH_MAP_FLAGS as F } from "../src/core/Searchmap.js";

/** A square grid of raw search-map bytes; 1 is PASSABLE, 0 is IMPASSABLE (Searchmap.js:31–33). */
function grid(w, h, blocked = () => false) {
	const cells = new Uint8Array(w * h).fill(F.PASSABLE);
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (blocked(x, y)) cells[y * w + x] = 0;
	return {
		size: { w, h },
		querySearchMap: (point) => cells[point.y * w + point.x] ?? 0,
	};
}

test("ScaleDeltas measures the step in tiles and never overshoots (PathFinder.cpp:612–622)", () => {
	// A tile is 16×12 navmap pixels, so a constant pixel step would cover different ground along
	// each axis; scaling in tile space keeps the length at STEP_RADIUS = 2 px (`:614`).
	assert.deepEqual(scaleDeltas(16, 0), [2, 0], "one tile right → 2 navmap px");
	assert.deepEqual(scaleDeltas(0, 12), [0, 1.5], "one tile down → 2 tile-space px of y");
	assert.deepEqual(scaleDeltas(0, 0), [0, 0], "a zero step is left alone (`:616`)");
	assert.deepEqual(scaleDeltas(2, 0), [2, 0], "a short step is never scaled up (`min(q, 1)`)");
	assert.deepEqual(scaleDeltas(16, 0, 0.5), [1, 0], "the factor multiplies the target radius");
});

test("NormalizeDeltas keeps the sign and rounds away from zero (PathFinder.cpp:633–638)", () => {
	assert.deepEqual(normalizeDeltas(16, 0), [2, 0]);
	assert.deepEqual(normalizeDeltas(0, 12), [0, 2], "1.5 rounds away from zero");
	assert.deepEqual(normalizeDeltas(-16, 0), [-2, 0], "copysign keeps the direction");
	assert.deepEqual(normalizeDeltas(16, 12), [2, 2], "the diagonal step is ceil'd per axis");
	assert.deepEqual(normalizeDeltas(0, 0), [0, 0]);
});

test("the small-size child status reads only its own tile (PathFinder.h:253–256)", () => {
	const props = grid(4, 4, (x, y) => x === 2 && y === 2);
	assert.equal(
		getChildBlockedStatusForSmallSize(props, { x: 1, y: 1 }, 9) & F.PASSABLE,
		F.PASSABLE,
		"a blocked neighbour two tiles away is not this tile's business",
	);
	assert.equal(
		getChildBlockedStatusForSmallSize(props, { x: 2, y: 2 }, 9) & F.PASSABLE,
		0,
		"the queried tile itself is blocked",
	);
});

test("the big-size child status scans the radius and clears PASSABLE (PathFinder.h:245–251)", () => {
	// A single blocked tile next to the query: size > 2 scans the circle, size 2 uses the
	// one-tile radius fixup. That difference is the whole point of the two entry points.
	const props = grid(8, 8, (x, y) => x === 4 && y === 4);
	const near = { x: 4, y: 5 };
	assert.equal(
		getChildBlockedStatusForBigSize(props, near, 2) & F.PASSABLE,
		F.PASSABLE,
		"size 2 takes the radius fixup of the queried tile only",
	);
	assert.equal(
		getChildBlockedStatusForBigSize(props, near, 5) & F.PASSABLE,
		0,
		"size 5 sees the blocked tile one row away and returns IMPASSABLE",
	);
	// The radius fixup clears PASSABLE for a stamped actor even when the raw byte is walkable.
	const actorCell = grid(8, 8, (x, y) => x === 1 && y === 1);
	actorCell.querySearchMap = () => F.ACTOR;
	assert.equal(
		getChildBlockedStatusForBigSize(actorCell, { x: 1, y: 1 }, 2) & F.PASSABLE,
		0,
		"an ACTOR cell is not passable through the small-size radius fixup (`PathFinder.h:218`)",
	);
});

test("AdjustPositionX prefers the row above, then the row below, then fails (PathFinder.cpp:869–905)", () => {
	const goal = { x: 3, y: 2 };
	const radius = { w: 0, h: 1 };
	const upBlocked = grid(7, 7, (x, y) => x === 3 && y === 1);
	assert.equal(adjustPositionX(upBlocked, goal, radius), true);
	assert.deepEqual(goal, { x: 3, y: 3 }, "the row above was blocked, so the row below is taken");

	const bothBlocked = grid(7, 7, (x, y) => x === 3 && (y === 1 || y === 3));
	assert.equal(adjustPositionX(bothBlocked, { x: 3, y: 2 }, radius), false);
});

test("AdjustPositionX clamps the upward probe at the map edge (PathFinder.cpp:879–881)", () => {
	// goal.y = 0 with radius.h = 1 reads row -1; upstream guards `goal.y >= radius.h`, the port
	// guards the probe's bounds — both must skip the row and take the one below.
	const goal = { x: 2, y: 0 };
	assert.equal(adjustPositionX(grid(6, 6), goal, { w: 0, h: 1 }), true);
	assert.deepEqual(goal, { x: 2, y: 1 });
});

test("AdjustPositionY prefers the column left, then right, then fails (PathFinder.cpp:903–933)", () => {
	const goal = { x: 2, y: 3 };
	const radius = { w: 1, h: 0 };
	const leftBlocked = grid(7, 7, (x, y) => x === 1 && y === 3);
	assert.equal(adjustPositionY(leftBlocked, goal, radius), true);
	assert.deepEqual(
		goal,
		{ x: 3, y: 3 },
		"the column left was blocked, so the column right is taken",
	);

	const bothBlocked = grid(7, 7, (x, y) => (x === 1 || x === 3) && y === 3);
	assert.equal(adjustPositionY(bothBlocked, { x: 2, y: 3 }, radius), false);
});
