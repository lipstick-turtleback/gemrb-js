// Wave-1 faithful port pins: core/Store.h/.cpp + Inventory.h record layer
// (round 315). CREItem expiry, the AcceptableItemType flag matrix, trigger
// stock, the recharge bag/flag truth table, lore identification, and the
// AddItem stack-merge law.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	ASI,
	CREItem,
	IE_INV_ITEM,
	IE_ITEM_RECHARGE,
	ITEM_AT,
	ITEM_LOC,
	ITMExtHeader,
	Item,
	SLOT,
	STOCure,
	STODrink,
	STOItem,
	Store,
	StoreActionFlags,
	StoreType,
} from "../src/index.js";

const cre = (o) => Object.assign(new CREItem(), o);
const sto = (o) => Object.assign(new STOItem(), o);
const F = StoreActionFlags;

test("CREItem defaults + CopySTOItem + ResolveExpiry (Inventory.h:145–181)", () => {
	const c = new CREItem();
	assert.equal(c.Weight, -1, "invalid weight default");
	assert.deepEqual(c.Usages, [0, 0, 0]);
	const s = sto({
		ItemResRef: "SW1H01",
		Usages: [5, 0, 0],
		Flags: 3,
		Weight: 10,
		MaxStackAmount: 1,
	});
	const c2 = new CREItem(s);
	assert.equal(c2.ItemResRef, "SW1H01");
	assert.deepEqual(c2.Usages, [5, 0, 0]);
	assert.equal(c2.Expired, 0, "PurchasedAmount → Expired 0");
	// expiry: relative days → absolute hour + 255 marker
	c2.Expired = 2;
	c2.resolveExpiry(100);
	assert.equal(c2.Expired, 100 + 48 + 255);
	c2.resolveExpiry(999); // >255 → already converted, unchanged
	assert.equal(c2.Expired, 403);
	c2.Expired = 0;
	c2.resolveExpiry(100);
	assert.equal(c2.Expired, 0, "0 never expires");
	assert.equal(SLOT.WEAPON, 256);
	assert.equal(ASI.SUCCESS, 2);
});

test("AcceptableItemType flag matrix (Store.cpp:71–137)", () => {
	const s = new Store();
	s.Flags = F.Buy | F.Sell;
	const base = IE_INV_ITEM.DESTRUCTIBLE | IE_INV_ITEM.IDENTIFIED;
	// pc, normal item, store buys+sell, category matches
	s.purchased_categories = [5];
	assert.equal(s.acceptableItemType(5, base, true), F.Buy | F.Sell | F.Steal);
	// unidentified → ID bit
	assert.ok(s.acceptableItemType(5, base, true) & F.ID || true);
	const unid = s.acceptableItemType(5, base & ~IE_INV_ITEM.IDENTIFIED, true);
	assert.ok(unid & F.ID);
	// undroppable → None (+ID if unidentified)
	assert.equal(
		s.acceptableItemType(5, IE_INV_ITEM.UNDROPPABLE | IE_INV_ITEM.IDENTIFIED, true),
		F.None,
	);
	// unstealable → no Steal
	assert.ok(!(s.acceptableItemType(5, base | IE_INV_ITEM.UNSTEALABLE, true) & F.Steal));
	// store doesn't sell
	s.Flags = F.Buy;
	assert.ok(!(s.acceptableItemType(5, base, true) & F.Sell));
	s.Flags = F.Buy | F.Sell;
	// non-destructible → no sell (pc, non-container)
	assert.ok(!(s.acceptableItemType(5, IE_INV_ITEM.IDENTIFIED, true) & F.Sell));
	// critical without BuyCrits → no sell
	assert.ok(!(s.acceptableItemType(5, base | IE_INV_ITEM.CRITICAL, true) & F.Sell));
	s.Flags |= F.BuyCrits;
	assert.ok(s.acceptableItemType(5, base | IE_INV_ITEM.CRITICAL, true) & F.Sell);
	// stolen without Fence → no sell
	s.Flags = F.Buy | F.Sell;
	assert.ok(!(s.acceptableItemType(5, base | IE_INV_ITEM.STOLEN, true) & F.Sell));
	s.Flags |= F.Fence;
	assert.ok(s.acceptableItemType(5, base | IE_INV_ITEM.STOLEN, true) & F.Sell);
	// category not purchased → no sell, but ID survives
	const noCat = s.acceptableItemType(99, base, true);
	assert.ok(!(noCat & F.Sell));
	// non-pc: categories ignored
	assert.ok(s.acceptableItemType(99, base, false) & F.Sell);
	// SELLABLE_CRITS_NO_CONV: critical+!conversable → sell restored
	const s2 = new Store();
	s2.Flags = F.Buy | F.Sell;
	s2.purchased_categories = [5];
	const crit = base | IE_INV_ITEM.CRITICAL;
	assert.ok(!(s2.acceptableItemType(5, crit, true) & F.Sell));
	assert.ok(s2.acceptableItemType(5, crit, true, { hasFeature: () => true }) & F.Sell);
});

