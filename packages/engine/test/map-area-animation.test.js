// Synthetic pin for Map::GetNextAreaAnimation (Map.cpp:811–843): an area animation is
// returned only if it schedules at the game time AND a drawing-region vertex is
// explored (or visible, when NotInFog). NotInFog is 0x80, not the Active bit.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { AreaAnimationFlags } from "../src/core/AreaAnimation.js";
import { AreaMap } from "../src/core/Map.js";

const anim = (flags) => ({
	flags,
	schedule: () => true,
	drawingRegion: () => ({
		x: 0,
		y: 0,
		w: 10,
		h: 10,
		origin: { x: 0, y: 0 },
		maximum: () => ({ x: 10, y: 10 }),
	}),
});

function call(anims, { explored = false, visible = false } = {}) {
	const fake = {
		animations: anims,
		isExplored: () => explored,
		isVisible: () => visible,
	};
	return AreaMap.prototype.getNextAreaAnimation.call(fake, 0, 0);
}

test("GetNextAreaAnimation: explored vertex yields the animation", () => {
	const r = call([anim(AreaAnimationFlags.Active)], { explored: true });
	assert.ok(r.animation, "explored -> returned");
	assert.equal(r.iter, 1);
});

test("GetNextAreaAnimation: unexplored hides a normal animation", () => {
	const r = call([anim(AreaAnimationFlags.Active)], { explored: false, visible: true });
	assert.equal(r.animation, null, "normal anim uses isExplored, not isVisible");
});

test("GetNextAreaAnimation: NotInFog (0x80) uses isVisible, not isExplored", () => {
	const r = call([anim(AreaAnimationFlags.Active | AreaAnimationFlags.NotInFog)], {
		explored: false,
		visible: true,
	});
	assert.ok(r.animation, "NotInFog anim visible while unexplored");
	const hidden = call([anim(AreaAnimationFlags.Active | AreaAnimationFlags.NotInFog)], {
		explored: true,
		visible: false,
	});
	assert.equal(hidden.animation, null, "NotInFog hidden when not visible");
});

test("GetNextAreaAnimation: unscheduled animation is skipped", () => {
	const a = anim(AreaAnimationFlags.Active);
	a.schedule = () => false;
	const r = call([a], { explored: true });
	assert.equal(r.animation, null);
});
