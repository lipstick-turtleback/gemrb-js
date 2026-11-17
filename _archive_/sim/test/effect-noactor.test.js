// Pass-2 recheck follow-up (round 267): targetless EFFECT_NO_ACTOR gate.
// EffectQueue.cpp:1235-1238: a targetless apply of an opcode lacking EFFECT_NO_ACTOR is
// skipped (FX_NOT_APPLIED). The NO_ACTOR set is the BG2 opcode set resolved from
// gemrb/unhardcoded/bg2/effects.ids (hex opcode → name) cross-referenced with the
// FXOpcodes.cpp EffectDesc EFFECT_NO_ACTOR flags.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { EffectQueue, FX_DURATION, FX_RESULT, NO_ACTOR } from "@grb/sim";

const game = (t) => ({ gameTime: t, time: { ticksPerSec: 15 } });
const mkFx = (opcode) => ({ opcode, timingMode: FX_DURATION.INSTANT_PERMANENT, duration: 0 });

test("a targetless non-NO_ACTOR opcode is skipped (handler not called)", () => {
	let called = false;
	const q = new EffectQueue(
		{
			12: () => {
				called = true;
				return FX_RESULT.APPLIED;
			},
		},
		null,
	);
	const res = q.applyEffectOnTarget(mkFx(12), null, game(0));
	assert.equal(res, FX_RESULT.NOT_APPLIED, "EffectQueue.cpp:1235-1238");
	assert.equal(called, false, "handler never runs");
});

test("a targetless NO_ACTOR opcode proceeds to the handler", () => {
	let called = false;
	const q = new EffectQueue(
		{
			120: () => {
				called = true;
				return FX_RESULT.APPLIED;
			},
		},
		null,
	);
	q.applyEffectOnTarget(mkFx(120), null, game(0));
	assert.equal(called, true, "NO_ACTOR opcode runs without a target");
});

test("with a target the gate does not fire", () => {
	let called = false;
	const q = new EffectQueue(
		{
			12: () => {
				called = true;
				return FX_RESULT.APPLIED;
			},
		},
		null,
	);
	q.applyEffectOnTarget(mkFx(12), { pos: { x: 0, y: 0 } }, game(0));
	assert.equal(called, true, "targeted apply runs normally");
});

test("the NO_ACTOR set carries the verified BG2 opcodes", () => {
	for (const op of [120, 146, 174, 125, 269]) assert.ok(NO_ACTOR.has(op), `op ${op} NO_ACTOR`);
	assert.ok(!NO_ACTOR.has(12), "Damage requires an actor");
	assert.ok(!NO_ACTOR.has(0), "op0 is ACVsDamageTypeModifier in BG2, not Crash");
});
