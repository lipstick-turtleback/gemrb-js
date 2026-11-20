// Synthetic pins for Map::GetReverbProperties (default generic) +
// GetTraversabilityCacheData (null when absent), Map.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AreaMap } from "../src/core/Map.js";

test("GetReverbProperties: default generic; reverb overrides", () => {
	assert.deepEqual(AreaMap.prototype.getReverbProperties.call({ reverb: null }), {
		type: 0,
		enabled: true,
	});
	assert.deepEqual(
		AreaMap.prototype.getReverbProperties.call({ reverb: { properties: { type: 5 } } }),
		{ type: 5 },
	);
});

test("GetTraversabilityCacheData: the map's own per-tick cache (Map.cpp:195,696–699)", () => {
	const map = new AreaMap("TEST", null, {});
	assert.equal(map.getTraversabilityCacheData(), map.traversabilityCache.getData());
});
