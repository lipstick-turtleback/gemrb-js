// r1541 — verify Actor.getProficiencyBonus (Actor.js) against upstream
// Actor.cpp:6890–6983: racial THAC0 bonus via GetRacialTHAC0Bonus(wi.prof, race);
// third-person branch returns early (dwmods.2da table when dual wielding, with the
// ranger light-armor free ambidexterity/2WF and the WEAPON_FINESSE off-hand SIMPLEWEAPONS
// bonus); otherwise weapon-style selection: dual → WS.TwoWeapons (left/right THAC0+damage
// by the leftOrRight arg), two-handed melee → WS.TwoHanded, melee+used weapon →
// WS.SwordAndShield, melee bare → WS.SingleWeapon, ranged → WS.None; the common tail adds
// DamageLeft/Speed/CriticalRoll and — except for TwoWeapons — THAC0Right/DamageRight.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { WS, WSB } from "../src/core/GameData.js";
import { Feat } from "../src/includes/ie_feats.js";
import { Actor, IE } from "../src/index.js";

const WEAPON_MELEE = 1;
const WEAPON_LEFTHAND = 16;
const WEAPON_FINESSE = 256;
const IE_INV_ITEM_TWOHANDED = 0x200;

function mkActor({ wsbonus = {}, dwmods = null, racial = 0 } = {}, stats = {}) {
	const calls = [];
	const gameData = {
		getRacialTHAC0Bonus: (prof, race) => racial,
		getWeaponStyleBonus: (style, stars, col) => {
			calls.push([style, stars, col]);
			return wsbonus[`${style}.${stars}.${col}`] ?? 0;
		},
		loadTable: (name) =>
			name === "dwmods"
				? {
						queryFieldSigned: (row, col) => dwmods?.[`${row}.${col}`] ?? 0,
					}
				: null,
		getItem: () => ({}),
	};
	const a = new Actor({ gameData, checkItemType: () => 1 });
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	a.getRaceName = () => "ELF";
	a._wsCalls = calls;
	return a;
}

test("r1541: ranged weapon → WS.None, only the racial bonus, out-params untouched (:6890–6893,6966–6973)", () => {
	const a = mkActor({ racial: 1 });
	a.weaponInfo[0] = { ...a.weaponInfo[0], prof: 5, wflags: 0, itemflags: 0 }; // ranged: no WEAPON_MELEE
	a.isDualWielding = () => 0;
	const r = a.getProficiencyBonus(77, false, 10, 20, 30);
	assert.equal(r.prof, 1, "GetRacialTHAC0Bonus(wi.prof, race) (:6893)");
	assert.equal(r.style, 77, "style out-param untouched when WS.None");
	assert.deepEqual([r.damageBonus, r.speedBonus, r.criticalBonus], [10, 20, 30]);
	assert.equal(a._wsCalls.length, 0, "no GetWeaponStyleBonus calls for ranged (:6967 else branch)");
});

test("r1541: melee bare hand → WS.SingleWeapon, stars from IE_PROFICIENCYSINGLEWEAPON, right-hand tail included (:6948–6978)", () => {
	const a = mkActor(
		{
			racial: 1,
			wsbonus: {
				[`${WS.SingleWeapon}.2.${WSB.DamageLeft}`]: 1,
				[`${WS.SingleWeapon}.2.${WSB.DamageRight}`]: 2,
				[`${WS.SingleWeapon}.2.${WSB.THAC0Right}`]: 3,
				[`${WS.SingleWeapon}.2.${WSB.Speed}`]: 4,
				[`${WS.SingleWeapon}.2.${WSB.CriticalRoll}`]: 5,
			},
		},
		{ [IE.IE_PROFICIENCYSINGLEWEAPON]: 2 },
	);
	a.weaponInfo[0] = { ...a.weaponInfo[0], prof: 5, wflags: WEAPON_MELEE, itemflags: 0 };
	a.isDualWielding = () => 0;
	a.inventory.getUsedWeapon = () => ({ item: null, slot: 0 }); // no shield-slot weapon (:6951)
	const r = a.getProficiencyBonus(0, false, 0, 0, 0);
	assert.equal(r.style, 2000 + IE.IE_PROFICIENCYSINGLEWEAPON, "style = 1000*stars + prof (:6954)");
	assert.equal(r.prof, 1 - 3, "racial, less the column's THAC0 change (:6976, TWOWEAPON-1)");
	assert.equal(r.damageBonus, 1 + 2, "DamageLeft + DamageRight (:6970,:6977)");
	assert.equal(r.speedBonus, 4);
	assert.equal(r.criticalBonus, 5, "crit ASSIGNED (not +=) from CriticalRoll (:6972)");
});

