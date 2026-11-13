// Pass-3 parity recheck (round 252): Protection:Weapons (op 120) + the weapon
// enchantment / item-flags model it needs. fx_immune_to_weapon (FXOpcodes.cpp:3922)
// decodes Parameter2 into (level, mask, value) stored as Parameter1/3/4 on
// FirstApply; the block is EffectQueue::WeaponImmunity (EffectQueue.cpp:1988),
// ported as combat.js weaponImmunity and wired into the melee damage path
// (Actor.cpp:9621/9671). wi.enchantment = item->Enchantment (Inventory.cpp:1506,
// ITM 0x60); wi.itemflags = ITM flags <<8 (Interface.cpp:3336, IE_INV_ITEM_* space).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	applySpellEffects,
	FX_DURATION,
	IE_INV_ITEM,
	OPCODE_PROTECTION_WEAPONS,
	Scriptable,
	StatTable,
	weaponImmunity,
	weaponInfoFromHeader,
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
	name: "WEAPPROT",
	spellType: 2,
	spellLevel: 0,
	flags: 0,
	extHeaders: [{ location: 2, target: 2, featureCount: effects.length, effects }],
});
const makeActor = () => {
	const a = new Scriptable({ scriptName: "TARGET" });
	a.stats = new StatTable();
	a.hp = a.hpMax = 50;
	return a;
};
const protect = (target, parameter1, parameter2) =>
	applySpellEffects(
		target,
		spell([fx({ opcode: OPCODE_PROTECTION_WEAPONS, parameter1, parameter2 })]),
		0,
		1,
		target,
		world,
	);
const liveFx = (target) =>
	target.fxqueue.effects.find((f) => f.opcode === OPCODE_PROTECTION_WEAPONS);

test("weaponInfoFromHeader carries enchantment + itemflags (ITM flags <<8)", () => {
	const header = { diceThrown: 1, diceSides: 8, damageType: 1 };
	const itm = { enchantment: 3, flags: 0x40 }; // IE_ITEM_MAGICAL
	const wi = weaponInfoFromHeader(header, "SW1H01", itm);
	assert.equal(wi.enchantment, 3);
	assert.equal(wi.itemflags, 0x40 << 8, "ITM flags shifted into IE_INV_ITEM space");
	assert.equal(wi.itemflags & IE_INV_ITEM.MAGICAL, IE_INV_ITEM.MAGICAL);
});

test("op 120 case 2 (nonmagical) decodes mask=MAGICAL value=0 level=-1", () => {
	const a = makeActor();
	protect(a, 0, 2);
	const f = liveFx(a);
	assert.equal(f.parameter1, -1, "level -1 (any enchantment)");
	assert.equal(f.parameter3, IE_INV_ITEM.MAGICAL, "mask");
	assert.equal(f.parameter4, 0, "value 0 = nonmagical");
});

test("op 120 case 1 (magical) decodes mask=value=MAGICAL", () => {
	const a = makeActor();
	protect(a, 0, 1);
	const f = liveFx(a);
	assert.equal(f.parameter3, IE_INV_ITEM.MAGICAL);
	assert.equal(f.parameter4, IE_INV_ITEM.MAGICAL);
});

test("op 120 case 0 (enchantment threshold) stores level=Parameter1", () => {
	const a = makeActor();
	protect(a, 2, 0);
	const f = liveFx(a);
	assert.equal(f.parameter1, 2, "blocks enchantment <= 2");
	assert.equal(f.parameter3, 0);
	assert.equal(f.parameter4, 0);
});

test("weaponImmunity blocks a nonmagical weapon under case 2, not a magical one", () => {
	const a = makeActor();
	protect(a, 0, 2); // immune to nonmagical
	assert.equal(weaponImmunity(a, 0, 0), true, "nonmagical (enchantment 0, no flags) blocked");
	assert.equal(weaponImmunity(a, 1, IE_INV_ITEM.MAGICAL), false, "magical weapon lands");
});

test("weaponImmunity enchantment threshold: blocks <= level, not above", () => {
	const a = makeActor();
	protect(a, 2, 0); // immune to enchantment <= 2
	assert.equal(weaponImmunity(a, 2, 0), true, "enchantment 2 blocked");
	assert.equal(weaponImmunity(a, 3, 0), false, "enchantment 3 lands");
});

test("weaponImmunity is false without a protection record", () => {
	const a = makeActor();
	assert.equal(weaponImmunity(a, 0, 0), false);
});

test("FirstApply gate: a refresh does not re-decode the stored parameters", () => {
	const a = makeActor();
	protect(a, 5, 13); // case 13: value=Parameter1(5), mask=0, level=-1
	const f = liveFx(a);
	assert.equal(f.parameter4, 5, "custom value captured on first apply");
	assert.equal(f.parameter1, -1);
	// Re-apply (refresh): the decode must not run again (parameter1 is now -1,
	// re-decoding case 13 would clobber value to -1).
	applySpellEffects(
		a,
		spell([fx({ opcode: OPCODE_PROTECTION_WEAPONS, parameter1: 5, parameter2: 13 })]),
		0,
		1,
		a,
		world,
	);
	assert.equal(liveFx(a).parameter4, 5, "value preserved across refresh");
});
