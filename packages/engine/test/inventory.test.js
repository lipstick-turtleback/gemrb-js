// Wave-1 faithful port pins: core/Inventory.cpp core storage slice (round 316).
// Slot config, weight law, queries, add/remove/merge/destroy, store purchases,
// depletion/recharge, expiry, and the equipped-slot arithmetic.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	ASI,
	CREItem,
	IE_INV_DEPLETABLE,
	IE_INV_ITEM,
	IE_ITEM,
	IE_ITEM_RECHARGE,
	Inventory,
	ITMExtHeader,
	Item,
	ieInventoryType,
	STOItem,
	StoreActionType,
} from "../src/index.js";

// BG2-like slot layout: 0 helm, 1 armor, 2 shield, 3 melee, 4-7 inventory
function configSlots() {
	Inventory.init();
	Inventory.setHeadSlot(0);
	Inventory.setArmorSlot(1);
	Inventory.setShieldSlot(2);
	Inventory.setWeaponSlot(3);
	Inventory.setInventorySlot(4);
	Inventory.setInventorySlot(5);
	Inventory.setInventorySlot(6);
	Inventory.setInventorySlot(7);
	Inventory.setFistSlot(8);
	Inventory.setMagicSlot(9);
}
const cre = (o) => Object.assign(new CREItem(), o);
const inv = (n, services) => {
	configSlots();
	const i = new Inventory(services);
	i.setSlotCount(n);
	return i;
};

test("static slot config + IWD2 quickslot mapping (Inventory.cpp:1175–1298)", () => {
	configSlots();
	assert.equal(Inventory.getWeaponSlot(), 3);
	assert.equal(Inventory.getInventorySlot(), 4);
	assert.equal(Inventory.getArmorSlot(), 1);
	assert.equal(Inventory.getWeaponQuickSlot(5), 2, "5 − melee 3");
	Inventory.init(() => true); // IWD2
	Inventory.setWeaponSlot(3);
	assert.equal(Inventory.getWeaponQuickSlot(5), 1, "IWD2: (5−3)/2");
	assert.equal(Inventory.getWeaponSlotFromQuick(1), 5, "IWD2: 1*2+3");
	configSlots();
});

test("weight law: cached weight, stack multiply, MOVABLE→UNDROPPABLE (Inventory.cpp:135–169)", () => {
	const i = inv(4, { getItem: () => ({ Weight: 5 }) });
	i.Slots[0] = cre({
		ItemResRef: "A",
		Weight: -1,
		Flags: IE_INV_ITEM.MOVABLE,
		Usages: [3, 0, 0],
		MaxStackAmount: 10,
	});
	i.calculateWeight();
	assert.equal(i.Slots[0].Weight, 5, "resolved from item");
	assert.equal(i.getWeight(), 15, "5 × 3 stacked");
	assert.ok(!(i.Slots[0].Flags & IE_INV_ITEM.UNDROPPABLE), "movable stays droppable");
	// non-movable becomes undroppable
	i.Slots[1] = cre({ ItemResRef: "B", Weight: -1, Flags: 0, Usages: [0, 0, 0], MaxStackAmount: 0 });
	i.calculateWeight();
	assert.ok(i.Slots[1].Flags & IE_INV_ITEM.UNDROPPABLE);
	assert.equal(i.getWeight(), 20, "15 + 5×1");
	// owner encumbrance
	const owner = {
		setBase: (_stat, val) => {
			owner.enc = val;
		},
	};
	i.setOwner(owner);
	i.calculateWeight();
	assert.equal(owner.enc, 20);
});

