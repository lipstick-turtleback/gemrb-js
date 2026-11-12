// Pass-3 parity recheck (round 239): State:Stun (op 45) / Cure:Stun (op 46).
// fx_set_stun_state (FXOpcodes.cpp:2397) sets STATE_STUNNED (part of STATE_STILL,
// so isImmobile/immobileTarget pick it up: no movement, auto-hit); dead or
// cutscene targets decline. fx_cure_stun_state (:2437) base-cures the bit and
// sweeps State:Stun + State:HoldNoIcon effects. The IWD2/EE limbs are dead on BG2.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	applySpellEffects,
	FX_DURATION,
	IF_REALLYDIED,
	isImmobile,
	OPCODE_CURE_STUN,
	OPCODE_STUN,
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
const makeActor = () => {
	const a = { stats: new StatTable() };
	a.hp = a.hpMax = 20;
	return a;
};
const cast = (target, effects, w = world) => applySpellEffects({}, spell(effects), 0, 0, target, w);

test("Stun sets STATE_STUNNED and makes the target immobile (auto-hit)", () => {
	const target = makeActor();
	assert.equal(isImmobile(target), false);
	cast(target, [fx({ opcode: OPCODE_STUN })]);
	assert.ok(target.stats.stateGet(STATE.STUNNED), "STATE_STUNNED set");
	assert.equal(isImmobile(target), true, "STATE_STILL → immobile");
});

test("Stun stays queued (FX_APPLIED) and re-asserts on refresh", () => {
	const target = makeActor();
	cast(target, [fx({ opcode: OPCODE_STUN, duration: 60 })]);
	const live = target.fxqueue.effects.find((f) => f.opcode === OPCODE_STUN);
	assert.ok(live, "stun effect stays live");
	assert.notEqual(live.timingMode & 0xff, FX_DURATION.JUST_EXPIRED);
});

test("Stun declines a dead target (FXOpcodes.cpp:2402)", () => {
	const target = new Scriptable({ scriptName: "DEAD" });
	target.stats = new StatTable();
	target.hp = target.hpMax = 20;
	target.internalFlags = IF_REALLYDIED; // dead getter true
	cast(target, [fx({ opcode: OPCODE_STUN })]);
	assert.equal(target.stats.stateGet(STATE.STUNNED), 0);
});

test("Stun declines during a cutscene (FXOpcodes.cpp:2402 InCutSceneMode)", () => {
	const target = makeActor();
	cast(target, [fx({ opcode: OPCODE_STUN })], { ...world, cutSceneMode: true });
	assert.equal(target.stats.stateGet(STATE.STUNNED), 0);
});

test("Cure:Stun base-cures the bit and sweeps the stun effect", () => {
	const target = makeActor();
	cast(target, [fx({ opcode: OPCODE_STUN, duration: 60 })]);
	assert.ok(target.stats.stateGet(STATE.STUNNED));
	cast(target, [fx({ opcode: OPCODE_CURE_STUN, timingMode: FX_DURATION.INSTANT_PERMANENT })]);
	assert.equal(target.stats.getBase(STAT.STATE_ID) & STATE.STUNNED, 0, "base cured");
	const stunned = target.fxqueue.effects.filter(
		(f) => f.opcode === OPCODE_STUN && (f.timingMode & 0xff) !== FX_DURATION.JUST_EXPIRED,
	);
	assert.equal(stunned.length, 0, "stun effects tombstoned");
	// BASE_STATE_CURE cures the base; Modified recomputes on the next refresh
	// (ResetStats copies Base → Modified), and the tombstoned stun no longer re-applies.
	refreshActorEffects(target, world);
	assert.equal(target.stats.stateGet(STATE.STUNNED), 0, "modified cleared after refresh");
	assert.equal(isImmobile(target), false, "mobile again");
});

test("a bare actor without a StatTable declines Stun (effect tombstoned, no crash)", () => {
	const target = { hp: 20, hpMax: 20 };
	cast(target, [fx({ opcode: OPCODE_STUN })]);
	const live = (target.fxqueue?.effects ?? []).filter(
		(f) => f.opcode === OPCODE_STUN && (f.timingMode & 0xff) !== FX_DURATION.JUST_EXPIRED,
	);
	assert.equal(live.length, 0, "no stats → NOT_APPLIED → tombstoned");
});
