// SPDX-License-Identifier: GPL-2.0-or-later
// Batch 68 — TraversabilityCache per-frame token grid (round 533).
// Pins ValidateTraversabilityCacheSize/Update/getCell (TraversabilityCache.cpp).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
	AreaMap,
	computeActorFootprint,
	GA,
	Point,
	SearchmapPoint,
	TraversabilityCache,
} from "../src/index.js";

function mkMap(w, h, actors = []) {
	return { tileProps: { getSize: () => ({ w, h }) }, actors };
}

function mkActor(x, y, { size = 1, alive = true, bumpable = true } = {}) {
	return {
		Pos: new Point(x, y),
		alive,
		bumpable,
		size,
		getSizeCategory() {
			return this.size;
		},
		validTarget(flags) {
			if (flags & GA.ONLY_BUMPABLE) return this.bumpable;
			return this.alive;
		},
	};
}

function advance(cache) {
	cache.markNewFrame();
	return cache.update();
}

test("TraversabilityCache validate size + dumpster cell (TraversabilityCache.cpp)", () => {
	const cache = new TraversabilityCache(mkMap(4, 3), {});
	cache.validateTraversabilityCacheSize();
	assert.equal(cache.traversabilityData.length, 4 * 3 + 1, "+1 spare cell");
});

test("TraversabilityCache update once per frame (TraversabilityCache.cpp)", () => {
	const actor = {
		Pos: { x: 16, y: 16 },
		circleSize: 1,
		getSizeCategory: () => 1,
		validTarget: () => true,
	};
	const cache = new TraversabilityCache(mkMap(4, 3, [actor]), {});
	assert.equal(cache.update(), true, "first update sees the new actor");
	assert.equal(cache.update(), false, "already updated this frame");
	cache.markNewFrame();
	// No actor changed since the last rebuild → no update (TraversabilityCache.cpp:201).
	assert.equal(cache.update(), false, "unchanged actors → no rebuild");
	// A map with no actors never updates: no new/updated/removed actors.
	const empty = new TraversabilityCache(mkMap(4, 3), {});
	assert.equal(empty.update(), false, "no actors → no change");
});

test("TraversabilityCache getCell bounds (TraversabilityCache.cpp)", () => {
	const cache = new TraversabilityCache(mkMap(4, 3), {});
	cache.validateTraversabilityCacheSize();
	assert.equal(cache.getCell(0, 0), 0);
	assert.equal(cache.getCell(-1, 0), 0, "out of bounds");
	assert.equal(cache.getCell(99, 99), 0, "out of bounds");
});

test("TraversabilityCache solid actor marks cells (TraversabilityCache.cpp)", () => {
	// solid actor: valid for NO_DEAD|NO_UNSCHEDULED, not ONLY_BUMPABLE.
	const actor = mkActor(32, 24, { bumpable: false });
	const cache = new TraversabilityCache(mkMap(4, 3, [actor]), {});
	cache.update();
	let solid = 0;
	for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) if (cache.getCell(x, y) > 0) solid++;
	assert.ok(solid >= 1, "actor footprint marked");
});

/**
 * The token law this file pins, written out here as the *expectation* rather than borrowed from
 * the engine (TraversabilityCache.cpp:141–260 + the cell-state table at :302–320): a live actor
 * adds ACTOR_TOKEN (bumpable) or SOLID_ACTOR_TOKEN, a dead one adds nothing, both over the
 * footprint `computeActorFootprint` describes. This used to call a second production walker,
 * which is exactly the duplicate the wave-10 audit flagged (w10-WORLD-4) — the cache must now be
 * the only builder, so the test spells the law out itself.
 */
function expectedGrid(map) {
	const size = map.tileProps.getSize();
	const grid = new Uint8Array(size.w * size.h);
	const tile = new SearchmapPoint();
	for (const actor of map.actors) {
		const alive = actor.validTarget(GA.NO_DEAD | GA.NO_UNSCHEDULED, null, map.game);
		if (!alive) continue;
		const token = actor.validTarget(GA.ONLY_BUMPABLE, null, map.game) ? 1 : 15;
		const footprint = computeActorFootprint(actor.Pos, actor.getSizeCategory(), size.w, size.h);
		for (let y = footprint.firstY; y <= footprint.lastY; y++) {
			tile.y = y;
			for (let x = footprint.firstX; x <= footprint.lastX; x++) {
				tile.x = x;
				if (footprint.covers(tile)) grid[y * size.w + x] += token;
			}
		}
	}
	return grid;
}

