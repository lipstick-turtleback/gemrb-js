// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/movement-and-pathfinding.md §7 ("Line of sight — `Map::IsVisibleLOS`")
// and the `minDistance` leg of §3's goal test. These six laws used to rest on the retired sim
// (`los.test.js`, `los-real-disc.test.js`); the engine suite only reaches the ray through the
// upstream ASCII fixtures, so the vectors below are written out as literals from the oracle:
//   PathFinder.h:370–435    GridRayCast — the cell ctor at :376–377 ((2x+1, 2y+1), w = h = 2, the
//                           pixel ctor at :372–373 taking 16/12), the entry test at :385
//                           (current == target ⇒ `Step()` is false before any yield), the axis
//                           masks at :397–398 (a tie, err == 0, takes both) and err at :402.
//   PathFinder.h:164–177    SearchMapFixupEntry behind GetBlockedTile (:296–303): TRAVEL gains
//                           PASSABLE, DOOR_IMPASSABLE|ACTOR clear it, DOOR_OPAQUE ⇒ SIDEWALL.
//   PathFinder.cpp:816–824  IsNoOpaqueBlockerOnTheLine — every yielded cell, SIDEWALL only.
//   PathFinder.cpp:826–834  the pixel and the cell `IsVisibleLOS` overloads.
//   PathFinder.cpp:453–465  the exact-goal-cell leg (:453, never sight-gated) and the minDistance
//                           leg (:458–465) with its `PF_SIGHT` gate at :461, which reads the
//                           *unadjusted* goal cell `smptDest0` (upstream's own FIXME).
//   tests/core/Test_PathFinder.cpp:1457 — the pixel overload walks the tiles the cell one walks.
import assert from "node:assert/strict";
import test from "node:test";
import {
	findPath,
	getBlockedTile,
	gridRayCast,
	isVisibleLOS,
	PF,
} from "../../../packages/engine/src/core/PathFinder.js";
import { Point, SearchmapPoint } from "../../../packages/engine/src/core/Region.js";
import { PATH_MAP_FLAGS as F } from "../../../packages/engine/src/core/Searchmap.js";
import { makeTileProps } from "../../../packages/engine/src/plugins/AREImporter/AREImporter.js";

// Region.h SEARCHMAP_TILE_WIDTH/HEIGHT — the pixel ctor's own constants (PathFinder.h:373).
const CELL_W = 16;
const CELL_H = 12;
/** The navmap pixel at a cell's centre: `ToNavmapCenter()`, the point every waypoint carries. */
const centre = (x, y) => new Point(x * CELL_W + CELL_W / 2, y * CELL_H + CELL_H / 2);

/** An open floor; `paints` are `[x, y, flags?]` searchmap writes (SIDEWALL by default). */
function field(width, height, paints = []) {
	const props = makeTileProps({
		width,
		height,
		flags: new Uint8Array(width * height).fill(F.PASSABLE),
	});
	for (const [x, y, flags = F.SIDEWALL] of paints) {
		props.paintSearchMap(new SearchmapPoint(x, y), flags);
	}
	return props;
}

/** A walk as `[x, y]` pairs — what the ray visited, in order. */
const trace = (walk) => [...walk].map((point) => [point.x, point.y]);

test("the cell ray skips its source and yields its target, so a cell always sees itself", () => {
	// PathFinder.h:385 — the entry test runs before the first Step() return, so `current` (the
	// source cell) is never handed out and the target is the last yield.
	assert.deepEqual(trace(gridRayCast(new SearchmapPoint(0, 0), new SearchmapPoint(3, 0))), [
		[1, 0],
		[2, 0],
		[3, 0],
	]);
	assert.deepEqual(trace(gridRayCast(new SearchmapPoint(3, 0), new SearchmapPoint(0, 0))), [
		[2, 0],
		[1, 0],
		[0, 0],
	]);
	// Same cell ⇒ the loop body never runs ⇒ an empty ray ⇒ `IsNoOpaqueBlockerOnTheLine`'s
	// `while (walk.Step())` is never entered and the answer is `true` (PathFinder.cpp:818–824).
	assert.deepEqual(trace(gridRayCast(new SearchmapPoint(2, 2), new SearchmapPoint(2, 2))), []);
	assert.equal(
		isVisibleLOS(field(5, 5, [[2, 2]]), new SearchmapPoint(2, 2), new SearchmapPoint(2, 2)),
		true,
	);
});

