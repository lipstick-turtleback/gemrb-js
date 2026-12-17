// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/items/commerce.md — the merchant laws the prose states:
// stock, depreciation and the jewelry exemption, the mercantile shift, the
// identification gate, and the item/store flag gates in front of a sale
// (`GUIScripts/GUISTORE.py:1747–1800` GetRealPrice, `core/Store.cpp:84–142`
// AcceptableItemType, `GUISTORE.py:1455–1486` IdentifyPressed).
//
// The worked examples on the page (100 gp, 150 % SellMarkup, 90 % reputation →
// 135 gp; 60 % BuyMarkup, 10 points of depreciation, two counted items in stock →
// 40 gp) are pinned as literal vectors, and the numbers below are computed from
// the oracle's expression by hand, not replayed from the port's formula.
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "../../../packages/engine/src/core/globals.js";
import { IE_INV_ITEM } from "../../../packages/engine/src/core/Inventory.js";
import { StoreActionFlags } from "../../../packages/engine/src/core/Store.js";
import { StoreSession, storeFromRecord } from "../../../packages/engine/src/core/StoreSession.js";

const SWORD = {
	ItemResRef: "SW1H01",
	Price: 100,
	ItemType: 5,
	MaxStackAmount: 0,
	extHeaders: [],
	LoreToID: 0,
};
const GEM = {
	ItemResRef: "GEM001",
	Price: 100,
	ItemType: 10,
	MaxStackAmount: 0,
	extHeaders: [],
	LoreToID: 0,
};

/** A sword shop: SellMarkup 150, BuyMarkup 60, Depreciation 10, two swords in stock. */
function rec(over = {}) {
	return {
		type: 0,
		nameStrRef: 1,
		flags: StoreActionFlags.Buy | StoreActionFlags.Sell | StoreActionFlags.ID,
		sellMarkup: 150,
		buyMarkup: 60,
		depreciation: 10,
		stealFail: 0,
		capacity: 0,
		lore: 0,
		idPrice: 40,
		roomFlags: 0,
		roomPrices: [0, 0, 0, 0],
		saleItems: [
			{ resref: "SW1H01", charges: [0, 0, 0], flags: 0, stock: 2, infiniteSupply: 0 },
			{ resref: "GEM001", charges: [0, 0, 0], flags: 0, stock: 2, infiniteSupply: 0 },
		],
		drinks: [],
		cures: [],
		purchasedCategories: [5],
		...over,
	};
}

function session({ rec: over = {}, gold = 500, mercantile = false } = {}) {
	const items = { SW1H01: { ...SWORD }, GEM001: { ...GEM } };
	const game = {
		partyGold: gold,
		addGold(n) {
			this.partyGold += n;
		},
	};
	const sess = new StoreSession(storeFromRecord(rec(over), "SHOP"), {
		game,
		services: {
			getItem: (r) => items[r] ?? null,
			chrBonus: () => 0,
			repMod: () => null,
			mercantile: () => mercantile,
			isJewelry: (it) => it.ItemResRef === "GEM001",
			hasFeature: () => false,
		},
	});
	return { sess, game, items };
}

test("stock: the first matching entry's count, and infinite supply counts as zero", () => {
	const { sess } = session();
	assert.equal(sess.stock("SW1H01"), 2);
	assert.equal(sess.stock("MISSING"), 0, "no entry is zero stock, not an error");
	const inf = session({
		rec: {
			saleItems: [{ resref: "SW1H01", charges: [0, 0, 0], flags: 0, stock: 9, infiniteSupply: -1 }],
		},
	});
	assert.equal(inf.sess.stock("SW1H01"), 0, "infinite supply is depreciation-free");
});

test("page example: 60 % BuyMarkup, 10 points of depreciation, two in stock → 40 gp", () => {
	const { sess, game } = session();
	// 60 - 2*10 = 40 %, 100 gp * 40 // 100 = 40 gp
	assert.equal(sess.price("buy", "SW1H01"), 40);
	assert.equal(game.partyGold, 500, "a quote never moves gold");
	assert.equal(sess.stock("SW1H01"), 2, "and never changes stock");
});

test("jewelry is exempt from the depreciation count, the 20 % floor is not", () => {
	const { sess } = session();
	// gems count as stock 0, so the modifier stays at BuyMarkup 60
	assert.equal(sess.price("buy", "GEM001"), 60);
	const deep = session({ rec: { buyMarkup: 200, depreciation: 100 } });
	// count 2 * 100 would be below zero: the floor is 20 %, not 0 %
	assert.equal(deep.sess.price("buy", "SW1H01"), 20);
});

test("mercantile background: +5 when the party sells, -5 when it buys", () => {
	const plain = session();
	const merc = session({ mercantile: true });
	// 60 % - 2*10 % = 40 % plain; the +5 lands before depreciation: 65 - 20 = 45 %
	assert.equal(plain.sess.price("buy", "SW1H01"), 40);
	assert.equal(merc.sess.price("buy", "SW1H01"), 45);
	// SellMarkup 150 % plain; 150 - 5 = 145 % with nothing else applied
	assert.equal(plain.sess.price("sell", "SW1H01"), 150);
	assert.equal(merc.sess.price("sell", "SW1H01"), 145);
});

