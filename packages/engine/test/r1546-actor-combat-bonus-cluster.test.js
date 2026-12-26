// r1546 — verify the combat-bonus cluster in Actor.js against upstream Actor.cpp:
// BAB2APR (:6786–6808, trunc division + cap 4 + doubled, rapid-shot BAB bump for
// bow/projectile), GetNonProficiencyPenalty (:6860–6886, wspecial col 0 unless fists,
// stars==0 non-3ed class penalty: PC class → noProfPenalty[clss], else -4),
// GetWeaponRange (:7670–7673, min(weaponInfo[lr].range, visual range)),
// GetDamageReduction (:7694–7722, resist stat + fxqueue SumDamageReduction; -1 →
// resistance only, else resisted+remaining with the breach logs), GetCriticalType
// (:2409–2417, crits.2da row IE_SPECIFIC col 1).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { ITEM_AT } from "@gemrb-js/formats/core/Item.js";
import { OpcodeParams } from "../src/includes/opcode_params.js";
import { Actor, IE } from "../src/index.js";

function mkActor(services = {}, stats = {}) {
	const a = new Actor(services);
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	return a;
}

test("r1546: BAB2APR — trunc division, cap 4, doubled, rapid-shot BAB bump (:6786–6808)", () => {
	const a = mkActor();
	assert.equal(a.bAB2APR(6, 5, false), 4, "(6-1)/5+1 = 2 → doubled 4");
	assert.equal(
		a.bAB2APR(0, 5, false),
		2,
		"(0-1)/5 truncates toward zero → 0+1 = 1 → 2 (C++ int division, :6800)",
	);
	assert.equal(a.bAB2APR(21, 5, false), 8, "(21-1)/5+1 = 5 → capped 4 → 8 (:6803–6805)");
	assert.equal(a.bAB2APR(1, 1, false), 2);

	// rapid shot with a bow: pBAB += BaseAttackBonusDecrement
	const b = mkActor({}, {});
	b.hasSpellState = (s) => s === OpcodeParams.SS_RAPIDSHOT;
	b.weaponInfo[0].extHeader = { AttackType: ITEM_AT.BOW };
	b.BaseAttackBonusDecrement = 5;
	assert.equal(
		b.bAB2APR(6, 5, true),
		6,
		"rapid shot bow: pBAB 6+5=11 → (11-1)/5+1 = 3 → 6 (:6791–6796)",
	);
	// melee weapon: no bump
	b.weaponInfo[0].extHeader = { AttackType: ITEM_AT.MELEE };
	assert.equal(b.bAB2APR(6, 5, true), 4, "melee → no rapid-shot bump");
	// no extHeader → no bump
	b.weaponInfo[0].extHeader = null;
	assert.equal(b.bAB2APR(6, 5, true), 4, "no extHeader → guard (:6790)");
	// checkRapidShot false → no bump even with bow
	b.weaponInfo[0].extHeader = { AttackType: ITEM_AT.BOW };
	assert.equal(b.bAB2APR(6, 5, false), 4);
});

test("r1546: GetNonProficiencyPenalty — wspecial col 0 unless fists; stars==0 class penalty (:6860–6886)", () => {
	const wsCalls = [];
	const gameData = { getWSpecialBonus: (col, stars) => (wsCalls.push([col, stars]), -1) };
	const a = mkActor({ gameData, classcount: 11, noProfPenalty: [-5, -6, -7] }, {});
	a.inventory.fistsEquipped = () => false;
	a.getActiveClass = () => 1;
	a.third = false;
	assert.equal(
		a.getNonProficiencyPenalty(0),
		-1 + -6,
		"wspecial(0,0) -1 + noProfPenalty[1] -6 (:6864,6877)",
	);
	assert.deepEqual(wsCalls, [[0, 0]]);

	// stars > 0 → no class penalty
	assert.equal(a.getNonProficiencyPenalty(2), -1, "stars>0 → only wspecial (:6872)");

	// fists equipped → wspecial AND class penalty both skipped (:6863,6876–6878)
	a.inventory.fistsEquipped = () => true;
	wsCalls.length = 0;
	assert.equal(a.getNonProficiencyPenalty(0), 0, "fists → both blocks skipped");
	assert.equal(wsCalls.length, 0);

	// non-PC class (clss >= classcount) → -4 (:6880–6882)
	a.inventory.fistsEquipped = () => false;
	a.getActiveClass = () => 20;
	assert.equal(a.getNonProficiencyPenalty(0), -1 - 4);

	// third-ed → no class penalty at all
	a.getActiveClass = () => 1;
	a.third = true;
	assert.equal(a.getNonProficiencyPenalty(0), -1, "third → skip the stars==0 block (:6872)");
});

test("r1546: GetWeaponRange — min(weapon range, visual range) per hand (:7670–7673)", () => {
	const a = mkActor();
	a.weaponInfo[0].range = 100;
	a.weaponInfo[1].range = 10;
	a.getVisualRange = () => 40;
	assert.equal(a.getWeaponRange(false), 40, "min(100, 40)");
	assert.equal(
		a.getWeaponRange(true),
		10,
		"min(weaponInfo[1].range=10, 40) — plain index, no dual check (:7672)",
	);
});

test("r1546: GetDamageReduction — resistance only when no fx; resisted+remaining on breach (:7694–7722)", () => {
	const refs = [];
	const mk = (remaining, total) => {
		const a = mkActor({}, { [IE.IE_RESISTNORMAL]: 30 });
		a.getSafeStat = () => 30;
		a.fxqueue = {
			sumDamageReduction: (ref, ench) => {
				refs.push([ref.name, ench]);
				return { remaining, total };
			},
		};
		return a;
	};
	let a = mk(-1, 0);
	assert.equal(
		a.getDamageReduction(IE.IE_RESISTNORMAL, 0),
		30,
		"remaining -1 → resistance only (:7715–7717)",
	);
	assert.deepEqual(
		refs[0],
		["DamageReduction", 0],
		"physical types use the DamageReduction ref (:7706)",
	);

	a = mk(5, 10);
	assert.equal(a.getDamageReduction(IE.IE_RESISTNORMAL, 3), 35, "resisted + remaining (:7722)");
	a = mk(5, 10);
	assert.equal(a.getDamageReduction(IE.IE_RESISTMISSILE, 3), 35);
	assert.deepEqual(
		refs[refs.length - 1],
		["MissileDamageReduction", 3],
		"IE_RESISTMISSILE → missile ref (:7704)",
	);
});

test("r1546: GetCriticalType — crits.2da row IE_SPECIFIC, col 1 (:2409–2417)", () => {
	const a = mkActor(
		{
			gameData: {
				loadTable: (name) =>
					name === "crits"
						? { queryFieldUnsigned: (row, col) => (row === 3 && col === 1 ? 17 : 0) }
						: null,
			},
		},
		{ [IE.IE_SPECIFIC]: 3 },
	);
	assert.equal(a.getCriticalType(), 17);
	const b = mkActor({ gameData: { loadTable: () => null } }, { [IE.IE_SPECIFIC]: 3 });
	assert.equal(b.getCriticalType(), 0, "no crits.2da → 0 (:2411)");
});