test("queries: hasItemInSlot/isSlotEmpty/countItems/hasItem/findItem", () => {
	const i = inv(10);
	i.Slots[3] = cre({ ItemResRef: "SW1H01", Flags: IE_INV_ITEM.IDENTIFIED });
	i.Slots[4] = cre({ ItemResRef: "POTN08", Flags: IE_INV_ITEM.STACKED, Usages: [5, 0, 0] });
	assert.ok(i.hasItemInSlot("SW1H01", 3));
	assert.ok(i.hasItemInSlot("", 3));
	assert.ok(!i.hasItemInSlot("SW1H01", 4));
	assert.ok(i.isSlotEmpty(0));
	assert.ok(!i.isSlotEmpty(3));
	assert.equal(i.countItems("POTN08", true), 5, "stacks counted by heap");
	assert.equal(i.countItems("POTN08", false), 1);
	assert.equal(i.countItems("", false), 2);
	assert.ok(i.hasItem("SW1H01", IE_INV_ITEM.IDENTIFIED));
	assert.ok(!i.hasItem("SW1H01", IE_INV_ITEM.STOLEN));
	assert.ok(i.hasItem("SW1H01", IE_INV_ITEM.STOLEN, 0, 1), "negate");
	assert.equal(i.findItem("POTN08", 0), 4);
	assert.equal(i.findItem("NOPE", 0), -1);
	// undroppable skipped when flags 0
	i.Slots[5] = cre({ ItemResRef: "X", Flags: IE_INV_ITEM.UNDROPPABLE });
	assert.equal(i.findItem("X", 0), -1);
	assert.equal(i.findItem("X", IE_INV_ITEM.UNDROPPABLE), 5);
});

test("removeItem splits stacks; removeItemByRef flag mask (Inventory.cpp:535–589)", () => {
	const i = inv(6);
	i.Slots[4] = cre({
		ItemResRef: "POTN08",
		Flags: IE_INV_ITEM.STACKED,
		Usages: [5, 0, 0],
		Weight: 1,
		MaxStackAmount: 10,
	});
	const split = i.removeItem(4, 2);
	assert.equal(split.Usages[0], 2);
	assert.equal(i.Slots[4].Usages[0], 3);
	assert.ok(i.Slots[4], "slot kept on partial");
	const all = i.removeItem(4, 99);
	assert.equal(all.Usages[0], 3);
	assert.equal(i.Slots[4], null, "full remove nulls the slot");
	// by-ref: undroppable blocks when flags 0
	i.Slots[5] = cre({ ItemResRef: "X", Flags: IE_INV_ITEM.UNDROPPABLE });
	assert.equal(i.removeItemByRef("X", 0).slot, -1);
	assert.equal(i.removeItemByRef("X", IE_INV_ITEM.UNDROPPABLE).slot, 5);
});

test("killSlot: heap erase vs creature null (Inventory.cpp:334–365)", () => {
	const heap = new Inventory();
	heap.setInventoryType(ieInventoryType.HEAP);
	heap.addItem(cre({ ItemResRef: "A", Weight: 1 }));
	heap.addItem(cre({ ItemResRef: "B", Weight: 1 }));
	heap.killSlot(0);
	assert.equal(heap.getSlotCount(), 1);
	assert.equal(heap.Slots[0].ItemResRef, "B", "heap erases");
	const cre_inv = inv(4);
	cre_inv.setInventoryType(ieInventoryType.CREATURE);
	cre_inv.Slots[3] = cre({ ItemResRef: "A", Weight: 1 });
	cre_inv.killSlot(3);
	assert.equal(cre_inv.Slots[3], null, "creature nulls");
	assert.equal(cre_inv.getSlotCount(), 4);
});

test("destroyItem count + stacked (Inventory.cpp:484–533)", () => {
	const i = inv(6);
	i.Slots[4] = cre({
		ItemResRef: "POTN08",
		Flags: IE_INV_ITEM.STACKED,
		Usages: [5, 0, 0],
		Weight: 1,
	});
	i.Slots[5] = cre({
		ItemResRef: "POTN08",
		Flags: IE_INV_ITEM.STACKED,
		Usages: [3, 0, 0],
		Weight: 1,
	});
	assert.equal(i.destroyItem("POTN08", 0, 6), 6, "5 + 1 partial");
	assert.equal(i.Slots[4].Usages[0], 2, "5 − 3 taken from second... reverse scan");
});

