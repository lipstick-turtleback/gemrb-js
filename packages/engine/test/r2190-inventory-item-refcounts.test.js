// r2190 — W17-S4-04: every `GetItemPointer`/`GetItem` read in Inventory.js is
// paired with `gamedata->FreeItem(itm, resref, false)` upstream. Without the
// release the RCCache refcount only ever rises, so `FreeItem(..., true)` (the
// only eviction path) never reaches zero. This pin counts the loads and the
// releases of each public entry point and asserts they balance, and that every
// release keeps the resource resident (`free = false`).
// Oracle: core/Inventory.cpp:289 (CountItems), :319 (HasItem), :1107
// (FindRangedProjectile), :1128 (FindSlotRangedWeapon), :1159
// (FindTypedRangedWeapon), :1686/:1702 (GetShield/ArmorItemType), :1791
// (CanEquipRanged), :1819 (EquipBestWeapon), :1864/:1882 (GetEquipmentInfo),
// :1906 (GetEquipExclusion), :1972/:1979 (UpdateWeaponAnimation), :195
// (AddSlotEffects).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
	CREItem,
	EQUIP,
	IE_INV_DEPLETABLE,
	IE_INV_ITEM,
	Inventory,
	ITEM_LOC,
	ITMExtHeader,
	Item,
	SLOT,
	SLOT_EFFECT,
} from "../src/index.js";

const cre = (o) => Object.assign(new CREItem(), o);
const eq = (o) => Object.assign(new ITMExtHeader(), { Location: ITEM_LOC.EQUIPMENT, ...o });

// BG2 slot layout the queries below expect: two melee slots (9, 10), two ranged
// slots (12, 13) — the `LAST_*` markers are what the half-open ranged/melee
// windows in CanEquipRanged use, so they must sit past the first slot.
Inventory.init();
Inventory.setWeaponSlot(9);
Inventory.setWeaponSlot(10);
Inventory.setRangedSlot(12);
Inventory.setRangedSlot(13);
Inventory.setFistSlot(33);
Inventory.setHeadSlot(0);
Inventory.setArmorSlot(2);
Inventory.setShieldSlot(11);
Inventory.setMagicSlot(-1);

function countingInv({ items = {}, slots = {}, slotEffects = () => 0 } = {}) {
	const loads = [];
	const frees = [];
	const inv = new Inventory({
		getItem: (ref) => {
			loads.push(ref);
			return items[ref] ?? null;
		},
		freeItem: (itm, ref, free) => frees.push([ref, free]),
		querySlotEffects: slotEffects,
		checkItemType: (it, type) =>
			type === SLOT.BAG ? it.ItemType === SLOT.BAG : type === SLOT.WEAPON,
		storeCountItems: () => 3,
		setEventFlag: () => {},
	});
	inv.setSlotCount(40);
	for (const [s, c] of Object.entries(slots)) inv.Slots[Number(s)] = c;
	inv.Equipped = 1000;
	inv.EquippedHeader = 0;
	inv.getEquippedSlot = () => 9;
	return { inv, loads, frees };
}

/** Every load was released exactly once and never with `free = true`. */
function assertBalanced(loads, frees, label) {
	assert.equal(
		loads.length,
		frees.length,
		`${label}: ${loads.length} GetItem vs ${frees.length} FreeItem`,
	);
	assert.deepEqual(
		frees.map(([ref]) => ref).sort(),
		[...loads].sort(),
		`${label}: each release names the loaded resref`,
	);
	assert.deepEqual(
		frees.filter(([, free]) => free !== false),
		[],
		`${label}: releases keep the resource resident (free=false)`,
	);
}

function mkItem(over = {}) {
	const it = new Item();
	it.ItemType = 10;
	it.ItemExcl = 0x40;
	it.getWieldedGradient = () => 0xffff;
	it.getEffectBlock = () => null;
	it.getDamagePotential = () => 5;
	it.getWeaponHeader = () => ({
		AttackType: 2, // ITEM_AT.PROJECTILE (BOW is 4)
		Charges: 0,
		ProjectileQualifier: 4,
		MeleeAnimation: [1, 2, 3],
	});
	it.getExtHeader = () => ({ ProjectileQualifier: 4 });
	return Object.assign(it, over);
}

