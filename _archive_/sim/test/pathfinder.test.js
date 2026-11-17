// ScaleDeltas/NormalizeDeltas tables + A* over synthetic searchmaps
// (docs/engine/specs/movement-pathfinding.md §8).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { PATH_MAP_FLAGS } from "@grb/core";
import {
	findPath,
	isVisibleLOSFromCells,
	normalizeDeltas,
	scaleDeltas,
} from "../src/pathfinder.js";
import { createRng } from "../src/rng.js";
import { actorFootprintOffsets, circleOffsets, Searchmap } from "../src/searchmap.js";

const { PASSABLE, SIDEWALL } = PATH_MAP_FLAGS;

/** Build an all-passable w×h map; walls is a list of "x,y" cells. */
function openMap(width, height, walls = []) {
	const flags = new Uint8Array(width * height).fill(PASSABLE);
	for (const c of walls) {
		const [x, y] = c.split(",").map(Number);
		flags[y * width + x] = 0;
	}
	return new Searchmap({ width, height, flags });
}

test("ScaleDeltas (PathFinder.cpp:611) table", () => {
	// straight +x, one tile long, factor 1 → exactly STEP_RADIUS px (2)
	assert.deepEqual(scaleDeltas(16, 0, 1), [2, 0]);
	// longer legs stay capped at the step radius per tick
	assert.deepEqual(scaleDeltas(160, 0, 1), [2, 0]);
	// diagonal tile step (16,12): measured in tiles ⇒ length √2
	const [dx, dy] = scaleDeltas(16, 12, 1);
	assert.ok(Math.abs(dx - 2 / Math.SQRT2) < 1e-9);
	assert.ok(Math.abs(dy - (2 * (12 / 16)) / Math.SQRT2) < 1e-9);
	// anisotropy: same px length in x vs y costs different tile lengths
	const [ex, ey] = scaleDeltas(0, 16, 1);
	assert.ok(Math.abs(ex) < 1e-12);
	assert.ok(Math.abs(ey - 16 * (2 / 16 / (16 / 12))) < 1e-9); // q=0.09375 → 1.5px
	// huge factor: never overshoot the aimed node (scale clamps to 1)
	assert.deepEqual(scaleDeltas(3, 4, 1000), [3, 4]);
	// zero delta stays zero (no NaN)
	assert.deepEqual(scaleDeltas(0, 0, 10), [0, 0]);
});

test("NormalizeDeltas snaps components out to ±1 px", () => {
	// 2px/tick steps already integral → unchanged
	assert.deepEqual(normalizeDeltas(16, 0, 1), [2, 0]);
	assert.deepEqual(normalizeDeltas(-16, 0, 1), [-2, 0]);
	assert.deepEqual(normalizeDeltas(0, -16, 1), [0, -2]);
	// sub-pixel deltas snap outward (P-regulator quantization)
	assert.deepEqual(normalizeDeltas(16, 12, 0.1), [1, 1]);
	assert.deepEqual(normalizeDeltas(-0.3, -0.3, 0.5), [-1, -1]);
	// zero axes don't get nudged
	assert.deepEqual(normalizeDeltas(16, 0, 0.01), [1, 0]);
});

test("A*: straight corridor, nodes are adjacent cell centers", () => {
	const m = openMap(20, 5);
	const path = findPath(m, { x: 8, y: 30 }, { x: 312, y: 30 }, { circleSize: 1 });
	assert.ok(path && path.length >= 18);
	// first node next to the start cell, last node is the goal cell center
	assert.equal(path[0].x, 24); // cell 1 center
	assert.equal(path.at(-1).x, 19 * 16 + 8);
	for (const n of path) assert.equal(n.y, 2 * 12 + 6);
	for (let i = 1; i < path.length; i++) {
		assert.equal(Math.abs(path[i].x - path[i - 1].x) <= 16, true);
	}
});

