// EffectQueue timing-mode law — the duration state machine from
// EffectQueue.cpp (first-apply PrepareDuration, delayed onset → triggered
// mode, expiry → JUST_EXPIRED tombstone, Cleanup sweep) exercised with a
// synthetic counter handler so no disc assets or stat system are involved.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	delayType,
	EffectQueue,
	FX_DURATION,
	FX_RESULT,
	needPrepare,
	prepareDuration,
	triggeredEffect,
} from "@grb/sim";

const TPS = 15; // DEFAULT_TICKS_PER_SEC (Interface.h:101)
const game = (gameTime) => ({ gameTime, time: { ticksPerSec: TPS } });

/** Counting handler that keeps the effect live (idempotent like GemRB's stat ops). */
function counter() {
	const calls = [];
	const handler = (_fx, _caster, _target, g) => {
		calls.push(g.gameTime);
		return FX_RESULT.APPLIED;
	};
	return { calls, handler };
}

test("prepareDuration: seconds → absolute GameTime ticks, 0-duration lives one tick", () => {
	const fx = { duration: 2 };
	prepareDuration(fx, 100, TPS); // Effect.cpp:181
	assert.equal(fx.duration, 100 + 2 * TPS);
	const zero = { duration: 0 };
	prepareDuration(zero, 100, TPS);
	assert.equal(zero.duration, 101); // ":1 + GameTime" — applied exactly once
});

test("timing tables: NeedPrepare / DelayType / TriggeredEffect match GemRB", () => {
	// fx_relative (EffectQueue.cpp:260); ABSOLUTE (0x1000) is out of range → false
	assert.equal(needPrepare(FX_DURATION.INSTANT_LIMITED), true); // 0
	assert.equal(needPrepare(FX_DURATION.DELAY_LIMITED), true); // 3
	assert.equal(needPrepare(FX_DURATION.DELAY_PERMANENT), true); // 4
	assert.equal(needPrepare(FX_DURATION.DELAY_LIMITED_PENDING), false); // 6
	assert.equal(needPrepare(FX_DURATION.INSTANT_LIMITED_TICKS), true); // 10
	assert.equal(needPrepare(FX_DURATION.ABSOLUTE), false); // :263-266 bounds-check
	// DelayType masks & 0xff (:279-282): ABSOLUTE reads as mode 0 → Duration
	assert.equal(delayType(FX_DURATION.ABSOLUTE), "duration");
	assert.equal(delayType(FX_DURATION.DELAY_PERMANENT), "delayed");
	assert.equal(delayType(FX_DURATION.PERMANENT_UNSAVED), "permanent");
	// fx_triggered (:290-294): the round-3 transitions
	assert.equal(triggeredEffect(FX_DURATION.DELAY_LIMITED), FX_DURATION.INSTANT_LIMITED); // 3→0
	assert.equal(triggeredEffect(FX_DURATION.DELAY_PERMANENT), FX_DURATION.INSTANT_PERMANENT); // 4→1
	assert.equal(triggeredEffect(FX_DURATION.DELAY_UNSAVED), FX_DURATION.PERMANENT_UNSAVED); // 5→8
});

test("DELAY_PERMANENT (4): onset fires at GameTime, then re-applies every tick as mode 1", () => {
	const { calls, handler } = counter();
	const queue = new EffectQueue({ 500: handler }, {});
	const fx = { opcode: 500, timingMode: FX_DURATION.DELAY_PERMANENT, duration: 30 }; // 30 s
	queue.applyEffectOnTarget(fx, {}, game(100)); // onset = 100 + 30*15 = 550
	assert.equal(queue.effects.length, 1);
	assert.deepEqual(calls, []); // not applied yet — :1200-1202

	queue.refresh(game(549));
	assert.deepEqual(calls, []);
	queue.refresh(game(550)); // onset reached
	assert.equal(calls.length, 1);
	assert.equal(fx.timingMode, FX_DURATION.INSTANT_PERMANENT); // :1210 4→1
	queue.refresh(game(551)); // RefreshEffects re-applies live effects (:1240 APPLIED path)
	assert.equal(calls.length, 2);
	assert.equal(queue.effects.length, 1); // permanent: never expires
});

