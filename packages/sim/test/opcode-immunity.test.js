// Protection:Opcode op 101 (FXOpcodes.cpp:3565) + the CheckOpcodeImmunity gate
// (EffectQueue.cpp:746): a live op-101 record whose Parameter2 matches the
// incoming opcode blocks it (FX_NOT_APPLIED).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { applySpellEffects, FX_DURATION, StatTable } from "@grb/sim";

const TPS = 15;
const world = { rng: () => 0.5, gameTime: 0, time: { ticksPerSec: TPS } };
const fx = (o) => ({
	target: 2,
	power: 0,
	parameter1: 0,
	parameter2: 0,
	timingMode: FX_DURATION.INSTANT_PERMANENT,
	resistance: 1,
	duration: 0,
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
	name: "IMMTEST",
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
const makeActor = (hp = 50) => {
	const a = { x: 0, y: 0, hp, hpMax: hp };
	a.stats = new StatTable();
	return a;
};
const cast = (caster, target, effects) =>
	applySpellEffects(caster, spell(effects), 0, 0, target, world);

test("op 101 protection blocks the matching opcode", () => {
	const caster = makeActor();
	const target = makeActor();
	cast(caster, target, [fx({ opcode: 101, parameter2: 12 })]); // protect from damage
	assert.ok(target.fxqueue, "queue attached");
	cast(caster, target, [fx({ opcode: 12, parameter1: 5 })]);
	assert.equal(target.hp, 50, "damage opcode blocked by immunity");
});

test("op 101 protection does not block a different opcode", () => {
	const caster = makeActor();
	const target = makeActor();
	cast(caster, target, [fx({ opcode: 101, parameter2: 99 })]); // protect from opcode 99
	cast(caster, target, [fx({ opcode: 12, parameter1: 5 })]);
	assert.ok(target.hp < 50, "damage (op 12) not blocked by op-99 protection");
});

test("without protection the damage opcode applies", () => {
	const caster = makeActor();
	const target = makeActor();
	cast(caster, target, [fx({ opcode: 12, parameter1: 5 })]);
	assert.ok(target.hp < 50);
});

test("op 206 Protection:Spell blocks a spell by source resref", () => {
	const caster = makeActor();
	const target = makeActor();
	cast(caster, target, [fx({ opcode: 206, resource: "FIREBALL" })]);
	// a spell named FIREBALL is blocked
	const fireball = { ...spell([fx({ opcode: 12, parameter1: 5 })]), name: "FIREBALL" };
	applySpellEffects(caster, fireball, 0, 0, target, world);
	assert.equal(target.hp, 50, "FIREBALL blocked by source immunity");
	// a different spell applies
	const other = { ...spell([fx({ opcode: 12, parameter1: 5 })]), name: "MAGICMISS" };
	applySpellEffects(caster, other, 0, 0, target, world);
	assert.ok(target.hp < 50, "a different spell is not blocked");
});

test("op 204 Protection:School blocks a spell by school (PrimaryType)", () => {
	const caster = makeActor();
	const target = makeActor();
	cast(caster, target, [fx({ opcode: 204, parameter2: 5 })]); // protect school 5
	const school5 = { ...spell([fx({ opcode: 12, parameter1: 5 })]), primaryType: 5 };
	applySpellEffects(caster, school5, 0, 0, target, world);
	assert.equal(target.hp, 50, "school-5 spell blocked");
	const school6 = { ...spell([fx({ opcode: 12, parameter1: 5 })]), primaryType: 6 };
	applySpellEffects(caster, school6, 0, 0, target, world);
	assert.ok(target.hp < 50, "school-6 spell not blocked");
});

test("op 204 school immunity does not block self-cast spells", () => {
	const caster = makeActor();
	cast(caster, caster, [fx({ opcode: 204, parameter2: 5 })]);
	const school5 = { ...spell([fx({ opcode: 12, parameter1: 5 })]), primaryType: 5 };
	applySpellEffects(caster, school5, 0, 0, caster, world);
	assert.ok(caster.hp < 50, "self-cast bypasses school immunity");
});

test("op 205 Protection:SecondaryType blocks a spell by usage type", () => {
	const caster = makeActor();
	const target = makeActor();
	cast(caster, target, [fx({ opcode: 205, parameter2: 3 })]); // protect sectype 3
	const st3 = { ...spell([fx({ opcode: 12, parameter1: 5 })]), secondaryType: 3 };
	applySpellEffects(caster, st3, 0, 0, target, world);
	assert.equal(target.hp, 50, "sectype-3 spell blocked");
	const st4 = { ...spell([fx({ opcode: 12, parameter1: 5 })]), secondaryType: 4 };
	applySpellEffects(caster, st4, 0, 0, target, world);
	assert.ok(target.hp < 50, "sectype-4 spell not blocked");
});

test("op 201 Spell Shield consumes charges by spell level", () => {
	const caster = makeActor();
	const target = makeActor();
	// protect level 3 with a 6-charge pool
	cast(caster, target, [fx({ opcode: 201, parameter1: 6, parameter2: 3 })]);
	const lvl3 = { ...spell([fx({ opcode: 12, parameter1: 5 })]), spellLevel: 3 };
	applySpellEffects(caster, lvl3, 0, 0, target, world);
	assert.equal(target.hp, 50, "first level-3 spell absorbed");
	applySpellEffects(caster, lvl3, 0, 0, target, world);
	assert.equal(target.hp, 50, "second level-3 spell absorbed (pool now 0)");
	applySpellEffects(caster, lvl3, 0, 0, target, world);
	assert.ok(target.hp < 50, "third level-3 spell lands (shield exhausted)");
});

test("op 201 Spell Shield does not block a different level", () => {
	const caster = makeActor();
	const target = makeActor();
	cast(caster, target, [fx({ opcode: 201, parameter1: 6, parameter2: 3 })]);
	const lvl2 = { ...spell([fx({ opcode: 12, parameter1: 5 })]), spellLevel: 2 };
	applySpellEffects(caster, lvl2, 0, 0, target, world);
	assert.ok(target.hp < 50, "level-2 spell not blocked by a level-3 shield");
});

test("op 259 SpellTrap absorbs spells and stores the level", () => {
	const caster = makeActor();
	const target = makeActor();
	cast(caster, target, [fx({ opcode: 259, parameter1: 6, parameter2: 3 })]);
	const lvl3 = { ...spell([fx({ opcode: 12, parameter1: 5 })]), spellLevel: 3 };
	applySpellEffects(caster, lvl3, 0, 0, target, world);
	assert.equal(target.hp, 50, "first level-3 spell absorbed");
	const trap = target.fxqueue.effects.find((e) => e.opcode === 259);
	assert.equal(trap.parameter3, 3, "absorbed level stored");
	applySpellEffects(caster, lvl3, 0, 0, target, world);
	assert.equal(target.hp, 50, "second absorbed");
	assert.equal(trap.parameter3, 6);
	applySpellEffects(caster, lvl3, 0, 0, target, world);
	assert.ok(target.hp < 50, "third lands (trap exhausted)");
});

test("op 223 Protection:SchoolDec consumes one charge per spell", () => {
	const caster = makeActor();
	const target = makeActor();
	cast(caster, target, [fx({ opcode: 223, parameter1: 2, parameter2: 5 })]);
	const school5 = { ...spell([fx({ opcode: 12, parameter1: 5 })]), primaryType: 5 };
	applySpellEffects(caster, school5, 0, 0, target, world);
	assert.equal(target.hp, 50, "first school-5 spell blocked");
	applySpellEffects(caster, school5, 0, 0, target, world);
	assert.equal(target.hp, 50, "second blocked (charges now 0)");
	applySpellEffects(caster, school5, 0, 0, target, world);
	assert.ok(target.hp < 50, "third lands (charges exhausted)");
});

test("hasOpcodeWithParam ignores tombstoned records", () => {
	const caster = makeActor();
	const target = makeActor();
	cast(caster, target, [fx({ opcode: 101, parameter2: 12 })]);
	// expire the protection
	for (const e of target.fxqueue.effects) e.timingMode = FX_DURATION.JUST_EXPIRED;
	target.fxqueue.cleanup();
	cast(caster, target, [fx({ opcode: 12, parameter1: 5 })]);
	assert.ok(target.hp < 50, "expired protection no longer blocks");
});