test("A*: maze detour around a blocked column", () => {
	// 10×8 wall at x=5 except a gap at y=6
	const walls = [];
	for (let y = 0; y < 8; y++) if (y !== 6) walls.push(`5,${y}`);
	const m = openMap(10, 8, walls);
	const path = findPath(m, { x: 16, y: 18 }, { x: 160, y: 6 }, { circleSize: 1 });
	assert.ok(path, "path exists through the gap");
	// every visited cell passable — walk back from centers to cells
	for (const n of path) {
		const c = m.cellFromPixels(n.x, n.y);
		assert.ok((m.cellFlags(c.cx, c.cy) & PASSABLE) !== 0, `path hit wall ${c.cx},${c.cy}`);
		// must cross the wall line only at the gap row
		if (c.cx === 5) assert.equal(c.cy, 6);
	}
});

test("A*: blocked target relocates toward the source; unreachable → null", () => {
	// Movement spec §4 (GemRB PathFinder.cpp:311-318 AdjustPositionDirected):
	// "walk to the blocked point" still walks as close as possible, inside a
	// cone pointing from the goal toward the source — closest candidate wins.
	const m = openMap(9, 9, ["4,4"]); // goal cell itself walled
	const p = findPath(m, { x: 8, y: 8 }, { x: 4 * 16 + 8, y: 4 * 12 + 6 }, { circleSize: 1 });
	assert.ok(p, "blocked goal relocates inside the cone instead of failing");
	const last = m.cellFromPixels(p.at(-1).x, p.at(-1).y);
	assert.deepEqual(last, { cx: 4, cy: 3 }, "closest passable neighbor on the source side");
	// destination unreachable (wall seam between source and goal) → null
	const seam = Array.from({ length: 9 }, (_, y) => `4,${y}`);
	const m1 = openMap(9, 9, seam);
	assert.equal(
		findPath(m1, { x: 8, y: 8 }, { x: 7 * 16 + 8, y: 4 * 12 + 6 }, { circleSize: 1 }),
		null,
	);
	// start inside a 3×3 wall block → spiral to nearest walkable, still succeeds
	const walls = [];
	for (let y = 2; y <= 4; y++) for (let x = 1; x <= 3; x++) walls.push(`${x},${y}`);
	const m2 = openMap(9, 9, walls);
	const p2 = findPath(m2, { x: 2 * 16 + 8, y: 3 * 12 + 6 }, { x: 80, y: 30 }, { circleSize: 1 });
	assert.ok(p2);
});

test("A*: goalDistancePx stops short of the target (px law, PathFinder.cpp:458–466)", () => {
	const m = openMap(20, 5);
	const p1 = findPath(m, { x: 8, y: 30 }, { x: 300, y: 30 }, { circleSize: 1, goalDistancePx: 30 });
	const p2 = findPath(m, { x: 8, y: 30 }, { x: 300, y: 30 }, { circleSize: 1 });
	assert.ok(p1.length < p2.length);
	// Straight corridor along row y=2 (cell centers x = 16·cx+8). A* pops
	// west→east, so the FIRST center strictly within the goal wins:
	// 280 (|280−300|=20<30); the cell itself (18→296) is never reached.
	assert.equal(p1.at(-1).x, 280);
	// A goal that admits no center strictly inside still lands on the dest
	// cell (PathFinder.cpp:453): 5 px admits 296 (|296−300|=4<5).
	const p3 = findPath(m, { x: 8, y: 30 }, { x: 300, y: 30 }, { circleSize: 1, goalDistancePx: 5 });
	assert.equal(p3.at(-1).x, 296);
	// The destination cell always ends the search (PathFinder.cpp:453):
	// 3 px admits nothing (296 is dist 4, strict <), so it walks onto
	// the dest cell center (18·16+8 = 296).
	const p4 = findPath(m, { x: 8, y: 30 }, { x: 300, y: 30 }, { circleSize: 1, goalDistancePx: 3 });
	assert.equal(p4.at(-1).x, 296);
});

