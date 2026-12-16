// r2139 — TRADE-STORES-6: BuySum/SellSum's per-row law, as one function with its own pin.
//
// Oracle: GUISTORE.py:1210–1234. With an inventory window open both sums are **row
// counters** ("Price = 1", :1216–1219 and :1223–1226); otherwise
//   left  (sell): `Price = GetRealPrice(pc, "sell", Item, Slot) * Slot['Purchased']`,
//                 floored to `Slot['Purchased']` when the price is <= 0 (:1220–1222);
//   right (buy) : `Price = GetRealPrice(pc, "buy", Item, Slot)`, and **only there**
//                 `if Bag: Price *= Slot['Purchased']` (:1226–1227), where `Bag` is
//                 `GemRB.GetStore (STORE_BAG)` — the *righthand* store (:441), not the
//                 current one — followed by `if Flags & SHOP_ID: Price = 1` (:1232–1234).
// The port keyed that multiplier on the current store being a container until r2107
// (STORE17-F5), which paid one unit for a multi-unit sale into an open bag; the law had
// no pin of its own (the ledger row TRADE-STORES-6 stayed open). It is now
// `storeRowSubtotal` in GUIScripts/GUISTORE.js, and the window's `subtotal` closure only
// feeds it.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { storeRowSubtotal } from "../src/GUIScripts/GUISTORE.js";

test("r2139 an inventory window makes both sums row counters (GUISTORE.py:1216–1226)", () => {
	for (const side of [0, 1]) {
		assert.equal(
			storeRowSubtotal({ side, qty: 3, inventory: true, purchasePrice: 40, salePrice: 25 }),
			1,
			`side ${side}: one per selected row, whatever the price`,
		);
	}
});

test("r2139 the buy side is price x qty, floored to qty (GUISTORE.py:1220–1222)", () => {
	assert.equal(storeRowSubtotal({ side: 0, qty: 3, purchasePrice: 10 }), 30);
	assert.equal(storeRowSubtotal({ side: 0, qty: 4, purchasePrice: 1 }), 4);
	// a zero or negative quote is not free: it costs the count
	assert.equal(storeRowSubtotal({ side: 0, qty: 4, purchasePrice: 0 }), 4);
	assert.equal(storeRowSubtotal({ side: 0, qty: 4, purchasePrice: -7 }), 4);
});

test("r2139 the sell side pays qty only while a bag is open (GUISTORE.py:1226–1227)", () => {
	// the TRADE-STORES-6 case: three units into an open bag at 5 gp each is 15, not 5
	assert.equal(storeRowSubtotal({ side: 1, qty: 3, salePrice: 5, bagOpen: true }), 15);
	// without a bag the multiplier never applies (upstream's `if Bag` is inside the branch)
	assert.equal(storeRowSubtotal({ side: 1, qty: 3, salePrice: 5, bagOpen: false }), 5);
	// …and the buy side never takes it either
	assert.equal(
		storeRowSubtotal({ side: 0, qty: 3, purchasePrice: 5, bagOpen: true }),
		15,
		"the buy price is already per unit x qty",
	);
});

test("r2139 an unidentified row is worth exactly 1 (GUISTORE.py:1232–1234)", () => {
	assert.equal(
		storeRowSubtotal({ side: 1, qty: 9, salePrice: 40, bagOpen: true, needsIdentification: true }),
		1,
	);
	// …and only there: upstream's `if Flags & SHOP_ID` sits in the *sell* loop, so the
	// BuySum side prices an unidentified row like any other (GUISTORE.py:1220–1222).
	assert.equal(
		storeRowSubtotal({ side: 0, qty: 9, purchasePrice: 40, needsIdentification: true }),
		360,
	);
});
