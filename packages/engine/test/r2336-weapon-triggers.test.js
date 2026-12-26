// SPDX-License-Identifier: GPL-2.0-or-later
// WEAPAI-1: WeaponEffectiveVs and WeaponCanDamage answer with the rules a real blow uses; upstream
// leaves both as TODOs that always fail (Triggers.cpp:4740–4763). SUMMON-HOLD-1 and the armor
// without a look are here too. What the creatures then do is in tests/integration/summons.test.js.
import assert from "node:assert/strict";
import test from "node:test";
import { statTriggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";
import { EAM, summonCreature } from "../src/core/Interface.js";
import { Actor, Effect, EffectQueue, IE } from "../src/index.js";

const PROTECTION = 120;
const SLASHING = 0x100;
const damageInfo = () =>
	new Map([
		[0, { resistStat: IE.IE_RESISTCRUSHING }],
		[SLASHING, { resistStat: IE.IE_RESISTSLASHING }],
	]);

function fighter() {
	const services = {
		resolveEffect: ({ name }) => (name === "Protection:Weapons" ? PROTECTION : -1),
		hasFeature: () => false,
		damageInfo,
	};
	const a = new Actor(services);
	a.fxqueue = new EffectQueue(services);
	Object.assign(a.weaponInfo[0], {
		extHeader: { DamageType: 3 },
		enchantment: 1,
		itemflags: 0x40,
	});
	a.isDualWielding = () => false;
	return a;
}
const immune = (target, upTo) =>
	target.fxqueue.effects.push(
		Object.assign(new Effect(), { Opcode: PROTECTION, TimingMode: 1, Parameter1: upTo >>> 0 }),
	);
const ask = (name, sender, target, hand = 1) =>
	statTriggerLinks.find(([label]) => label === name)[1](
		sender,
		{ int0Parameter: hand },
		{ matching: { getScriptableFromObject: () => target } },
	);

test("a weapon works on an ordinary target, and on nobody without a target", () => {
	const me = fighter();
	for (const name of ["weaponeffectivevs", "weaponcandamage"]) {
		assert.equal(ask(name, me, fighter()), 1);
		assert.equal(ask(name, me, null), 0);
	}
});

test("a target immune to the weapon's enchantment fails both, a stronger weapon passes", () => {
	const me = fighter();
	const target = fighter();
	immune(target, 1);
	assert.equal(ask("weaponeffectivevs", me, target), 0);
	assert.equal(ask("weaponcandamage", me, target), 0);
	me.weaponInfo[0].enchantment = 2;
	assert.equal(ask("weaponeffectivevs", me, target), 1);
});

test("full resistance to the damage type fails only WeaponCanDamage", () => {
	const me = fighter();
	const target = fighter();
	target.Modified[IE.IE_RESISTSLASHING] = 99;
	assert.equal(ask("weaponcandamage", me, target), 1);
	target.Modified[IE.IE_RESISTSLASHING] = 100;
	assert.equal(ask("weaponeffectivevs", me, target), 1);
	assert.equal(ask("weaponcandamage", me, target), 0);
	// a target weak to the type takes more, and the stored bit pattern is no big number
	target.Modified[IE.IE_RESISTSLASHING] = -50;
	assert.equal(ask("weaponcandamage", me, target), 1);
});

test("the hand picks the weapon, and asking leaves the hand of the current blow alone", () => {
	const me = fighter();
	const target = fighter();
	immune(target, 1);
	Object.assign(me.weaponInfo[1], { extHeader: { DamageType: 3 }, enchantment: 3 });
	assert.equal(ask("weaponeffectivevs", me, target, 2), 0, "nothing in the off hand");
	me.isDualWielding = () => true;
	me.usedLeftHand = false;
	assert.equal(ask("weaponeffectivevs", me, target, 1), 0);
	assert.equal(ask("weaponeffectivevs", me, target, 2), 1);
	assert.equal(ask("weaponeffectivevs", me, target, 3), 1, "either hand will do");
	assert.equal(me.usedLeftHand, false);
});

test("a summoned creature is hidden and held while its arrival plays", () => {
	const asked = [];
	const map = { addActor() {}, addVVCell() {}, countSummons: () => 0 };
	const body = new Actor({ hasFeature: () => false });
	body.setPosition = () => {};
	summonCreature(
		{
			game: { gameTime: 100, getCurrentArea: () => map },
			gameData: {
				getCreature: () => body,
				getSummoningLimit: () => 0,
				getScriptedAnimation: () => ({
					setPos() {},
					playOnce() {},
					getSequenceDuration: () => 50,
				}),
			},
			createEffect: (ref, p1, p2, timing) => {
				asked.push([ref.name, p2, timing]);
				return new Effect();
			},
			applyEffect: (fx) => asked.push(fx.Duration),
		},
		"WOLF",
		"SPARKLE",
		null,
		null,
		{ x: 0, y: 0 },
		EAM.DEFAULT,
		0,
		null,
	);
	assert.deepEqual(asked, [["SummonDisable", 1, 4096], 145]);
});

test("armor without a look of its own makes no sound", () => {
	const a = fighter();
	for (const code of [undefined, "", " ", "1"]) {
		a.getArmorCode = () => code;
		assert.equal(a.getArmorSound(), "");
	}
	a.getArmorCode = () => "3";
	assert.match(a.getArmorSound(), /^ARM_03/);
});