test("an exact corner takes both axes, and a shallow segment is not a 45° staircase", () => {
	// err == 0 at entry: `takeX` and `takeY` are both true (PathFinder.h:395–396), so the ray
	// walks the diagonal itself instead of stepping one axis at a time.
	assert.deepEqual(trace(gridRayCast(new SearchmapPoint(0, 0), new SearchmapPoint(3, 3))), [
		[1, 1],
		[2, 2],
		[3, 3],
	]);
	// A 4:1 segment: two cells along row 0 before it drops to (2,1) — the 45° neighbour (1,1) is
	// never on the line, so a wall there is invisible to it, while a wall on (1,0) blocks.
	assert.deepEqual(trace(gridRayCast(new SearchmapPoint(0, 0), new SearchmapPoint(4, 1))), [
		[1, 0],
		[2, 0],
		[2, 1],
		[3, 1],
		[4, 1],
	]);
	const from = new SearchmapPoint(0, 0);
	const to = new SearchmapPoint(4, 1);
	assert.equal(isVisibleLOS(field(5, 2), from, to), true);
	assert.equal(isVisibleLOS(field(5, 2, [[1, 1]]), from, to), true);
	assert.equal(isVisibleLOS(field(5, 2, [[1, 0]]), from, to), false);
	assert.equal(isVisibleLOS(field(5, 2, [[2, 1]]), from, to), false);
});

test("LOS reads cells through the fixup table: SIDEWALL and DOOR_OPAQUE block, nothing else", () => {
	const from = new SearchmapPoint(0, 0);
	const to = new SearchmapPoint(4, 0);
	const pastPoint = (flags) => isVisibleLOS(field(5, 3, [[2, 0, flags]]), from, to);
	const clear = [
		F.PASSABLE,
		F.PASSABLE | F.TRAVEL,
		F.IMPASSABLE, // a bare 0: the fixup leaves it 0, and 0 is not SIDEWALL
		F.PASSABLE | F.NO_SEE,
		F.PASSABLE | F.DOOR_IMPASSABLE,
		F.PASSABLE | F.PC,
		F.PASSABLE | F.NPC,
		F.PASSABLE | F.ACTOR,
	];
	for (const flags of clear) {
		assert.equal(pastPoint(flags), true, `0x${flags.toString(16)} must not block sight`);
	}
	const opaque = [
		F.SIDEWALL,
		F.PASSABLE | F.DOOR_OPAQUE,
		F.PASSABLE | F.DOOR_IMPASSABLE | F.DOOR_OPAQUE, // the `O` glyph
	];
	for (const flags of opaque) {
		assert.equal(pastPoint(flags), false, `0x${flags.toString(16)} must block sight`);
	}
	// The ray reads its own line only: a SIDEWALL one row off a horizontal segment is untouched.
	assert.equal(isVisibleLOS(field(5, 3, [[2, 1]]), from, to), true);
});

test("the start cell's wall never blocks; the target cell's does — the ray is half-open", () => {
	const from = new SearchmapPoint(0, 0);
	const to = new SearchmapPoint(4, 0);
	assert.equal(isVisibleLOS(field(5, 1, [[0, 0]]), from, to), true);
	assert.equal(isVisibleLOS(field(5, 1, [[3, 0]]), from, to), false);
	assert.equal(isVisibleLOS(field(5, 1, [[4, 0]]), from, to), false);
	// `GetBlockedTile` therefore reports the fixup, not the raw byte (PathFinder.h:296–303).
	assert.equal(
		getBlockedTile(field(5, 1, [[3, 0, F.PASSABLE | F.DOOR_OPAQUE]]), new SearchmapPoint(3, 0)),
		F.SIDEWALL,
	);
});

