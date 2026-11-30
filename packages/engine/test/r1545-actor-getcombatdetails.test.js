// r1545 — verify Actor.getCombatDetails (Actor.js) against upstream
// Actor.cpp:6985–7058: SetBaseAPRandAB(true); wi = weaponInfo[leftOrRight && dual];
// no extHeader → ok:false; THAC0Bonus = header.THAC0Bonus + launcherTHAC0Bonus
// (negated when ReverseToHit) → ToHit.SetWeaponBonus; dmg = header.DamageBonus +
// launcherDmgBonus + dual-hand IE_DAMAGEBONUSLEFT/RIGHT + IE_DAMAGEBONUS;
// stars = GetProficiency(wi.prof) & 7, forced to 1 by SS_TENSER or a magic-slot weapon;
// dmg += GetWSpecialBonus(1, stars); spd = -IE_PHYSICALSPEED + GetWSpecialBonus(2, stars);
// ranger favored-enemy bonus; prof = GetNonProficiencyPenalty(stars) +
// GetProficiencyBonus(style, lr, dmg, spd, crit) (out-params threaded through),
// negated when ReverseToHit, then clasthac.2da BONUS rows for kit + class names;
// ToHit.SetProficiencyBonus(prof); third-ed → += PCStats.ExtraSettings[POWERATTACK];
// toHit = GetToHit(wi.wflags, target); pst STATE_CRIT_ENH → crit++.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Actor, IE, ModalFeat } from "../src/index.js";

function mkActor(stats = {}, gameDataOver = {}) {
	const wsCalls = [];
	const gameData = {
		getWSpecialBonus: (col, stars) => {
			wsCalls.push([col, stars]);
			return col === 1 ? 3 : 2;
		},
		loadTable: (name) =>
			name === "clasthac"
				? { queryFieldSigned: (col, row) => (row === "KITNAME" ? -2 : row === "FIGHTER" ? -1 : 0) }
				: null,
		...gameDataOver,
	};
	const a = new Actor({ gameData });
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	const toHitCalls = [];
	a.ToHit = {
		SetWeaponBonus: (b) => toHitCalls.push(["weapon", b]),
		SetProficiencyBonus: (b) => toHitCalls.push(["prof", b]),
	};
	a.setBaseAPRandAB = (b) => toHitCalls.push(["apr", b]);
	a.getToHit = (wflags, target) => 42;
	a.getProficiency = () => 2;
	a.hasSpellState = () => false;
	a.inventory.magicSlotEquipped = () => false;
	a.getRacialEnemyBonus = () => 0;
	a.getRangerLevel = () => 0;
	a.getNonProficiencyPenalty = (stars) => {
		a._nppStars = stars;
		return 10;
	};
	a.getProficiencyBonus = (st, lr, dmg, spd, crit) => ({
		prof: 4,
		style: 999,
		damageBonus: dmg + 1,
		speedBonus: spd + 2,
		criticalBonus: 7,
	});
	a.getKitName = () => "KITNAME";
	a.getClassName = () => "FIGHTER";
	a.getActiveClass = () => 1;
	a._toHitCalls = toHitCalls;
	a._wsCalls = wsCalls;
	a.weaponInfo[0] = {
		...a.weaponInfo[0],
		extHeader: { THAC0Bonus: 2, DamageBonus: 1 },
		launcherTHAC0Bonus: 1,
		launcherDmgBonus: 1,
		prof: 5,
		wflags: 1,
	};
	a.weaponInfo[1] = {
		...a.weaponInfo[1],
		extHeader: { THAC0Bonus: 5, DamageBonus: 4 },
		launcherTHAC0Bonus: 0,
		launcherDmgBonus: 0,
		prof: 6,
		wflags: 17,
	};
	return a;
}

test("r1545: GetCombatDetails main-hand pipeline (:6985–7058)", () => {
	const a = mkActor({ [IE.IE_DAMAGEBONUS]: 5, [IE.IE_PHYSICALSPEED]: 2, [IE.IE_KIT]: 0x4000 });
	a.isDualWielding = () => 0;
	const r = a.getCombatDetails(0, false, 0, 0, 0, 0, null);
	assert.equal(r.ok, true);
	assert.deepEqual(
		a._toHitCalls,
		[
			["apr", true],
			["weapon", 3], // 2 + 1 launcher
			["prof", 10 + 4 - 2 - 1], // npp 10 + profBonus 4 + clasthac kit -2 + class -1
		],
		"SetBaseAPRandAB(true), SetWeaponBonus(3), SetProficiencyBonus(11) (:6986,6993,7040,7048)",
	);
	assert.equal(
		r.damageBonus,
		1 + 1 + 5 + 3 + 1,
		"header 1 + launcher 1 + IE_DAMAGEBONUS 5 + wspecial(1,2)=3 + pb +1",
	);
	assert.equal(r.speed, -2 + 2 + 2, "-IE_PHYSICALSPEED + wspecial(2,stars)=2 + pb +2");
	assert.equal(r.criticalBonus, 7, "from GetProficiencyBonus out-param");
	assert.equal(r.style, 999);
	assert.equal(r.toHit, 42, "GetToHit(wi.wflags, target) last (:7055)");
	assert.equal(a._nppStars, 2, "GetNonProficiencyPenalty got the raw stars");
	assert.deepEqual(a._wsCalls, [
		[1, 2],
		[2, 2],
	]);
	assert.equal(a.weaponInfo[0].profdmgbon, 3, "wi.profdmgbon stored (:7023)");
});

