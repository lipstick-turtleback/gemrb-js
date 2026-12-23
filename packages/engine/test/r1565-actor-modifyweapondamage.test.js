// r1565 — verify ModifyWeaponDamage (Actor.cpp:9617–9704) in Actor.js against upstream:
// AdjustEnchantment → target WeaponImmunity(enchantment, itemflags); BACKSTABDAMAGEMULTIPLIER
// > 0 in 3ed → GetSneakAttackDamage into extraDamage (added AFTER the crit multiplier);
// non-3ed multiplier > 1 → preferSneakAttack: sneakatt.2da dice (class row, level-1 column)
// or (level/4)+1 d6 fallback, else aDnD GetBackstabDamage replaces damage; crippling strike:
// BackstabResRef → ApplySpell(BackstabResRef, target, this, power) (power from crippstr+1),
// else preferSneak → two malus effects (ToHitModifier + DamageBonusModifier, −(level−1)/4,
// Duration = turn_sec). damage += WeaponDamageBonus(wi). Immunity → damage 0, crit false,
// InParty → WeaponIneffective + Autopause(UNUSABLE). PST STATE_CRIT_PROT → crit false.
// Crit: helmet ProvidesCriticalAversion → NoCritical on target, crit false; else
// damage *= wi.critmulti + DirtyFighting → ApplySpell("dirty", …, multiplier). extraDamage
// added last, unaffected by the crit multiplier.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { FT, GUIColors } from "../src/core/DisplayMessage.js";
import { AUTOPAUSE } from "../src/core/Interface.js";
import { CFGCache, Verbal } from "../src/core/Scriptable/Actor.js";
import { Feat } from "../src/includes/ie_feats.js";
import { Actor, HCStrings, IE } from "../src/index.js";

function mkAttacker({
	third = false,
	multiplier = 0,
	preferSneak = false,
	backstabResRef = "",
	pstflags = false,
	inParty = 1,
	level = 9,
	dirtyFighting = false,
	sneakDice = 0,
	crippPower = 0,
} = {}) {
	const applied = [];
	const spells = [];
	const created = [];
	const rolls = [];
	const pauses = [];
	const strings = [];
	const a = new Actor({
		turnSec: 60,
		gameData: {
			loadTable: (ref) =>
				ref === "sneakatt"
					? { getRowIndex: () => 0, queryFieldSigned: () => sneakDice }
					: ref === "crippstr"
						? { getRowIndex: () => 0, queryFieldSigned: () => crippPower }
						: null,
		},
		hasFeedback: (f) => f === FT.COMBAT,
		displaymsg: { displayConstantStringName: (...args) => strings.push(args) },
		applyEffect: (fx, target, src) => applied.push([fx, target, src]),
		applySpell: (...args) => spells.push(args),
	});
	a.third = third;
	a.InParty = inParty;
	a.Modified[IE.IE_BACKSTABDAMAGEMULTIPLIER] = multiplier;
	a.BackstabResRef = backstabResRef;
	CFGCache.preferSneakAttack = Number(preferSneak); // the "3E Thief Sneak Attack" option
	a.svc = () => ({
		pstflags,
		autopause: (...args) => pauses.push(args),
	});
	a.fxqueue = {
		hasEffect: () => null,
		createEffect: (ref, p1, p2, dur) => {
			const fx = { ref, p1, p2, dur, Duration: 0 };
			created.push(fx);
			return fx;
		},
	};
	a.getXPLevel = () => level;
	a.getActiveClass = () => 3;
	a.getClassName = () => "THIEF";
	a.weaponDamageBonus = () => 2;
	a.luckyRoll = (dice, size, add, flags, opp) => {
		rolls.push([dice, size, add, flags, opp]);
		return dice * size + add;
	};
	a.getBackstabDamage = (t, w, m, dmg) => dmg + 100 * m; // marker: aDnD backstab replaces damage
	a.getSneakAttackDamage = (t, w, m, imm) => 7 * m;
	a.hasFeat = (f) => f === Feat.DirtyFighting && dirtyFighting;
	a.displayStringOrVerbalConstant = (s, v) => strings.push([s, v]);
	return { a, applied, spells, created, rolls, pauses, strings };
}

function mkTarget({ immunity = false, helmet = false, critProt = false } = {}) {
	return {
		fxqueue: { weaponImmunity: () => immunity },
		inventory: { providesCriticalAversion: () => helmet },
		Modified: { [IE.IE_STATE_ID]: critProt ? IE.STATE_CRIT_PROT : 0 },
	};
}

const WI = { enchantment: 0, itemflags: 0, critmulti: 2, item: { ItemType: 5, Flags: 0 } };

test("r1565: weapon immunity → damage 0, crit false, InParty feedback + UNUSABLE autopause (:9666–9674)", () => {
	const { a, pauses, strings } = mkAttacker({ multiplier: 0 });
	const r = a.modifyWeaponDamage(WI, mkTarget({ immunity: true }), 10, true);
	assert.deepEqual(r, { damage: 0, critical: false });
	assert.deepEqual(strings[0], [HCStrings.WeaponIneffective, Verbal.WeaponIneffective]);
	assert.deepEqual(pauses, [[AUTOPAUSE.UNUSABLE, a]]);
});

test("r1565: critical hit multiplies by critmulti; DirtyFighting applies the dirty spell (:9685–9697)", () => {
	const dirty = mkAttacker({ dirtyFighting: true, multiplier: 2, third: true });
	// 3ed: multiplier 2 → sneak extraDamage 14, added AFTER crit
	const r = dirty.a.modifyWeaponDamage(WI, mkTarget(), 10, true);
	// dmg = 10 + weaponDamageBonus 2 = 12; crit ×2 = 24; + extraDamage 14 = 38
	assert.deepEqual(
		r,
		{ damage: 38, critical: true },
		"extraDamage is added after the crit multiplier (:9701–9703)",
	);
	assert.equal(dirty.spells[0][0], "dirty");
	assert.equal(dirty.spells[0][3], 2, "ApplySpell(dirty, target, this, multiplier) (:9695–9697)");
});

