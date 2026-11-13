// Pass-3 parity recheck (round 248): Protection:Projectile (op 83).
// fx_protection_from_projectile (FXOpcodes.cpp:3317) keeps the record live
// (FX_APPLIED, Parameter2 = the PRO index it blocks); the block is the check_type
// gate EffectQueue.cpp:806 HasEffectWithParam(op83, fx.Projectile). The port reads
// the live record via opts.projectile in applySpellEffects (the PRO index,
// fx.Projectile = pro, Spell.cpp:281). Self-target effects carry projectile 0 and
// are delivered at cast end, so they never ride the gate. The IMM_PROJECTILE stat
// bit is presentation in the port's effect-queue approach.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	applySpellEffects,
	FX_DURATION,
	OPCODE_PROTECTION_PROJECTILE,
	Scriptable,
	StatTable,
} from "@grb/sim";

const world = { rng: () => 0.5, gameTime: 0, time: { ticksPerSec: 15 } };
const fx = (o) => ({
	target: 2,
	parameter1: 0,
	parameter2: 0,
	timingMode: FX_DURATION.INSTANT_LIMITED,
	resistance: 1,
	duration: 60,
	probabilityRangeMin: 0,
	probabilityRangeMax: 100,
	diceThrown: 0,
	diceSides: 0,
	savingThrowType: 0,
	savingThrowBonus: 0,
	isVariable: 0,
	...o,
});
const spell = (effects) => ({
	name: "PROJTEST",
	spellType: 2,
	spellLevel: 1,
	flags: 0,
	extHeaders: [{ location: 2, target: 2, featureCount: effects.length, effects }],
});
const makeActor = (hp = 50) => {
	const a = new Scriptable({ scriptName: "TARGET" });
	a.stats = new StatTable();
	a.hp = a.hpMax = hp;
	return a;
};

test("op 83 keeps a live record with Parameter2 = the blocked PRO index", () => {
	const a = makeActor();
	applySpellEffects(
		a,
		spell([fx({ opcode: OPCODE_PROTECTION_PROJECTILE, parameter2: 7 })]),
		0,
		1,
		a,
		world,
	);
	const live = a.fxqueue.hasOpcodeWithParam(OPCODE_PROTECTION_PROJECTILE, 7);
	assert.ok(live, "live op-83 record for PRO 7");
	assert.notEqual(live.timingMode & 0xff, FX_DURATION.JUST_EXPIRED);
});

test("a projectile payload of the protected PRO index is blocked", () => {
	const a = makeActor();
	applySpellEffects(
		a,
		spell([fx({ opcode: OPCODE_PROTECTION_PROJECTILE, parameter2: 7 })]),
		0,
		1,
		a,
		world,
	);
	// The payload rides PRO 7 → blocked.
	applySpellEffects(a, spell([fx({ opcode: 12, parameter1: 5 })]), 0, 1, a, world, {
		projectile: 7,
	});
	assert.equal(a.hp, 50, "PRO-7 payload blocked");
});

test("a projectile payload of a different PRO index lands", () => {
	const a = makeActor();
	applySpellEffects(
		a,
		spell([fx({ opcode: OPCODE_PROTECTION_PROJECTILE, parameter2: 7 })]),
		0,
		1,
		a,
		world,
	);
	applySpellEffects(a, spell([fx({ opcode: 12, parameter1: 5 })]), 0, 1, a, world, {
		projectile: 9,
	});
	assert.ok(a.hp < 50, "PRO-9 payload lands");
});

test("a cast-end / self pass (no opts.projectile) is not blocked", () => {
	const a = makeActor();
	applySpellEffects(
		a,
		spell([fx({ opcode: OPCODE_PROTECTION_PROJECTILE, parameter2: 7 })]),
		0,
		1,
		a,
		world,
	);
	// No opts.projectile → the gate is skipped (self-target effects carry projectile 0).
	applySpellEffects(a, spell([fx({ opcode: 12, parameter1: 5 })]), 0, 1, a, world);
	assert.ok(a.hp < 50, "cast-end pass lands");
});