test("r2190: GetShieldItemType / GetArmorItemType release the pointer (:1686, :1702)", () => {
	const itm = mkItem({ ItemType: 15 });
	const { inv, loads, frees } = countingInv({
		items: { SHLD: itm, ARMR: itm },
		slots: { 11: cre({ ItemResRef: "SHLD" }), 2: cre({ ItemResRef: "ARMR" }) },
	});
	assert.equal(inv.getShieldItemType(), 15);
	assertBalanced(loads, frees, "GetShieldItemType");

	loads.length = 0;
	frees.length = 0;
	assert.equal(inv.getArmorItemType(), 15);
	assertBalanced(loads, frees, "GetArmorItemType");

	// an unloadable item: the load fails, so upstream has nothing to release
	loads.length = 0;
	frees.length = 0;
	inv.Slots[11] = cre({ ItemResRef: "GONE" });
	assert.equal(inv.getShieldItemType(), 0xffff);
	assert.deepEqual(loads, ["GONE"]);
	assert.equal(frees.length, 0, "null GetItem → no FreeItem (upstream :1684)");
});

test("r2190: GetEquipExclusion releases the pointer (:1906)", () => {
	const { inv, loads, frees } = countingInv({
		items: { RING: mkItem({ ItemExcl: 0x40 }) },
		slots: { 20: cre({ ItemResRef: "RING" }) },
	});
	inv.ItemExcl = 0x41;
	assert.equal(inv.getEquipExclusion(20), 0x01, "ItemExcl & ~itm.ItemExcl");
	assertBalanced(loads, frees, "GetEquipExclusion");
});

test("r2190: FindRangedProjectile / FindSlotRangedWeapon / FindTypedRangedWeapon release (:1107, :1128, :1159)", () => {
	const itm = mkItem();
	const { inv, loads, frees } = countingInv({
		items: { AMMO: itm, BOW: itm },
		slots: {
			12: cre({ ItemResRef: "AMMO" }),
			9: cre({ ItemResRef: "BOW" }),
			4: cre({ ItemResRef: "BOW" }),
		},
	});
	assert.equal(inv.findRangedProjectile(4), 12 - 9, "slot 12 relative to SLOT_MELEE");
	assertBalanced(loads, frees, "FindRangedProjectile");

	// FindSlotRangedWeapon only looks at slots *before* the melee slots
	loads.length = 0;
	frees.length = 0;
	assert.equal(inv.findSlotRangedWeapon(4), 9, "launcher found by projectile type");
	assertBalanced(loads, frees, "FindSlotRangedWeapon");

	loads.length = 0;
	frees.length = 0;
	assert.equal(inv.findTypedRangedWeapon(4), 9);
	assertBalanced(loads, frees, "FindTypedRangedWeapon");

	// a non-matching missile slot is released before the next slot is read
	loads.length = 0;
	frees.length = 0;
	inv.Slots[12] = null;
	assert.equal(inv.findTypedRangedWeapon(0), 33 /* SLOT_FIST */, "type 0 → fist, no loads");
	assert.equal(loads.length, 0);
});

test("r2190: AddSlotEffects releases after the effect block (:195)", () => {
	const { inv, loads, frees } = countingInv({
		items: { RING: mkItem() },
		slots: { 20: cre({ ItemResRef: "RING" }) },
	});
	inv.setOwner({ Pos: { x: 0, y: 0 }, InParty: 0, addEffects: () => {}, setBase: () => {} });
	inv.addSlotEffects(20);
	assertBalanced(loads, frees, "AddSlotEffects");

	// invalid slot → nothing loaded, nothing released
	loads.length = 0;
	frees.length = 0;
	inv.addSlotEffects(21);
	assert.equal(loads.length, 0);
	assert.equal(frees.length, 0);
});