test("addSlotItem: heap, specific slot, merge, autoequip (Inventory.cpp:608–661)", () => {
	const heap = new Inventory();
	heap.setInventoryType(ieInventoryType.HEAP);
	assert.equal(heap.addSlotItem(cre({ ItemResRef: "A", Weight: 1 }), -1), ASI.SUCCESS);
	assert.equal(heap.getSlotCount(), 1);
	const i = inv(8, { getItem: () => ({ Weight: 2 }) });
	// Weight -1 (uncached) so calculateWeight's resolve branch keeps ACQUIRED
	assert.equal(i.addSlotItem(cre({ ItemResRef: "SW1H01", Weight: -1 }), 3), ASI.SUCCESS);
	assert.ok(i.Slots[3]);
	assert.ok(i.Slots[3].Flags & IE_INV_ITEM.ACQUIRED);
	// merge into occupied stacked slot
	i.Slots[4] = cre({
		ItemResRef: "POTN08",
		Flags: IE_INV_ITEM.STACKED,
		Usages: [2, 0, 0],
		MaxStackAmount: 5,
		Weight: 1,
	});
	const more = cre({
		ItemResRef: "POTN08",
		Flags: IE_INV_ITEM.STACKED,
		Usages: [2, 0, 0],
		MaxStackAmount: 5,
		Weight: 1,
	});
	assert.equal(i.addSlotItem(more, 4), ASI.SUCCESS);
	assert.equal(i.Slots[4].Usages[0], 4);
	// whyCantEquip blocks
	const blocked = inv(8, { whyCantEquip: () => 0 });
	assert.equal(blocked.addSlotItem(cre({ ItemResRef: "X" }), 3), ASI.FAILED);
});

test("mergeItems chunk clamp + partial (Inventory.cpp:2176–2201)", () => {
	const i = inv(6);
	i.Slots[4] = cre({
		ItemResRef: "POTN08",
		Flags: IE_INV_ITEM.STACKED,
		Usages: [4, 0, 0],
		MaxStackAmount: 5,
		Weight: 1,
	});
	const item = cre({
		ItemResRef: "POTN08",
		Flags: IE_INV_ITEM.STACKED,
		Usages: [3, 0, 0],
		MaxStackAmount: 5,
		Weight: 1,
	});
	assert.equal(i.mergeItems(4, item), ASI.PARTIAL, "only 1 fits");
	assert.equal(i.Slots[4].Usages[0], 5);
	assert.equal(item.Usages[0], 2);
	// full merge
	const _item2 = cre({
		ItemResRef: "POTN08",
		Flags: IE_INV_ITEM.STACKED,
		Usages: [0, 0, 0],
		MaxStackAmount: 5,
	});
	i.Slots[4].Usages[0] = 3;
	const item3 = cre({
		ItemResRef: "POTN08",
		Flags: IE_INV_ITEM.STACKED,
		Usages: [2, 0, 0],
		MaxStackAmount: 5,
	});
	assert.equal(i.mergeItems(4, item3), ASI.SUCCESS);
	assert.equal(item3.Usages[0], 0);
	// incompatible
	assert.equal(
		i.mergeItems(4, cre({ ItemResRef: "OTHER", Flags: IE_INV_ITEM.STACKED })),
		ASI.FAILED,
	);
	assert.ok(i.itemsAreCompatible(i.Slots[4], item3));
	assert.ok(
		!i.itemsAreCompatible(i.Slots[4], cre({ ItemResRef: "POTN08", Flags: 0 })),
		"non-stacked source",
	);
});

