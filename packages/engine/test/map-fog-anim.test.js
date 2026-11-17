// Synthetic pins for Map::FogTileUncovered (no mask -> uncovered; out-of-bounds foggy)
// and Map::GetAnimation (name lookup), Map.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AreaMap } from "../src/core/Map.js";

test("FogTileUncovered: no mask -> true; mask getAt respected", () => {
	assert.equal(AreaMap.prototype.fogTileUncovered.call({}, { x: 0, y: 0 }, null), true);
	const yes = { getAt: () => true };
	const no = { getAt: () => false };
	assert.equal(AreaMap.prototype.fogTileUncovered.call({}, { x: 0, y: 0 }, yes), true);
	assert.equal(AreaMap.prototype.fogTileUncovered.call({}, { x: 0, y: 0 }, no), false);
});

test("GetAnimation: name lookup", () => {
	const b = { Name: "b" };
	const ctx = { animations: [{ Name: "a" }, b] };
	assert.equal(AreaMap.prototype.getAnimation.call(ctx, "b"), b);
	assert.equal(AreaMap.prototype.getAnimation.call(ctx, "z"), null);
});