function assertMatchesSnapshot(cache, map) {
	const size = map.tileProps.getSize();
	assert.deepEqual(
		cache.getData().subarray(0, size.w * size.h),
		expectedGrid(map),
		"the cache's grid is the one builder of the token law (w10-WORLD-4)",
	);
	assert.equal(cache.getData().length, size.w * size.h + 1, "…plus the spare dumpster cell");
}

test("ComputeActorFootprint preserves ellipse, far-edge, clamp and empty-range law (:36–61, h:71–78)", () => {
	const footprint = computeActorFootprint(new Point(56, 42), 2, 8, 8);
	assert.deepEqual(
		[footprint.firstX, footprint.lastX, footprint.firstY, footprint.lastY, footprint.ellipseR],
		[2, 4, 2, 4, 1],
	);
	assert.equal(footprint.covers(new SearchmapPoint(4, 3)), true, "far column lies on ellipse");
	assert.equal(footprint.covers(new SearchmapPoint(3, 4)), true, "far row lies on ellipse");
	assert.equal(footprint.covers(new SearchmapPoint(4, 4)), false, "corner lies outside ellipse");
	assert.equal(
		footprint.covers(new SearchmapPoint(1, 3)),
		false,
		"near bound excludes previous cell",
	);

	const box = computeActorFootprint(new Point(8, 6), 1, 4, 3);
	assert.deepEqual([box.firstX, box.lastX, box.firstY, box.lastY, box.ellipseR], [0, 0, 0, 0, 0]);
	assert.equal(box.covers(new SearchmapPoint(0, 0)), true);
	assert.equal(box.covers(new SearchmapPoint(1, 0)), false);

	const empty = computeActorFootprint(new Point(-20, -20), 1, 4, 3);
	assert.deepEqual([empty.firstX, empty.lastX, empty.firstY, empty.lastY], [0, -2, 0, -2]);
	// The upstream unsigned range compare accepts this cell; the stamping loops skip the empty range.
	assert.equal(empty.covers(new SearchmapPoint(0, 0)), true);
});

test("incremental update preserves overlap tokens and dumpster data across every actor transition (:141–260)", () => {
	const a = mkActor(8, 6);
	const b = mkActor(8, 6, { bumpable: false });
	const c = mkActor(24, 6);
	const map = mkMap(8, 8, [a, b, c]);
	const cache = new TraversabilityCache(map, {});
	assert.equal(cache.update(), true);
	assert.equal(cache.getCell(0, 0), 16, "one bumpable plus one solid token");
	assert.equal(cache.getCell(1, 0), 1);
	cache.getData()[64] = 99;
	assert.equal(advance(cache), false, "unchanged actors do no work");
	assert.equal(cache.getData()[64], 99);

	b.Pos.x = 24;
	assert.equal(advance(cache), true, "move");
	assert.equal(cache.getCell(0, 0), 1, "only the removed solid token is subtracted");
	assert.equal(cache.getCell(1, 0), 16, "the existing bumpable token survives");
	assert.equal(cache.getData()[64], 99, "incremental update does not clear the dumpster cell");
	assertMatchesSnapshot(cache, map);

	b.alive = false;
	assert.equal(advance(cache), true, "alive to dead");
	assert.equal(cache.getCell(1, 0), 1);
	b.alive = true;
	b.bumpable = true;
	assert.equal(advance(cache), true, "dead to alive and solid to bumpable in one frame");
	assert.equal(cache.getCell(1, 0), 2, "combined flag transition stamps only once");
	b.bumpable = false;
	assert.equal(advance(cache), true, "bumpable to solid");
	assert.equal(cache.getCell(1, 0), 16);
	assertMatchesSnapshot(cache, map);

	map.actors = [b];
	assert.equal(advance(cache), true, "remove nonadjacent cached entries");
	assert.equal(cache.getCell(0, 0), 0);
	assert.equal(cache.getCell(1, 0), 15, "reverse-order erasure keeps the middle actor");
	assert.deepEqual(cache.cachedActorsState.actor, [b]);
	map.actors = [];
	assert.equal(advance(cache), true, "remove final actor");
	assert.equal(cache.getCell(1, 0), 0);
	assert.equal(cache.getData()[64], 99);
	assertMatchesSnapshot(cache, map);
});

