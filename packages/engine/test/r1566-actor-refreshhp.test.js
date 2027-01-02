// r1566 — verify RefreshHP (Actor.cpp:2931–3008) in Actor.js against upstream: single-class
// bonus = GetHpAdjustment(bonlevel), bonlevel clamped to maxLevelForHpRoll[class-1] when
// !third; dual-class: oldbonus × clamped old level (+ new-class bonus only when the old
// class is reactivated; warrior/ranger old class uses STAT_CON_HP_WARRIOR for oldbonus and
// STAT_CON_HP_NORMAL for the new, else GetHpAdjustment(bonlevel)); negative bonus that
// would zero MAXHP is clamped to 1 − MAXHP; MAXHP += bonus always (even dead), but current
// HP is only adjusted when !STATE_DEAD && Timers.checkHP != 2 && bonus != lastConBonus, by
// bonus − lastConBonus (EE temporary-con behavior); Timers.lastConBonus = bonus.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Actor, IE } from "../src/index.js";

function mkActor({ third = false, con = 16 } = {}) {
	const hpSets = [];
	const a = new Actor({
		maxLevelForHpRoll: [10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10],
		statConHpWarrior: 1,
		statConHpNormal: 2,
		getConstitutionBonus: (which, c) => (which === 1 ? 3 : c >= 15 ? 2 : 0), // warrior 3, normal 2 at CON 16
	});
	a.third = third;
	a.Modified[IE.IE_CON] = con;
	a.BaseStats[IE.IE_CON] = con;
	a.Modified[IE.IE_CLASS] = 1; // fighter
	a.BaseStats[IE.IE_CLASS] = 1;
	a.Modified[IE.IE_MAXHITPOINTS] = 50;
	a.BaseStats[IE.IE_MAXHITPOINTS] = 50;
	a.Modified[IE.IE_HITPOINTS] = 30;
	a.BaseStats[IE.IE_HITPOINTS] = 30;
	a.Modified[IE.IE_STATE_ID] = 0;
	a.BaseStats[IE.IE_STATE_ID] = 0;
	a.Timers = { checkHP: 0, lastConBonus: 0 };
	a.getXPLevel = () => 8;
	a.getHpAdjustment = (lvl) => lvl * 2; // 2 per level at this CON
	a.isDualClassed = () => false;
	a.setBaseHP = (hp) => {
		hpSets.push(hp);
		a.BaseStats[IE.IE_HITPOINTS] = hp;
	};
	return { a, hpSets };
}

test("r1566: single class — bonus = GetHpAdjustment(bonlevel), clamped to maxLevelForHpRoll (:2943–2945, :2986–2997)", () => {
	const { a, hpSets } = mkActor();
	a.getXPLevel = () => 20; // above max 10 → clamped
	a.refreshHP();
	// bonlevel 10 → bonus 20; MAXHP 50 → 70; HP 30 + (20 − 0) = 50
	assert.equal(a.Modified[IE.IE_MAXHITPOINTS], 70);
	assert.deepEqual(hpSets, [50], "SetBaseHP(HP + bonus − lastConBonus) (:2993–2995)");
	assert.equal(a.Timers.lastConBonus, 20);

	// second call with same bonus → no HP change (bonus == lastConBonus)
	hpSets.length = 0;
	a.refreshHP();
	assert.equal(
		a.Modified[IE.IE_MAXHITPOINTS],
		90,
		"MAXHP accumulates the bonus each refresh (:2988)",
	);
	assert.equal(hpSets.length, 0, "bonus == lastConBonus → current HP untouched (:2991)");
});

test("r1566: negative bonus clamped so MAXHP never drops to ≤ 0; dead actors keep HP (:2983–2985, :2990–2991)", () => {
	const { a, hpSets } = mkActor();
	a.getHpAdjustment = () => -60; // MAXHP 50 − 60 ≤ 0 → bonus = 1 − 50 = −49
	a.refreshHP();
	assert.equal(a.Modified[IE.IE_MAXHITPOINTS], 1, "bonus clamped to 1 − MAXHP (:2983–2985)");
	assert.deepEqual(hpSets, [30 - 49], "HP follows the clamped bonus");

	const dead = mkActor();
	dead.a.BaseStats[IE.IE_STATE_ID] = IE.STATE_DEAD;
	dead.a.getHpAdjustment = () => 4;
	dead.hpSets.length = 0;
	dead.a.refreshHP();
	assert.equal(dead.a.Modified[IE.IE_MAXHITPOINTS], 54, "MAXHP still updated for dead (:2988)");
	assert.equal(dead.hpSets.length, 0, "STATE_DEAD → current HP untouched (:2990–2991)");

	const load = mkActor();
	load.a.Timers.checkHP = 2; // game load
	load.a.getHpAdjustment = () => 6;
	load.a.refreshHP();
	assert.equal(load.a.Modified[IE.IE_MAXHITPOINTS], 56);
	assert.equal(load.hpSets.length, 0, "checkHP == 2 (load) → HP untouched (:2992)");
});

