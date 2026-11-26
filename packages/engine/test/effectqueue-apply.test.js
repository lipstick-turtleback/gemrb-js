// Wave-3 faithful port pins: EffectQueue.ApplyEffect dispatch (round 326).
// The timing transition (first-apply preparation, delayed trigger, duration
// expiry), resistance gate, targetless gate, opcode dispatch + result handling.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	EFFECT_FLAGS,
	Effect,
	EffectQueue,
	FX_DURATION,
	FX_RESULT,
	isEquipped,
	needPrepare,
} from "../src/index.js";

const fx = (o) => Object.assign(new Effect(), o);
const desc = (fn, flags = 0) => ({ flags, fn, strref: 100 });

test("needPrepare/isEquipped tables (EffectQueue.cpp:250–264)", () => {
	assert.ok(needPrepare(FX_DURATION.INSTANT_LIMITED));
	assert.ok(needPrepare(FX_DURATION.DELAY_LIMITED));
	assert.ok(!needPrepare(FX_DURATION.INSTANT_PERMANENT));
	assert.ok(needPrepare(FX_DURATION.INSTANT_LIMITED_TICKS));
	assert.ok(isEquipped(FX_DURATION.INSTANT_WHILE_EQUIPPED));
	assert.ok(!isEquipped(FX_DURATION.INSTANT_LIMITED));
});

test("ApplyEffect early exits (EffectQueue.cpp:1129–1138)", () => {
	const q = new EffectQueue();
	assert.equal(
		q.applyEffect(null, fx({ TimingMode: FX_DURATION.JUST_EXPIRED })),
		FX_RESULT.NOT_APPLIED,
	);
	const big = fx({ Opcode: 999, TimingMode: FX_DURATION.INSTANT_LIMITED });
	assert.equal(q.applyEffect(null, big), FX_RESULT.NOT_APPLIED);
	assert.equal(big.TimingMode, FX_DURATION.JUST_EXPIRED);
});

test("ApplyEffect first-apply: position + stat-based chance (EffectQueue.cpp:1142–1153)", () => {
	const q = new EffectQueue({ getOpcodeDesc: () => desc(() => FX_RESULT.APPLIED) });
	q.setOwner({ Type: 0, getSafeStat: (s) => (s === 50 ? 75 : 0) });
	const target = { Pos: { x: 5, y: 6 }, fxqueue: new EffectQueue() };
	const f = fx({
		Opcode: 12,
		TimingMode: FX_DURATION.INSTANT_PERMANENT,
		ProbabilityRangeMin: 100,
		ProbabilityRangeMax: 50,
	});
	f.Pos.invalidate();
	q.applyEffect(target, f, 1, 0);
	assert.equal(f.FirstApply, 0, "cleared after dispatch");
	assert.ok(f.Pos.equals({ x: 5, y: 6 }), "position set");
	assert.equal(f.ProbabilityRangeMin, 0);
	assert.equal(f.ProbabilityRangeMax, 75, "stat-based chance");
});

test("ApplyEffect resistance gate (EffectQueue.cpp:1155–1161)", () => {
	const q = new EffectQueue();
	q.checkResistances = () => FX_RESULT.NOT_APPLIED; // spy on the method
	const f = fx({ Opcode: 12, TimingMode: FX_DURATION.INSTANT_LIMITED });
	const res = q.applyEffect({}, f, 1, 1);
	assert.equal(res, FX_RESULT.NOT_APPLIED);
	assert.equal(f.TimingMode, FX_DURATION.JUST_EXPIRED);
});

test("ApplyEffect duration preparation: INSTANT_LIMITED → ABSOLUTE (EffectQueue.cpp:1169–1192)", () => {
	const q = new EffectQueue({
		getGameTime: () => 100,
		getOpcodeDesc: () => desc(() => FX_RESULT.APPLIED),
	});
	const f = fx({ Opcode: 12, TimingMode: FX_DURATION.INSTANT_LIMITED, Duration: 5 });
	q.applyEffect({}, f, 1, 0);
	assert.equal(f.TimingMode, FX_DURATION.ABSOLUTE, "INSTANT_LIMITED → ABSOLUTE");
	assert.equal(f.Duration, 5 * 15 + 100, "PrepareDuration ×15 + gametime");
	assert.equal(f.SecondaryDelay, 5, "delay saved");
	// INSTANT_LIMITED_TICKS → inTicks (no ×15)
	const t = fx({ Opcode: 12, TimingMode: FX_DURATION.INSTANT_LIMITED_TICKS, Duration: 5 });
	q.applyEffect({}, t, 1, 0);
	assert.equal(t.Duration, 5 + 100, "ticks: no ×15");
});

