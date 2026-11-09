// The line-of-sight law: Map::IsVisibleLOS (Map.cpp:2314–2322 — "SIDEWALL
// obstructs LOS, while IMPASSABLE doesn't") → PathFinder::IsVisibleLOS
// (PathFinder.cpp:826–835) → IsNoOpaqueBlockerOnTheLine (PathFinder.cpp:
// 816–825), which walks the segment with GridRayCast (PathFinder.h:370–450,
// branchless Amanatides & Woo DDA) and tests every yielded cell through
// GetBlockedTile's fixup table (PathFinder.h:162–176 + :290–297) for the
// SIDEWALL bit. Laws pinned here:
//   • the ray never yields the start cell, but ALWAYS yields the target
//     (Step returns its final true landing on the target — PathFinder.h:388);
//   • DOOR_OPAQUE is replaced wholesale by SIDEWALL in the fixup, so opaque
//     doors block LOS; DOOR_IMPASSABLE, ACTOR stamps and IMPASSABLE (bit 0)
//     terrain do not;
//   • cells outside the map are unmarked ground — they never block.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { PATH_MAP_FLAGS } from "@grb/core";

import {
	AreaMap,
	buildScriptRegistry,
	GridRayCast,
	isVisibleLOS,
	Scriptable,
	TYPE,
} from "../src/index.js";
import { Searchmap } from "../src/searchmap.js";

const { PASSABLE, SIDEWALL, DOOR_OPAQUE, DOOR_IMPASSABLE, PC, NPC } = PATH_MAP_FLAGS;

/** w×h all-passable grid; `cells` overrides raw flag bytes at "x,y". */
function losMap(width = 10, height = 8, cells = {}) {
	const flags = new Uint8Array(width * height).fill(PASSABLE);
	for (const [k, v] of Object.entries(cells)) {
		const [x, y] = k.split(",").map(Number);
		flags[y * width + x] = v;
	}
	return new Searchmap({ width, height, flags });
}

/** Cell → its center px (SEARCHMAP_TILE 16×12 + half). */
const cc = (cx, cy) => ({ x: cx * 16 + 8, y: cy * 12 + 6 });

/** All cells GridRayCast yields between two px points. */
function traced(from, to) {
	const ray = GridRayCast.fromPixels(from, to);
	const seen = [];
	while (ray.step()) seen.push({ x: ray.current.x, y: ray.current.y });
	return seen;
}

test("GridRayCast yields neither start nor beyond, always the target, ties take both axes (PathFinder.h:384–410)", () => {
	// Horizontal cell row 0 → 3: start (0,0) skipped, target (3,0) yielded.
	assert.deepEqual(traced(cc(0, 0), cc(3, 0)), [
		{ x: 1, y: 0 },
		{ x: 2, y: 0 },
		{ x: 3, y: 0 },
	]);
	// Mid-cell start (10,10) is inside cell (0,0); px 70 → cell 4 (trunc).
	assert.deepEqual(traced({ x: 10, y: 10 }, { x: 70, y: 10 }), [
		{ x: 1, y: 0 },
		{ x: 2, y: 0 },
		{ x: 3, y: 0 },
		{ x: 4, y: 0 },
	]);
	// Exact diagonal: every err === 0 tie takes BOTH axes (branchless rule),
	// so the ray steps corner-to-corner through (1,1),(2,2) and ends on (3,3).
	assert.deepEqual(traced(cc(0, 0), cc(3, 3)), [
		{ x: 1, y: 1 },
		{ x: 2, y: 2 },
		{ x: 3, y: 3 },
	]);
	// Anti-diagonal ties likewise; stepY flips.
	assert.deepEqual(traced(cc(0, 3), cc(3, 0)), [
		{ x: 1, y: 2 },
		{ x: 2, y: 1 },
		{ x: 3, y: 0 },
	]);
	// SearchmapPoint mode ((2x+1, 2y+1) half-tiles, PathFinder.h:377–379)
	// visits the same cells from the same cell endpoints.
	const ray = GridRayCast.fromCells({ x: 1, y: 1 }, { x: 2, y: 1 });
	const seen = [];
	while (ray.step()) seen.push({ x: ray.current.x, y: ray.current.y });
	assert.deepEqual(seen, [{ x: 2, y: 1 }]);
});

test("isVisibleLOS: SIDEWALL between the endpoints blocks (Map.cpp:2313–2317)", () => {
	const open = losMap();
	const s = cc(1, 3);
	const d = cc(5, 3); // ray tests (2,3),(3,3),(4,3),(5,3)
	assert.equal(isVisibleLOS(open, s, d), true, "nothing in between");
	assert.equal(isVisibleLOS(losMap(10, 8, { "3,3": SIDEWALL }), s, d), false);
	assert.equal(
		isVisibleLOS(losMap(10, 8, { "6,3": SIDEWALL }), s, d),
		true,
		"a wall outside the segment is irrelevant",
	);
});

