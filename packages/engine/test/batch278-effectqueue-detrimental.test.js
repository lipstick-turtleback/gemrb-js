// Round 655 (Batch 278): EffectQueue detrimental removal + effect iteration.
// Faithful pins for RemoveAllDetrimentalEffects (both overloads,
// EffectQueue.cpp:1535–1566) and GetNextEffect (EffectQueue.cpp:2205–2214).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	Effect,
	EffectQueue,
	FX_DURATION,
	FX_RESULT,
	makeEffectDesc,
	OpcodeRegistry,
} from "../src/index.js";

const fx = (o) => Object.assign(new Effect(), o);
// AddEffect copies into the queue (EffectQueue.cpp:407–415, r1505); hold the
// queue's own copy when asserting on a queued effect.
const add = (q, effect, insert = false) => {
	q.addEffect(effect, insert);
	return insert ? q.effects[0] : q.effects[q.effects.length - 1];
};

function detQueue() {
	const registry = new OpcodeRegistry();
	registry.registerOpcodes([makeEffectDesc("Curse", () => FX_RESULT.APPLIED)]);
	registry.init({ 12: "Curse" });
	return new EffectQueue({ resolveEffect: (ref) => registry.resolveEffect(ref) });
}

// Build a single live Curse effect and report whether the removal expired it.
function expires(p2, p1, current = 50) {
	const q = detQueue();
	const e = add(q, fx({ Opcode: 12, Parameter2: p2, Parameter1: p1 }));
	q.removeAllDetrimentalEffects(12, current);
	return e.TimingMode === FX_DURATION.JUST_EXPIRED;
}

test("RemoveAllDetrimentalEffects: mode 0/3 expire only negative modifiers (EffectQueue.cpp:1541–1544)", () => {
	for (const mode of [0, 3]) {
		assert.equal(expires(mode, -5), true, `mode ${mode}: negative is detrimental`);
		assert.equal(expires(mode, 0), false, `mode ${mode}: zero is a bonus, kept`);
		assert.equal(expires(mode, 5), false, `mode ${mode}: positive kept`);
	}
	// signed cast: 0xFFFFFFFF → -1 → detrimental
	assert.equal(expires(0, 0xffffffff), true, "0xFFFFFFFF reads as -1 (signed)");
});

test("RemoveAllDetrimentalEffects: mode 1/4 expire below current (EffectQueue.cpp:1545–1548)", () => {
	for (const mode of [1, 4]) {
		assert.equal(expires(mode, 30, 50), true, `mode ${mode}: 30 < 50 detrimental`);
		assert.equal(expires(mode, 50, 50), false, `mode ${mode}: 50 == current kept`);
		assert.equal(expires(mode, 60, 50), false, `mode ${mode}: 60 > current kept`);
	}
});

test("RemoveAllDetrimentalEffects: mode 2/5 expire below 100 percent (EffectQueue.cpp:1549–1552)", () => {
	for (const mode of [2, 5]) {
		assert.equal(expires(mode, 80), true, `mode ${mode}: 80% detrimental`);
		assert.equal(expires(mode, 100), false, `mode ${mode}: 100% kept`);
		assert.equal(expires(mode, 120), false, `mode ${mode}: 120% kept`);
	}
});

test("RemoveAllDetrimentalEffects: default mode always expires (EffectQueue.cpp:1553–1554)", () => {
	assert.equal(expires(99, 1000), true, "unknown mode is always detrimental");
	assert.equal(expires(6, 0), true);
});

test("RemoveAllDetrimentalEffects: only live effects of the opcode (EffectQueue.cpp:1537–1539)", () => {
	const q = detQueue();
	const delayed = add(
		q,
		fx({
			Opcode: 12,
			Parameter2: 0,
			Parameter1: -5,
			TimingMode: FX_DURATION.DELAY_LIMITED,
		}),
	);
	const otherOpcode = add(q, fx({ Opcode: 99, Parameter2: 0, Parameter1: -5 }));
	const detrimental = add(q, fx({ Opcode: 12, Parameter2: 0, Parameter1: -5 }));
	const beneficial = add(q, fx({ Opcode: 12, Parameter2: 0, Parameter1: 5 }));
	q.removeAllDetrimentalEffects(12, 50);
	assert.equal(delayed.TimingMode, FX_DURATION.DELAY_LIMITED, "not-live skipped");
	assert.equal(otherOpcode.TimingMode, FX_DURATION.INSTANT_LIMITED, "other opcode skipped");
	assert.equal(detrimental.TimingMode, FX_DURATION.JUST_EXPIRED, "detrimental expired");
	assert.equal(beneficial.TimingMode, FX_DURATION.INSTANT_LIMITED, "beneficial kept");
	assert.equal(q.getEffectsCount(), 4, "tombstones stay until Cleanup");
});

test("RemoveAllDetrimentalEffects(ref): resolves the reference (EffectQueue.cpp:1562–1566)", () => {
	const q = detQueue();
	const e = add(q, fx({ Opcode: 12, Parameter2: 1, Parameter1: 20 }));
	const ref = { name: "Curse", opcode: -1 };
	q.removeAllDetrimentalEffects(ref, 50);
	assert.equal(ref.opcode, 12, "ref resolved");
	assert.equal(e.TimingMode, FX_DURATION.JUST_EXPIRED, "20 < 50 expired via ref form");
	// unresolved ref → nothing matches
	const q2 = detQueue();
	const e2 = add(q2, fx({ Opcode: 12, Parameter2: 0, Parameter1: -5 }));
	q2.removeAllDetrimentalEffects({ name: "Nope", opcode: -1 }, 50);
	assert.equal(e2.TimingMode, FX_DURATION.INSTANT_LIMITED, "unresolved ref leaves queue alone");
});

test("GetNextEffect: index-based stepped scan (EffectQueue.cpp:2199–2208)", () => {
	const q = detQueue();
	assert.equal(q.getNextEffect(), null, "empty queue → null");
	const a = fx({ Opcode: 12 });
	const b = fx({ Opcode: 12 });
	q.addEffect(a);
	q.addEffect(b);
	assert.deepEqual(q.getNextEffect(0), { effect: a, next: 1 });
	assert.deepEqual(q.getNextEffect(1), { effect: b, next: 2 });
	assert.equal(q.getNextEffect(2), null, "past the end → null");
	assert.deepEqual(q.getNextEffect(), { effect: a, next: 1 }, "default start 0");
});
