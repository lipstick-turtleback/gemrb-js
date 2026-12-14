// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the half of characters/stat-modifiers.md that was unaudited: the damage-type
// fold (ConvertDamageType, Actor.cpp:4729–4782), the resistance pass
// (HandleDamageTypeMods, Actor.cpp:7816–7874), the defense term (GetDefense,
// Actor.cpp:7219–7300) and the STR/STRMODEX rows (GetStrengthBonus,
// Interface.cpp:3955–3971). Literal vectors only; every number is hand-computed.
import assert from "node:assert/strict";
import test from "node:test";
import { GameData } from "../../../packages/engine/src/core/GameData.js";
import { GFFlags } from "../../../packages/engine/src/core/globals.js";
import {
	Actor,
	DR_IMMUNE,
	MAXIMUM_VALUES,
	WEAPON,
} from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { DAMAGE } from "../../../packages/engine/src/includes/damages.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

const ROWS = [
	[DAMAGE.DAMAGE_CRUSHING, IE.IE_RESISTCRUSHING],
	[DAMAGE.DAMAGE_PIERCING, IE.IE_RESISTPIERCING],
	[DAMAGE.DAMAGE_SLASHING, IE.IE_RESISTSLASHING],
	[DAMAGE.DAMAGE_MISSILE, IE.IE_RESISTMISSILE],
	[DAMAGE.DAMAGE_STUNNING, 0], // a row with no resistance stat
	[DAMAGE.DAMAGE_CRUSHINGMISSILE, IE.IE_RESISTMISSILE],
];

/** A bare actor: the four stat tables plus the seams these methods read. */
function actorOf({ resistance = 0, resistStat = IE.IE_RESISTCRUSHING, third = false } = {}) {
	const actor = Object.create(Actor.prototype);
	actor.BaseStats = new Array(256).fill(0);
	actor.Modified = new Array(256).fill(0);
	actor.maximumValues = MAXIMUM_VALUES;
	actor.pcfRegistry = new Map();
	actor.InternalFlags = 0;
	actor.PrevStats = null;
	actor.Modified[resistStat] = resistance;
	actor.AC = {
		GetTotal: () => 5,
		GetDeflectionBonus: () => 3,
		GetArmorBonus: () => 0,
		GetShieldBonus: () => 0,
		GetDexterityBonus: () => 2,
	};
	actor.info = new Map(ROWS.map(([bit, stat]) => [bit, { resistStat: stat, reduction: false }]));
	actor.svc = () => ({
		damageInfo: () => actor.info,
		hasFeature: () => false,
		third,
		resolveEffect: () => -1,
		// BG2 ships ReverseToHit = 1 (unhardcoded/bg2/gemrb.ini:146), the live branch.
		isReverseToHit: () => true,
		// IsInvisibleTo (Actor.cpp:11482–11512): the FIRST argument is the subject being
		// tested, so `isInvisibleTo(attacker, this)` asks "is the attacker invisible?".
		isInvisibleTo: (subject) => Boolean(subject?.invisible),
	});
	actor.invisible = false;
	actor.getName = () => "Tester";
	return actor;
}

test("ConvertDamageType folds the header byte, and mixed types flip on the resistance", () => {
	const plain = actorOf();
	assert.equal(plain.convertDamageType(0), DAMAGE.DAMAGE_CRUSHING);
	assert.equal(plain.convertDamageType(1), DAMAGE.DAMAGE_PIERCING);
	assert.equal(plain.convertDamageType(2), DAMAGE.DAMAGE_CRUSHING); // default arm
	assert.equal(plain.convertDamageType(3), DAMAGE.DAMAGE_SLASHING);
	assert.equal(plain.convertDamageType(4), DAMAGE.DAMAGE_MISSILE);
	assert.equal(plain.convertDamageType(5), DAMAGE.DAMAGE_STUNNING);
	assert.equal(plain.convertDamageType(9), DAMAGE.DAMAGE_CRUSHINGMISSILE); // not MAGICCOLD
	assert.equal(plain.convertDamageType(10), DAMAGE.DAMAGE_CRUSHING);
	// IWD2 (RULES_3ED) folds 4 to the 3ed missile bit (Actor.cpp:4749–4755).
	assert.equal(actorOf({ third: true }).convertDamageType(4), DAMAGE.DAMAGE_PIERCINGMISSILE);
	// 6 → PIERCING only when crushing resistance is the higher one.
	const flip6 = actorOf({ resistance: 50, resistStat: IE.IE_RESISTCRUSHING });
	flip6.Modified[IE.IE_RESISTPIERCING] = 20;
	assert.equal(flip6.convertDamageType(6), DAMAGE.DAMAGE_PIERCING);
	const even6 = actorOf({ resistance: 20, resistStat: IE.IE_RESISTCRUSHING });
	even6.Modified[IE.IE_RESISTPIERCING] = 20;
	assert.equal(even6.convertDamageType(6), DAMAGE.DAMAGE_CRUSHING); // 20 > 20 is false
	// 7 starts at SLASHING and flips to PIERCING when slashing resistance is higher.
	const flip7 = actorOf({ resistance: 60, resistStat: IE.IE_RESISTSLASHING });
	flip7.Modified[IE.IE_RESISTPIERCING] = 20;
	assert.equal(flip7.convertDamageType(7), DAMAGE.DAMAGE_PIERCING);
	const noFlip7 = actorOf({ resistance: 10, resistStat: IE.IE_RESISTSLASHING });
	noFlip7.Modified[IE.IE_RESISTPIERCING] = 20; // 10 > 20 is false
	assert.equal(noFlip7.convertDamageType(7), DAMAGE.DAMAGE_SLASHING);
	// 8 flips to SLASHING when crushing resistance beats slashing.
	const flip8 = actorOf({ resistance: 40, resistStat: IE.IE_RESISTCRUSHING });
	flip8.Modified[IE.IE_RESISTSLASHING] = 30;
	assert.equal(flip8.convertDamageType(8), DAMAGE.DAMAGE_SLASHING);
	assert.equal(flip8.convertDamageType(8) === DAMAGE.DAMAGE_CRUSHING, false);
});

