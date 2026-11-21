// Batch 68 — TraversabilityCache per-frame token grid (round 533).
// Pins ValidateTraversabilityCacheSize/Update/getCell (TraversabilityCache.cpp).
import assert from "node:assert/strict";
import { test } from "node:test";
import { TraversabilityCache } from "../src/index.js";

function mkMap(w, h, actors = []) {
	return { tileProps: { getSize: () => ({ w, h }) }, actors };
}

test("TraversabilityCache validate size + dumpster cell (TraversabilityCache.cpp)", () => {
	const cache = new TraversabilityCache(mkMap(4, 3), {});
	cache.validateTraversabilityCacheSize();
	assert.equal(cache.traversabilityData.length, 4 * 3 + 1, "+1 spare cell");
});

test("TraversabilityCache update once per frame (TraversabilityCache.cpp)", () => {
	const cache = new TraversabilityCache(mkMap(4, 3), {});
	assert.equal(cache.update(), true);
	assert.equal(cache.update(), false, "already updated this frame");
	cache.markNewFrame();
	assert.equal(cache.update(), true);
});

test("TraversabilityCache getCell bounds (TraversabilityCache.cpp)", () => {
	const cache = new TraversabilityCache(mkMap(4, 3), {});
	cache.update();
	assert.equal(cache.getCell(0, 0), 0);
	assert.equal(cache.getCell(-1, 0), 0, "out of bounds");
	assert.equal(cache.getCell(99, 99), 0, "out of bounds");
});

test("TraversabilityCache solid actor marks cells (TraversabilityCache.cpp)", () => {
	// solid actor: valid for NO_DEAD|NO_UNSCHEDULED, not ONLY_BUMPABLE.
	const actor = {
		Pos: { x: 32, y: 24 },
		circleSize: 1,
		validTarget: (flags) => !(flags & 0x40000000),
	};
	const cache = new TraversabilityCache(mkMap(4, 3, [actor]), {});
	cache.update();
	let solid = 0;
	for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) if (cache.getCell(x, y) > 0) solid++;
	assert.ok(solid >= 1, "actor footprint marked");
});
