// r1844 — `CachedActorsState` (TraversabilityCache.h:132; its methods are TraversabilityCache.cpp:68–320).
// batch68-traversability.test.js drives the whole class through update() and asserts
// the resulting token grid; this file pins the parallel-vector state machine the grid
// is built from, so each helper names its own law instead of hiding behind update().
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { TraversabilityCache } from "../src/core/TraversabilityCache.js";
import { GA, Point } from "../src/index.js";

function mkCache(w = 4, h = 3) {
	return new TraversabilityCache({ tileProps: { getSize: () => ({ w, h }) }, actors: [] }, {});
}

/** An actor whose two validTarget questions can be answered independently. */
function mkActor(x, y, { bumpable = true, alive = true, size = 1 } = {}) {
	return {
		Pos: new Point(x, y),
		bumpable,
		alive,
		getSizeCategory() {
			return this.size;
		},
		size,
		validTarget(flags) {
			if (flags & GA.ONLY_BUMPABLE) return this.bumpable;
			return this.alive;
		},
	};
}

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			const levelName = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(`${levelName} [${m.owner ?? ""}] ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

test("CachedActorsState flag bits are independent and read back as booleans (:159–177)", () => {
	const state = mkCache().cachedActorsState;
	state.setIsBumpable(0, true);
	assert.deepEqual([state.getIsBumpable(0), state.getIsAlive(0)], [true, false]);
	state.setIsAlive(0, true);
	assert.deepEqual([state.getIsBumpable(0), state.getIsAlive(0)], [true, true]);
	state.setIsBumpable(0, false);
	assert.deepEqual([state.getIsBumpable(0), state.getIsAlive(0)], [false, true]);
	state.setIsAlive(0, false);
	assert.deepEqual([state.getIsBumpable(0), state.getIsAlive(0)], [false, false]);
	// Values are coerced, not stored raw (Number(value) in the upstream expression).
	state.setIsAlive(0, 1);
	assert.equal(state.getIsAlive(0), true);
});

test("addCachedActorState snapshots pos/size, asks both validTarget questions (:68–84)", () => {
	const game = { tag: "game" };
	const asked = [];
	const actor = mkActor(8, 6, { size: 2 });
	actor.validTarget = (flags, a, g) => {
		asked.push([flags, a, g]);
		return !(flags & GA.ONLY_BUMPABLE);
	};
	actor.Pos.x = 8;
	const state = mkCache().cachedActorsState;
	const index = state.addCachedActorState(actor, game);
	assert.equal(index, 0);
	assert.equal(state.actor[0], actor);
	assert.deepEqual([state.pos[0].x, state.pos[0].y], [8, 6]);
	assert.notEqual(state.pos[0], actor.Pos, "the cached position is a copy");
	assert.equal(state.sizeCategory[0], 2);
	assert.deepEqual(asked, [
		[GA.ONLY_BUMPABLE, null, game],
		[GA.NO_DEAD | GA.NO_UNSCHEDULED, null, game],
	]);
	assert.deepEqual([state.getIsBumpable(0), state.getIsAlive(0)], [false, true]);
	actor.Pos.x = 40;
	assert.equal(state.pos[0].x, 8, "later actor movement does not rewrite the cache");
});

test("addCachedActorState refuses a null actor, logs it and answers -1 (:68–72, rule 12)", () => {
	const state = mkCache().cachedActorsState;
	const { lines, result } = captureLogs(() => state.addCachedActorState(null, {}));
	assert.equal(result, -1);
	assert.equal(state.actor.length, 0);
	assert.ok(
		lines.some((m) => m.includes("ERROR") && m.includes("Cannot cache a null actor")),
		`missing log in ${JSON.stringify(lines)}`,
	);
});

test("getCellStateFromFlags maps the two flags onto the three cell tokens (:302–320)", () => {
	const state = mkCache().cachedActorsState;
	state.flags[0] = 0;
	// CELL_STATES[alive * (bumpable + 1)]: a dead actor is token 0 whatever its
	// bumpability, a live solid actor is 15 and a live bumpable one 1 (h:54–56).
	for (const [alive, bumpable, expected] of [
		[false, false, 0],
		[false, true, 0],
		[true, false, 15],
		[true, true, 1],
	]) {
		state.setIsAlive(0, alive);
		state.setIsBumpable(0, bumpable);
		assert.equal(state.getCellStateFromFlags(0), expected, `alive=${alive} bumpable=${bumpable}`);
	}
});

test("markNewPosition stamps the footprint, then clears it and the dumpster cell survives (:104–130)", () => {
	const state = mkCache(4, 3).cachedActorsState;
	const index = state.addCachedActorState(mkActor(32, 24, { bumpable: false }));
	const data = new Uint8Array(4 * 3 + 1);
	data[12] = 77; // the +1 dumpster cell (ValidateTraversabilityCacheSize)
	state.markNewPosition(index, data, 4);
	const stamped = Array.from(data.slice(0, 12)).filter((v) => v === 15).length;
	assert.ok(stamped >= 1, "the solid token was stamped");
	assert.equal(data[12], 77, "the dumpster cell is out of reach");
	assert.deepEqual(state.actor.length, 1, "the probe entry is erased again");

	state.clearOldPosition(index, data, 4);
	assert.deepEqual(Array.from(data.slice(0, 12)), new Array(12).fill(0));
	assert.equal(data[12], 77);
});

test("markNewPosition(updateSelf) copies the new flags/pos/size onto the cached slot (:104–130)", () => {
	const state = mkCache(8, 8).cachedActorsState;
	const actor = mkActor(8, 6, { bumpable: false, alive: true, size: 1 });
	const index = state.addCachedActorState(actor);
	const data = new Uint8Array(8 * 8 + 1);
	actor.Pos = new Point(24, 6);
	actor.size = 2;
	actor.validTarget = (flags) => (flags & GA.ONLY_BUMPABLE ? true : false);
	state.markNewPosition(index, data, 8, true);
	assert.equal(state.actor.length, 1, "the added entry is erased, updateSelf works in place");
	assert.deepEqual([state.pos[0].x, state.pos[0].y], [24, 6]);
	assert.equal(state.sizeCategory[0], 2);
	assert.deepEqual([state.getIsBumpable(0), state.getIsAlive(0)], [true, false]);
});

test("updateNewState refreshes flags/pos/size in place without touching the grid (:132–139)", () => {
	const state = mkCache().cachedActorsState;
	const actor = mkActor(8, 6, { bumpable: false, alive: true, size: 1 });
	const index = state.addCachedActorState(actor);
	actor.alive = false;
	actor.size = 2;
	actor.Pos = new Point(24, 6);
	state.updateNewState(index, {});
	assert.equal(state.actor.length, 1);
	assert.deepEqual([state.getIsBumpable(0), state.getIsAlive(0)], [false, false]);
	assert.equal(state.sizeCategory[0], 2);
	assert.deepEqual([state.pos[0].x, state.pos[0].y], [24, 6]);
});

test("erase/clear drop the parallel vectors together (:277–291)", () => {
	const state = mkCache().cachedActorsState;
	const a = mkActor(8, 6);
	const b = mkActor(24, 6, { bumpable: false });
	const c = mkActor(40, 6, { alive: false });
	for (const actor of [a, b, c]) state.addCachedActorState(actor);
	state.erase(1);
	assert.deepEqual(state.actor, [a, c]);
	assert.deepEqual(
		state.pos.map((p) => p.x),
		[8, 40],
	);
	assert.deepEqual(state.sizeCategory, [1, 1]);
	assert.equal(state.flags.length, 2);
	state.clear();
	assert.deepEqual(
		[state.actor.length, state.pos.length, state.flags.length, state.sizeCategory.length],
		[0, 0, 0, 0],
	);
});

test("emplaceBack appends another state's four vectors in order (:293–300)", () => {
	const target = mkCache().cachedActorsState;
	const source = mkCache().cachedActorsState;
	const a = mkActor(8, 6);
	target.addCachedActorState(a);
	const b = mkActor(24, 6, { bumpable: false });
	const c = mkActor(40, 6, { alive: false });
	source.addCachedActorState(b);
	source.addCachedActorState(c);
	target.emplaceBack(source);
	assert.deepEqual(target.actor, [a, b, c]);
	assert.deepEqual(
		target.pos.map((p) => p.x),
		[8, 24, 40],
	);
	assert.deepEqual(target.sizeCategory, [1, 1, 1]);
	assert.deepEqual(
		[target.getIsAlive(0), target.getIsAlive(1), target.getIsAlive(2)],
		[true, true, false],
	);
	assert.equal(target.actor.length, 3, "the source is untouched");
	assert.equal(source.actor.length, 2);
});
