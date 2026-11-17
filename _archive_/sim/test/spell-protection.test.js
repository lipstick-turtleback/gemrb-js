// Spell-level protection (gap review P1): op 102 Protection:SpellLevel keeps a
// live protection record (Parameter1 = level); a spell whose innate level matches
// a live record is absorbed before any effect lands (FXOpcodes.cpp:3571). Round
// 245: the gate reads the live op-102 record (immunity-family effect-queue
// approach), not the IE_MINORGLOBE bitmask.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { applySpellEffects, FX_DURATION, STAT, StatTable } from "@grb/sim";

const world = { rng: () => 0.5, gameTime: 0, time: { ticksPerSec: 15 } };
const fx = (o) => ({
	target: 2,
	parameter1: 0,
	parameter2: 0,
	timingMode: FX_DURATION.INSTANT_PERMANENT,
	resistance: 1,
	duration: 0,
	probabilityRangeMin: 0,
	probabilityRangeMax: 100,
	diceThrown: 0,
	diceSides: 0,
	savingThrowType: 0,
	savingThrowBonus: 0,
	isVariable: 0,
	...o,
});
const spell = (spellLevel, effects) => ({
	name: "PROTTEST",
	spellType: 2,
	spellLevel,
	flags: 0,
	extHeaders: [{ location: 2, target: 2, featureCount: effects.length, effects }],
});
const makeActor = (hp = 50) => {
	const a = { x: 0, y: 0, hp, hpMax: hp };
	a.stats = new StatTable();
	return a;
};

test("op 102 absorbs spells of the protected level, not others", () => {
	const a = makeActor();
	// grant protection vs level 1
	applySpellEffects(a, spell(0, [fx({ opcode: 102, parameter1: 1 })]), 0, 1, a, world);
	assert.ok(a.fxqueue.hasOpcodeWithParam1(102, 1), "level-1 protection record live");
	// a level-1 damage spell is absorbed
	applySpellEffects(a, spell(1, [fx({ opcode: 12, parameter1: 5 })]), 0, 1, a, world);
	assert.equal(a.hp, 50, "level-1 spell absorbed");
	// a level-2 damage spell lands
	applySpellEffects(a, spell(2, [fx({ opcode: 12, parameter1: 5 })]), 0, 1, a, world);
	assert.ok(a.hp < 50, "level-2 spell lands");
});

test("without protection, spells land normally", () => {
	const a = makeActor();
	applySpellEffects(a, spell(1, [fx({ opcode: 12, parameter1: 5 })]), 0, 1, a, world);
	assert.ok(a.hp < 50);
});

test("op 199 spell turning reflects a bounced-level spell back at the caster", () => {
	const caster = makeActor();
	const target = makeActor();
	applySpellEffects(target, spell(0, [fx({ opcode: 199, parameter1: 1 })]), 0, 1, target, world);
	assert.ok(target.stats.getStat(STAT.BOUNCE) & (1 << 1), "bounce bit set");
	applySpellEffects(caster, spell(1, [fx({ opcode: 12, parameter1: 5 })]), 0, 1, target, world);
	assert.equal(target.hp, 50, "target untouched");
	assert.ok(caster.hp < 50, "spell reflected onto the caster");
});