test("isVisibleLOS: the target cell IS tested, the start cell is not", () => {
	const s = cc(1, 3);
	const d = cc(5, 3);
	// An actor standing in a sidewall cell is invisible even to a neighbor —
	// and the raycast law makes it so: the last yielded cell is the target.
	assert.equal(isVisibleLOS(losMap(10, 8, { "5,3": SIDEWALL }), s, d), false);
	// The start is never tested, so a sidewall underfoot does not blind.
	assert.equal(isVisibleLOS(losMap(10, 8, { "1,3": SIDEWALL }), s, d), true);
});

test("isVisibleLOS: the fixup table decides the rest (PathFinder.h:162–176)", () => {
	const s = cc(1, 3);
	const d = cc(5, 3);
	// DOOR_OPAQUE is replaced wholesale by SIDEWALL → opaque doors block LOS.
	assert.equal(isVisibleLOS(losMap(10, 8, { "3,3": DOOR_OPAQUE }), s, d), false);
	// even with more bits set, the replacement still fires
	assert.equal(
		isVisibleLOS(losMap(10, 8, { "3,3": DOOR_OPAQUE | DOOR_IMPASSABLE | PASSABLE }), s, d),
		false,
	);
	// DOOR_IMPASSABLE only clears PASSABLE → transparent, no LOS block.
	assert.equal(isVisibleLOS(losMap(10, 8, { "3,3": DOOR_IMPASSABLE }), s, d), true);
	// Stamped actors (PC|NPC = ACTOR) only clear PASSABLE → they never block.
	assert.equal(isVisibleLOS(losMap(10, 8, { "3,3": PC | NPC }), s, d), true);
	// IMPASSABLE is bit 0 (unmarked ground) → the Map.cpp:2313 comment law.
	assert.equal(isVisibleLOS(losMap(10, 8, { "3,3": 0 }), s, d), true);
});

test("isVisibleLOS: cells outside the map are unmarked ground", () => {
	const m = losMap(4, 4); // target cell x=6..8 is off-grid
	assert.equal(isVisibleLOS(m, cc(1, 1), cc(7, 1)), true);
	assert.equal(isVisibleLOS(m, cc(7, 1), cc(1, 1)), true, "and equally from the other side");
});

/* ---------------------------------------------------------------------------
 * AttackCore integration (GSUtils.cpp:1582–1590): the LOS limb redirects to
 * the MoveNearerTo walk even while the target is inside weapon reach.
 * ------------------------------------------------------------------------- */

const ACT_IDS = "0x3 Attack(O:OBJECT*)";
const registry = buildScriptRegistry({ actionIdsText: ACT_IDS, triggerIdsText: "" });
const obj = (f0) => ({ fields: [f0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], name: "" });

test("AttackCore: in reach but behind a sidewall walks instead of swinging (GSUtils.cpp:1585)", () => {
	const mk = (searchmap) => {
		const map = new AreaMap({ id: "los", searchmap });
		const target = Object.assign(new Scriptable({ type: TYPE.ACTOR }), {
			globalId: 18,
			x: 36,
			y: 0,
		});
		const walks = [];
		const owner = Object.assign(new Scriptable({ type: TYPE.ACTOR }), {
			globalId: 19,
			x: 0,
			y: 0,
			movable: { stop: () => {}, walkTo: (d, g) => walks.push([d, g]), inMove: true },
		});
		map.actors.push(owner);
		const world = {
			scriptRegistry: registry,
			resolveObject: () => target,
			gameTime: 0,
			rng: () => 0.5,
			maps: [map],
		};
		return { target, owner, walks, world };
	};
	// Personal distance 12 px is well inside 1-ft fist reach, but a sidewall
	// cell sits at (1,0) on the ray → MoveNearerTo instead of a swing, with
	// the very same goal distance as the out-of-reach walk (34 px).
	const blocked = mk(losMap(10, 8, { "1,0": SIDEWALL }));
	registry.actionsById.get(3)({
		action: { id: 3, int0: 0, objects: [obj(18)] },
		owner: blocked.owner,
		world: blocked.world,
	});
	assert.equal(blocked.walks.length, 1);
	assert.deepEqual(blocked.walks[0][0], { x: 36, y: 0 });
	assert.equal(blocked.walks[0][1], 34);
	assert.equal(
		blocked.owner.currentTarget,
		undefined,
		"the LOS-blocked pass does not commit the swing",
	);
	assert.equal(blocked.owner.nextAttackTick, undefined);
	// Remove the wall → the identical layout swings immediately.
	const open = mk(losMap(10, 8));
	registry.actionsById.get(3)({
		action: { id: 3, int0: 0, objects: [obj(18)] },
		owner: open.owner,
		world: open.world,
	});
	assert.equal(open.walks.length, 0);
	assert.equal(open.owner.currentTarget, open.target);
	assert.ok(open.owner.nextAttackTick > 0);
});