test("addStoreItem copies and decrements stock, clearing selection and expiry (Inventory.cpp:682–716)", () => {
	const i = inv(8);
	i.setInventoryType(ieInventoryType.CREATURE);
	const sto = Object.assign(new STOItem(), {
		ItemResRef: "POTN08",
		PurchasedAmount: 3,
		AmountInStock: 5,
		Flags: IE_INV_ITEM.SELECTED,
		Expired: 12,
		Usages: [1, 0, 0],
		MaxStackAmount: 0,
		Weight: 1,
	});
	const ret = i.addStoreItem(sto, StoreActionType.BuySell);
	assert.equal(ret, ASI.SUCCESS);
	assert.equal(sto.PurchasedAmount, 0);
	assert.equal(sto.AmountInStock, 2, "5 − 3");
	const copies = i.Slots.filter(Boolean);
	assert.equal(copies.length, 3);
	for (const item of copies) {
		assert.notEqual(item, sto, "store entries are copied");
		assert.equal(item.Expired, 0);
		assert.equal(item.Flags & IE_INV_ITEM.SELECTED, 0);
	}
});

test("addStoreItem stops on partial insertion without undoing earlier copies (Inventory.cpp:682–716)", () => {
	const i = inv(8);
	i.setInventoryType(ieInventoryType.CREATURE);
	const sto = Object.assign(new STOItem(), {
		ItemResRef: "A",
		PurchasedAmount: 3,
		AmountInStock: 3,
		Weight: 1,
	});
	let calls = 0;
	i.addSlotItem = (item) => {
		if (++calls === 1) {
			i.Slots.push(item);
			return ASI.SUCCESS;
		}
		return ASI.PARTIAL;
	};
	assert.equal(i.addStoreItem(sto, StoreActionType.BuySell), ASI.PARTIAL);
	assert.equal(i.Slots.filter(Boolean).length, 1, "first copy remains");
	assert.equal(sto.PurchasedAmount, 2);
	assert.equal(sto.AmountInStock, 2);
});

test("addStoreItem marks theft outside PST and preserves infinite stock (Inventory.cpp:682–716)", () => {
	for (const pst of [false, true]) {
		const i = inv(8, { hasFeature: () => pst });
		i.setInventoryType(ieInventoryType.CREATURE);
		const sto = Object.assign(new STOItem(), {
			ItemResRef: "A",
			PurchasedAmount: 1,
			AmountInStock: 7,
			InfiniteSupply: -1,
			Weight: 1,
		});
		i.addStoreItem(sto, StoreActionType.Steal);
		const item = i.Slots.find((slot) => slot?.ItemResRef === "A");
		assert.ok(item);
		assert.equal(Boolean(item.Flags & IE_INV_ITEM.STOLEN), !pst);
		assert.equal(sto.PurchasedAmount, 0);
		assert.equal(sto.AmountInStock, 7, "infinite supply never decrements");
	}
});

test("depleteItem + chargeAllItems (Inventory.cpp:735–771, 2070–2091)", () => {
	const itm = new Item();
	itm.ItemType = 5;
	itm.extHeaders = [
		Object.assign(new ITMExtHeader(), { Charges: 10, RechargeFlags: IE_ITEM_RECHARGE.RECHARGE }),
	];
	const i = inv(6, { getItem: () => itm, querySlotType: () => 0 });
	i.Slots[4] = cre({ ItemResRef: "WAND", Flags: IE_INV_DEPLETABLE, Usages: [5, 0, 0], Weight: 1 });
	i.Slots[5] = cre({
		ItemResRef: "CRIT",
		Flags: IE_INV_DEPLETABLE | IE_INV_ITEM.CRITICAL,
		Usages: [5, 0, 0],
		Weight: 1,
	});
	i.depleteItem(1);
	assert.deepEqual(i.Slots[4].Usages, [0, 0, 0], "depleted");
	assert.equal(i.Slots[5].Usages[0], 5, "critical spared");
	i.chargeAllItems(3);
	assert.equal(i.Slots[4].Usages[0], 3, "min(10, 0+3)");
	i.chargeAllItems(0);
	assert.equal(i.Slots[4].Usages[0], 10, "full recharge");
});

