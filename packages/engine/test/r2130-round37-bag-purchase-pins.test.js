// SPDX-License-Identifier: GPL-2.0-or-later
// Round 37 pins — the container-store (bag) take goes through the one ChangeStoreItem home.
//
// Audit: docs/engine/archive/audits/audit-round37-container-store-purchase-2026-12-16.md
//
// Oracle:
//   GUISTORE.py:174            a bag is opened with the inventory window up, so `Inventory` is true
//   GUISTORE.py:373–383        the left button is then ToBackpackPressed, never the priced BuyPressed
//   GUISTORE.py:1054–1064      ToBackpackPressed → ChangeStoreItem(pc, i, SHOP_BUY), free, result dropped
//   GUIScript.cpp:7493–7533    ChangeStoreItem has no container arm; AddStoreItem is the transfer
//   GUIScript.cpp:7506–7512    a leftover PurchasedAmount is the refusal signal
//   Inventory.cpp:685–708      AddStoreItem breaks on any non-success and decrements only after one
//
// The port used to take a bag's row with its own `addSlotItem` call, decrementing the stock even
// when the add failed and inventing a one-unit remainder after ASI_PARTIAL.
import assert from "node:assert/strict";
import test from "node:test";
import { ASI, CREItem, IE_INV_ITEM, Inventory } from "../src/core/Inventory.js";
import { StoreActionFlags } from "../src/core/Store.js";
import { StoreSession, storeFromRecord } from "../src/core/StoreSession.js";

const ITEM = {
	Price: 3,
	ItemType: 5,
	MaxStackAmount: 0, // GetRealPrice multiplies by Usages0 only for a stackable (:1751–1752)
	extHeaders: [],
	LoreToID: 0,
	getExtHeader: () => null,
};

const rec = (over = {}) => ({
	type: 5, // StoreType.IWD2Cont — the type every one of BG2:EE's 47 bag stores carries
	nameStrRef: 1,
	flags: 0,
	sellMarkup: 0,
	buyMarkup: 0,
	depreciation: 0,
	stealFail: 0,
	capacity: 100,
	lore: 0,
	idPrice: 0,
	roomFlags: 0,
	roomPrices: [0, 0, 0, 0],
	saleItems: [{ resref: "AROW01", expiration: 0, charges: [0, 0, 0], flags: 0, stock: 2 }],
	drinks: [],
	cures: [],
	purchasedCategories: [],
	...over,
});

/**
 * @param {object} [over] store-record overrides
 * @param {object} [opts] `{ addResult, mergeTakes, gold }`
 */
function make(over = {}, opts = {}) {
	const { addResult = ASI.SUCCESS, mergeTakes = 0, gold = 500 } = opts;
	const slots = [];
	const pc = {
		getBase: () => 10,
		inventory: {
			Slots: slots,
			getSlotItem: (i) => slots[i] ?? null,
			removeItem: (i) => slots.splice(i, 1)[0] ?? null,
			addSlotItem: (item) => {
				// a stack merge that moves `mergeTakes` units into an already-partial stack
				if (mergeTakes && item?.Usages) item.Usages[0] = Math.max(0, item.Usages[0] - mergeTakes);
				if (addResult === ASI.SUCCESS) slots.push(item);
				return addResult;
			},
			addStoreItem(item, action) {
				return Inventory.prototype.addStoreItem.call(this, item, action);
			},
			svc: () => ({ hasFeature: () => false }),
		},
	};
	const game = { partyGold: gold };
	const session = new StoreSession(storeFromRecord(rec(over), "BAG06"), {
		game,
		services: {
			getItem: () => ITEM,
			pickpocket: () => 100,
			roll: () => 1,
			chrBonus: () => 0,
			repMod: () => null,
			isJewelry: () => false,
		},
	});
	return { session, pc, game, slots };
}

test("R37-1 a container store's take is free and spends no gold (GUISTORE.py:1054–1064)", () => {
	const { session, pc, game } = make();
	const taken = session.buy(pc, 0);
	assert.deepEqual(taken, { ok: true, cost: 0 });
	assert.equal(game.partyGold, 500, "ToBackpackPressed never writes party gold");
	assert.equal(session.store.items[0].AmountInStock, 1, "AddStoreItem decremented the stock");
});

test("R37-1 the last unit removes the row (GUIScript.cpp:7523–7525)", () => {
	const { session, pc } = make({}, {});
	session.store.items[0].AmountInStock = 1;
	assert.deepEqual(session.buy(pc, 0), { ok: true, cost: 0 });
	assert.equal(session.store.items.length, 0);
});