test("A*: PF_SIGHT refuses stop cells that can't see the destination (PathFinder.cpp:458–465)", () => {
	// 12×6 all-passable, SIDEWALL column x=6 rows 0–4 (row 5 is the gap).
	// Actor (cell 1,2), goal px in cell (8,2), goalDistancePx 120 reaches
	// back across the wall to cell (2,2) — but PF_SIGHT (the default:
	// PathFinder.h:268, ORed by every WalkTo, Movable.cpp:662) rejects it.
	const W = 12;
	const H = 6;
	const flags = new Uint8Array(W * H).fill(PASSABLE);
	for (let y = 0; y <= 4; y++) flags[y * W + 6] = SIDEWALL;
	const m = new Searchmap({ width: W, height: H, flags });
	const start = { x: 24, y: 30 };
	const dest = { x: 136, y: 30 };

	// Sight OFF (a caller clearing the flag): the first center within the
	// goal — cell (2,2) at (40,30), 96 px from dest — ends the search,
	// even though it cannot see cell (8,2) through the wall.
	const noSight = findPath(m, start, dest, { circleSize: 1, goalDistancePx: 120, pfSight: false });
	assert.deepEqual(noSight.at(-1), { x: 40, y: 30 });
	assert.equal(isVisibleLOSFromCells(m, { x: 2, y: 2 }, { x: 8, y: 2 }), false);

	// Sight ON (default): the search presses on — around the wall's south
	// end and up the far side — to the first in-range cell that CAN see
	// cell (8,2): (7,4) at (120,54).
	const withSight = findPath(m, start, dest, { circleSize: 1, goalDistancePx: 120 });
	assert.deepEqual(withSight.at(-1), { x: 120, y: 54 });
	assert.equal(isVisibleLOSFromCells(m, { x: 7, y: 4 }, { x: 8, y: 2 }), true);
	assert.ok(withSight.length > noSight.length, "the detour route is longer");

	// The goal-distance leg is the only sight-gated one; the plain goal
	// cell always ends the search (PathFinder.cpp:453), even behind walls.
	const onto = findPath(m, start, dest, { circleSize: 1, goalDistancePx: 0 });
	assert.deepEqual(onto.at(-1), dest);
});

test("LOS cell rays: half-tile mode — self-ray clear, SIDEWALL blocks, IMPASSABLE doesn't", () => {
	const mFlags = new Uint8Array(12 * 6).fill(PASSABLE);
	mFlags[2 * 12 + 6] = SIDEWALL;
	const m = new Searchmap({ width: 12, height: 6, flags: mFlags });
	// from === target: Step() never yields a cell (PathFinder.h:385), so the
	// goal cell always "sees" itself — why walking onto the goal always works.
	assert.equal(isVisibleLOSFromCells(m, { x: 8, y: 2 }, { x: 8, y: 2 }), true);
	// the TARGET cell is tested (the last Step lands on it): a wall goal is
	// never visible from anywhere else.
	assert.equal(isVisibleLOSFromCells(m, { x: 5, y: 2 }, { x: 6, y: 2 }), false);
	// IMPASSABLE (raw 0) obstructs travel, not sight (Map.cpp:2313).
	const open = new Uint8Array([1, 0, 1, 1]);
	const m2 = new Searchmap({ width: 4, height: 1, flags: open });
	assert.equal(isVisibleLOSFromCells(m2, { x: 0, y: 0 }, { x: 3, y: 0 }), true);
	// DOOR_OPAQUE collapses to pure SIDEWALL in the fixup table → blocks.
	const door = new Uint8Array([1, 1 | PATH_MAP_FLAGS.DOOR_OPAQUE, 1, 1]);
	const m3 = new Searchmap({ width: 4, height: 1, flags: door });
	assert.equal(isVisibleLOSFromCells(m3, { x: 0, y: 0 }, { x: 3, y: 0 }), false);
});

test("A*: stamped actors block unless allowActors (approach mode)", () => {
	const m = openMap(12, 1);
	m.stampCircle(5, 0, 1, PATH_MAP_FLAGS.NPC, 77); // wall-spanning NPC (circle 1)
	const blocked = findPath(m, { x: 8, y: 6 }, { x: 180, y: 6 }, { circleSize: 1 });
	assert.equal(blocked, null, "1-cell-high map fully stamped → no path");
	const approach = findPath(
		m,
		{ x: 8, y: 6 },
		{ x: 180, y: 6 },
		{ circleSize: 1, allowActors: true },
	);
	assert.ok(approach, "allowActors walks through actors (approaching)");
	m.clearCircle(5, 0, 1, 77);
	const free = findPath(m, { x: 8, y: 6 }, { x: 180, y: 6 }, { circleSize: 1 });
	assert.ok(free, "unstamp restores the corridor");
});