test("backpack/blocked/equipped-slot arithmetic + expiry (Inventory.cpp)", () => {
	const i = inv(10);
	assert.ok(i.inBackpack(5));
	assert.ok(!i.inBackpack(3));
	i.Slots[2] = cre({ ItemResRef: "SHLD", Weight: 1 });
	assert.ok(i.isSlotBlocked(3), "shield slot occupied blocks melee");
	assert.equal(i.getEquippedSlot(), Inventory.getFistSlot(), "unequipped → fist");
	i.setEquipped(0, 0);
	assert.equal(i.getEquippedSlot(), 3, "0 + melee 3");
	assert.equal(i.getShieldSlot(), 2);
	// expiry
	i.Slots[4] = cre({ ItemResRef: "TEMP", Expired: 2, Weight: 1 });
	i.resolveItemExpiry(100);
	assert.equal(i.Slots[4].Expired, 100 + 48 + 255);
	let broken = -1;
	i.services.breakItemSlot = (s) => {
		broken = s;
	};
	i.checkExpiry(200); // 403 <= 200+255 → expires
	assert.equal(broken, 4);
});

test("copyFrom marks undroppable + preserves equipped (Inventory.cpp:97–126)", () => {
	const src = inv(6);
	src.Slots[3] = cre({ ItemResRef: "SW1H01", Weight: 3, Flags: IE_INV_ITEM.IDENTIFIED });
	src.setEquipped(0, 1);
	const dst = new Inventory();
	dst.copyFrom({ inventory: src }); // CopyFrom(const Actor*)
	assert.equal(dst.getSlotCount(), 6);
	assert.ok(dst.Slots[3].Flags & IE_INV_ITEM.UNDROPPABLE);
	assert.equal(dst.getEquipped(), 0);
	assert.equal(dst.getEquippedHeader(), 1);
});

test("Expiry replaces a breakable item and clears a temporary magic-slot item", () => {
	const fragile = Object.assign(new Item(), { ReplacementItem: "BROKEN", Weight: 1 });
	const broken = Object.assign(new Item(), { Weight: 1 });
	const resources = new Map([
		["FRAGILE", fragile],
		["BROKEN", broken],
	]);
	const released = [];
	const inventory = inv(10, {
		getItem: (ref) => resources.get(ref),
		freeItem: (_item, ref, free) => {
			if (free) released.push(ref);
		},
	});
	inventory.setInventoryType(ieInventoryType.CREATURE);
	const magic = Inventory.getMagicSlot();
	inventory.Slots[4] = cre({ ItemResRef: "FRAGILE", Expired: 2 });
	inventory.Slots[magic] = cre({ ItemResRef: "FRAGILE", Expired: 2 });
	inventory.resolveItemExpiry(100);
	inventory.checkExpiry(147);
	assert.equal(inventory.getSlotItem(4).ItemResRef, "FRAGILE");
	assert.equal(inventory.getSlotItem(magic).ItemResRef, "FRAGILE");
	inventory.checkExpiry(148);
	assert.equal(inventory.getSlotItem(4).ItemResRef, "BROKEN");
	assert.equal(inventory.getSlotItem(4).Expired, 0);
	assert.equal(inventory.getSlotItem(magic), null);
	assert.deepEqual(released, ["FRAGILE", "FRAGILE"]);

	const wrapped = cre({ Expired: 1 });
	wrapped.resolveExpiry(0xffff);
	assert.equal(wrapped.Expired, 278, "the absolute expiry is stored as an ieWord");
});

// ── equip-state queries + thieving/critical helpers (round 540) ─────────────

