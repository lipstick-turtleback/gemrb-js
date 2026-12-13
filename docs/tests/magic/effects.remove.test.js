// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/effects.md §2 "The static timing tables": the two readers of the
// mode word that a table row alone cannot show, and the deadline clamp.
//  - RemoveAllEffects(resref, timing) (EffectQueue.cpp:1473–1500) is opcode 0x141's engine side
//    (FXOpcodes.cpp:8199). Below MAX_TIMING_MODE the byte names one exact mode; MAX_TIMING_MODE
//    itself (and anything else) means every mode of that SourceRef; +1 means mode 2 *alone* —
//    deliberately not fx_equipped's {2,5,8} ("IsEquipped excludes too many to match ee's opcode
//    321"); +2 means every mode but 2 and 9. The opcode truncates Parameter2 to an ieByte before
//    the mode is chosen, so Parameter2 250 selects mode 6.
//  - RemoveExpiredEffects (EffectQueue.cpp:1626–1631) clamps gameTime + futuretime to 0xFFFFFFFF
//    when the sum wraps, so a wrapped deadline expires everything due rather than nothing.
// The mode tables themselves are literal vectors in effects.records.test.js; this file uses the
// mode word only as the selector it is.
import assert from "node:assert/strict";
import test from "node:test";
import {
	buildFxOpcodes,
	Effect,
	EffectQueue,
	FX_DURATION,
	FX_RESULT,
	MAX_TIMING_MODE,
} from "../../../packages/engine/src/index.js";

/** An effect in one timing mode, with the override resolving to an opcode no record uses. */
function mode(timingMode, opcode = 0) {
	const fx = new Effect();
	fx.Opcode = opcode;
	fx.TimingMode = timingMode;
	return fx;
}

/** A queue whose every live mode carries `source`, plus one mode-2 record from another source. */
function sourcedQueue(source) {
	const q = new EffectQueue({ roll: () => 0, resolveEffect: () => -1, getGameTime: () => 1000 });
	for (let m = 0; m < FX_DURATION.JUST_EXPIRED; m++) {
		const fx = mode(m);
		fx.SourceRef = source;
		q.effects.push(fx);
	}
	const foreign = mode(2);
	foreign.SourceRef = "SPWI999";
	q.effects.push(foreign);
	return q;
}
const tombstoned = (q) =>
	q.effects.filter((fx) => fx.TimingMode === FX_DURATION.JUST_EXPIRED).length;

test("op 321 selects modes by its timing byte, and 'equipping' there is mode 2 alone", () => {
	const SRC = "SPWI304";
	// timing < MAX_TIMING_MODE: an exact mode match (EffectQueue.cpp:1477–1478).
	const exact = sourcedQueue(SRC);
	exact.removeAllEffectsByResource(SRC, 3);
	assert.equal(tombstoned(exact), 1);
	assert.equal(exact.effects[3].TimingMode, FX_DURATION.JUST_EXPIRED);
	// MAX_TIMING_MODE + 0: "mode 0 or anything else means remove all effects that match".
	const all = sourcedQueue(SRC);
	all.removeAllEffectsByResource(SRC, MAX_TIMING_MODE);
	assert.equal(tombstoned(all), FX_DURATION.JUST_EXPIRED, "all eleven live modes of that source");
	assert.equal(all.effects.at(-1).TimingMode, 2, "the other source's mode 2 survives");
	// MAX_TIMING_MODE + 1 is *not* fx_equipped: only mode 2, never 5 or 8 (:1483–1486).
	const equipping = sourcedQueue(SRC);
	equipping.removeAllEffectsByResource(SRC, MAX_TIMING_MODE + 1);
	assert.equal(tombstoned(equipping), 1);
	assert.equal(equipping.effects[2].TimingMode, FX_DURATION.JUST_EXPIRED);
	// MAX_TIMING_MODE + 2: everything but the equipped (2) and after-bonuses (9) modes (:1489–1491).
	const timed = sourcedQueue(SRC);
	timed.removeAllEffectsByResource(SRC, MAX_TIMING_MODE + 2);
	assert.equal(tombstoned(timed), 9);
	for (const kept of [2, 9])
		assert.notEqual(timed.effects[kept].TimingMode, FX_DURATION.JUST_EXPIRED);
});

test("op 321's Parameter2 is truncated to a byte before the mode is chosen (FXOpcodes.cpp:8199)", () => {
	const SRC = "SPWI304";
	// 12 + 250 = 262, truncated to 6: an exact mode match, not "remove everything".
	const queue = sourcedQueue(SRC);
	const desc = buildFxOpcodes({}).find((d) => d.name === "RemoveEffectsByResource");
	const target = { fxqueue: queue, getStat: () => 0, services: {} };
	assert.equal(desc.fn(null, target, { Resource: SRC, Parameter2: 250 }), FX_RESULT.NOT_APPLIED);
	assert.equal(tombstoned(queue), 1);
	assert.equal(queue.effects[6].TimingMode, FX_DURATION.JUST_EXPIRED);
});

test("RemoveExpiredEffects clamps an overflowing deadline to 0xFFFFFFFF (EffectQueue.cpp:1626–1631)", () => {
	const scene = (gameTime) => {
		const q = new EffectQueue({
			roll: () => 0,
			resolveEffect: () => -1,
			getGameTime: () => gameTime,
		});
		const fx = mode(0);
		fx.Duration = 0xfffffffe;
		q.effects.push(fx);
		return { q, fx };
	};
	// 0xFFFFFFF0 + 0x0D is still a valid deadline, so the record outlives it.
	const roomy = scene(0xfffffff0);
	roomy.q.removeExpiredEffects(0x0d);
	assert.equal(roomy.fx.TimingMode, 0, "0xFFFFFFFE > 0xFFFFFFFD");
	// 0xFFFFFFF0 + 0x10 wraps, so upstream pins the deadline at 0xFFFFFFFF and everything due expires.
	const clamped = scene(0xfffffff0);
	clamped.q.removeExpiredEffects(0x10);
	assert.equal(clamped.fx.TimingMode, FX_DURATION.JUST_EXPIRED);
});