test("page example: 150 % SellMarkup and 90 % reputation → 135 gp", () => {
	const { game } = session();
	const items = { SW1H01: { ...SWORD } };
	const sess = new StoreSession(storeFromRecord(rec({ sellMarkup: 150 }), "SHOP"), {
		game,
		services: {
			getItem: (r) => items[r] ?? null,
			chrBonus: () => 0,
			repMod: () => 90,
			isJewelry: () => false,
			hasFeature: () => false,
		},
	});
	// 150 * 90 // 100 = 135 %; 100 gp * 135 // 100 = 135 gp
	assert.equal(sess.price("sell", "SW1H01"), 135);
});

test("item and store flags gate sale, theft and transfer; ID survives a refused sale", () => {
	const { sess } = session();
	const F = StoreActionFlags;
	const D = IE_INV_ITEM.DESTRUCTIBLE; // a destructible, nothing-else item
	const st = sess.store;

	// an undroppable item cannot be bought, sold or stolen — but it can still be IDed
	assert.equal(
		st.acceptableItemType(5, IE_INV_ITEM.UNDROPPABLE, true) & (F.Buy | F.Sell | F.Steal),
		0,
	);
	assert.equal(
		st.acceptableItemType(5, IE_INV_ITEM.UNDROPPABLE | IE_INV_ITEM.IDENTIFIED, true),
		F.None,
	);
	assert.equal(st.acceptableItemType(5, D | IE_INV_ITEM.UNSTEALABLE, true) & F.Steal, 0);
	assert.equal(st.acceptableItemType(5, D | IE_INV_ITEM.STOLEN, true) & F.Sell, 0);
	assert.equal(st.acceptableItemType(5, D | IE_INV_ITEM.CRITICAL, true) & F.Sell, 0);
	assert.equal(
		st.acceptableItemType(5, D | IE_INV_ITEM.CRITICAL, true, {
			hasFeature: (f) => f === GFFlags.SELLABLE_CRITS_NO_CONV,
		}) & F.Sell,
		F.Sell,
		"a game with SELLABLE_CRITS_NO_CONV sells critical items again",
	);
	assert.equal(
		st.acceptableItemType(5, D, true) & F.Sell,
		F.Sell,
		"a purchased category is bought",
	);
	// category 9 is not among the purchased categories: no sale, still identifiable
	assert.equal(st.acceptableItemType(9, D, true) & F.Sell, 0);
	assert.equal(st.acceptableItemType(9, D, true) & F.ID, F.ID);
	// an identified item needs no identification
	assert.equal(st.acceptableItemType(5, D | IE_INV_ITEM.IDENTIFIED, true) & F.ID, 0);
});

test("a quote is not a transfer: an unbought category still prices at 40 gp", () => {
	const { sess, game } = session({ rec: { purchasedCategories: [] } });
	const item = { ItemResRef: "SW1H01", Usages: [0, 0, 0], Flags: IE_INV_ITEM.DESTRUCTIBLE };
	const pc = { inventory: { getSlotItem: () => item, removeItem: () => null } };
	assert.equal(sess.price("buy", "SW1H01"), 40, "the pane can still quote it");
	assert.equal(
		sess.isValidStoreItem(pc, item) & StoreActionFlags.Sell,
		0,
		"but the sale is refused",
	);
	assert.equal(game.partyGold, 500);
});

test("identify: the flag is set, nothing is refused, no gold moves in the session", () => {
	const { sess, game } = session();
	const item = { ItemResRef: "SW1H01", Usages: [0, 0, 0], Flags: 0 };
	const pc = { inventory: { getSlotItem: () => item } };

	assert.deepEqual(sess.identify(pc, 0), { ok: true });
	assert.equal(item.Flags & IE_INV_ITEM.IDENTIFIED, IE_INV_ITEM.IDENTIFIED);
	// GUISTORE.py:1471,1481 debits IDPrice * len(toID) one layer up, in the GUI script
	assert.equal(game.partyGold, 500, "IdentifyItem itself never charges");
	// ChangeStoreItem(..., ID) answers ASI_SUCCESS with a bare bit-set: no already-identified
	// test and no store-flag test (GUIScript.cpp:7541–7552; STORE17-F4, r2107). The ID flag
	// only enables the footer button (:7098–7099).
	assert.deepEqual(sess.identify(pc, 0), { ok: true });

	const noId = session({ rec: { flags: StoreActionFlags.Buy | StoreActionFlags.Sell } });
	const fresh = { ItemResRef: "SW1H01", Usages: [0, 0, 0], Flags: 0 };
	assert.deepEqual(noId.sess.identify({ inventory: { getSlotItem: () => fresh } }, 0), {
		ok: true,
	});
	assert.equal(fresh.Flags & IE_INV_ITEM.IDENTIFIED, IE_INV_ITEM.IDENTIFIED);
});
