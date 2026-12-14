// SPDX-License-Identifier: GPL-2.0-or-later
// Pins characters/stat-modifiers.md: the MOD_* arithmetic of Actor::NewStat
// (Actor.cpp:3404–3457), SetBase's bonus carry (Actor.cpp:2555–2570), ClampStat's
// one-sided clamp (Actor.cpp:2505–2522) and the out-of-range reads (:441–460, :2545).
import assert from "node:assert/strict";
import test from "node:test";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

const STAT = IE.IE_STR;

/** The per-actor tables these methods read, on the real prototype: no services, no game data. */
function stats(base = 10, modified = base) {
	const actor = Object.create(Actor.prototype);
	actor.BaseStats = new Array(256).fill(0);
	actor.Modified = new Array(256).fill(0);
	actor.maximumValues = new Array(256).fill(0);
	actor.pcfRegistry = new Map();
	actor.InternalFlags = 0;
	actor.getName = () => "Tester"; // only the error paths use it
	actor.BaseStats[STAT] = base;
	actor.Modified[STAT] = modified;
	return actor;
}
const call = (name, actor, ...args) => Actor.prototype[name].call(actor, ...args);

test("each MOD type computes its value off the base and returns the delta", () => {
	const cases = [
		// type, modifier, expected Modified, id of the MOD_* constant
		[0, 5, 15], // ADDITIVE: Modified + v
		[1, 5, 5], // ABSOLUTE: v
		[2, 50, 5], // PERCENT: Base * 50 / 100, a replacement, not a delta
		[3, 3, 30], // MULTIPLICATIVE: Base * v
		[4, 3, 3], // DIVISIVE: Base / v, truncated
		[5, 3, 1], // MODULUS: Base % v
		[6, 0, 0], // LOGAND: Base && v
		[6, 4, 1],
		[7, 0, 1], // LOGOR: Base || v
		[8, 6, 2], // BITAND: Base & v
		[9, 5, 15], // BITOR: Base | v
		[10, 0, 0], // INVERSE: !Base
	];
	for (const [type, value, expected] of cases) {
		const actor = stats(10);
		const delta = call("newStat", actor, STAT, value, type);
		assert.equal(actor.Modified[STAT], expected, `type ${type} value ${value}`);
		assert.equal(delta, expected - 10, `delta for type ${type}`);
		assert.equal(actor.BaseStats[STAT], 10, `type ${type} leaves the base alone`);
	}
});

test("a zero divisor and an unknown type change nothing and report no delta", () => {
	for (const [type, value] of [
		[4, 0], // DIVISIVE by zero
		[5, 0], // MODULUS by zero
		[99, 1], // no such MOD type
	]) {
		const actor = stats(10);
		assert.equal(call("newStat", actor, STAT, value, type), 0);
		assert.equal(actor.Modified[STAT], 10);
	}
});

test("SetBase carries the current bonus into the modified value", () => {
	const actor = stats(10, 14); // +4 from somewhere
	call("setBase", actor, STAT, 20);
	assert.equal(actor.BaseStats[STAT], 20);
	assert.equal(actor.Modified[STAT], 24);
	// A lower base carries the same +4 with it.
	call("setBase", actor, STAT, 12);
	assert.equal(actor.BaseStats[STAT], 12);
	assert.equal(actor.Modified[STAT], 16);
});

test("clamping is one-sided: only a positive value above the maximum is capped", () => {
	const actor = stats(10);
	actor.maximumValues[STAT] = 25;
	call("setStat", actor, STAT, 30, 0);
	assert.equal(actor.Modified[STAT], 25);
	// 0xffffffff reads as -1 signed, so the `(signed) value > 0` guard skips the clamp:
	// upstream lets subtraction underflow into a huge ieDword.
	call("setStat", actor, STAT, 0xffffffff, 0);
	assert.equal(actor.Modified[STAT], 0xffffffff);
	// IE_SANCTUARY is a bit field and never clamps.
	actor.maximumValues[IE.IE_SANCTUARY] = 25;
	call("setStat", actor, IE.IE_SANCTUARY, 0x20000, 0);
	assert.equal(actor.Modified[IE.IE_SANCTUARY], 0x20000);
});

test("an out-of-range stat index reads 0xffff from the base and 0 from the modified", () => {
	const actor = stats(10);
	assert.equal(call("getBase", actor, 300), 0xffff);
	assert.equal(call("getStat", actor, 300), 0);
	assert.equal(call("getBase", actor, STAT), 10);
});

test("SetBaseBit refreshes the modified value through the same carry", () => {
	const actor = stats(0, 0);
	call("setBaseBit", actor, IE.IE_STATE_ID, IE.STATE_HASTED, true);
	assert.equal(actor.BaseStats[IE.IE_STATE_ID] & IE.STATE_HASTED, IE.STATE_HASTED);
	assert.equal(actor.Modified[IE.IE_STATE_ID] & IE.STATE_HASTED, IE.STATE_HASTED);
	call("setBaseBit", actor, IE.IE_STATE_ID, IE.STATE_HASTED, false);
	assert.equal(actor.BaseStats[IE.IE_STATE_ID] & IE.STATE_HASTED, 0);
	assert.equal(actor.Modified[IE.IE_STATE_ID] & IE.STATE_HASTED, 0);
});
