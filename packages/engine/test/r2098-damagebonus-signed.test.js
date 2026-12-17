// r2098 — M-12: `damageBonus` is an `int` in the oracle, so a negative IE_DAMAGEBONUS
// (stored as an ieDword bit pattern) must subtract, not add ~4.29e9.
// Actor.cpp:6985 `int &damageBonus` out-param; :6998 `damageBonus = header + launcher`;
// :7001–7007 `if (leftOrRight) damageBonus += GetStat(IE_DAMAGEBONUSLEFT) else …RIGHT`
// then `damageBonus += GetStat(IE_DAMAGEBONUS)` — each add converts the stored ieDword
// to a signed int. Seen live via BRAC11.ITM (opcode 0x49 with parameter1 = 0xFFFFFFFB)
// turning a 4-point hit into 4294967295 and chunking the target (see the round-9 combat
// audit). Storage stays unsigned (AGENTS rule 26: BaseStats holds the bit pattern);
// the cast belongs at this line, exactly like UI-INT-1 (`-signedStat(...PHYSICALSPEED)`,
// Actor.cpp:7019).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Actor, IE } from "../src/index.js";

// Harness: the addends that are not under test (proficiency special bonus, the
// clasthac table, the GetProficiencyBonus out-params) are pinned to zero identity so
// `damageBonus` equals header + launcher + the stat under test.
function mkActor(stats = {}) {
	const gameData = {
		getWSpecialBonus: () => 0,
		loadTable: () => null,
	};
	const a = new Actor({ gameData });
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	a.ToHit = { SetWeaponBonus() {}, SetProficiencyBonus() {} };
	a.setBaseAPRandAB = () => {};
	a.getToHit = () => 0;
	a.getProficiency = () => 0;
	a.hasSpellState = () => false;
	a.inventory.magicSlotEquipped = () => false;
	a.getRacialEnemyBonus = () => 0;
	a.getRangerLevel = () => 0;
	a.getNonProficiencyPenalty = () => 0;
	a.getProficiencyBonus = (st, lr, dmg, spd, crit) => ({
		prof: 0,
		style: 0,
		damageBonus: dmg,
		speedBonus: spd,
		criticalBonus: crit,
	});
	a.getKitName = () => "";
	a.getClassName = () => "";
	a.getActiveClass = () => 1;
	a.ReverseToHit = false;
	a.weaponInfo[0] = {
		...a.weaponInfo[0],
		extHeader: { THAC0Bonus: 0, DamageBonus: 0 },
		launcherTHAC0Bonus: 0,
		launcherDmgBonus: 0,
		prof: 0,
		wflags: 0,
	};
	a.weaponInfo[1] = {
		...a.weaponInfo[1],
		extHeader: { THAC0Bonus: 0, DamageBonus: 0 },
		launcherTHAC0Bonus: 0,
		launcherDmgBonus: 0,
		prof: 0,
		wflags: 0,
	};
	a.isDualWielding = () => 0;
	return a;
}

test("r2098/M-12: a stored negative IE_DAMAGEBONUS subtracts from damage", () => {
	const a = mkActor({ [IE.IE_DAMAGEBONUS]: 0xfffffffb }); // -5 as ieDword
	assert.equal(a.getStat(IE.IE_DAMAGEBONUS), 0xfffffffb, "storage keeps the bit pattern (rule 26)");
	const r = a.getCombatDetails(0, false, 0, 0, 0, 0, null);
	assert.equal(r.ok, true);
	assert.equal(r.damageBonus, -5, "int damageBonus: 0 + (-5), not 4294967291");
});

test("r2098/M-12: dual-wield arms cast too (LEFT off-hand, RIGHT main-hand)", () => {
	const a = mkActor({
		[IE.IE_DAMAGEBONUS]: 0xfffffffb, // -5
		[IE.IE_DAMAGEBONUSLEFT]: 0xfffffffa, // -6
		[IE.IE_DAMAGEBONUSRIGHT]: 0xfffffff9, // -7
	});
	a.isDualWielding = () => 1;
	assert.equal(
		a.getCombatDetails(0, true, 0, 0, 0, 0, null).damageBonus,
		-11,
		"off-hand: IE_DAMAGEBONUSLEFT (-6) + IE_DAMAGEBONUS (-5) (:7003–7007)",
	);
	assert.equal(
		a.getCombatDetails(0, false, 0, 0, 0, 0, null).damageBonus,
		-12,
		"main-hand: IE_DAMAGEBONUSRIGHT (-7) + IE_DAMAGEBONUS (-5) (:7001,7007)",
	);
});

test("r2098/M-12: positive bonuses and the header addends are unchanged", () => {
	const a = mkActor({ [IE.IE_DAMAGEBONUS]: 5 });
	a.weaponInfo[0] = {
		...a.weaponInfo[0],
		extHeader: { THAC0Bonus: 0, DamageBonus: 3 },
		launcherDmgBonus: 2,
	};
	assert.equal(
		a.getCombatDetails(0, false, 0, 0, 0, 0, null).damageBonus,
		10,
		"header 3 + launcher 2 + stat 5 — the fix must not sign away real bonuses",
	);
});

test("r2098/M-12: a negative bonus floors the swing at 1, it never wraps", () => {
	const a = mkActor({ [IE.IE_DAMAGEBONUS]: 0xfffffffb });
	const r = a.getCombatDetails(0, false, 0, 0, 0, 0, null);
	// Actor.cpp:7581-style clamp consumer (`if (damage <= 0) damage = 1;`): with the
	// signed add the worst case is a small negative the clamp absorbs; the pre-fix
	// value (4294967291-ish) sailed past every clamp and chunked the target.
	const rolled = 4 + r.damageBonus;
	const damage = rolled <= 0 ? 1 : rolled;
	assert.equal(damage, 1, "1d6 roll 4 with -5 damageBonus → clamped to 1");
	assert.ok(r.damageBonus < 0, "the raw bonus stays negative for the clamp to see");
});
