// r1544 — verify the dual-wield cluster in Actor.js against upstream Actor.cpp:
// IsDualWielding (:6363–6387, shield-slot weapon via GetUsedWeapon + CheckItemType),
// GetWeapon (:6389–6394, weaponInfo[leftOrRight && dual].extHeader), GetNextStance
// (:6396–6402, debug stance cycle wrapping to MAX_ANIMS-1=18), IsDualSwap
// (:10794–10801), IsDualInactive (:10782–10792), CheckWeaponQuickSlot (:6102–6135,
// quiver-dry → fist fallback via SetupQuickSlot(ACT_WEAPON1+which, fist, 0)).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Inventory, SLOT_EFFECT } from "../src/core/Inventory.js";
import { Actor, IE } from "../src/index.js";

Inventory.init(() => false);
const FIST = 100;
const MAGIC = 101;
Inventory.setFistSlot(FIST);
Inventory.setMagicSlot(MAGIC);

function mkActor(services = {}, stats = {}) {
	const a = new Actor(services);
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	return a;
}

test("r1544: IsDualWielding — fist/magic slot or non-weapon → 0, shield-slot weapon → 1 (:6363–6387)", () => {
	const a = mkActor({
		gameData: { getItem: () => ({}) },
		checkItemType: (itm, mask) => (mask === 256 ? 1 : 0),
	});
	// no wielded item
	a.inventory.getUsedWeapon = () => ({ item: null, slot: 0 });
	assert.equal(a.isDualWielding(), 0, "no wield → 0 (:6371)");
	// fist slot
	a.inventory.getUsedWeapon = () => ({ item: { ItemResRef: "FIST" }, slot: FIST });
	assert.equal(a.isDualWielding(), 0, "fist slot → 0 (:6371)");
	// magic slot
	a.inventory.getUsedWeapon = () => ({ item: { ItemResRef: "MAG" }, slot: MAGIC });
	assert.equal(a.isDualWielding(), 0, "magic slot → 0 (:6371)");
	// real weapon in the shield slot
	a.inventory.getUsedWeapon = () => ({ item: { ItemResRef: "DAG01" }, slot: 7 });
	assert.equal(a.isDualWielding(), 1, "CheckItemType(itm, SLOT_WEAPON) > 0 → 1 (:6384–6386)");
	// item not a weapon
	const b = mkActor({ gameData: { getItem: () => ({}) }, checkItemType: () => 0 });
	b.inventory.getUsedWeapon = () => ({ item: { ItemResRef: "SHLD" }, slot: 7 });
	assert.equal(b.isDualWielding(), 0);
	// missing item resource → warning + 0
	const c = mkActor({ gameData: { getItem: () => null }, checkItemType: () => 1 });
	c.inventory.getUsedWeapon = () => ({ item: { ItemResRef: "GONE" }, slot: 7 });
	assert.equal(c.isDualWielding(), 0, "GetItem null → 0 (:6375–6379)");
});

test("r1544: GetWeapon — weaponInfo[leftOrRight && dual].extHeader (:6389–6394)", () => {
	const a = mkActor();
	a.weaponInfo[0].extHeader = "H_MAIN";
	a.weaponInfo[1].extHeader = "H_OFF";
	a.isDualWielding = () => 0;
	assert.equal(a.getWeapon(false), "H_MAIN");
	assert.equal(a.getWeapon(true), "H_MAIN", "not dual wielding → leftOrRight ignored");
	a.isDualWielding = () => 1;
	assert.equal(a.getWeapon(true), "H_OFF", "dual → weaponInfo[1]");
	assert.equal(a.getWeapon(false), "H_MAIN");
});

test("r1544: GetNextStance — debug cycle 1→0 then wraps to 18 (MAX_ANIMS-1) (:6396–6402)", () => {
	const a = mkActor();
	const stances = [];
	a.setStance = (s) => stances.push(s);
	a.getNextStance();
	a.getNextStance();
	a.getNextStance();
	assert.deepEqual(
		stances,
		[0, 18, 17],
		"starts at IE_ANI_AWAKE=1, decrements, wraps to 18 (:6399–6401)",
	);
});