test("FistsEquipped / MagicSlotEquipped (Inventory.cpp:1565–1576)", () => {
	const i = inv(10);
	assert.equal(i.fistsEquipped(), true, "IW_NO_EQUIPPED initially");
	i.setEquipped(0, 0);
	assert.equal(i.fistsEquipped(), false);
	assert.equal(i.magicSlotEquipped(), false, "magic slot 9 empty");
	i.Slots[9] = cre({ ItemResRef: "MISC01" });
	assert.equal(i.magicSlotEquipped(), true);
	Inventory.init(); // magic slot back to -1
	assert.equal(i.magicSlotEquipped(), false, "no magic slot in this game");
	configSlots();
});

test("GetShieldItemType / GetArmorItemType (Inventory.cpp:1688–1719)", () => {
	const items = { SHLD01: { ItemType: 12 }, PLAT01: { ItemType: 7 } };
	const i = inv(10, { getItem: (ref) => items[ref] ?? null });
	assert.equal(i.getShieldItemType(), 0xffff, "empty shield slot");
	assert.equal(i.getArmorItemType(), 0xffff, "empty armor slot");
	i.Slots[2] = cre({ ItemResRef: "SHLD01" });
	i.Slots[1] = cre({ ItemResRef: "PLAT01" });
	assert.equal(i.getShieldItemType(), 12);
	assert.equal(i.getArmorItemType(), 7);
	i.Slots[2] = cre({ ItemResRef: "" });
	assert.equal(i.getShieldItemType(), 0xffff, "empty resref");
	i.Slots[1] = cre({ ItemResRef: "NOPE" });
	assert.equal(i.getArmorItemType(), 0xffff, "unloadable item");
});

test("GetEquipExclusion (Inventory.cpp:1910–1924)", () => {
	const i = inv(10, { getItem: () => ({ ItemExcl: 0x0f }) });
	i.ItemExcl = 0xff;
	assert.equal(i.getEquipExclusion(-1), 0xff, "negative index → raw bits");
	assert.equal(i.getEquipExclusion(0), 0xff, "empty slot → raw bits");
	i.Slots[0] = cre({ ItemResRef: "HELM01" });
	assert.equal(i.getEquipExclusion(0), 0xf0, "item exclusion cleared");
});

test("ProvidesCriticalAversion: TOGGLE_CRITS xor helmet (Inventory.cpp:2147–2175)", () => {
	const items = {
		TOGGLE: { Flags: IE_ITEM.TOGGLE_CRITS },
		PLAIN: { Flags: 0 },
	};
	const i = inv(10, { getItem: (ref) => items[ref] ?? null });
	assert.equal(i.providesCriticalAversion(), false, "nothing equipped");
	i.Slots[0] = cre({ ItemResRef: "TOGGLE" });
	assert.equal(i.providesCriticalAversion(), false, "toggle on head DISABLES aversion");
	i.Slots[0] = cre({ ItemResRef: "PLAIN" });
	assert.equal(i.providesCriticalAversion(), true, "plain helmet averts crits");
	i.Slots[0] = null;
	i.Slots[1] = cre({ ItemResRef: "TOGGLE" });
	assert.equal(i.providesCriticalAversion(), true, "armor slot needs no EQUIPPED flag");
	i.Slots[1] = null;
	i.Slots[3] = cre({ ItemResRef: "TOGGLE", Flags: IE_INV_ITEM.EQUIPPED });
	assert.equal(i.providesCriticalAversion(), true, "equipped weapon toggles");
	i.Slots[3].Flags = 0;
	assert.equal(i.providesCriticalAversion(), false, "unequipped weapon ignored");
	i.Slots[3] = null;
	i.Slots[4] = cre({ ItemResRef: "TOGGLE", Flags: IE_INV_ITEM.EQUIPPED });
	assert.equal(i.providesCriticalAversion(), false, "backpack items ignored");
});

