// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the MC_LARGE_CREATURE alternate damage dice that
// mechanics/characters/stat-modifiers.md describes (§"MC_LARGE_CREATURE
// alternative damage dice"): non-3ed only, the alt triplet replaces the header
// dice and its bonus replaces DamageBonus (Actor.cpp:7552–7557,
// Actor.js:8336–8347). Literal draws; the weapon chain is stubbed, the dice
// block runs for real.
import assert from "node:assert/strict";
import test from "node:test";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

const TIME = { attack_round_size: 100 };

function fxqueue() {
	return {
		hasEffect: () => null,
		hasEffectWithParam: () => false,
		removeAllEffects: () => {},
		svc: () => ({ resolveEffect: () => -1 }),
		createEffect: () => null,
	};
}

/** A hit at to-hit 17 vs defense 5 with roll 15, so the dice block is reached. */
function scene({ large = true, third = false, alt = true } = {}) {
	const target = new Actor({ getTime: () => TIME, hasFeedback: () => false });
	target.InParty = 0;
	target.area = "area";
	target.getDefense = () => 5;
	const stat = target.getStat.bind(target);
	target.getStat = (statId) =>
		statId === IE.IE_MC_FLAGS && large ? IE.MC_LARGE_CREATURE : stat(statId);
	const fx = fxqueue();
	target.fxqueue = fx;
	const a = new Actor({
		getTime: () => TIME,
		attackRoundSize: TIME.attack_round_size,
		gameData: { getMiscRule: (k) => (k === "ATTACK_ROLL_DICE_SIDES" ? 20 : 0) },
		withinPersonalRange: () => true,
		hasFeedback: () => false,
		fxqueue: fx,
	});
	a.InParty = 0;
	a.third = third;
	a.PCStats = null;
	a.area = { getActorByGlobalID: (id) => (id === 7 ? target : null) };
	a.objects.LastTarget = 7;
	a.getCurrentArea = () => "area";
	a.setStance = () => {};
	a.playSwingSound = () => {};
	a.getCombatDetails = () => ({ ok: true, toHit: 17, damageBonus: 0, speed: 0, criticalBonus: 0 });
	a.weaponInfo[0] = {
		extHeader: {
			Speed: 0,
			DamageType: 0,
			DiceThrown: 1,
			DiceSides: 8,
			DamageBonus: 0,
			AltDiceThrown: 2,
			AltDiceSides: 4,
			AltDamageBonus: alt ? 3 : 0,
		},
		wflags: 0,
		slot: 0,
	};
	a.weaponInfo[1].extHeader = null;
	// One swing this round: InitRound derives it from the doubled APR byte.
	a.BaseStats[IE.IE_NUMBEROFATTACKS] = 2;
	a.Modified[IE.IE_NUMBEROFATTACKS] = 2;
	a.modifyWeaponDamage = (_wi, _t, damage, critical) => ({ damage, critical });
	const draws = [];
	a.luckyRoll = (dice, size, add) => {
		draws.push([dice, size, add]);
		if (size === 20) return 15; // hit, not a critical
		if (size === 6) return add + 4; // initiative nets to the speed factor floor
		return size * 10 + add; // 4 -> 43, 8 -> 83
	};
	const used = [];
	a.useItem = (...args) => used.push(args);
	a.performAttack(1);
	return { a, draws, used, launch: used.find((entry) => typeof entry[0] === "number") };
}

test("a large creature takes the alt triplet instead of the header dice", () => {
	const { draws, launch } = scene({ large: true });
	// 2d4+3, not 1d8: the damage draw is the alt pair with the alt bonus.
	assert.deepEqual(draws.at(-1), [2, 4, 3]);
	assert.equal(launch?.[4], 43, "4 * 10 + 3 from the forced alt draw");
});

test("without MC_LARGE_CREATURE, and under 3ed rules, the header dice are used", () => {
	const small = scene({ large: false });
	assert.deepEqual(small.draws.at(-1), [1, 8, 0]);
	assert.equal(small.launch?.[4], 80);
	const third = scene({ large: true, third: true });
	assert.deepEqual(third.draws.at(-1), [1, 8, 0], "the alt branch is 2nd-edition only");
	assert.equal(third.launch?.[4], 80);
});
