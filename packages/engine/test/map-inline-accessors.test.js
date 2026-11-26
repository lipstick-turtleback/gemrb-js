// Map.h inline accessors (Map.h:363–446): live-list accessors, the animation
// iterator pair, wall-group replacement and the stencil viewport reset.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AreaMap, Point, Region } from "../src/index.js";

test("GetAllActors returns the live actor vector unfiltered (Map.h:363)", () => {
	const map = new AreaMap("area");
	const a = { Pos: new Point(0, 0), validTarget: () => false };
	map.actors.push(a);
	assert.equal(map.getAllActors(), map.actors);
	assert.equal(map.getAllActors().length, 1, "no visibility filtering");
});

test("GetAmbients returns the live ambient list (Map.h:392)", () => {
	const map = new AreaMap("area", null, { ambients: [{ id: 1 }] });
	assert.equal(map.getAmbients(), map.ambients);
});

test("animation iterator walks the sorted list and stops at the end (Map.h:417–436)", () => {
	const map = new AreaMap("area");
	map.addAnimation({ name: "A", getHeight: () => 10 });
	map.addAnimation({ name: "B", getHeight: () => 20 });
	assert.equal(map.getAnimationCount(), 2);
	const iter = map.getFirstAnimation();
	const seen = [];
	for (let anim = map.getNextAnimation(iter); anim; anim = map.getNextAnimation(iter)) {
		seen.push(anim.name);
	}
	assert.deepEqual(seen, ["A", "B"]);
	assert.equal(map.getNextAnimation(iter), null, "past the end returns null");
	assert.equal(map.getNextAnimation(null), null);
});

test("SetWallGroups replaces the groups and ResetStencilViewport clears it (Map.h:438–446)", () => {
	const map = new AreaMap("area", null, {
		wallGroups: [{ old: true }],
		stencilViewport: new Region(1, 2, 3, 4),
	});
	map.setWallGroups([{ new: true }]);
	assert.equal(map.wallGroups.length, 1);
	assert.equal(map.wallGroups[0].new, true);
	map.resetStencilViewport();
	assert.deepEqual(map.stencilViewport, new Region());
});