test("a resistance percentage truncates toward zero, and only the remainder lands", () => {
	const hit = (actor, damage, type = DAMAGE.DAMAGE_CRUSHING) =>
		actor.handleDamageTypeMods(type, null, damage);
	const half = actorOf({ resistance: 50 });
	assert.deepEqual(hit(half, 21), { damage: 11, resisted: 10 }); // trunc(10.5)
	const full = actorOf({ resistance: 100 });
	assert.deepEqual(hit(full, 21), { damage: 0, resisted: DR_IMMUNE }); // 999999, damage 0
	// Over 100 %: the negative remainder survives only with HEAL_ON_100PLUS.
	// Over 100 %: only RESISTFIRE's clamp (200) admits 150; crushing stops at 100.
	const fireRow = () => new Map([[DAMAGE.DAMAGE_CRUSHING, { resistStat: IE.IE_RESISTFIRE }]]);
	const heal = actorOf({ resistance: 150, resistStat: IE.IE_RESISTFIRE });
	heal.info = fireRow();
	heal.svc = () => ({
		damageInfo: () => heal.info,
		hasFeature: (f) => f === GFFlags.HEAL_ON_100PLUS,
		third: false,
		resolveEffect: () => -1,
	});
	assert.deepEqual(hit(heal, 10), { damage: -5, resisted: DR_IMMUNE }); // 10 - 15 heals
	const noHeal = actorOf({ resistance: 150, resistStat: IE.IE_RESISTFIRE });
	noHeal.info = fireRow();
	assert.deepEqual(hit(noHeal, 10), { damage: 0, resisted: DR_IMMUNE }); // clamped
	const weak = actorOf({ resistance: -50 }); // susceptibility adds damage
	assert.deepEqual(hit(weak, 21), { damage: 31, resisted: -10 });
	// A row without a resistance stat is skipped entirely.
	assert.deepEqual(hit(full, 21, DAMAGE.DAMAGE_STUNNING), { damage: 21, resisted: 0 });
	// A missing row is not a resistance either.
	assert.deepEqual(hit(full, 21, 0x2000), { damage: 21, resisted: 0 });
});

test("the buggy-data guard zeroes a resistance above maximum_values[stat]", () => {
	// RESISTFIRE's clamp is 200 in Actor.cpp:1504–1525; 300 is out of range.
	assert.ok(MAXIMUM_VALUES[IE.IE_RESISTFIRE] > 150);
	const bad = actorOf({ resistance: 300, resistStat: IE.IE_RESISTFIRE });
	bad.info = new Map([[DAMAGE.DAMAGE_CRUSHING, { resistStat: IE.IE_RESISTFIRE }]]);
	assert.deepEqual(bad.handleDamageTypeMods(DAMAGE.DAMAGE_CRUSHING, null, 20), {
		damage: 20,
		resisted: 0,
	});
	const good = actorOf({ resistance: 150, resistStat: IE.IE_RESISTFIRE });
	good.info = new Map([[DAMAGE.DAMAGE_CRUSHING, { resistStat: IE.IE_RESISTFIRE }]]);
	assert.deepEqual(good.handleDamageTypeMods(DAMAGE.DAMAGE_CRUSHING, null, 20), {
		damage: 0, // 20 - trunc(20 * 150 / 100) = 20 - 30
		resisted: DR_IMMUNE,
	});
});

