// Round 654 (Batch 277): EffectQueue resolve / target-override / effect-point.
// Faithful pins for ResolveEffect (EffectQueue.cpp:2265–2269), OverrideTarget
// (EffectQueue.cpp:2332–2339) and ModifyEffectPoint (both overloads,
// EffectQueue.cpp:340–347,2243–2252), on a bound OpcodeRegistry.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	EFFECT_FLAGS,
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

// Ward → 12 (no flags), Preset → 40 (EFFECT_PRESET_TARGET).
function resolveQueue() {
	const registry = new OpcodeRegistry();
	registry.registerOpcodes([
		makeEffectDesc("Ward", () => FX_RESULT.APPLIED),
		makeEffectDesc("Preset", () => FX_RESULT.APPLIED, EFFECT_FLAGS.PRESET_TARGET),
	]);
	registry.init({ 12: "Ward", 40: "Preset" });
	return new EffectQueue({
		resolveEffect: (ref) => registry.resolveEffect(ref),
		opcodeFlags: (op) => registry.getOpcodeFlags(op),
	});
}

test("ResolveEffect: resolves a reference in place and returns the opcode (EffectQueue.cpp:2265–2269)", () => {
	const q = resolveQueue();
	const ref = { name: "Ward", opcode: -1 };
	assert.equal(q.resolveEffect(ref), 12);
	assert.equal(ref.opcode, 12, "ref mutated");
	assert.equal(q.resolveEffect(40), 40, "numeric opcode passes through");
	const unknown = { name: "Nope", opcode: -1 };
	assert.equal(q.resolveEffect(unknown), -2, "unresolved → -2");
});

test("OverrideTarget: EFFECT_PRESET_TARGET flag on the effect's opcode (EffectQueue.cpp:2332–2339)", () => {
	const q = resolveQueue();
	assert.equal(q.overrideTarget(null), false, "null effect → false");
	assert.equal(q.overrideTarget(fx({ Opcode: 40 })), true, "Preset carries PRESET_TARGET");
	assert.equal(q.overrideTarget(fx({ Opcode: 12 })), false, "Ward has no preset flag");
	assert.equal(q.overrideTarget(fx({ Opcode: 999 })), false, "unbound opcode → 0 flags");
});

test("ModifyEffectPoint(opcode): first match only, no live filter, zeroes Parameter3 (EffectQueue.cpp:2243–2252)", () => {
	const q = resolveQueue();
	const first = add(q, fx({ Opcode: 12, Parameter3: 7 }));
	const second = add(q, fx({ Opcode: 12, Parameter3: 9 }));
	q.modifyEffectPoint(12, 30, 40);
	assert.equal(first.Pos.x, 30);
	assert.equal(first.Pos.y, 40);
	assert.equal(first.Parameter3, 0, "Parameter3 zeroed");
	assert.equal(second.Pos.x, 0, "second match untouched");
	assert.equal(second.Parameter3, 9, "only the first match is modified");
});

test("ModifyEffectPoint: matches expired effects too (no MATCH_LIVE_FX) (EffectQueue.cpp:2245)", () => {
	const q = resolveQueue();
	const expired = add(q, fx({ Opcode: 12, Parameter3: 5, TimingMode: FX_DURATION.JUST_EXPIRED }));
	q.modifyEffectPoint(12, 11, 22);
	assert.equal(expired.Pos.x, 11, "expired effect still modified (opcode-only match)");
	assert.equal(expired.Parameter3, 0);
});

test("ModifyEffectPoint(ref): resolves the name; unresolved/no-match leaves queue unchanged (EffectQueue.cpp:340–347)", () => {
	const q = resolveQueue();
	const target = add(q, fx({ Opcode: 12, Parameter3: 3 }));
	q.modifyEffectPoint({ name: "Ward", opcode: -1 }, 5, 6);
	assert.equal(target.Pos.x, 5);
	assert.equal(target.Pos.y, 6);
	assert.equal(target.Parameter3, 0);
	// unresolved ref → no change
	target.Pos = { x: 5, y: 6 };
	target.Parameter3 = 3;
	q.modifyEffectPoint({ name: "Nope", opcode: -1 }, 99, 99);
	assert.equal(target.Pos.x, 5, "unresolved ref leaves the queue alone");
	assert.equal(target.Parameter3, 3);
	// no matching opcode → no change
	q.modifyEffectPoint(40, 77, 88);
	assert.equal(target.Pos.x, 5, "non-matching opcode leaves the queue alone");
});
