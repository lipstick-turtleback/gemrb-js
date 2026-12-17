// The mechanics/UI integer sweep (r2087) — the defects of
// `docs/engine/archive/audits/audit-mechanics-ui-2026-12-15.md`, pinned one case each:
//
//   UI-INT-1  `getCombatDetails`' speed is `-(int) GetStat(IE_PHYSICALSPEED)`
//             (Actor.cpp:7020): the cast comes BEFORE the negation, so a stored -2
//             is a slower opening attack, not the fastest possible one.
//   UI-INT-3  a label prints through `GemRB.GetPlayerStat` (GUIScript.cpp:6132),
//             so a downed member's HP is "-4" and never "4294967292".
//   UI-INT-6  `item.Usages[0] = count` lands in a `std::array<ieWord>` (Inventory.h:152).
//   UI-INT-7  a slot's cached `Weight` is an `int` (Inventory.h:156) read from an
//             `ieDword` (Item.h:195), so bit 31 is negative and the `> 0` gate skips it.
//   UI-INT-8  the store markup product is `ieDword × ieDword` and wraps before `/100`
//             (GUIScript.cpp:7707).
//   UI-INT-9  `ShareXP(int xp, …)` (Game.cpp:1228) narrows the `ieDword` the XP
//             actions hand it (Actions.cpp:2982, :3000).
//   UI-INT-11 `Frame.x / ratio` is an `int / unsigned int` division (Video.cpp:236),
//             so a negative frame offset folds — pinned in video-sprite-scale-down.
//
// Every case feeds the two's-complement value the file on disk carries.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { storeGetItemCore } from "../src/core/GameScript/GSUtils.js";
import { Actor, IE, Inventory, ieInventoryType } from "../src/index.js";

/** An actor whose combat detail call needs only the fields the speed law touches. */
function mkActor(stats = {}) {
	const a = new Actor({ gameData: { getWSpecialBonus: () => 0 } });
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	a.isDualWielding = () => 0;
	a.getProficiency = () => 0;
	a.hasSpellState = () => false;
	a.inventory.magicSlotEquipped = () => false;
	a.getRacialEnemyBonus = () => 0;
	a.getRangerLevel = () => 0;
	a.getNonProficiencyPenalty = () => 0;
	a.getProficiencyBonus = (_st, _lr, _dmg, spd) => ({
		prof: 0,
		style: 0,
		damageBonus: 0,
		speedBonus: spd, // pass the incoming speed straight through
		criticalBonus: 0,
	});
	a.getKitName = () => "";
	a.getClassName = () => "";
	a.getActiveClass = () => 0;
	a.getToHit = () => 0;
	a.setBaseAPRandAB = () => {};
	a.ToHit = { SetWeaponBonus: () => {}, SetProficiencyBonus: () => {} };
	a.weaponInfo[0] = {
		...a.weaponInfo[0],
		extHeader: { THAC0Bonus: 0, DamageBonus: 0 },
		launcherTHAC0Bonus: 0,
		launcherDmgBonus: 0,
		prof: 0,
		wflags: 0,
	};
	return a;
}

test("UI-INT-1: the speed cast is written before the negation (Actor.cpp:7020)", () => {
	// a hasted actor: +2 stays +2 either way, which is why the old pin passed
	const fast = mkActor({ [IE.IE_PHYSICALSPEED]: 2 });
	assert.equal(fast.getCombatDetails(0, false, 0, 0, 0, 0, null).speed, -2);
	// the shipped penalty SPWM104/SPWM145/SPWM191 author: 0xFFFFFFFE
	const slow = mkActor({ [IE.IE_PHYSICALSPEED]: 0xfffffffe });
	assert.equal(
		slow.getCombatDetails(0, false, 0, 0, 0, 0, null).speed,
		2,
		"-(int) 0xFFFFFFFE is +2 (a slower attack), not -4294967294",
	);
});

test("UI-INT-9: the XP actions narrow to `int` like ShareXP's parameter (Game.cpp:1228)", () => {
	const shares = [];
	const find = (name) => actionLinksBatch.find((row) => row[0] === name)[1];
	// a real Actor: the handler runs `asActor` on the target, and only an actor's
	// stat array stores the pattern this row is about
	const target = new Actor({});
	target.setBase(IE.IE_XPVALUE, 0xfffffff6); // IE_XPVALUE = -10
	const runtime = {
		matching: {
			getScriptableFromObject: () => target,
			game: { shareXP: (n, m) => shares.push([n, m]) },
		},
		playDefaultSound: () => {},
	};
	find("addxpworth")({}, { int0Parameter: 0 }, runtime);
	assert.deepEqual(shares, [[-10, 1]], "int xp = GetStat(IE_XPVALUE) (Actions.cpp:2982)");

	const globals = [];
	const runtime2 = {
		variables: { checkVariable: () => 0xfffffff6 },
		matching: { game: { shareXP: (n, m) => globals.push([n, m]) } },
		playDefaultSound: () => {},
	};
	find("addexperiencepartyglobal")({}, { string0Parameter: "XP", string1Parameter: "" }, runtime2);
	assert.deepEqual(globals, [[-10, 1]], "ShareXP(int) (Actions.cpp:3000 → Game.cpp:1228)");
});

test("UI-INT-6: a stored count keeps its low 16 bits (Inventory.h:152)", () => {
	const si = { AmountInStock: 0, InfiniteSupply: 1 };
	const item = { MaxStackAmount: 40000, Usages: [0, 0, 0], copySTOItem: () => {} };
	const gd = {
		getStore: () => ({ findItem: () => 0, getItem: () => si, removeItem: () => {} }),
		saveStore: () => {},
	};
	assert.equal(
		storeGetItemCore(item, "BAG", "X", 70000, gd, () => {}),
		true,
	);
	assert.equal(item.Usages[0], 70000 & 0xffff, "std::array<ieWord> truncates to 4464");
});

test("UI-INT-7: the cached weight is an `int`, so bit 31 is below the `> 0` gate", () => {
	const inv = new Inventory({ getItem: () => ({ Weight: 0x80000000 }) });
	inv.setInventoryType(ieInventoryType.SLOT);
	inv.setSlotCount(2);
	inv.Slots[0] = { ItemResRef: "A", Weight: -1, Flags: 0, Usages: [1, 0, 0] };
	inv.calculateWeight();
	assert.equal(inv.Slots[0].Weight, -2147483648, "ieDword → int (Inventory.h:156)");
	assert.equal(inv.getWeight(), 0, "a negative weight adds nothing (the `> 0` gate)");
});