test("DELAY_LIMITED (3): onset from Duration, then SecondaryDelay re-prepared", () => {
	const { calls, handler } = counter();
	const queue = new EffectQueue({ 500: handler }, {});
	const fx = { opcode: 500, timingMode: FX_DURATION.DELAY_LIMITED, duration: 30 };
	queue.applyEffectOnTarget(fx, {}, game(100)); // onset = 550, SecondaryDelay = 30 s
	assert.equal(fx.secondaryDelay, 30); // :1170-1171
	assert.equal(fx.duration, 550); // onset absolute (:1192)

	queue.refresh(game(550)); // fires: Duration = SecondaryDelay → PrepareDuration again
	assert.equal(fx.timingMode, FX_DURATION.INSTANT_LIMITED); // :1210 3→0
	assert.equal(fx.duration, 550 + 30 * TPS); // :1204-1209 → expires at 1000
	assert.equal(calls.length, 1);

	queue.refresh(game(999));
	assert.equal(calls.length, 2); // still live (Duration type, :1212 > GameTime)
	// TriggeredEffect(3) = INSTANT_LIMITED (:1210); refresh passes have
	// first_apply = 0, so the mode is never re-prepared into ABSOLUTE — it
	// lives on with its absolute Duration exactly like a prepared mode 0.
	assert.equal(fx.timingMode, FX_DURATION.INSTANT_LIMITED);
	queue.refresh(game(1000)); // expiry pass: handler still runs (:1214 comment)
	assert.equal(calls.length, 3);
	assert.equal(fx.timingMode, FX_DURATION.JUST_EXPIRED); // :1212-1216 tombstone
	assert.equal(queue.effects.length, 1); // Cleanup hasn't run yet
	queue.cleanup();
	assert.equal(queue.effects.length, 0); // :446-453 sweep
});

test("INSTANT_LIMITED (0): converts to ABSOLUTE, 0-duration applies exactly once", () => {
	const { calls, handler } = counter();
	const queue = new EffectQueue({ 500: handler }, {});
	const zero = { opcode: 500, timingMode: FX_DURATION.INSTANT_LIMITED, duration: 0 };
	queue.applyEffectOnTarget(zero, {}, game(0));
	assert.equal(zero.timingMode, FX_DURATION.ABSOLUTE); // :1172-1174
	assert.equal(zero.duration, 1); // (0 ? 0 : 1) + 0 — :1192/Effect.cpp:181
	assert.equal(calls.length, 1); // applied now; expires at GameTime ≥ 1

	queue.refresh(game(1)); // expiry pass applies one last time
	assert.equal(calls.length, 2);
	assert.equal(zero.timingMode, FX_DURATION.JUST_EXPIRED);
});

test("opcode result NOT_APPLIED (damage law) → tombstone, never persisted", () => {
	// FXOpcodes.cpp:1412: fx_damage returns FX_NOT_APPLIED — "doesn't stick".
	const queue = new EffectQueue({ 12: () => FX_RESULT.NOT_APPLIED }, {});
	const fx = { opcode: 12, timingMode: FX_DURATION.INSTANT_PERMANENT, duration: 0 };
	const res = queue.applyEffectOnTarget(fx, {}, game(0));
	assert.equal(res, FX_RESULT.NOT_APPLIED);
	assert.equal(fx.timingMode, FX_DURATION.JUST_EXPIRED); // :1250-1257
	assert.equal(queue.effects.length, 0); // applyEffectOnTarget drop rule
});

test("cleanup sweeps ONLY JUST_EXPIRED; removeEffect drops by reference", () => {
	const keep = { opcode: 500, timingMode: FX_DURATION.PERMANENT_UNSAVED, duration: 0 };
	const gone = { opcode: 500, timingMode: FX_DURATION.JUST_EXPIRED, duration: 0 };
	const queue = new EffectQueue({}, {});
	queue.addEffect(keep);
	queue.addEffect(gone); // EffectQueue.cpp:407 bare push
	assert.equal(queue.effects.length, 2);
	queue.cleanup();
	assert.deepEqual(queue.effects, [keep]); // :446-453 filters JUST_EXPIRED only
	assert.equal(queue.removeEffect(keep), true); // :415-423
	assert.equal(queue.removeEffect(keep), false);
	assert.equal(queue.effects.length, 0);
});
