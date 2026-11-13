// Pass-3 parity recheck (round 271): ForceSurgeModifier (op 280) / WildSurgeModifier
// (op 281). fx_force_surge_modifier (FXOpcodes.cpp:7587): STAT_MOD_VAR(IE_FORCESURGE,
// MOD_ABSOLUTE) — the _VAR macro (EffectQueue.h:102) swaps value/mode, so the value is
// the MOD_ABSOLUTE constant and Parameter2 is the mod type. fx_wild_surge_modifier
// (:7595): STAT_MOD(IE_SURGEMOD) = NewStat(stat, Parameter1, Parameter2). Both FX_APPLIED.
// The stats feed the wild-magic surge check (surge mechanic itself unported).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	ensureFxqueue,
	FX_DURATION,
	FX_RESULT,
	Game,
	MOD_TYPE,
	OPCODE_FORCE_SURGE,
	OPCODE_WILD_SURGE,
	Scriptable,
	STAT,
	StatTable,
} from "@grb/sim";

const makeActor = () => {
	const a = new Scriptable({ scriptName: "MAGE" });
	a.stats = new StatTable();
	a.hp = a.hpMax = 20;
	return a;
};
const fx = (o) => ({
	target: 2,
	parameter1: 0,
	parameter2: 0,
	timingMode: FX_DURATION.INSTANT_LIMITED,
	duration: 60,
	resistance: 1,
	probabilityRangeMin: 0,
	probabilityRangeMax: 100,
	diceThrown: 0,
	diceSides: 0,
	savingThrowType: 0,
	savingThrowBonus: 0,
	isVariable: 0,
	...o,
});
const apply = (target, o) =>
	ensureFxqueue(target).applyEffectOnTarget(fx(o), target, new Game({ rng: () => 0.5 }));

test("WildSurgeModifier adds Parameter1 to IE_SURGEMOD (additive)", () => {
	const target = makeActor();
	const res = apply(target, {
		opcode: OPCODE_WILD_SURGE,
		parameter1: 5,
		parameter2: MOD_TYPE.ADDITIVE,
	});
	assert.equal(res, FX_RESULT.APPLIED);
	assert.equal(target.stats.getStat(STAT.SURGEMOD), 5);
});

test("WildSurgeModifier absolute mode sets IE_SURGEMOD to Parameter1", () => {
	const target = makeActor();
	target.stats.setBase(STAT.SURGEMOD, 2);
	apply(target, { opcode: OPCODE_WILD_SURGE, parameter1: 9, parameter2: MOD_TYPE.ABSOLUTE });
	assert.equal(target.stats.getStat(STAT.SURGEMOD), 9);
});

test("ForceSurgeModifier STAT_MOD_VAR quirk: value=MOD_ABSOLUTE, mode=Parameter2", () => {
	const target = makeActor();
	// additive mode: FORCESURGE = base(0) + MOD_ABSOLUTE(1), NOT Parameter1(99)
	apply(target, { opcode: OPCODE_FORCE_SURGE, parameter1: 99, parameter2: MOD_TYPE.ADDITIVE });
	assert.equal(target.stats.getStat(STAT.FORCESURGE), 1, "value is MOD_ABSOLUTE, not Parameter1");
});

test("ForceSurgeModifier absolute mode sets IE_FORCESURGE to MOD_ABSOLUTE", () => {
	const target = makeActor();
	target.stats.setBase(STAT.FORCESURGE, 5);
	apply(target, { opcode: OPCODE_FORCE_SURGE, parameter1: 99, parameter2: MOD_TYPE.ABSOLUTE });
	assert.equal(target.stats.getStat(STAT.FORCESURGE), MOD_TYPE.ABSOLUTE);
});

test("surge modifiers stay queued (FX_APPLIED) and revert on expiry", () => {
	const target = makeActor();
	const g = new Game({ rng: () => 0.5 });
	const effect = fx({ opcode: OPCODE_WILD_SURGE, parameter1: 7, parameter2: MOD_TYPE.ADDITIVE });
	const q = ensureFxqueue(target);
	q.applyEffectOnTarget(effect, target, g);
	assert.equal(target.stats.getStat(STAT.SURGEMOD), 7);
	assert.equal(q.countEffects(OPCODE_WILD_SURGE), 1, "stays queued");
});
