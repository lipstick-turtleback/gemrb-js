// Synthetic pins for Map::AdjustPositionNavmap (searchmap->navmap center) +
// GetNextProjectile/GetNextSpark index iterators, Map.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AreaMap } from "../src/core/Map.js";

test("AdjustPositionNavmap: snaps to navmap cell center", () => {
	const ctx = { adjustPosition: () => {} };
	const g = AreaMap.prototype.adjustPositionNavmap.call(ctx, { x: 33, y: 25 }, 1);
	assert.deepEqual(g, { x: 40, y: 30 });
});

test("GetNextProjectile/GetNextSpark: index iterators + bounds", () => {
	const a = {},
		b = {};
	const ctx = { projectiles: [a, b], particles: [a] };
	assert.equal(AreaMap.prototype.getNextProjectile.call(ctx, 1), b);
	assert.equal(AreaMap.prototype.getNextProjectile.call(ctx, 9), null);
	assert.equal(AreaMap.prototype.getNextSpark.call(ctx, 0), a);
	assert.equal(AreaMap.prototype.getNextSpark.call(ctx, 3), null);
});