test("r1541: melee with shield-slot weapon → WS.SwordAndShield (:6957–6960)", () => {
	const a = mkActor(
		{ wsbonus: { [`${WS.SwordAndShield}.1.${WSB.THAC0Right}`]: 7 }, racial: 0 },
		{ [IE.IE_PROFICIENCYSWORDANDSHIELD]: 1 },
	);
	a.weaponInfo[0] = { ...a.weaponInfo[0], prof: 5, wflags: WEAPON_MELEE, itemflags: 0 };
	a.isDualWielding = () => 0;
	a.inventory.getUsedWeapon = () => ({ item: { ItemResRef: "SH01" }, slot: 999 });
	const r = a.getProficiencyBonus(0, false, 0, 0, 0);
	assert.equal(r.style, 1000 + IE.IE_PROFICIENCYSWORDANDSHIELD);
	assert.equal(r.prof, -7);
});

test("r1541: two-handed melee → WS.TwoHanded, right-hand tail included (:6945–6949,6975)", () => {
	const a = mkActor(
		{
			wsbonus: {
				[`${WS.TwoHanded}.3.${WSB.DamageLeft}`]: 1,
				[`${WS.TwoHanded}.3.${WSB.THAC0Right}`]: 99,
				[`${WS.TwoHanded}.3.${WSB.DamageRight}`]: 99,
			},
			racial: 0,
		},
		{ [IE.IE_PROFICIENCY2HANDED]: 3 },
	);
	a.weaponInfo[0] = {
		...a.weaponInfo[0],
		prof: 5,
		wflags: WEAPON_MELEE,
		itemflags: IE_INV_ITEM_TWOHANDED,
	};
	a.isDualWielding = () => 0;
	const r = a.getProficiencyBonus(0, false, 0, 0, 0);
	assert.equal(r.style, 3000 + IE.IE_PROFICIENCY2HANDED);
	assert.ok(
		a._wsCalls.some(([s, st, c]) => s === WS.TwoHanded && st === 3 && c === WSB.THAC0Right),
		"THAC0Right IS queried for TwoHanded — only TwoWeapons skips the right-hand tail (:6975)",
	);
	assert.equal(r.prof, -99, "prof picks up the THAC0Right change");
});

test("r1541: dual wielding → WS.TwoWeapons, left/right columns by leftOrRight, right-hand tail skipped (:6935–6943,6975)", () => {
	const a = mkActor(
		{
			racial: 1,
			wsbonus: {
				[`${WS.TwoWeapons}.3.${WSB.THAC0Left}`]: 10,
				[`${WS.TwoWeapons}.3.${WSB.THAC0Right}`]: 20,
				[`${WS.TwoWeapons}.3.${WSB.DamageLeft}`]: 2,
				[`${WS.TwoWeapons}.3.${WSB.DamageRight}`]: 3,
				[`${WS.TwoWeapons}.3.${WSB.Speed}`]: 4,
				[`${WS.TwoWeapons}.3.${WSB.CriticalRoll}`]: 5,
			},
		},
		{ [IE.IE_PROFICIENCY2WEAPON]: 3 },
	);
	a.weaponInfo[0] = { ...a.weaponInfo[0], prof: 5, wflags: WEAPON_MELEE, itemflags: 0 };
	a.weaponInfo[1] = {
		...a.weaponInfo[1],
		prof: 6,
		wflags: WEAPON_MELEE | WEAPON_LEFTHAND,
		itemflags: 0,
	};
	a.isDualWielding = () => 1;

	const left = a.getProficiencyBonus(0, true, 0, 0, 0);
	assert.equal(left.style, 3000 + IE.IE_PROFICIENCY2WEAPON);
	assert.equal(
		left.prof,
		1 - 10,
		"off-hand (leftOrRight=true → weaponInfo[1]) THAC0Left (:6892,6938)",
	);
	assert.equal(
		left.damageBonus,
		2 + 2,
		"DamageLeft from dual branch + common tail (accumulated twice, :6939 + :6970)",
	);
	assert.ok(
		!a._wsCalls.some(([s, st, c]) => s === WS.TwoWeapons && c === WSB.THAC0Right),
		"TwoWeapons skips THAC0Right tail (:6975)",
	);
	assert.ok(
		!a._wsCalls.some(([s, st, c]) => s === WS.TwoWeapons && c === WSB.DamageRight),
		"TwoWeapons skips DamageRight tail",
	);

	a._wsCalls.length = 0;
	const right = a.getProficiencyBonus(0, false, 0, 0, 0);
	assert.equal(right.prof, 1 - 20, "main hand leftOrRight=false → THAC0Right (:6938)");
	assert.equal(right.damageBonus, 3 + 2);
});

