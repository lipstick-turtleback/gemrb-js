// SPDX-License-Identifier: GPL-2.0-or-later
// r2097 pins: the store money law (TRADE-STORES-5, TRADE-STORES-7).
//
// GUISTORE never adjusts gold with AddGold: every transaction writes the absolute total through
// `GemRB.GameSetPartyGold` — the purchase at GUISTORE.py:1084, the sale sum at :1131, the
// identify charge at :1483, the donation at :1822, the healing price at :1883, the drink at
// :1925, the cure at :1939 — and that function's default arm is a bare assignment to `ieDword
// PartyGold` (GUIScript.cpp:4900–4913, Game.h:257). Only its optional `flag` arm calls
// `Game::AddGold`, the function that clamps at zero and floats GotGold/LostGold
// (Game.cpp:1414–1426), which is why a shop transaction is silent in the message window.
//
// The container arm of the inventory removal shares the shop arm's vanish rule
// (GUIScript.cpp:7588–7593): an Expired or non-RESELLABLE item leaves the inventory without
// landing in the store.
import assert from "node:assert/strict";
import test from "node:test";
import { ASI, IE_INV_ITEM, Inventory } from "../src/core/Inventory.js";
import { StoreActionFlags, StoreType } from "../src/core/Store.js";
import { StoreSession, storeFromRecord } from "../src/core/StoreSession.js";

const ITEMS = {
	SW1H01: {
		Price: 100,
		ItemType: 5,
		MaxStackAmount: 0,
		extHeaders: [],
		LoreToID: 0,
		getExtHeader: () => null,
	},
};

/** A store record: `over` tweaks the type/flags for the inn, tavern and temple arms. */
const rec = (over = {}) => ({
	type: 0,
	nameStrRef: 1,
	flags: 0x7, // buy | sell | id
	sellMarkup: 100,
	buyMarkup: 50,
	depreciation: 10,
	stealFail: 0,
	capacity: 0,
	lore: 0,
	idPrice: 30,
	roomFlags: 0xf,
	roomPrices: [5, 10, 20, 40],
	saleItems: [
		{ resref: "SW1H01", expiration: 0, charges: [0, 0, 0], flags: 1, stock: 2, infiniteSupply: 0 },
	],
	drinks: [{ rumour: "R", nameStrRef: 2, price: 7, strength: 1 }],
	cures: [{ resref: "SPPR504", price: 50 }],
	purchasedCategories: [5],
	...over,
});

/**
 * A session over a fake party: `messages` records every displaymsg call, so a gold float left
 * over from the old `addGold` seam shows up as a got/lost string.
 */
function make({ over = {}, gold = 1000, slots = [] } = {}) {
	const messages = [];
	const applied = [];
	// The same synthetic inventory the store-session pins use: removal splices, and the real
	// `Inventory.addStoreItem` owns the remainder bookkeeping a purchase depends on.
	const pc = {
		inventory: {
			Slots: slots,
			storeCalls: [],
			pstState: false,
			getSlotItem: (i) => slots[i] ?? null,
			removeItem: (i) => slots.splice(i, 1)[0] ?? null,
			addSlotItem(item) {
				slots.push(item);
				return ASI.SUCCESS;
			},
			addStoreItem(item, action) {
				this.storeCalls.push([item, action]);
				return Inventory.prototype.addStoreItem.call(this, item, action);
			},
			svc: () => ({ hasFeature: () => false }),
		},
	};
	const game = {
		partyGold: gold,
		// Game::AddGold's arm (Game.cpp:1414–1426), recorded — a store path must never reach it.
		addGold(n) {
			messages.push(["addGold", n]);
			this.partyGold += n;
		},
	};
	const store = storeFromRecord(rec(over), "T");
	const session = new StoreSession(store, {
		game,
		services: {
			displaymsg: {
				displayConstantStringValue: (...args) => messages.push(["display", ...args]),
			},
			getItem: (ref) => ITEMS[String(ref).toUpperCase()] ?? null,
			makeItem: (si) => ({ ItemResRef: si.ItemResRef, Usages: [...si.Usages], Flags: si.Flags }),
			chrBonus: () => 0,
			repMod: () => null,
			isJewelry: () => false,
			applySpell: (...a) => applied.push(a),
		},
	});
	return { session, pc, game, messages, applied, slots };
}

test("TRADE-STORES-5: a purchase writes the absolute total and floats no gold message", () => {
	const { session, pc, game, messages } = make();
	const before = game.partyGold;
	session.store.items[0].Flags |= IE_INV_ITEM.SELECTED;
	const result = session.buy(pc, 0, 1);
	assert.equal(result.ok, true, "the purchase went through");
	assert.equal(game.partyGold, before - result.cost, "gold is the arithmetic total");
	assert.deepEqual(messages, [], "and no GotGold/LostGold float is printed (Game.cpp:1414–1426)");
});

test("TRADE-STORES-5: a refused purchase moves no gold and prints nothing", () => {
	const { session, pc, game, messages } = make({ gold: 1 });
	session.store.items[0].Flags |= IE_INV_ITEM.SELECTED;
	const result = session.buy(pc, 0, 1);
	assert.equal(result.ok, false);
	assert.equal(result.reason, "gold");
	assert.equal(game.partyGold, 1, "the party keeps its last coin");
	assert.deepEqual(messages, [], "GUISTORE's own ErrorWindow is the GUI's, not a gold float");
});

test("TRADE-STORES-7: a container deposit drops an expired or non-resellable item (GUIScript.cpp:7588–7593)", () => {
	const expired = {
		ItemResRef: "SW1H01",
		Usages: [1, 0, 0],
		Flags: IE_INV_ITEM.RESELLABLE,
		Expired: 1,
	};
	const bag = make({
		over: {
			type: StoreType.BG2Cont,
			flags: StoreActionFlags.Buy | StoreActionFlags.Sell,
			purchasedCategories: [5],
		},
		slots: [expired],
	});
	const added = [];
	bag.session.store.addItem = (si) => {
		added.push(si);
		return 0;
	};
	const dropped = bag.session.sell(bag.pc, 0);
	assert.equal(dropped.ok, true, "the transfer itself succeeds");
	assert.deepEqual(added, [], "but an expired item vanishes instead of entering the container");
	assert.equal(bag.slots.length, 0, "and it is gone from the inventory");

	const plain = { ItemResRef: "SW1H01", Usages: [1, 0, 0], Flags: 0 };
	const bag2 = make({
		over: {
			type: StoreType.BG2Cont,
			flags: StoreActionFlags.Buy | StoreActionFlags.Sell,
			purchasedCategories: [5],
		},
		slots: [plain],
	});
	const added2 = [];
	bag2.session.store.addItem = (si) => {
		added2.push(si);
		return 0;
	};
	assert.equal(bag2.session.sell(bag2.pc, 0).ok, true);
	assert.equal(added2.length, 0, "a non-resellable item vanishes as well");

	const fine = { ItemResRef: "SW1H01", Usages: [1, 0, 0], Flags: IE_INV_ITEM.RESELLABLE };
	const bag3 = make({
		over: {
			type: StoreType.BG2Cont,
			flags: StoreActionFlags.Buy | StoreActionFlags.Sell,
			purchasedCategories: [5],
		},
		slots: [fine],
	});
	const added3 = [];
	bag3.session.store.addItem = (si) => {
		added3.push(si);
		return 0;
	};
	assert.equal(bag3.session.sell(bag3.pc, 0).ok, true);
	assert.equal(added3.length, 1, "a resellable item is stored");
	assert.equal(added3[0].Flags & IE_INV_ITEM.SELECTED, 0, "and its selected bit is cleared");
});
