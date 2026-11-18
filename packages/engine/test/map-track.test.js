// Synthetic pins for Map::SetTrackString (tracking record) + FadeSparkle (matchPos ->
// fade/empty phase), Map.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AreaMap } from "../src/core/Map.js";

test("SetTrackString: records text/enabled/difficulty", () => {
	const ctx = {};
	AreaMap.prototype.setTrackString.call(ctx, 5, true, 10);
	assert.deepEqual(ctx.tracking, { text: 5, enabled: true, difficulty: 10 });
});

test("FadeSparkle: matched particle fades (1) or empties (2)", () => {
	let phase = null;
	const ctx = {
		particles: [
			{
				matchPos: () => true,
				setPhase: (p) => {
					phase = p;
				},
			},
		],
	};
	AreaMap.prototype.fadeSparkle.call(ctx, { x: 0, y: 0 }, false);
	assert.equal(phase, 1);
	AreaMap.prototype.fadeSparkle.call(ctx, { x: 0, y: 0 }, true);
	assert.equal(phase, 2);
});
