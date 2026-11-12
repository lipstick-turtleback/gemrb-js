// Pass-3 parity recheck (round 238): casting time honors mental speed and the
// CastingSpeedModifier cap (Scriptable::SpellCast, Scriptable.cpp:1346–1390).
// casting_time = header.CastingTime; a CastingSpeedModifier (op 189) with
// Parameter2==2 caps it at Parameter1 (BGEE2), else signed IE_MENTALSPEED is
// subtracted (Slow's −2 lengthens the cast); Clamp(0,10); × round_size/10.
// op 189 itself is STAT_MOD(IE_MENTALSPEED) (FXOpcodes.cpp:238, EffectQueue.h:101).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	applySpellEffects,
	EffectQueue,
	FX_DURATION,
	OPCODE_CASTING_SPEED,
	ROUND_SIZE_TICKS,
	STAT,
	StatTable,
	spellCastingTicks,
} from "@grb/sim";

const TPS = 15;
const world = { rng: () => 0.5, gameTime: 0, time: { ticksPerSec: TPS } };

const casterWith = (mentalSpeed) => {
	const a = { stats: new StatTable() };
	if (mentalSpeed !== undefined) a.stats.setBase(STAT.MENTALSPEED, mentalSpeed);
	return a;
};

test("mental speed shortens the cast (Scriptable.cpp:1371, signed subtract)", () => {
	// castingTime 5, mental speed +2 → 3 → 18 ticks.
	assert.equal(spellCastingTicks({ castingTime: 5 }, false, casterWith(2)), 18);
	// mental speed 0 → unchanged 5 → 30 ticks.
	assert.equal(spellCastingTicks({ castingTime: 5 }, false, casterWith(0)), 30);
});

test("Slow's negative mental speed lengthens the cast", () => {
	// MENTALSPEED −2 (Slow, spells.js fxSetSlowedState) → 5 − (−2) = 7 → 42 ticks.
	const slowed = casterWith(0);
	slowed.stats.statSub(STAT.MENTALSPEED, 2); // unsigned storage, signed read
	assert.equal(slowed.stats.getSignedStat(STAT.MENTALSPEED), -2);
	assert.equal(spellCastingTicks({ castingTime: 5 }, false, slowed), 42);
});

test("mental speed cannot push the cast below 0 (Clamp 0,10)", () => {
	// castingTime 2, mental speed +5 → −3 → clamped 0 → 0 ticks.
	assert.equal(spellCastingTicks({ castingTime: 2 }, false, casterWith(5)), 0);
	// castingTime 99, mental speed 0 → clamped 10 → 60 ticks.
	assert.equal(spellCastingTicks({ castingTime: 99 }, false, casterWith(0)), 60);
});

test("CastingSpeedModifier param2==2 caps the cast at param1 (Scriptable.cpp:1365–1370)", () => {
	const a = casterWith(0);
	a.fxqueue = new EffectQueue({}, a);
	// A live op-189 effect with Parameter2==2, Parameter1==3 → cap 3.
	a.fxqueue.addEffect({
		opcode: OPCODE_CASTING_SPEED,
		parameter1: 3,
		parameter2: 2,
		timingMode: FX_DURATION.INSTANT_PERMANENT,
	});
	// castingTime 8 > cap 3 → 3 → 18 ticks (mental speed NOT subtracted on the cap branch).
	assert.equal(spellCastingTicks({ castingTime: 8 }, false, a), 18);
	// castingTime 2 ≤ cap 3 → unchanged 2 → 12 ticks.
	assert.equal(spellCastingTicks({ castingTime: 2 }, false, a), 12);
});

test("instant casts skip the countdown even with a caster", () => {
	assert.equal(spellCastingTicks({ castingTime: 5 }, true, casterWith(0)), 0);
});

test("no caster keeps the plain clamp (helper / non-actor path)", () => {
	assert.equal(spellCastingTicks({ castingTime: 5 }, false), 30);
	assert.equal(spellCastingTicks({ castingTime: 99 }, false), 60);
	assert.equal(ROUND_SIZE_TICKS, 60);
});

// op 189 handler through the real spell pipeline.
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

test("op 189 writes IE_MENTALSPEED via NewStat and returns APPLIED (FXOpcodes.cpp:238)", () => {
	const target = { stats: new StatTable() };
	applySpellEffects(
		{},
		spell([fx({ opcode: OPCODE_CASTING_SPEED, parameter1: 3, parameter2: 0 })]),
		0,
		0,
		target,
		world,
	);
	assert.equal(target.stats.getStat(STAT.MENTALSPEED), 3);
	// The effect stays queued (FX_APPLIED, timed mode) so SpellCast can read it.
	const live = target.fxqueue.effects.find((f) => f.opcode === OPCODE_CASTING_SPEED);
	assert.ok(live, "op 189 stays live for the casting-time consumer");
	assert.notEqual(live.timingMode & 0xff, FX_DURATION.JUST_EXPIRED);
	// A due cast now reads the +3 mental speed: castingTime 5 − 3 = 2 → 12 ticks.
	assert.equal(spellCastingTicks({ castingTime: 5 }, false, target), 12);
});