test("r1545: no extHeader → ok:false, out-params untouched (:6991)", () => {
	const a = mkActor({});
	a.isDualWielding = () => 0;
	a.weaponInfo[0].extHeader = null;
	const r = a.getCombatDetails(1, false, 2, 3, 4, 5, null);
	assert.deepEqual(r, {
		ok: false,
		toHit: 1,
		damageBonus: 2,
		speed: 3,
		criticalBonus: 4,
		style: 5,
	});
});

test("r1545: dual wield off-hand + ReverseToHit negation + tenser star + pst crit + 3ed power attack", () => {
	// off-hand: wi = weaponInfo[1], IE_DAMAGEBONUSLEFT added
	let a = mkActor({
		[IE.IE_DAMAGEBONUS]: 5,
		[IE.IE_DAMAGEBONUSLEFT]: 6,
		[IE.IE_DAMAGEBONUSRIGHT]: 7,
		[IE.IE_PHYSICALSPEED]: 2,
	});
	a.isDualWielding = () => 1;
	let r = a.getCombatDetails(0, true, 0, 0, 0, 0, null);
	assert.equal(
		r.damageBonus,
		4 + 0 + 6 + 5 + 3 + 1,
		"off-hand header 4 + LEFT 6 + base 5 + wspecial + pb",
	);

	// ReverseToHit: weapon bonus and prof both negated (:6994,7043–7045)
	a = mkActor({ [IE.IE_DAMAGEBONUS]: 0, [IE.IE_PHYSICALSPEED]: 0 });
	a.isDualWielding = () => 0;
	a.ReverseToHit = true;
	r = a.getCombatDetails(0, false, 0, 0, 0, 0, null);
	assert.deepEqual(
		a._toHitCalls.filter(([k]) => k !== "apr"),
		[
			["weapon", -3],
			["prof", -(10 + 4) - 2 - 1], // negated before clasthac
		],
		"ReverseToHit negates THAC0Bonus and prof (before clasthac rows, :7044 comment)",
	);

	// tenser: stars 0 → forced 1
	a = mkActor({ [IE.IE_DAMAGEBONUS]: 0, [IE.IE_PHYSICALSPEED]: 0 });
	a.isDualWielding = () => 0;
	a.getProficiency = () => 0;
	a.hasSpellState = (s) => s > 0; // SS_TENSER truthy
	a.getCombatDetails(0, false, 0, 0, 0, 0, null);
	assert.deepEqual(
		a._wsCalls,
		[
			[1, 1],
			[2, 1],
		],
		"stars forced to 1 by SS_TENSER (:7020–7023)",
	);

	// pst crit enhancement: crit++
	a = mkActor({
		[IE.IE_DAMAGEBONUS]: 0,
		[IE.IE_PHYSICALSPEED]: 0,
		[IE.IE_STATE_ID]: IE.STATE_CRIT_ENH,
	});
	a.isDualWielding = () => 0;
	a.svc = () => ({ pstflags: true });
	r = a.getCombatDetails(0, false, 0, 0, 0, 0, null);
	assert.equal(r.criticalBonus, 8, "pst STATE_CRIT_ENH → crit++ (:7057–7059)");

	// 3ed power attack: third → dmg += ExtraSettings[POWERATTACK]
	a = mkActor({ [IE.IE_DAMAGEBONUS]: 0, [IE.IE_PHYSICALSPEED]: 0 });
	a.isDualWielding = () => 0;
	a.third = true;
	a.PCStats = { ExtraSettings: { [ModalFeat.POWERATTACK]: 5 } };
	r = a.getCombatDetails(0, false, 0, 0, 0, 0, null);
	assert.equal(r.damageBonus, 1 + 1 + 0 + 3 + 1 + 5, "3ed power attack adds 5 (:7051–7053)");
});