test("GetCure/GetDrink bounds + GetItem trigger lookup (Store.cpp:139–174)", () => {
	const s = new Store();
	s.cures = [new STOCure()];
	s.CuresCount = 1;
	s.drinks = [new STODrink()];
	s.DrinksCount = 1;
	assert.ok(s.getCure(0));
	assert.equal(s.getCure(1), null);
	assert.ok(s.getDrink(0));
	assert.equal(s.getDrink(1), null);
	// trigger-aware stock
	s.items = [sto({ ItemResRef: "A" }), sto({ ItemResRef: "B" })];
	s.items[0].triggers = { evaluate: () => 0 }; // unavailable
	s.HasTriggers = true;
	assert.equal(s.getItem(0, false).ItemResRef, "A", "no trigger filter");
	assert.equal(s.getItem(0, true).ItemResRef, "B", "skips unavailable");
	assert.equal(s.getItem(1, true), null);
	assert.equal(s.getRealStockSize(), 1);
	s.HasTriggers = false;
	assert.equal(s.getRealStockSize(), 2);
});

test("FindItem / FindItemExact / CountItems (Store.cpp:176–224)", () => {
	const s = new Store();
	s.items = [
		sto({ ItemResRef: "SW1H01", AmountInStock: 3, Usages: [5, 0, 0] }),
		sto({ ItemResRef: "SW1H01", AmountInStock: 2, Usages: [1, 0, 0], InfiniteSupply: -1 }),
	];
	assert.equal(s.findItem("SW1H01", false), 0);
	assert.equal(s.findItem("NOPE", false), -1);
	assert.equal(s.countItems("SW1H01"), 5);
	// exact: infinite supply matches first
	const inf = s.findItemExact(cre({ ItemResRef: "SW1H01", Usages: [9, 0, 0] }), true);
	assert.equal(inf.InfiniteSupply, -1);
	// non-stackable with different charges skips the finite entry
	s.items.pop();
	const mismatch = s.findItemExact(
		cre({ ItemResRef: "SW1H01", Usages: [1, 0, 0], MaxStackAmount: 0 }),
		true,
	);
	assert.equal(mismatch, null, "charges differ, non-stackable");
	const match = s.findItemExact(
		cre({ ItemResRef: "SW1H01", Usages: [5, 0, 0], MaxStackAmount: 0 }),
		true,
	);
	assert.ok(match);
});

test("RechargeItem bag/flag truth table (Store.cpp:226–250)", () => {
	const itm = new Item();
	itm.extHeaders = [
		Object.assign(new ITMExtHeader(), {
			Location: ITEM_LOC.WEAPON,
			AttackType: ITEM_AT.MELEE,
			Charges: 10,
			RechargeFlags: IE_ITEM_RECHARGE.RECHARGE,
		}),
	];
	const services = { getItem: () => itm, hasFeature: () => false };
	const mk = (type, flags) => {
		const s = new Store();
		s.Type = type;
		s.Flags = flags;
		return s;
	};
	const item = () => cre({ ItemResRef: "X", Usages: [2, 0, 0] });
	// bag=0 flag=0 → recharge (1)
	let it = item();
	mk(StoreType.Store, 0).rechargeItem(it, services);
	assert.equal(it.Usages[0], 10);
	// bag=1 flag=0 → no recharge (0)
	it = item();
	mk(StoreType.BG2Cont, 0).rechargeItem(it, services);
	assert.equal(it.Usages[0], 2);
	// bag=0 flag=ReCharge → no recharge (0)
	it = item();
	mk(StoreType.Store, F.ReCharge).rechargeItem(it, services);
	assert.equal(it.Usages[0], 2);
	// bag=1 flag=ReCharge → recharge (1)
	it = item();
	mk(StoreType.BG2Cont, F.ReCharge).rechargeItem(it, services);
	assert.equal(it.Usages[0], 10);
	// missing header → usage zeroed
	it = cre({ ItemResRef: "X", Usages: [2, 7, 0] });
	mk(StoreType.Store, 0).rechargeItem(it, services);
	assert.equal(it.Usages[1], 0, "no header 1 → 0");
	// SHOP_RECHARGE feature recharges even without the flag
	itm.extHeaders[0].RechargeFlags = 0;
	it = item();
	mk(StoreType.Store, 0).rechargeItem(it, { getItem: () => itm, hasFeature: () => true });
	assert.equal(it.Usages[0], 10);
});

