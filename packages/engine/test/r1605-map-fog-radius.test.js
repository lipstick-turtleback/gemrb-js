// SPDX-License-Identifier: GPL-2.0-or-later
// r1605 — Map fog-of-war + radius query laws, audited 1:1 this round and pinned
// (ported but untested):
//   - ExploreTile (Map.cpp:3019–3030): FogMapSize bounds check → false outside,
//     ExploredBitmap always set, VisibleBitmap only when !fogOnly.
//   - GetActorInRadius (Map.cpp:1935–1948): first actor with
//     PersonalDistance(p, actor) <= radius passing ValidTarget(flags, checker).
//   - GetAllActorsInRadius (Map.cpp:1950–1972): WithinRange (feet→pixels),
//     ValidTarget, and the GA_NO_LOS line-of-sight gate.

import assert from "node:assert/strict";
import test from "node:test";
import { Point, Size } from "@gemrb-js/formats/core/Region.js";
import { GA } from "@gemrb-js/formats/includes/ie_stats.js";
import { Bitmap } from "../src/core/Bitmap.js";
import { ScriptableType } from "../src/core/Core.js";
import { AreaMap } from "../src/core/Map.js";

const mkMap = () => {
	const m = new AreaMap("AR0000", null, {});
	m.exploredBitmap = new Bitmap(new Size(4, 4));
	m.visibleBitmap = new Bitmap(new Size(4, 4));
	return m;
};

const mkActor = (x, y, { valid = true } = {}) => ({
	Pos: new Point(x, y),
	Type: ScriptableType.ST_ACTOR,
	circleSize2Radius: () => 0,
	validTarget: () => valid,
});

test("r1605 ExploreTile: bounds check, explored always, visible only when !fogOnly (Map.cpp:3019–3030)", () => {
	const m = mkMap();
	assert.equal(m.exploreTile(new Point(1, 1), false), true);
	assert.equal(m.exploredBitmap.getPoint(new Point(1, 1)), true);
	assert.equal(m.visibleBitmap.getPoint(new Point(1, 1)), true, "!fogOnly → visible too");
	assert.equal(m.exploreTile(new Point(2, 2), true), true);
	assert.equal(m.exploredBitmap.getPoint(new Point(2, 2)), true);
	assert.equal(m.visibleBitmap.getPoint(new Point(2, 2)), false, "fogOnly → visible untouched");
	assert.equal(m.exploreTile(new Point(9, 9), false), false, "outside FogMapSize → false");
	assert.equal(m.exploredBitmap.getPoint(new Point(9, 9)), false);
	assert.equal(m.exploreTile(new Point(-1, 0), false), false, "negative → false");
});

test("r1605 GetActorInRadius: personal distance ≤ radius + ValidTarget, first match (Map.cpp:1935–1948)", () => {
	const m = mkMap();
	const near = mkActor(3, 4); // distance 5 from origin
	const far = mkActor(100, 100);
	const invalid = mkActor(1, 1, { valid: false });
	m.actors = [invalid, far, near];
	// invalid is closest but fails ValidTarget; far is out of range; near matches
	assert.equal(m.getActorInRadius(new Point(0, 0), 0, 5, null), near);
	assert.equal(m.getActorInRadius(new Point(0, 0), 0, 4, null), null, "5 > 4 → none");
	// the checker is passed through to ValidTarget
	let seen = null;
	near.validTarget = (flags, checker) => {
		seen = checker;
		return true;
	};
	const chk = { tag: "checker" };
	assert.equal(m.getActorInRadius(new Point(0, 0), 0, 10, chk), near);
	assert.equal(seen, chk);
});

test("r1605 GetAllActorsInRadius: WithinRange feet + ValidTarget + GA_NO_LOS gate (Map.cpp:1950–1972)", () => {
	const m = mkMap();
	const a = mkActor(16, 0); // 16 px away
	const dead = mkActor(8, 0, { valid: false });
	m.actors = [a, dead];
	m.isVisibleLOS = () => true;
	// radius in feet: 100 ft covers 16 px, 0 ft does not
	assert.deepEqual(m.getAllActorsInRadius(new Point(0, 0), 0, 100, null), [a]);
	assert.deepEqual(m.getAllActorsInRadius(new Point(0, 0), 0, 0, null), [], "0 ft → out of range");
	// LOS required by default: invisible → excluded; GA_NO_LOS → included
	m.isVisibleLOS = () => false;
	assert.deepEqual(
		m.getAllActorsInRadius(new Point(0, 0), 0, 100, null),
		[],
		"LOS required, none visible",
	);
	assert.deepEqual(
		m.getAllActorsInRadius(new Point(0, 0), GA.NO_LOS, 100, null),
		[a],
		"GA_NO_LOS skips the LOS gate",
	);
});
