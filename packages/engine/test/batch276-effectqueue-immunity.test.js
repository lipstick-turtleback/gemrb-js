// Round 653 (Batch 276): EffectQueue weapon immunity / damage reduction / taming.
// Faithful pins for WeaponImmunity (both overloads, EffectQueue.cpp:1988–2018),
// SumDamageReduction (EffectQueue.cpp:2043–2067) and IsTamingOpcode
// (EffectQueue.cpp:2354–2358), on a bound OpcodeRegistry (resolver + flags).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	EFFECT_FLAGS,
	Effect,
	EffectQueue,
	FX_DURATION,
	FX_RESULT,
	IE_INV_ITEM,
	makeEffectDesc,
	OpcodeRegistry,
} from "../src/index.js";

const fx = (o) => Object.assign(new Effect(), o);

// Protection:Weapons → 12, DamageReduction → 20, Tame → 30 (TAMING), Plain → 31.
function immuneQueue() {
	const registry = new OpcodeRegistry();
	registry.registerOpcodes([
		makeEffectDesc("Protection:Weapons", () => FX_RESULT.APPLIED),
		makeEffectDesc("DamageReduction", () => FX_RESULT.APPLIED),
		makeEffectDesc("Tame", () => FX_RESULT.APPLIED, EFFECT_FLAGS.TAMING),
		makeEffectDesc("Plain", () => FX_RESULT.APPLIED),
	]);
	registry.init({ 12: "Protection:Weapons", 20: "DamageReduction", 30: "Tame", 31: "Plain" });
	return new EffectQueue({
		resolveEffect: (ref) => registry.resolveEffect(ref),
		opcodeFlags: (op) => registry.getOpcodeFlags(op),
	});
}

test("WeaponImmunity(opcode,…): enchantment threshold + weapon-type mask (EffectQueue.cpp:1988–2009)", () => {
	const q = immuneQueue();
	// Parameter1=2 → blocks enchantment <= 2; mask 0/value 0 → any weapon type.
	q.addEffect(fx({ Opcode: 12, Parameter1: 2, Parameter3: 0, Parameter4: 0 }));
	assert.equal(q.weaponImmunity(12, 0, 0), true, "enchantment 0 <= 2 blocked");
	assert.equal(q.weaponImmunity(12, 2, 0), true, "enchantment 2 <= 2 blocked");
	assert.equal(q.weaponImmunity(12, 3, 0), false, "enchantment 3 breaches");
	// wrong opcode never matches
	assert.equal(q.weaponImmunity(99, 0, 0), false, "other opcode ignored");
});

test("WeaponImmunity: Parameter1=0 blocks only non-enchanted; negative ignores enchantment (EffectQueue.cpp:1996–2001)", () => {
	const q = immuneQueue();
	q.addEffect(fx({ Opcode: 12, Parameter1: 0, Parameter3: 0, Parameter4: 0 }));
	assert.equal(q.weaponImmunity(12, 0, 0), true, "non-enchanted blocked");
	assert.equal(q.weaponImmunity(12, 1, 0), false, "any enchantment bypasses a 0 threshold");
	// 0xFFFFFFFF → (int)-1: neither skip branch fires → applies at any enchantment
	q.effects.length = 0;
	q.addEffect(fx({ Opcode: 12, Parameter1: 0xffffffff, Parameter3: 0, Parameter4: 0 }));
	assert.equal(q.weaponImmunity(12, 99, 0), true, "negative threshold ignores enchantment");
});

test("WeaponImmunity: weapon-type mask/value gate (EffectQueue.cpp:2003–2005)", () => {
	const q = immuneQueue();
	const MAG = IE_INV_ITEM.MAGICAL;
	// high threshold so enchantment passes; immune only to MAGICAL weapons
	q.addEffect(fx({ Opcode: 12, Parameter1: 9, Parameter3: MAG, Parameter4: MAG }));
	assert.equal(q.weaponImmunity(12, 0, MAG), true, "magical weapon matches mask");
	assert.equal(q.weaponImmunity(12, 0, 0), false, "nonmagical fails mask");
	assert.equal(q.weaponImmunity(12, 0, MAG | IE_INV_ITEM.SILVER), true, "masked bits still match");
});