test("r1544: IsDualSwap / IsDualInactive (:10782–10801)", () => {
	let a = mkActor(
		{ dualSwap: [0, IE.MC_WAS_MAGE] },
		{ [IE.IE_CLASS]: 2, [IE.IE_LEVEL]: 12, [IE.IE_LEVEL2]: 3, [IE.IE_MC_FLAGS]: IE.MC_WAS_MAGE },
	);
	a.isDualClassed = () => true;
	a.hasPlayerClass = () => true;
	assert.equal(a.isDualSwap(), true, "dualSwap[class-1] == MC_FLAGS&MC_WAS_ANY (:10800)");
	a.Modified[IE.IE_MC_FLAGS] = IE.MC_WAS_FIGHTER;
	assert.equal(a.isDualSwap(), false);
	a.isDualClassed = () => false;
	assert.equal(a.isDualSwap(), false, "not dual classed → false (:10797)");
	assert.equal(a.isDualInactive(), false, "not dual classed → false (:10784)");

	// inactive: swap → old level is IE_LEVEL (12) >= avg 10 → inactive
	a = mkActor(
		{},
		{ [IE.IE_CLASS]: 2, [IE.IE_LEVEL]: 12, [IE.IE_LEVEL2]: 3, [IE.IE_MC_FLAGS]: IE.MC_WAS_MAGE },
	);
	a.isDualClassed = () => true;
	a.isDualSwap = () => true;
	a.getXPLevel = () => 10;
	assert.equal(
		a.isDualInactive(),
		true,
		"oldlevel (swapped: IE_LEVEL=12) >= GetXPLevel (:10789–10791)",
	);
	// not swapped: old level is IE_LEVEL2 (3) < 10 → active
	a.isDualSwap = () => false;
	assert.equal(a.isDualInactive(), false, "oldlevel = IE_LEVEL2 = 3 < 10 → active (:10788)");
});

test("r1544: CheckWeaponQuickSlot — dry quiver / empty / 0xffff header → fist fallback (:6102–6135)", () => {
	const mk = (slotEmpty, header, slotEffects, extHeader, rangedSlot) => {
		const a = mkActor({
			querySlotEffects: () => slotEffects,
			gameData: { getItem: () => (extHeader === null ? null : { getExtHeader: () => extHeader }) },
		});
		a.PCStats = { QuickWeaponSlots: [50], QuickWeaponHeaders: [header] };
		a.inventory.isSlotEmpty = () => slotEmpty;
		a.inventory.getSlotItem = () => ({ ItemResRef: "ARR01" });
		a.inventory.findTypedRangedWeapon = () => rangedSlot;
		const setups = [];
		a.setupQuickSlot = (...args) => setups.push(args);
		return { a, setups };
	};

	// empty slot → fist
	let { a, setups } = mk(true, 0, 0, null, 0);
	a.checkWeaponQuickSlot(0);
	assert.deepEqual(
		setups,
		[[16, FIST, 0]],
		"empty slot → SetupQuickSlot(ACT_WEAPON1+0, fist, 0) (:6109,6132)",
	);

	// header 0xffff → fist
	({ a, setups } = mk(false, 0xffff, 0, null, 0));
	a.checkWeaponQuickSlot(0);
	assert.deepEqual(setups, [[16, FIST, 0]], "header 0xffff → fist (:6109)");

	// missile slot, bow found → keep
	({ a, setups } = mk(false, 1, SLOT_EFFECT.MISSILE, { ProjectileQualifier: 7 }, 10));
	a.checkWeaponQuickSlot(0);
	assert.equal(setups.length, 0, "FindTypedRangedWeapon(type) != fist → no reset (:6122–6125)");

	// missile slot, no bow → fist
	({ a, setups } = mk(false, 1, SLOT_EFFECT.MISSILE, { ProjectileQualifier: 7 }, FIST));
	a.checkWeaponQuickSlot(0);
	assert.deepEqual(setups, [[16, FIST, 0]], "bow not found → fist (:6124–6125)");

	// missile slot, ext header missing → fist
	({ a, setups } = mk(false, 1, SLOT_EFFECT.MISSILE, undefined, 10));
	a.checkWeaponQuickSlot(0);
	assert.deepEqual(setups, [[16, FIST, 0]], "GetExtHeader null → fist (:6127–6128)");

	// non-missile slot with item → nothing
	({ a, setups } = mk(false, 0, SLOT_EFFECT.LEFT, null, 0));
	a.checkWeaponQuickSlot(0);
	assert.equal(setups.length, 0);

	// no PCStats → no-op
	const b = mkActor();
	b.PCStats = null;
	b.checkWeaponQuickSlot(0);
});