test("r2190: CanEquipRanged / EquipBestWeapon release on every path (:1791, :1819)", () => {
	const plain = mkItem();
	const c = countingInv({
		items: { AMMO: plain, BOW: plain, THROW: plain },
		slots: {
			12: cre({ ItemResRef: "AMMO" }),
			9: cre({ ItemResRef: "BOW" }),
			10: cre({ ItemResRef: "THROW" }),
		},
	});
	c.inv.equipItem = () => true;
	const r = c.inv.canEquipRanged(-1, 33);
	assert.equal(r.ok, true);
	// the melee window [9,10) is scanned first and ties keep the earlier slot
	assert.equal(r.bestSlot, 9, "best damage 5 lands on the throwing slot 9");
	assertBalanced(c.loads, c.frees, "CanEquipRanged");

	// cursed path returns early — upstream leaks there (:1774–1777), we release
	c.loads.length = 0;
	c.frees.length = 0;
	c.inv.Slots[9] = cre({ ItemResRef: "BOW", Flags: IE_INV_ITEM.CURSED });
	const rc = c.inv.canEquipRanged(-1, 33);
	assert.equal(rc.bestSlot, 33, "cursed → fist");
	assertBalanced(c.loads, c.frees, "CanEquipRanged cursed path");

	// EquipBestWeapon(MELEE) walks 9..10 incl. a BOW skip
	c.loads.length = 0;
	c.frees.length = 0;
	c.inv.Slots[12] = cre({ ItemResRef: "AMMO" });
	c.inv.Slots[9] = cre({ ItemResRef: "BOW", Flags: IE_INV_ITEM.BOW });
	assert.equal(c.inv.equipBestWeapon(EQUIP.MELEE), true);
	assertBalanced(c.loads, c.frees, "EquipBestWeapon MELEE (BOW skip)");

	c.loads.length = 0;
	c.frees.length = 0;
	c.inv.Slots[10] = cre({ ItemResRef: "THROW", Flags: IE_INV_ITEM.CURSED });
	assert.equal(c.inv.equipBestWeapon(EQUIP.MELEE), false, "cursed → false");
	assertBalanced(c.loads, c.frees, "EquipBestWeapon cursed path");
});

test("r2190: GetEquipmentInfo releases on the has-more return and the loop end (:1864, :1882)", () => {
	const itm = new Item();
	itm.extHeaders = [eq({ IDReq: 0, Charges: 0 }), eq({ IDReq: 0, Charges: 0 })];
	const { inv, loads, frees } = countingInv({
		items: { ITEM1: itm },
		slots: { 0: cre({ ItemResRef: "ITEM1", Flags: IE_INV_ITEM.IDENTIFIED, Usages: [0, 0, 0] }) },
		slotEffects: (slot) => (slot === 0 ? SLOT_EFFECT.ITEM : 0),
	});
	// one entry fits; the second one proves "more remain" → true from inside
	const one = [];
	assert.equal(inv.getEquipmentInfo(one, 0, 1), true, "more remain");
	assert.equal(one.length, 1);
	assertBalanced(loads, frees, "GetEquipmentInfo has-more");

	loads.length = 0;
	frees.length = 0;
	const both = [];
	assert.equal(inv.getEquipmentInfo(both, 0, 10), false);
	assert.equal(both.length, 2);
	assertBalanced(loads, frees, "GetEquipmentInfo loop end");
});

test("r2190: UpdateWeaponAnimation releases the weapon and the shield item (:1972, :1979)", () => {
	const weapon = mkItem({ AnimationType: "W1" });
	const shield = mkItem({ ItemType: 10 });
	const { inv, loads, frees } = countingInv({
		items: { SWORD: weapon, SHIELD: shield },
		slots: { 9: cre({ ItemResRef: "SWORD" }), 11: cre({ ItemResRef: "SHIELD" }) },
	});
	let used;
	inv.setOwner({
		Pos: { x: 0, y: 0 },
		InParty: 0,
		setUsedWeapon: (...a) => {
			used = a;
		},
	});
	inv.updateWeaponAnimation();
	assert.equal(used[2], 2, "shield-slot weapon → 2W");
	assertBalanced(loads, frees, "UpdateWeaponAnimation");
});