test("ApplyEffect delayed trigger + duration expiry (EffectQueue.cpp:1196–1218)", () => {
	const q = new EffectQueue({
		getGameTime: () => 100,
		getOpcodeDesc: () => desc(() => FX_RESULT.APPLIED),
	});
	// delayed not yet triggered
	const d = fx({ Opcode: 12, TimingMode: FX_DURATION.DELAY_LIMITED, Duration: 200 });
	assert.equal(q.applyEffect({}, d, 0, 0), FX_RESULT.NOT_APPLIED, "200 > 100 not triggered");
	// delayed triggered → INSTANT_LIMITED
	const d2 = fx({
		Opcode: 12,
		TimingMode: FX_DURATION.DELAY_LIMITED,
		Duration: 50,
		SecondaryDelay: 0,
	});
	q.applyEffect({}, d2, 0, 0);
	assert.equal(d2.TimingMode, FX_DURATION.INSTANT_LIMITED, "triggered");
	// duration expired
	const e = fx({ Opcode: 12, TimingMode: FX_DURATION.ABSOLUTE, Duration: 50 });
	q.applyEffect({}, e, 0, 0);
	assert.equal(e.TimingMode, FX_DURATION.JUST_EXPIRED, "50 <= 100 expired");
});

test("ApplyEffect opcode dispatch + result handling (EffectQueue.cpp:1226–1283)", () => {
	// unknown opcode → ABORT
	const q0 = new EffectQueue({ getOpcodeDesc: () => null });
	assert.equal(
		q0.applyEffect({}, fx({ Opcode: 12, TimingMode: FX_DURATION.INSTANT_LIMITED })),
		FX_RESULT.ABORT,
	);
	// targetless without NO_ACTOR → NOT_APPLIED
	const q1 = new EffectQueue({ getOpcodeDesc: () => desc(() => FX_RESULT.APPLIED, 0) });
	assert.equal(
		q1.applyEffect(null, fx({ Opcode: 12, TimingMode: FX_DURATION.INSTANT_LIMITED })),
		FX_RESULT.NOT_APPLIED,
	);
	// targetless WITH NO_ACTOR → dispatches
	const q2 = new EffectQueue({
		getOpcodeDesc: () => desc(() => FX_RESULT.APPLIED, EFFECT_FLAGS.NO_ACTOR),
	});
	assert.equal(
		q2.applyEffect(null, fx({ Opcode: 12, TimingMode: FX_DURATION.INSTANT_LIMITED })),
		FX_RESULT.APPLIED,
	);
	// ABORT result → JUST_EXPIRED
	const q3 = new EffectQueue({ getOpcodeDesc: () => desc(() => FX_RESULT.ABORT) });
	const f3 = fx({ Opcode: 12, TimingMode: FX_DURATION.INSTANT_LIMITED, Duration: 1000 });
	q3.applyEffect({}, f3, 0, 0);
	assert.equal(f3.TimingMode, FX_DURATION.JUST_EXPIRED);
	// PERMANENT result + INSTANT_PERMANENT → JUST_EXPIRED
	const q4 = new EffectQueue({ getOpcodeDesc: () => desc(() => FX_RESULT.PERMANENT) });
	const f4 = fx({ Opcode: 12, TimingMode: FX_DURATION.INSTANT_PERMANENT });
	q4.applyEffect({}, f4, 0, 0);
	assert.equal(f4.TimingMode, FX_DURATION.JUST_EXPIRED);
	// APPLIED result keeps duration mode
	const q5 = new EffectQueue({ getOpcodeDesc: () => desc(() => FX_RESULT.APPLIED) });
	const f5 = fx({ Opcode: 12, TimingMode: FX_DURATION.INSTANT_LIMITED, Duration: 1000 });
	q5.applyEffect({}, f5, 0, 0);
	assert.equal(f5.TimingMode, FX_DURATION.INSTANT_LIMITED);
});

test("ApplyEffect SF_LIMIT_EFFECT_STACKING skip (EffectQueue.cpp:1255–1262)", () => {
	let executed = false;
	const q = new EffectQueue({
		getOpcodeDesc: () =>
			desc(() => {
				executed = true;
				return FX_RESULT.APPLIED;
			}),
	});
	// The stacking probe runs on the TARGET's queue (EffectQueue.cpp:1259).
	const target = { fxqueue: { hasOpcodeWithSource: () => true } };
	const f = fx({
		Opcode: 12,
		TimingMode: FX_DURATION.INSTANT_LIMITED,
		Duration: 1000,
		SavingThrowType: 0x800000,
	});
	const res = q.applyEffect(target, f, 0, 0);
	assert.equal(res, FX_RESULT.APPLIED);
	assert.ok(!executed, "stacking limit skips execution");
	assert.equal(f.TimingMode, FX_DURATION.INSTANT_LIMITED, "kept around");
});
