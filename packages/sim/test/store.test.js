// Store economy — price law (GUISTORE.py GetRealPrice) + buy/sell transfers.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import {
	buyCure,
	buyDrink,
	buyFromStore,
	buyPrice,
	createSession,
	donate,
	IE_INV_ITEM_IDENTIFIED,
	identifyItem,
	makeInventory,
	makeStack,
	restAtInn,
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

test("buyDrink charges the price and returns the rumour", () => {
	const s = createSession({
		...STO,
		drinks: [{ rumour: "RUM1", nameStrRef: 9, price: 7, strength: 1 }],
	});
	const g = game(20);
	const r = buyDrink(g, s, 0);
	assert.equal(r.ok, true);
	assert.equal(r.price, 7);
	assert.equal(r.rumour, "RUM1");
	assert.equal(g.pc.inv.gold, 13);
	assert.equal(buyDrink(g, s, 5).ok, false);
	const poor = game(1);
	assert.equal(buyDrink(poor, s, 0).ok, false);
});

test("identifyItem charges idPrice and sets the identified bit once", () => {
	const s = createSession({ ...STO, idPrice: 100 });
	const g = game(300);
	g.pc.inv.items.push(makeStack({ resref: "SW1H01", count: 1, flags: 0 }));
	const r = identifyItem(g, s, 0);
	assert.equal(r.ok, true);
	assert.equal(r.price, 100);
	assert.equal(g.pc.inv.gold, 200);
	assert.ok(g.pc.inv.items[0].flags & IE_INV_ITEM_IDENTIFIED);
	// second identify refused
	assert.equal(identifyItem(g, s, 0).ok, false);
	assert.equal(g.pc.inv.gold, 200);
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

test("buyPrice scales by the reputation modifier (repmodst)", () => {
	const s = createSession(STO); // sellMarkup 165
	assert.equal(buyPrice(s, 100), 165); // repMod 100
	s.repMod = 80; // high reputation discount
	assert.equal(buyPrice(s, 100), 132); // 100*165*80/10000
	s.repMod = 150; // low reputation markup
	assert.equal(buyPrice(s, 100), 247); // 247.5 → 247
});

test("restAtInn charges the room price and heals the party", () => {
	const s = createSession({ ...STO, roomFlags: 0b0011, roomPrices: [10, 50, 0, 0] });
	const g = game(100);
	g.pc.hp = 1;
	g.party = [g.pc];
	const r = restAtInn(g, s, 1); // merchant room, 50gp
	assert.equal(r.ok, true);
	assert.equal(r.price, 50);
	assert.equal(r.tier, "merchant");
	assert.equal(g.pc.inv.gold, 50);
	assert.equal(g.pc.hp, g.pc.hpMax);
	assert.equal(restAtInn(g, s, 2).ok, false); // noble not offered
	assert.equal(restAtInn(game(1), s, 1).ok, false); // too poor
});

test("donate subtracts gold and raises reputation (DONATE flag)", () => {
	const s = createSession({ ...STO, flags: 16 });
	const g = game(500);
	g.reputation = 100;
	g.setReputation = (r) => {
		g.reputation = Math.max(0, Math.min(200, r));
	};
	const r = donate(g, s, 200);
	assert.equal(r.ok, true);
	assert.equal(g.pc.inv.gold, 300);
	assert.equal(g.reputation, 120); // +2 rep (200/100 * 10)
	assert.equal(donate(g, s, 9999).ok, false); // too poor
	assert.equal(donate(game(500), createSession(STO), 100).ok, false); // no DONATE flag
});

test("buyCure charges the price and returns the cure resref", () => {
	const s = createSession({ ...STO, cures: [{ resref: "SPIN938", price: 50 }] });
	const g = game(120);
	const r = buyCure(g, s, 0);
	assert.equal(r.ok, true);
	assert.equal(r.price, 50);
	assert.equal(r.resref, "SPIN938");
	assert.equal(g.pc.inv.gold, 70);
	assert.equal(buyCure(g, s, 3).ok, false);
	assert.equal(buyCure(game(1), s, 0).ok, false);
});