test("r1565: helmet critical aversion → NoCritical on target, crit cleared, no multiplication (:9680–9684)", () => {
	const { a, strings } = mkAttacker({});
	const r = a.modifyWeaponDamage(WI, mkTarget({ helmet: true }), 10, true);
	assert.deepEqual(r, { damage: 12, critical: false }, "10 + 2 bonus, NOT ×2");
	assert.deepEqual(
		strings[0],
		[HCStrings.NoCritical, GUIColors.WHITE, strings[0][2]],
		"NoCritical displayed on the target",
	);
});

test("r1565: PST critical protection clears crit (:9676–9678)", () => {
	const { a } = mkAttacker({ pstflags: true });
	const r = a.modifyWeaponDamage(WI, mkTarget({ critProt: true }), 10, true);
	assert.equal(r.critical, false);
	assert.equal(r.damage, 12);
});

test("r1565: non-3ed backstab — aDnD path replaces damage when !preferSneak (:9635–9637)", () => {
	const { a } = mkAttacker({ multiplier: 3, preferSneak: false, level: 9 });
	const r = a.modifyWeaponDamage(WI, mkTarget(), 10, false);
	// GetBackstabDamage marker: 10 + 100*3 = 310; + weapon bonus 2 = 312
	assert.equal(r.damage, 312);
});

test("r1565: non-3ed preferSneak — sneakatt table dice, crippling strike malus effects (:9627–9633, :9648–9661)", () => {
	const { a, rolls, created, applied } = mkAttacker({
		multiplier: 2,
		preferSneak: true,
		level: 9,
		sneakDice: 4,
	});
	const r = a.modifyWeaponDamage(WI, mkTarget(), 10, false);
	assert.deepEqual(
		rolls[0].slice(0, 4),
		[4, 6, 0, 0],
		"sneakatt row dice, LuckyRoll(dice, 6, 0, 0, target)",
	);
	// extraDamage = 4*6 = 24; dmg = 10 + 2 + 24 = 36
	assert.equal(r.damage, 36);
	// crippling strike: malus = -(level-1)/4 = -2, two effects with Duration = turn_sec
	assert.equal(created.length, 2);
	assert.equal(created[0].ref.name, "ToHitModifier");
	assert.equal(created[1].ref.name, "DamageBonusModifier");
	assert.equal(created[0].p1, -2, "malus = -int((level-1)/4) (:9650)");
	assert.equal(created[0].Duration, 60, "Duration = turn_sec (:9652)");
	assert.equal(applied.length, 2, "both applied to the target");
});

// BACKSTAB-STAR-1: "*" is "no spell" (Actor.h:521), so nothing is cast and the penalty is given.
test("r1565: a backstab without its own spell casts nothing", () => {
	const { a, spells, created } = mkAttacker({
		multiplier: 2,
		preferSneak: true,
		backstabResRef: "*",
		level: 9,
	});
	a.modifyWeaponDamage(WI, mkTarget(), 10, false);
	assert.equal(spells.length, 0);
	assert.equal(created.length, 2);
});

test("r1565: BackstabResRef set → crippstr power + ApplySpell(BackstabResRef) instead of malus fx (:9639–9646)", () => {
	const { a, spells, created } = mkAttacker({
		multiplier: 2,
		preferSneak: true,
		backstabResRef: "BACKSTAB",
		crippPower: 5,
		level: 9,
	});
	a.modifyWeaponDamage(WI, mkTarget(), 10, false);
	assert.equal(spells.length, 1);
	assert.deepEqual(spells[0].slice(0, 1), ["BACKSTAB"]);
	assert.equal(spells[0][3], 6, "spellPower = crippstr[class][level-1] + 1 = 5 + 1 (:9644)");
	assert.equal(created.length, 0, "no inline malus effects when BackstabResRef is set");
});

test("r1565: sneakatt table absent → (level/4)+1 d6 fallback (:9632–9633)", () => {
	const { a, rolls } = mkAttacker({ multiplier: 2, preferSneak: true, level: 9 });
	a.services = { ...a.services, gameData: { loadTable: () => null } };
	a.modifyWeaponDamage(WI, mkTarget(), 10, false);
	assert.deepEqual(rolls[0].slice(0, 3), [3, 6, 0], "int(9/4)+1 = 3 dice");
});

test("BSD-1: a signed negative multiplier grants no backstab or sneak damage (Actor.cpp:9621–9627)", () => {
	for (const third of [false, true]) {
		const { a } = mkAttacker({ multiplier: 0xfffffffe, third });
		assert.equal(a.modifyWeaponDamage(WI, mkTarget(), 10, false).damage, 12);
	}
});

test("BSD-1: fallback sneak dice use signed level and truncate toward zero (Actor.cpp:9623–9655)", () => {
	const { a, rolls, created } = mkAttacker({
		multiplier: 2,
		preferSneak: true,
		level: 0xfffffffd,
	});
	a.services = { ...a.services, gameData: { loadTable: () => null } };
	assert.equal(a.modifyWeaponDamage(WI, mkTarget(), 10, false).damage, 18);
	assert.deepEqual(rolls[0].slice(0, 3), [1, 6, 0]);
	assert.deepEqual(
		created.map((fx) => fx.p1),
		[1, 1],
	);
});