test("GetDefense adds the armor total, the bypass quirk and the invisibility arms", () => {
	// GetDefense takes the extended-header INDEX and folds it (0 → crushing, 1 → piercing).
	const plain = actorOf();
	assert.equal(plain.getDefense(0), 5); // AC total, no attacker
	plain.Modified[IE.IE_ACCRUSHINGMOD] = 2;
	assert.equal(plain.getDefense(0), 7);
	assert.equal(plain.getDefense(1), 5); // a different type, no mod
	// A bypass swing drops armor and shields but keeps deflection: 5 - 3 + 2.
	assert.equal(plain.getDefense(0, WEAPON.BYPASS), 4);
	// Without ReverseToHit the bypass arm drops the armor and shield buckets instead
	// (Actor.cpp:7265–7278).
	const forward = actorOf();
	forward.svc = () => ({ ...actorOf().svc(), isReverseToHit: () => false });
	forward.Modified[IE.IE_ACCRUSHINGMOD] = 2;
	assert.equal(forward.getDefense(0, WEAPON.BYPASS), 7); // 5 - 0 - 0 + 2
	forward.AC.GetArmorBonus = () => 1;
	forward.AC.GetShieldBonus = () => 2;
	assert.equal(forward.getDefense(0, WEAPON.BYPASS), 4); // 5 - 1 - 2 + 2
	// An invisible melee attacker with a backstab multiplier removes the Dexterity AC.
	const backstab = actorOf();
	backstab.Modified[IE.IE_ACCRUSHINGMOD] = 2;
	const attacker = { invisible: true, getStat: () => 2 };
	assert.equal(backstab.getDefense(0, WEAPON.MELEE, attacker), 5); // 7 - 2
	// The same attacker at multiplier 1 changes nothing (the > 1 gate).
	const weak = { invisible: true, getStat: () => 1 };
	assert.equal(backstab.getDefense(0, WEAPON.MELEE, weak), 7);
	// A ranged attack does not take the Dexterity AC (the WEAPON_MELEE gate).
	assert.equal(backstab.getDefense(0, WEAPON.RANGED, attacker), 7);
	// An invisible target is 4 easier to hit (the signed-AC quirk): 5 + 4.
	const target = actorOf();
	target.invisible = true;
	assert.equal(target.getDefense(0, 0, { invisible: false, getStat: () => 0 }), 9);
});

test("GetStrengthBonus reads strmod, adds strmodex at 18 and clamps to MaximumAbility", () => {
	const strmod = new Array(4 * 26).fill(0);
	strmod[18] = 1; // TO_HIT column 0
	strmod[19] = 3;
	strmod[20] = 3;
	strmod[25] = 5;
	strmod[26 + 18] = 2; // DAMAGE column 1
	strmod[26 + 19] = 7;
	strmod[26 + 20] = 8;
	const strmodex = new Array(4 * 101).fill(0);
	strmodex[100] = 2; // TO_HIT, ex 100
	strmodex[101 + 50] = 1; // DAMAGE, ex 50
	strmodex[101 + 100] = 4;
	let third = false;
	const table = {
		svc: () => ({ hasFeature: () => third, getMaximumAbility: () => 25 }),
		getAbilityTables: () => ({ strmod, strmodex }),
	};
	const bonus = (column, value, ex = 0) =>
		GameData.prototype.getStrengthBonus.call(table, column, value, ex);
	assert.equal(bonus(0, 18, 50), 1); // 1 + strmodex[50] = 0
	assert.equal(bonus(0, 18, 100), 3); // 1 + 2
	assert.equal(bonus(0, 19, 100), 3); // 3 + 0: the extension is 18-only
	assert.equal(bonus(1, 18, 50), 3); // 2 + 1 (18/50 → +3)
	assert.equal(bonus(1, 18, 100), 6); // 2 + 4 (18/100 → +6)
	assert.equal(bonus(1, 20, 0), 8);
	// Clamp(value, 0, MaximumAbility): 30 reads row 25, a negative reads row 0.
	assert.equal(bonus(0, 30, 0), 5);
	assert.equal(bonus(0, -3, 0), 0);
	// Clamp(ex, 0, 100) and the RULES_3ED skip.
	assert.equal(bonus(1, 18, 400), 6);
	assert.equal(bonus(4, 18, 0), -9999); // out-of-range column sentinel
	third = true;
	assert.equal(bonus(1, 18, 100), 2); // no strmodex under 3ed
});

test("GetDexterityBonus indexes the dexmod AC column the page quotes", () => {
	// dexmod.2da column 2 on the demo disc: dex 0-5 5,5,4,3,2,1; 6-14 zero;
	// 15-25 -1,-2,-3,-4,-4,-4,-5,-5,-5,-6,-6 (Interface.cpp:3982–3994).
	const ac = [
		5, 5, 4, 3, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, -1, -2, -3, -4, -4, -4, -5, -5, -5, -6, -6,
	];
	const dexmod = new Array(3 * 26).fill(0);
	ac.forEach((value, dex) => {
		dexmod[2 * 26 + dex] = value;
	});
	const table = {
		svc: () => ({ hasFeature: () => false, getMaximumAbility: () => 25 }),
		getAbilityTables: () => ({ dexmod }),
	};
	for (const [dex, expected] of ac.entries())
		assert.equal(GameData.prototype.getDexterityBonus.call(table, 2, dex), expected, `dex ${dex}`);
	assert.equal(GameData.prototype.getDexterityBonus.call(table, 3, 10), -9999);
});