test("WeaponImmunity: only live effects of the opcode count (EffectQueue.cpp:1990–1992)", () => {
	const q = immuneQueue();
	q.addEffect(
		fx({
			Opcode: 12,
			Parameter1: 5,
			Parameter3: 0,
			Parameter4: 0,
			TimingMode: FX_DURATION.JUST_EXPIRED,
		}),
	);
	assert.equal(q.weaponImmunity(12, 0, 0), false, "expired effect ignored");
	q.addEffect(
		fx({
			Opcode: 12,
			Parameter1: 5,
			Parameter3: 0,
			Parameter4: 0,
			TimingMode: FX_DURATION.DELAY_LIMITED,
		}),
	);
	assert.equal(q.weaponImmunity(12, 0, 0), false, "delayed (not live) ignored");
	q.addEffect(fx({ Opcode: 12, Parameter1: 5, Parameter3: 0, Parameter4: 0 }));
	assert.equal(q.weaponImmunity(12, 0, 0), true, "live effect matches");
});

test("WeaponImmunity (EffectQueue.cpp:2011–2019): resolves Protection:Weapons", () => {
	const q = immuneQueue();
	q.addEffect(fx({ Opcode: 12, Parameter1: 2, Parameter3: 0, Parameter4: 0 }));
	assert.equal(q.weaponImmunity(0, 0), true, "2-arg form resolves the ref");
	assert.equal(q.weaponImmunity(3, 0), false, "enchantment breach via ref form");
	// unresolved ref → false
	const unresolved = new EffectQueue({ resolveEffect: () => -1 });
	unresolved.addEffect(fx({ Opcode: 12, Parameter1: 2 }));
	assert.equal(unresolved.weaponImmunity(0, 0), false, "unresolved Protection:Weapons → false");
});

test("SumDamageReduction: enchantment-gated remaining vs total (EffectQueue.cpp:2043–2067)", () => {
	const q = immuneQueue();
	q.addEffect(fx({ Opcode: 20, Parameter1: 5, Parameter2: 0 })); // ignores enchantment
	q.addEffect(fx({ Opcode: 20, Parameter1: 3, Parameter2: 2 })); // needs ench < 2
	q.addEffect(fx({ Opcode: 20, Parameter1: 4, Parameter2: 10 })); // needs ench < 10
	q.addEffect(fx({ Opcode: 20, Parameter1: 100, TimingMode: FX_DURATION.JUST_EXPIRED })); // expired
	q.addEffect(fx({ Opcode: 99, Parameter1: 100 })); // other opcode
	const ref = { name: "DamageReduction", opcode: -1 };
	assert.deepEqual(
		q.sumDamageReduction(ref, 0),
		{ remaining: 12, total: 12 },
		"all apply at ench 0",
	);
	assert.equal(ref.opcode, 20, "ref resolved");
	assert.deepEqual(
		q.sumDamageReduction(ref, 2),
		{ remaining: 9, total: 12 },
		"p2=2 breached at ench 2",
	);
	assert.deepEqual(
		q.sumDamageReduction(ref, 10),
		{ remaining: 5, total: 12 },
		"only the ignore-ench effect left",
	);
	assert.deepEqual(q.sumDamageReduction(ref, 99), { remaining: 5, total: 12 });
});

test("SumDamageReduction: no live match → remaining -1 (EffectQueue.cpp:2062–2066)", () => {
	const q = immuneQueue();
	assert.deepEqual(
		q.sumDamageReduction({ name: "DamageReduction", opcode: -1 }, 0),
		{ remaining: -1, total: 0 },
		"empty queue",
	);
	q.addEffect(fx({ Opcode: 20, Parameter1: 7, TimingMode: FX_DURATION.JUST_EXPIRED }));
	assert.deepEqual(
		q.sumDamageReduction(20, 0),
		{ remaining: -1, total: 0 },
		"only expired effects",
	);
});

test("PDR-2: damage reduction accumulates into signed ints (EffectQueue.cpp:2043–2065)", () => {
	const q = immuneQueue();
	q.addEffect(fx({ Opcode: 20, Parameter1: 0xfffffffd }));
	q.addEffect(fx({ Opcode: 20, Parameter1: 2, Parameter2: 3 }));
	const ref = { name: "DamageReduction", opcode: -1 };

	assert.deepEqual(q.sumDamageReduction(ref, 3), { remaining: -3, total: -1 });
	assert.deepEqual(q.sumDamageReduction(ref, 2), { remaining: -1, total: -1 });
});

test("IsTamingOpcode: EFFECT_TAMING flag from the bound registry (EffectQueue.cpp:2354–2358)", () => {
	const q = immuneQueue();
	assert.equal(q.isTamingOpcode(30), true, "Tame carries EFFECT_TAMING");
	assert.equal(q.isTamingOpcode(31), false, "Plain has no taming flag");
	assert.equal(q.isTamingOpcode(12), false, "Protection:Weapons not taming");
	assert.equal(q.isTamingOpcode(999), false, "unbound opcode → 0 flags");
});