test("one frame can remove, move and add actors while preserving cached-index order (:164–198,209–259)", () => {
	const a = mkActor(8, 6);
	const b = mkActor(24, 6, { bumpable: false });
	const c = mkActor(40, 6);
	const map = mkMap(8, 8, [a, b, c]);
	const cache = new TraversabilityCache(map, {});
	cache.update();
	const d = mkActor(8, 6);
	b.Pos.x = 56;
	map.actors = [d, b];
	assert.equal(advance(cache), true);
	assert.equal(cache.getCell(0, 0), 1, "new actor takes the removed actor's cell");
	assert.equal(cache.getCell(1, 0), 0, "moved actor clears its old cell");
	assert.equal(cache.getCell(2, 0), 0, "second removed actor clears its cell");
	assert.equal(cache.getCell(3, 0), 15, "moved solid actor stamps its new cell");
	assert.deepEqual(
		cache.cachedActorsState.actor,
		[b, d],
		"existing cached order precedes appended new actors",
	);
	assert.equal(advance(cache), false, "reordered map roster alone is not a state change");
	assertMatchesSnapshot(cache, map);
});

test("new dead actors are cached without tokens and revive at their current footprint (:172–175,225–229)", () => {
	const actor = mkActor(40, 6, { alive: false, bumpable: false });
	const map = mkMap(8, 8, [actor]);
	const cache = new TraversabilityCache(map, {});
	assert.equal(cache.update(), true);
	assert.equal(cache.getCell(2, 0), 0);
	assert.deepEqual(cache.cachedActorsState.actor, [actor]);
	actor.alive = true;
	assert.equal(advance(cache), true);
	assert.equal(cache.getCell(2, 0), 15);
	assertMatchesSnapshot(cache, map);
});

test("position and size changes replace the whole old footprint before flag handling (:214–223)", () => {
	const actor = mkActor(56, 42, { size: 2 });
	const map = mkMap(8, 8, [actor]);
	const cache = new TraversabilityCache(map, {});
	cache.update();
	assert.equal(cache.getCell(3, 3), 1);
	assert.equal(cache.getCell(4, 3), 1);
	assert.equal(cache.getCell(3, 4), 1);
	assert.equal(cache.getCell(4, 4), 0);

	actor.size = 1;
	assert.equal(advance(cache), true, "size-only update");
	assert.equal(cache.getCell(3, 3), 1);
	assert.equal(cache.getCell(4, 3), 0, "old far-edge cell cleared");
	assert.equal(cache.getCell(3, 4), 0);
	assertMatchesSnapshot(cache, map);

	actor.Pos = new Point(120, 90);
	actor.size = 2;
	actor.alive = false;
	actor.bumpable = false;
	assert.equal(advance(cache), true, "move, resize and flag changes together");
	assert.equal(cache.getCell(3, 3), 0, "old center cleared");
	assert.equal(cache.getCell(7, 7), 0, "dead actor stamps no new token");
	actor.alive = true;
	assert.equal(advance(cache), true);
	assert.equal(cache.getCell(7, 7), 15, "revived actor retains the new solid state");
	assert.equal(cache.getCell(3, 3), 0);
	assertMatchesSnapshot(cache, map);
});

test("cell tokens retain uint8_t wrap on addition and subtraction (h:53–56, cpp:99,119)", () => {
	const actors = Array.from({ length: 18 }, () => mkActor(8, 6, { bumpable: false }));
	const map = mkMap(4, 3, actors);
	const cache = new TraversabilityCache(map, {});
	cache.update();
	assert.equal(cache.getCell(0, 0), 14, "18 * 15 wraps to 14");
	actors.pop();
	assert.equal(advance(cache), true);
	assert.equal(cache.getCell(0, 0), 255, "subtraction wraps through zero");
	map.actors = [];
	assert.equal(advance(cache), true);
	assert.equal(cache.getCell(0, 0), 0, "all wrapped tokens cancel");
});

test("Map traversability accessors delegate to the canonical cache (Map.cpp:691–699)", () => {
	const cache = new TraversabilityCache(mkMap(4, 3), {});
	const map = { traversabilityCache: cache, tileProps: cache.map.tileProps };
	assert.equal(AreaMap.prototype.getTraversabilityCacheData.call(map), cache.getData());
	assert.equal(AreaMap.prototype.updateTraversabilityCache.call(map), false);
});

test("size and frame accessors expose the backing store contract (h:89–108)", () => {
	const map = mkMap(4, 3);
	const cache = new TraversabilityCache(map, {});
	assert.equal(cache.size(), 0);
	assert.equal(cache.hasUpdatedTraversabilityThisFrame(), false);
	assert.equal(cache.update(), false, "empty map has no actor change");
	assert.equal(cache.size(), 0, "no-change update does not allocate");
	assert.equal(cache.hasUpdatedTraversabilityThisFrame(), true);
	cache.markNewFrame();
	assert.equal(cache.hasUpdatedTraversabilityThisFrame(), false);
	map.actors.push(mkActor(8, 6));
	assert.equal(cache.update(), true);
	assert.equal(cache.size(), 13);
	assert.equal(cache.getData(), cache.traversabilityData);
});
