// Synthetic pins for Map::JumpActors (DNJ_JUMP clear + searchmap reset) + RandomWalk
// (delegation), Map.cpp / Game.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { AreaMap } from "../src/core/Map.js";
import { PATH_MAP_FLAGS } from "../src/core/Searchmap.js";

const { PASSABLE } = PATH_MAP_FLAGS;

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
	// Map.cpp:2696–2698: PathFinder::CalculateRandomWalkPoint(tileProps, s, size,
	// radius, caller->GetSpeed(), outStep). Walkable tile props + a moving caller.
	const ctx = {
		tileProps: { querySearchMap: () => PASSABLE, size: { w: 2, h: 2 } },
		getStepTime: () => 4,
	};
	const outStep = {};
	assert.equal(
		AreaMap.prototype.randomWalk.call(ctx, new Point(0, 0), 1, 5, { getSpeed: () => 5 }, outStep),
		true,
	);
	// A caller without speed cannot walk (CalculateRandomWalkPoint returns null).
	assert.equal(
		AreaMap.prototype.randomWalk.call(ctx, new Point(0, 0), 1, 5, { getSpeed: () => 0 }, outStep),
		false,
	);
});