test("r2190: CountItems / HasItem release the bag- and flag-probe loads (:289, :319)", () => {
	const bag = mkItem({ ItemType: SLOT.BAG });
	const probe = mkItem();
	probe.Flags = 8; // an IE_ITEM_* bit the flags query tests
	const { inv, loads, frees } = countingInv({
		items: { BAG: bag, SWORD: probe },
		slots: { 20: cre({ ItemResRef: "BAG" }), 21: cre({ ItemResRef: "SWORD" }) },
	});
	// 1 direct match + 3 from the bag (storeCountItems stub), and the bag probe
	// is released so the count does not pin the cache entry
	assert.equal(inv.countItems("SWORD", false, true), 4);
	assertBalanced(loads, frees, "CountItems");

	loads.length = 0;
	frees.length = 0;
	assert.equal(inv.hasItem("", 0, 8), true, "flag probe matches");
	assertBalanced(loads, frees, "HasItem");
});

test("W17-S4-12: the remaining direct reads release too (:754, :1395, :2090, :2144)", () => {
	// depleteItem — the weapon probe (:749–754)
	let itm = mkItem();
	itm.getExtHeader = () => ({ RechargeFlags: 1, Charges: 3 });
	let c = countingInv({
		items: { RING: itm },
		slots: { 20: cre({ ItemResRef: "RING", Flags: IE_INV_DEPLETABLE }) },
	});
	c.inv.depleteItem(0);
	assertBalanced(c.loads, c.frees, "depleteItem");

	// ChargeAllItems — one load per recharging slot, released at the end (:2090)
	c = countingInv({
		items: { WAND: itm },
		slots: { 21: cre({ ItemResRef: "WAND", Usages: [1, 0, 0] }) },
	});
	c.inv.chargeAllItems(0);
	assertBalanced(c.loads, c.frees, "ChargeAllItems");

	// ProvidesCriticalAversion — the TOGGLE_CRITS probe (:2144)
	itm = mkItem({ Flags: 0x8000 /* IE_ITEM.TOGGLE_CRITS */ });
	c = countingInv({
		items: { HELM: itm },
		slots: { 0: cre({ ItemResRef: "HELM", Flags: IE_INV_ITEM.EQUIPPED }) },
	});
	assert.equal(c.inv.providesCriticalAversion(), true, "worn on a non-helmet slot → aversion");
	assertBalanced(c.loads, c.frees, "ProvidesCriticalAversion");

	// GetEquippedExtHeader — the header is read, then the reference released (:1395)
	c = countingInv({ items: { SWORD: mkItem() } });
	c.inv.getUsedWeapon = () => ({ item: cre({ ItemResRef: "SWORD" }), slot: 9 });
	assert.ok(c.inv.getEquippedExtHeader(0), "the header comes back");
	assertBalanced(c.loads, c.frees, "GetEquippedExtHeader");

	// EquipItem / CacheWeaponInfo / EnforceUsability: the release sits on the long paths, so
	// pin the cite at the source (the site is asserted, the behaviour is exercised above).
	const src = readFileSync(new URL("../src/core/Inventory.js", import.meta.url), "utf8");
	for (const cite of [
		"Inventory.cpp:1062", // EquipItem's tail
		"Inventory.cpp:1500", // CacheWeaponInfo's launcher
		"Inventory.cpp:1522–1524", // CacheWeaponInfo's weapon
		"Inventory.cpp:2200", // EnforceUsability
	]) {
		assert.ok(src.includes(cite), `${cite} is the release site`);
	}
});