test("the pixel overload walks the tiles the cell overload walks", () => {
	assert.deepEqual(trace(gridRayCast(new Point(8, 6), new Point(88, 6))), [
		[1, 0],
		[2, 0],
		[3, 0],
		[4, 0],
		[5, 0],
	]);
	assert.deepEqual(trace(gridRayCast(new Point(8, 6), new Point(56, 30))), [
		[1, 0],
		[1, 1],
		[2, 1],
		[2, 2],
		[3, 2],
	]);
	// Upstream's own :1457: centre-to-centre endpoints reduce to the cell walk, because the
	// pixel ctor truncates (x·16+8)/16 = x and the cell ctor starts at (2x+1)/2 = x.
	const corpus = [
		[0, 0, 3, 2],
		[0, 0, 5, 0],
		[1, 4, 5, 1],
		[4, 4, 0, 0],
		[2, 1, 2, 5],
		[0, 3, 5, 3],
	];
	for (const [ax, ay, bx, by] of corpus) {
		const a = new SearchmapPoint(ax, ay);
		const b = new SearchmapPoint(bx, by);
		assert.deepEqual(
			trace(gridRayCast(centre(ax, ay), centre(bx, by))),
			trace(gridRayCast(a, b)),
			`${ax},${ay} → ${bx},${by}`,
		);
	}
});

test("minDistance stops short only where PF_SIGHT is off or the cell can see the goal", () => {
	// 12×7 open floor with a SIDEWALL column at x = 5 for rows 0–4: the only way across is the
	// two-cell gap at the bottom, and every cell west of the wall is blind to (9,2).
	const walls = [];
	for (let y = 0; y <= 4; y++) walls.push([5, y]);
	const props = field(12, 7, walls);
	const actors = new Uint8Array(12 * 7);
	const source = centre(1, 2);
	const destination = centre(9, 2);
	const destCell = new SearchmapPoint(destination);
	const run = (minDistance, flags) =>
		findPath(
			actors,
			props,
			source,
			destination,
			{ circleSize: 2, selfBumpable: true },
			minDistance,
			flags,
		);
	const end = (path) => path.at(-1).point;
	const away = (point) => Math.hypot(point.x - destination.x, point.y - destination.y);

	// minDistance 0: the exact-goal-cell leg (:453) is never sight-gated, so both flag sets
	// end on the destination cell.
	for (const flags of [PF.SIGHT, 0]) {
		assert.equal(new SearchmapPoint(end(run(0, flags))).x, 9);
		assert.equal(new SearchmapPoint(end(run(0, flags))).y, 2);
	}

	// 96 px of slack: the sighted search refuses the blind stop west of the wall (:461) and
	// walks round to a cell that sees the goal; the blind one accepts the first cell in range.
	const sighted = end(run(96, PF.SIGHT));
	const blind = end(run(96, 0));
	assert.ok(away(sighted) < 96, "the sighted stop is inside the requested distance");
	assert.ok(away(blind) < 96, "the blind stop is inside the requested distance");
	assert.equal(isVisibleLOS(props, new SearchmapPoint(sighted), destCell), true);
	assert.equal(isVisibleLOS(props, new SearchmapPoint(blind), destCell), false);
	// Every cell east of the column, and both gap cells, see (9,2) — so a blind stop has to be
	// west of the wall, and a sighted one in the gap rows (it looks up through the opening).
	assert.ok(new SearchmapPoint(blind).x <= 4, "the blind stop is west of the wall");
	assert.ok(new SearchmapPoint(sighted).y >= 5, "sight of the goal needs the gap rows");
});