test("r1541: third-person dual wield → dwmods.2da BASE/AMBIDEXTERITY/2WFIGHTING/SIMPLEWEAPONS by hand, ranger light-armor free feats (:6895–6933)", () => {
	const dwmods = {
		"BASE.RIGHT": -6,
		"BASE.LEFT": -10,
		"AMBIDEXTERITY.RIGHT": 6,
		"AMBIDEXTERITY.LEFT": 10,
		"2WFIGHTING.RIGHT": 8,
		"2WFIGHTING.LEFT": 8,
		"SIMPLEWEAPONS.LEFT": 12,
		"SIMPLEWEAPONS.RIGHT": 4,
	};
	// not dual → early return with racial only
	let a = mkActor({ racial: 1, dwmods }, {});
	a.third = true;
	a.weaponInfo[0] = { ...a.weaponInfo[0], prof: 5, wflags: WEAPON_MELEE };
	a.isDualWielding = () => 0;
	let r = a.getProficiencyBonus(7, false, 1, 2, 3);
	assert.deepEqual(
		[r.prof, r.style, r.damageBonus, r.speedBonus, r.criticalBonus],
		[1, 7, 1, 2, 3],
		"third + not dual → return prof early (:6897)",
	);

	// dual, off-hand finesse dagger (WEAPON_LEFTHAND|WEAPON_FINESSE), only 2WF feat, no ranger
	a = mkActor({ racial: 1, dwmods }, {});
	a.third = true;
	a.weaponInfo[0] = { ...a.weaponInfo[0], prof: 5, wflags: WEAPON_MELEE };
	a.weaponInfo[1] = { ...a.weaponInfo[1], prof: 6, wflags: WEAPON_LEFTHAND | WEAPON_FINESSE };
	a.isDualWielding = () => 1;
	a.hasFeat = (f) => f === Feat.TwoWeaponFighting;
	a.getRangerLevel = () => 0;
	r = a.getProficiencyBonus(0, true, 0, 0, 0);
	// hand = LEFT (wflags & WEAPON_LEFTHAND, :6925): BASE.LEFT -10 + 2WFIGHTING.LEFT 8 + SIMPLEWEAPONS.LEFT 12 (weaponInfo[1] & WEAPON_FINESSE, :6931)
	assert.equal(
		r.prof,
		1 - 10 + 8 + 12,
		"racial + BASE.LEFT + 2WFIGHTING.LEFT + SIMPLEWEAPONS.LEFT (:6927–6932)",
	);

	// ranger in light armor gets ambidexterity + 2WF for free even with no feats (:6901–6908)
	a = mkActor({ racial: 0, dwmods }, {});
	a.third = true;
	a.weaponInfo[0] = { ...a.weaponInfo[0], prof: 5, wflags: WEAPON_MELEE };
	a.weaponInfo[1] = { ...a.weaponInfo[1], prof: 6, wflags: 0 }; // no LEFTHAND → RIGHT, no FINESSE
	a.isDualWielding = () => 1;
	a.hasFeat = () => false;
	a.getRangerLevel = () => 2;
	a.inventory.getArmorItemType = () => 0;
	a.getArmorWeightClass = () => 1; // <= 1 → light
	r = a.getProficiencyBonus(0, true, 0, 0, 0);
	assert.equal(
		r.prof,
		-6 + 6 + 8,
		"BASE.RIGHT -6 + free AMBIDEXTERITY.RIGHT 6 + free 2WFIGHTING.RIGHT 8, no SIMPLEWEAPONS (:6929)",
	);
});