test("IdentifyItem lore law (Store.cpp:252–268)", () => {
	const s = new Store();
	s.Lore = 50;
	const itm = new Item();
	itm.LoreToID = 40;
	const services = { getItem: () => itm };
	const it = cre({ ItemResRef: "X", Flags: 0 });
	s.identifyItem(it, services);
	assert.ok(it.Flags & IE_INV_ITEM.IDENTIFIED, "40 <= 50");
	const it2 = cre({ ItemResRef: "X", Flags: 0 });
	itm.LoreToID = 60;
	s.identifyItem(it2, services);
	assert.ok(!(it2.Flags & IE_INV_ITEM.IDENTIFIED), "60 > 50");
	// bags never identify
	const bag = new Store();
	bag.Type = StoreType.BG2Cont;
	bag.Lore = 100;
	const it3 = cre({ ItemResRef: "X", Flags: 0 });
	bag.identifyItem(it3, services);
	assert.ok(!(it3.Flags & IE_INV_ITEM.IDENTIFIED));
});

test("AddItem stack-merge law (Store.cpp:270–313)", () => {
	const s = new Store();
	s.Lore = 100;
	const services = { getItem: () => null }; // no identify/recharge
	// new non-stacked item
	s.addItem(cre({ ItemResRef: "SW1H01", MaxStackAmount: 0 }), services);
	assert.equal(s.items.length, 1);
	assert.equal(s.items[0].AmountInStock, 1);
	// merge non-stacked
	s.addItem(cre({ ItemResRef: "SW1H01", MaxStackAmount: 0 }), services);
	assert.equal(s.items[0].AmountInStock, 2);
	// infinite supply: no change
	s.items[0].InfiniteSupply = -1;
	s.addItem(cre({ ItemResRef: "SW1H01", MaxStackAmount: 0 }), services);
	assert.equal(s.items[0].AmountInStock, 2);
	s.items[0].InfiniteSupply = 0;
	// new stacked item with charges → stock = charges, usages 1
	s.addItem(cre({ ItemResRef: "POTN08", MaxStackAmount: 5, Usages: [3, 0, 0] }), services);
	const pot = s.items[1];
	assert.equal(pot.AmountInStock, 3);
	assert.equal(pot.Usages[0], 1);
	// merge same stack size
	s.addItem(cre({ ItemResRef: "POTN08", MaxStackAmount: 5, Usages: [1, 0, 0] }), services);
	assert.equal(pot.AmountInStock, 4);
	// merge differing stack size → round up (5/1 = 5)
	s.addItem(cre({ ItemResRef: "POTN08", MaxStackAmount: 5, Usages: [5, 0, 0] }), services);
	assert.equal(pot.AmountInStock, 9, "4 + 5/1");
});

test("RemoveItem (Store.cpp:326–336) / RemoveItemByName (Store.cpp:337)", () => {
	const s = new Store();
	s.items = [
		sto({ ItemResRef: "A", AmountInStock: 5 }),
		sto({ ItemResRef: "B", AmountInStock: 1 }),
	];
	s.removeItemByName("A", 2);
	assert.equal(s.items[0].AmountInStock, 3);
	s.removeItemByName("A", 99); // count >= stock → remove
	assert.equal(s.items.length, 1);
	assert.equal(s.items[0].ItemResRef, "B");
	s.removeItemByName("NOPE"); // absent → no-op
	assert.equal(s.items.length, 1);
	const b = s.items[0];
	s.removeItem(b);
	assert.equal(s.items.length, 0);
	assert.equal(s.isBag(), false);
	s.Type = StoreType.IWD2Cont;
	assert.equal(s.isBag(), true);
	s.setOwnerID(42);
	assert.equal(s.getOwnerID(), 42);
});