test("FindStealableItem: slot walk + flag gates (Inventory.cpp:2119–2146)", () => {
	// default roll → start 0, inc -1: scans 9,8,...,0; only inventory slots stealable
	const services = { querySlotFlags: (slot) => (slot >= 4 && slot <= 7 ? 1 : 0) };
	const i = inv(10, services);
	assert.equal(i.findStealableItem(), -1, "empty inventory");
	i.Slots[5] = cre({ ItemResRef: "GOLD01", Flags: IE_INV_ITEM.MOVABLE });
	assert.equal(i.findStealableItem(), 5);
	i.Slots[7] = cre({ ItemResRef: "GOLD02", Flags: IE_INV_ITEM.MOVABLE });
	assert.equal(i.findStealableItem(), 7, "walks down from the top");
	i.Slots[7].Flags = IE_INV_ITEM.MOVABLE | IE_INV_ITEM.UNSTEALABLE;
	assert.equal(i.findStealableItem(), 5, "UNSTEALABLE skipped");
	i.Slots[7].Flags = IE_INV_ITEM.MOVABLE | IE_INV_ITEM.EQUIPPED;
	assert.equal(i.findStealableItem(), 5, "EQUIPPED skipped");
	i.Slots[7].Flags = 0;
	assert.equal(i.findStealableItem(), 5, "non-MOVABLE skipped");
	// wielded weapon and shield are never stealable even in flagged slots
	const j = inv(10, { querySlotFlags: () => 1 });
	j.Slots[3] = cre({ ItemResRef: "SW1H01", Flags: IE_INV_ITEM.MOVABLE });
	j.setEquipped(0, 0); // weapon slot 3
	assert.equal(j.findStealableItem(), -1, "wielded weapon excluded");
	j.setEquipped(1000, 0);
	j.Slots[3] = null;
	j.Slots[2] = cre({ ItemResRef: "SHLD01", Flags: IE_INV_ITEM.MOVABLE });
	assert.equal(j.findStealableItem(), -1, "shield excluded");
});

test("FindStealableItem follows the injected roll's parity and wraps (Inventory.cpp:2119–2142)", () => {
	const rolls = [];
	let start = 1;
	const i = inv(10, {
		roll: (dice, sides, add) => {
			rolls.push([dice, sides, add]);
			return start;
		},
		querySlotFlags: () => 1,
	});
	i.Slots[4] = cre({ ItemResRef: "GOLD01", Flags: IE_INV_ITEM.MOVABLE });
	i.Slots[6] = cre({ ItemResRef: "GOLD02", Flags: IE_INV_ITEM.MOVABLE });
	assert.equal(i.findStealableItem(), 4, "odd start scans upward from slot 0");
	i.Slots[4] = null;
	assert.equal(i.findStealableItem(), 6, "upward scan reaches slot 6");
	start = 9;
	i.Slots[6] = null;
	i.Slots[0] = cre({ ItemResRef: "GOLD03", Flags: IE_INV_ITEM.MOVABLE });
	assert.equal(i.findStealableItem(), 0, "odd start wraps past the final slot");
	assert.deepEqual(rolls, [
		[1, 10, -1],
		[1, 10, -1],
		[1, 10, -1],
	]);
});

test("autoequip skips a weapon slot whose quick slot the actor disabled (Inventory.cpp:648–651)", () => {
	// only slot 3 (melee) accepts the item; the Owner's quick slot 0 is 0xffff
	const i = inv(8, { getItem: () => ({ Weight: 1 }), querySlotType: (s) => (s === 3 ? 1 : 0) });
	i.setInventoryType(ieInventoryType.CREATURE);
	i.Owner = { getQuickSlot: () => 0xffff };
	assert.equal(i.addSlotItem(cre({ ItemResRef: "SW1H01", Weight: -1 }), -1, 1), ASI.FAILED);
	assert.equal(i.Slots[3], null);
	i.Owner = { getQuickSlot: (q) => q + 3 };
	assert.equal(i.addSlotItem(cre({ ItemResRef: "SW1H01", Weight: -1 }), -1, 1), ASI.SUCCESS);
	assert.equal(i.Slots[3]?.ItemResRef, "SW1H01");
});