test("R37-1 qty n moves n units through the one AddStoreItem loop (Inventory.cpp:685–708)", () => {
	const { session, pc, slots } = make();
	assert.deepEqual(session.buy(pc, 0, 2), { ok: true, cost: 0 });
	assert.equal(session.store.items.length, 0, "both units left the bag");
	assert.equal(slots.length, 2, "AddStoreItem's loop asked the pack once per unit");
});

test("R37-1 a partially merged stack reports failure and leaves the row untouched", () => {
	const { session, pc } = make({}, { addResult: ASI.PARTIAL, mergeTakes: 25 });
	const row = session.store.items[0];
	row.AmountInStock = 1;
	row.Usages[0] = 40;
	assert.deepEqual(session.buy(pc, 0), { ok: false, reason: "space" });
	assert.equal(session.store.items.length, 1, "no invented remainder row");
	assert.equal(session.store.items[0], row, "the row is the same entry");
	assert.equal(session.store.items[0].AmountInStock, 1, "AddStoreItem broke before decrementing");
	assert.equal(session.store.items[0].Usages[0], 40, "the bag still holds all 40 arrows");
	assert.equal(session.store.items[0].PurchasedAmount, 1, "the refusal is the leftover count");
});

test("R37-1 a shop purchase is still priced (BuyPressed, GUISTORE.py:1066–1087)", () => {
	const { session, pc, game } = make({
		type: 0,
		flags: StoreActionFlags.Buy,
		sellMarkup: 100,
		saleItems: [{ resref: "SW1H01", expiration: 0, charges: [0, 0, 0], flags: 0, stock: 2 }],
	});
	assert.deepEqual(session.buy(pc, 0), { ok: true, cost: 3 });
	assert.equal(game.partyGold, 497, "the row's sell markup (100 %) of a 3 gp item");
});

test("R37-1 steal uses the same ChangeStoreItem home and marks the copy STOLEN", () => {
	const { session, pc, slots } = make({
		type: 0,
		flags: StoreActionFlags.Buy | StoreActionFlags.Sell | StoreActionFlags.Steal,
		saleItems: [{ resref: "SW1H01", expiration: 0, charges: [0, 0, 0], flags: 0, stock: 2 }],
	});
	assert.deepEqual(session.steal(pc, 0), { ok: true });
	assert.equal(slots.length, 1, "one copy in the pack");
	assert.ok(
		slots[0].Flags & IE_INV_ITEM.STOLEN,
		"ShopSteal marks it stolen (Inventory.cpp:691–693)",
	);
	assert.equal(session.store.items[0].AmountInStock, 1);
	assert.equal(session.store.items[0].PurchasedAmount, 0);
});

test("R37-1 a refused shop purchase keeps the row and charges nothing", () => {
	const { session, pc, game } = make(
		{
			type: 0,
			flags: StoreActionFlags.Buy,
			saleItems: [{ resref: "SW1H01", expiration: 0, charges: [0, 0, 0], flags: 0, stock: 2 }],
		},
		{ addResult: ASI.FAILED },
	);
	assert.deepEqual(session.buy(pc, 0), { ok: false, reason: "space" });
	assert.equal(game.partyGold, 500);
	assert.equal(session.store.items.length, 1);
});

test("R37-1 the container arm skips the shop's Buy flag, as ToBackpackPressed does", () => {
	const { session, pc } = make({ flags: 0 }); // a bag with no buy/sell flags at all
	assert.deepEqual(session.buy(pc, 0), { ok: true, cost: 0 });
});

test("R37-1 an out-of-range index and a bad amount are still refused", () => {
	const { session, pc } = make();
	assert.deepEqual(session.buy(pc, 99), { ok: false, reason: "missing" });
	assert.deepEqual(session.buy(pc, 0, 0), { ok: false, reason: "stock" });
});

test("R37-1 take-back via CREItem keeps the row's own charges on the copy", () => {
	const { session, pc, slots } = make();
	session.store.items[0].Usages[0] = 7;
	session.buy(pc, 0);
	assert.equal(slots[0].Usages[0], 7, "the CREItem copy carries the row's stack");
	assert.equal(slots[0].ItemResRef.toUpperCase(), "AROW01");
	assert.ok(!(slots[0].Flags & IE_INV_ITEM.SELECTED), "AddStoreItem clears SELECTED");
});
