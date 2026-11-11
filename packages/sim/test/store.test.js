// Store economy — price law (GUISTORE.py GetRealPrice) + buy/sell transfers.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import {
	buyFromStore,
	buyPrice,
	createSession,
	makeInventory,
	makeStack,
	sellPrice,
	sellToStore,
	stackCount,
} from "@grb/sim";

const STO = {
	sellMarkup: 165,
	buyMarkup: 55,
	depreciation: 10,
	saleItems: [
		{ resref: "SW1H01", stock: 2, infinite: false, charges: [0, 0, 0] },
		{ resref: "POTN08", stock: 0, infinite: true, charges: [1, 0, 0] },
	],
};

function game(gold = 1000) {
	return { pc: { inv: makeInventory({ gold }) } };
}

test("buyPrice applies the sell markup with a 1gp floor", () => {
	const s = createSession(STO);
	assert.equal(buyPrice(s, 100), 165);
	assert.equal(buyPrice(s, 0), 0);
	assert.equal(buyPrice(s, 1), 1); // floor
	// stack scaling: price * usages
	assert.equal(buyPrice(s, 10, { maxStack: 20, usages: 5 }), 82); // 10*5*1.65=82.5→82
});

test("sellPrice applies buy markup, depreciation floor 20%, no-depreciate types", () => {
	const s = createSession(STO);
	assert.equal(sellPrice(s, "SW1H01", 100), 55);
	s.soldCounts.set("SW1H01", 4); // 55 - 4*10 = 15 → floor 20
	assert.equal(sellPrice(s, "SW1H01", 100), 20);
	// rings don't depreciate
	assert.equal(sellPrice(s, "RING01", 100, { typeName: "RING" }), 55);
});

test("buyFromStore transfers gold and stock, rejects poor/out-of-stock", () => {
	const g = game(200);
	const s = createSession(STO);
	const meta = { price: 100 };
	const r = buyFromStore(g, s, 0, meta);
	assert.equal(r.ok, true);
	assert.equal(r.price, 165);
	assert.equal(g.pc.inv.gold, 35);
	assert.equal(s.sale[0].stock, 1);
	assert.equal(stackCount(g.pc.inv.items[0]), 1);
	// too poor now (35 < 165)
	assert.equal(buyFromStore(g, s, 0, meta).ok, false);
	// infinite stock always available
	const r2 = buyFromStore(g, s, 1, { price: 10 });
	assert.equal(r2.ok, true);
	assert.equal(s.sale[1].stock, 0); // infinite unchanged
});

test("sellToStore pays and records depreciation", () => {
	const g = game(0);
	g.pc.inv.items.push(makeStack({ resref: "SW1H01", count: 2 }));
	const s = createSession(STO);
	const r = sellToStore(g, s, 0, { price: 100 });
	assert.equal(r.ok, true);
	assert.equal(r.price, 110); // 55 * 2
	assert.equal(g.pc.inv.gold, 110);
	assert.equal(g.pc.inv.items.length, 0);
	assert.equal(s.soldCounts.get("SW1H01"), 2);
	// next sale depreciates: 55-2*10=35 → 35*1=35
	g.pc.inv.items.push(makeStack({ resref: "SW1H01", count: 1 }));
	const r2 = sellToStore(g, s, 0, { price: 100 });
	assert.equal(r2.price, 35);
});