test("MAINHAND-1: a weapon finds the empty main hand before the off hand", () => {
	const SHIELD = 1;
	const WEAPON = 2;
	const types = { 2: SHIELD, 3: WEAPON };
	const make = () => {
		const one = inv(8, { getItem: () => ({ Weight: 1 }), querySlotType: (s) => types[s] ?? 0 });
		one.setInventoryType(ieInventoryType.CREATURE);
		return one;
	};
	const sword = () => cre({ ItemResRef: "SW1H07", Weight: -1 });
	const i = make();
	assert.equal(i.addSlotItem(sword(), -1, SHIELD | WEAPON), ASI.SUCCESS);
	assert.deepEqual([Boolean(i.Slots[3]), Boolean(i.Slots[2])], [true, false]);
	// the second one goes into the off hand
	assert.equal(i.addSlotItem(sword(), -1, SHIELD | WEAPON), ASI.SUCCESS);
	assert.ok(i.Slots[2]);
	// a shield is no weapon, and a creature may lack the weapon slot
	const shield = make();
	assert.equal(
		shield.addSlotItem(cre({ ItemResRef: "SHLD01", Weight: -1 }), -1, SHIELD),
		ASI.SUCCESS,
	);
	assert.ok(shield.Slots[2]);
	const without = make();
	without.Owner = { getQuickSlot: () => 0xffff };
	without.addSlotItem(sword(), -1, SHIELD | WEAPON);
	assert.ok(without.Slots[2]);
});

test("CountItems looks inside bags by the item TYPE's slots, not a slot index (Inventory.cpp:288–293)", () => {
	// querySlotType(itemType) read the slot table at index = item type, so a long sword (type 20)
	// counted as a bag and its "store" SW1H01.sto was requested
	const stores = [];
	const i = inv(8, {
		getItem: (ref) => ({ ItemType: ref === "BAG01" ? 36 : 20, Weight: 1 }),
		querySlotType: () => SLOT_ANY_FOR_TEST, // a backpack slot accepts bags
		checkItemType: (item, slot) => (item.ItemType === 36 ? slot : 0),
		storeCountItems: (store, ref) => (stores.push([store, ref]), store === "BAG01" ? 2 : 0),
	});
	i.Slots[4] = cre({ ItemResRef: "SW1H01", Weight: 1 });
	i.Slots[5] = cre({ ItemResRef: "BAG01", Weight: 1 });
	assert.equal(i.countItems("POTN08", false, true), 2);
	assert.deepEqual(stores, [["BAG01", "POTN08"]], "only the bag's store is opened");
});
const SLOT_ANY_FOR_TEST = 0xffffffff;

test("DestroyItem with count ~0 destroys everything (ieDword count, Inventory.cpp:484–525)", async () => {
	const { Inventory, CREItem, ieInventoryType } = await import("../src/core/Inventory.js");
	const inv = new Inventory({ displayMsg() {} });
	inv.setInventoryType(ieInventoryType.CREATURE); // a heap erases killed slots
	inv.setSlotCount(5);
	for (const [i, ref] of [
		[1, "SW1H01"],
		[2, "potn08"],
		[3, "RING01"],
	].entries())
		inv.setSlotItem(
			Object.assign(new CREItem(), { ItemResRef: ref[1], Usages: [1, 0, 0] }),
			ref[0],
		);
	assert.equal(inv.destroyItem("", 0, ~0), 3, "-1 stopped the loop after one item");
	assert.equal(inv.getSlotItem(2), null);
	inv.setSlotItem(Object.assign(new CREItem(), { ItemResRef: "POTN08", Usages: [1, 0, 0] }), 1);
	assert.equal(inv.destroyItem("potn08", 0, 0), 1, "ResRef compare ignores case");
});
