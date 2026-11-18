// Synthetic pins for Map::JumpActors (DNJ_JUMP clear + searchmap reset) + RandomWalk
// (delegation), Map.cpp / Game.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AreaMap } from "../src/core/Map.js";
import { IE } from "../src/includes/ie_stats.js";

test("JumpActors: clears DONOTJUMP after jump", () => {
	let cleared = null;
	const actor = {
		Modified: { [IE.IE_DONOTJUMP]: 4 },
		getStat: () => 4,
		setBase: (i, v) => {
			cleared = v;
		},
		impedeBumping: () => {},
		Pos: { x: 0, y: 0 },
	};
	const ctx = { actors: [actor], clearSearchMapFor: () => {}, adjustPositionNavmap: () => {} };
	AreaMap.prototype.jumpActors.call(ctx, true);
	assert.equal(cleared, 0);
});

test("RandomWalk: delegates to calculateRandomWalkPoint", () => {
	const ctx = { services: { calculateRandomWalkPoint: () => true }, tileProps: {} };
	assert.equal(AreaMap.prototype.randomWalk.call(ctx, { x: 0, y: 0 }, 1, 5, null, {}), true);
});
