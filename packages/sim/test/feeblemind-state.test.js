// Pass-3 parity recheck (round 242): State:Feeblemind (op 76) / Cure:Feeblemind
// (op 77). fx_set_feebleminded_state (FXOpcodes.cpp:3126) sets STATE_FEEBLE and
// drops INT to 3 (STAT_SET), always FX_APPLIED (re-asserted each refresh — the
// INT write is "irrevocable" while the effect lives). fx_cure_feebleminded_state
// (:3141) base-cures the bit and removes the op-76 effect so both the state and
// the INT write revert on the next refresh.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	applySpellEffects,
	FX_DURATION,
	OPCODE_CURE_FEEBLEMIND,
	OPCODE_FEEBLEMIND,
	refreshActorEffects,
	Scriptable,
	STAT,
	STATE,
	StatTable,
} from "@grb/sim";

const TPS = 15;
const world = { rng: () => 0.5, gameTime: 0, time: { ticksPerSec: TPS } };

const fx = (o) => ({
	target: 2,
	power: 0,
	parameter1: 0,
	parameter2: 0,
	timingMode: FX_DURATION.INSTANT_LIMITED,
	resistance: 1,
	duration: 60,
	probabilityRangeMin: 0,
	probabilityRangeMax: 100,
	resource: "",
	diceThrown: 0,
	diceSides: 0,
	savingThrowType: 0,
	savingThrowBonus: 0,
	isVariable: 0,
	isSaveForHalfDamage: 0,
	...o,
});
const spell = (effects) => ({
	name: "SPECTEST",
	spellType: 2,
	spellLevel: 0,
	flags: 0,
	extHeaders: [
		{
			form: 1,
			hostile: 0,
			location: 2,
			target: 2,
			targetNumber: 1,
			range: 10,
			requiredLevel: 0,
			castingTime: 0,
			featureCount: effects.length,
			effects,
		},
	],
});
const makeActor = (int = 18) => {
	const a = new Scriptable({ scriptName: "TARGET" });
	a.stats = new StatTable();
	a.stats.setBase(STAT.INT, int);
	a.hp = a.hpMax = 20;
	return a;
};
const cast = (target, effects, w = world) => applySpellEffects({}, spell(effects), 0, 0, target, w);

test("Feeblemind sets STATE_FEEBLE and drops INT to 3", () => {
	const target = makeActor(18);
	assert.equal(target.stats.getStat(STAT.INT), 18);
	cast(target, [fx({ opcode: OPCODE_FEEBLEMIND })]);
	assert.ok(target.stats.stateGet(STATE.FEEBLE), "STATE_FEEBLE set");
	assert.equal(target.stats.getStat(STAT.INT), 3, "INT dropped to 3");
});

test("Feeblemind stays queued (FX_APPLIED) and re-asserts INT=3 on refresh", () => {
	const target = makeActor(18);
	cast(target, [fx({ opcode: OPCODE_FEEBLEMIND, duration: 60 })]);
	const live = target.fxqueue.effects.find((f) => f.opcode === OPCODE_FEEBLEMIND);
	assert.ok(live);
	assert.notEqual(live.timingMode & 0xff, FX_DURATION.JUST_EXPIRED);
	refreshActorEffects(target, world);
	assert.equal(target.stats.getStat(STAT.INT), 3, "re-asserted");
	assert.ok(target.stats.stateGet(STATE.FEEBLE));
});

test("Cure:Feeblemind removes the effect; state and INT revert on refresh", () => {
	const target = makeActor(18);
	cast(target, [fx({ opcode: OPCODE_FEEBLEMIND, duration: 60 })]);
	assert.equal(target.stats.getStat(STAT.INT), 3);
	cast(target, [fx({ opcode: OPCODE_CURE_FEEBLEMIND, timingMode: FX_DURATION.INSTANT_PERMANENT })]);
	assert.equal(target.stats.stateGet(STATE.FEEBLE), 0, "state cured immediately");
	const live = target.fxqueue.effects.filter(
		(f) => f.opcode === OPCODE_FEEBLEMIND && (f.timingMode & 0xff) !== FX_DURATION.JUST_EXPIRED,
	);
	assert.equal(live.length, 0, "feeblemind effect tombstoned");
	refreshActorEffects(target, world);
	assert.equal(target.stats.getStat(STAT.INT), 18, "INT reverted to base");
	assert.equal(target.stats.stateGet(STATE.FEEBLE), 0);
});

test("a bare actor without a StatTable declines Feeblemind (no crash)", () => {
	const target = new Scriptable({ scriptName: "BARE" });
	target.hp = target.hpMax = 20;
	cast(target, [fx({ opcode: OPCODE_FEEBLEMIND })]);
	const live = (target.fxqueue?.effects ?? []).filter(
		(f) => f.opcode === OPCODE_FEEBLEMIND && (f.timingMode & 0xff) !== FX_DURATION.JUST_EXPIRED,
	);
	assert.equal(live.length, 0, "no stats → NOT_APPLIED → tombstoned");
});
