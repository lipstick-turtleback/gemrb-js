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
import { Actor, GameData, GFFlags, IE } from "../src/index.js";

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

test("WTH-1: the equipped off-hand weapon drives to-hit and attack order (Actor.cpp:7070–7084,7158)", () => {
	Inventory.setShieldSlot(7);
	const gameData = new GameData();
	gameData.ItemCache.setAt("DAG01", { ItemType: 1 });
	const a = mkActor(
		{
			gameData,
			checkItemType: () => 1,
			hasFeature: (feature) => feature === GFFlags.RULES_3ED,
		},
		{ [IE.IE_HITBONUSLEFT]: 4, [IE.IE_HITBONUSRIGHT]: 2 },
	);
	a.inventory.setSlotCount(8);
	a.inventory.Slots[7] = { ItemResRef: "DAG01" };
	a.ToHit.SetBase(12);
	a.ToHit.SetBABDecrement(5);
	a.attackcount = 3;
	assert.equal(a.getToHit(1), 9, "main hand uses the second BAB plus its modifier");
	assert.equal(a.getToHit(1 | 16), 16, "off-hand uses the full BAB plus its modifier");
	assert.equal(gameData.ItemCache.refCount("DAG01"), 1);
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

test("WRC-1: quick-slot validation releases the ammunition before keeping or resetting the slot (Actor.cpp:6102–6135)", () => {
	const gameData = new GameData();
	const item = { getExtHeader: () => ({ ProjectileQualifier: 4 }) };
	gameData.ItemCache.setAt("AMMO", item);
	const actor = mkActor({ gameData, querySlotEffects: () => SLOT_EFFECT.MISSILE });
	actor.PCStats = { QuickWeaponSlots: [50], QuickWeaponHeaders: [1] };
	actor.inventory.isSlotEmpty = () => false;
	actor.inventory.getSlotItem = () => ({ ItemResRef: "AMMO" });
	let launcher = 10;
	const lookups = [];
	actor.inventory.findTypedRangedWeapon = (qualifier) => {
		lookups.push(qualifier);
		return launcher;
	};
	const resets = [];
	actor.setupQuickSlot = (which, slot, header) => {
		resets.push([which, slot, header, gameData.ItemCache.refCount("AMMO")]);
	};

	for (let pass = 0; pass < 3; pass++) actor.checkWeaponQuickSlot(0);
	assert.deepEqual(lookups, [4, 4, 4]);
	assert.equal(resets.length, 0);
	assert.equal(gameData.ItemCache.refCount("AMMO"), 1);

	launcher = FIST;
	actor.checkWeaponQuickSlot(0);
	item.getExtHeader = () => null;
	actor.checkWeaponQuickSlot(0);
	assert.deepEqual(resets, [
		[16, FIST, 0, 1],
		[16, FIST, 0, 1],
	]);
	assert.equal(gameData.ItemCache.refCount("AMMO"), 1);
});

test("WRC-2: selecting a weapon header leaves weapon and shield cache counts stable (Actor.cpp:6363–6394)", () => {
	const gameData = new GameData();
	gameData.ItemCache.setAt("DAGGER", { Name: "DAGGER" });
	gameData.ItemCache.setAt("SHIELD", { Name: "SHIELD" });
	const actor = mkActor({
		gameData,
		checkItemType: (item) => (item.Name === "DAGGER" ? 1 : 0),
	});
	actor.weaponInfo[0].extHeader = "MAIN";
	actor.weaponInfo[1].extHeader = "OFF";
	let resref = "DAGGER";
	actor.inventory.getUsedWeapon = () => ({ item: { ItemResRef: resref }, slot: 7 });

	for (let pass = 0; pass < 3; pass++) assert.equal(actor.getWeapon(true), "OFF");
	resref = "SHIELD";
	for (let pass = 0; pass < 3; pass++) assert.equal(actor.getWeapon(true), "MAIN");
	assert.deepEqual(
		[gameData.ItemCache.refCount("DAGGER"), gameData.ItemCache.refCount("SHIELD")],
		[1, 1],
	);
});