test("A*: closed door blocks, opening it restores the path (Door.cpp:57–63 repainting)", () => {
	const m = openMap(10, 1);
	const start = { x: 8, y: 6 };
	const dest = { x: 9 * 16 + 8, y: 6 };
	// ImpedeBlocks (Door.cpp:57–63): a closed door paints its state's impeded
	// cells with pmdflags = DOOR_OPAQUE|DOOR_IMPASSABLE (Door.cpp:77–79);
	// DOOR_IMPASSABLE makes A* skip the cell (PathFinder.cpp:753, mirrored at
	// pathfinder.js:98).
	m.paintDoor(5, 0, PATH_MAP_FLAGS.DOOR_OPAQUE | PATH_MAP_FLAGS.DOOR_IMPASSABLE);
	assert.equal(findPath(m, start, dest, { circleSize: 1 }), null, "closed door seals the corridor");
	// Opening clears the cell to IMPASSABLE = 0 (Door.cpp:80–83) — the & NOTDOOR
	// law (TileProps.h:42) clears only the two door bits, terrain stays.
	m.paintDoor(5, 0, 0);
	assert.ok(findPath(m, start, dest, { circleSize: 1 }), "open door lets the corridor through");
});

test("Searchmap stamp/unstamp bookkeeping (PathFinder.cpp:668/701)", () => {
	const m = openMap(4, 4);
	m.stampCircle(1, 1, 1, PATH_MAP_FLAGS.PC, 1);
	m.stampCircle(1, 1, 1, PATH_MAP_FLAGS.NPC, 2); // overlapping actors
	m.clearCircle(1, 1, 1, 1); // remove first actor only
	const c = m.cellFlags(1, 1);
	assert.ok(c & PATH_MAP_FLAGS.NPC, "remaining actor still stamped");
	assert.ok(!(c & PATH_MAP_FLAGS.PC), "removed actor cleared");
	m.clearCircle(1, 1, 1, 2);
	assert.equal(m.cellFlags(1, 1), PASSABLE, "back to base terrain");
});

test("property: A* never steps on blocked cells (random maps, seeded)", () => {
	const rng = createRng(4242);
	for (let trial = 0; trial < 40; trial++) {
		const w = 16;
		const h = 10;
		const flags = new Uint8Array(w * h);
		for (let i = 0; i < flags.length; i++) flags[i] = rng() < 0.35 ? 0 : PASSABLE;
		const m = new Searchmap({ width: w, height: h, flags });
		const start = { x: 8, y: 6 };
		const dest = { x: (w - 1) * 16 + 8, y: (h - 1) * 12 + 6 };
		const path = findPath(m, start, dest, { circleSize: 1, maxExpansions: 5000 });
		if (!path) continue;
		for (const n of path) {
			const c = m.cellFromPixels(n.x, n.y);
			assert.ok(m.cellFlags(c.cx, c.cy) & PASSABLE, `trial ${trial}: wall at ${c.cx},${c.cy}`);
		}
	}
});

test("circle footprints: gate uses size-2, stamping uses full size", () => {
	// PathFinder.cpp:719 — radius size-2: sizes 1 and 2 check the cell alone.
	assert.deepEqual(circleOffsets(1), [{ dx: 0, dy: 0 }]);
	assert.deepEqual(circleOffsets(2), [{ dx: 0, dy: 0 }]);
	const o = circleOffsets(4); // radius 2
	assert.deepEqual(o.length, actorFootprintOffsets(2).length);
	assert.ok(o.some(({ dx, dy }) => dx === 2 && dy === 0));
	assert.ok(!o.some(({ dx, dy }) => dx === 3 && dy === 0));
	const set = new Set(o.map(({ dx, dy }) => `${dx},${dy}`));
	for (const { dx, dy } of o) {
		assert.ok(set.has(`${-dx},${dy}`));
		assert.ok(set.has(`${dx},${-dy}`));
	}
});