test("r1566: dual-class — old warrior bonus × old level, new-class bonus only when reactivated (:2947–2984)", () => {
	const { a, hpSets } = mkActor();
	a.isDualClassed = () => true;
	a.isDualSwap = () => false;
	a.isDualInactive = () => false;
	a.BaseStats[IE.IE_LEVEL] = 9; // new class level
	a.BaseStats[IE.IE_LEVEL2] = 7; // old class level
	a.Modified[IE.IE_MC_FLAGS] = IE.MC_WAS_FIGHTER;
	a.getXPLevel = () => 9;
	a.refreshHP();
	// bonlevel = LEVEL 9; oldlevel = min(LEVEL2 7, max 10) = 7; bonlevel 9−7 = 2
	// oldbonus = warrior table = 3; bonus = 3*7 = 21; reactivated && WAS_FIGHTER → += 2 * normal(2) = 4 → 25
	assert.equal(a.Modified[IE.IE_MAXHITPOINTS], 75);
	assert.deepEqual(hpSets, [30 + 25]);

	// old level already at max → no rolling levels left for the new bonus
	const b = mkActor();
	b.a.isDualClassed = () => true;
	b.a.isDualSwap = () => false;
	b.a.isDualInactive = () => false;
	b.a.BaseStats[IE.IE_LEVEL] = 10;
	b.a.BaseStats[IE.IE_LEVEL2] = 10; // == max → bonlevel = 0
	b.a.Modified[IE.IE_MC_FLAGS] = IE.MC_WAS_FIGHTER;
	b.a.getXPLevel = () => 10;
	b.a.refreshHP();
	// bonus = 3*10 + 0 = 30
	assert.equal(b.a.Modified[IE.IE_MAXHITPOINTS], 80);

	// dual still inactive → only the old bonus
	const c = mkActor();
	c.a.isDualClassed = () => true;
	c.a.isDualSwap = () => true; // swap: old = LEVEL, new = LEVEL2
	c.a.isDualInactive = () => true;
	c.a.BaseStats[IE.IE_LEVEL] = 6;
	c.a.BaseStats[IE.IE_LEVEL2] = 12;
	c.a.Modified[IE.IE_MC_FLAGS] = 0; // old class was not fighter/ranger → normal table (2)
	c.a.getXPLevel = () => 12;
	c.a.refreshHP();
	// oldlevel = min(LEVEL 6, 10) = 6; bonlevel = LEVEL2 12 − 6 = 6 → clamp: 6+6 > 10 → bonlevel = 4
	// oldbonus = normal = 2; bonus = 2*6 = 12; inactive → no new-class bonus
	assert.equal(
		c.a.Modified[IE.IE_MAXHITPOINTS],
		62,
		"inactive dual gets only oldbonus × oldlevel (:2981–2982)",
	);
});

test("r1566: 3ed skips the maxLevelForHpRoll clamp (:2943–2944)", () => {
	const { a } = mkActor({ third: true });
	a.getXPLevel = () => 40; // above any max, but third ignores the clamp
	a.refreshHP();
	// bonus = GetHpAdjustment(40) = 80
	assert.equal(a.Modified[IE.IE_MAXHITPOINTS], 130);
});

test("CONHP-1: the hit points of a wounded weakling stay where they are", () => {
	const { a, hpSets } = mkActor({ third: true, con: 8 });
	delete a.getHpAdjustment;
	a.hasPlayerClass = () => true;
	a.services.getConstitutionBonus = () => -1;
	a.getXPLevel = () => 1;
	a.Timers.lastConBonus = -1;
	a.BaseStats[IE.IE_HITPOINTS] = 1;
	for (let i = 0; i < 4; i++) {
		a.Modified[IE.IE_MAXHITPOINTS] = 3;
		a.refreshHP();
	}
	assert.deepEqual(hpSets, [], "upstream: 2, 1, 2, 1");
	assert.equal(a.Timers.lastConBonus, -1);
});

test("CONHP-1: who is loaded unhurt has the maximum, also in a dual class and above the last level with a roll", () => {
	for (const { level, dual } of [{ level: 20 }, { level: 9, dual: true }]) {
		const { a } = mkActor();
		a.hasPlayerClass = () => true;
		a.BaseStats[IE.IE_HITPOINTS] = 50;
		a.getXPLevel = () => level;
		a.Timers.checkHP = 2;
		if (dual) {
			a.isDualClassed = () => true;
			a.isDualSwap = () => false;
			a.isDualInactive = () => false;
			a.BaseStats[IE.IE_LEVEL] = 9;
			a.BaseStats[IE.IE_LEVEL2] = 4;
		}
		const loaded = 50 + a.conHitPoints(false);
		a.refreshHP();
		assert.equal(loaded, a.Modified[IE.IE_MAXHITPOINTS]);
	}
});
