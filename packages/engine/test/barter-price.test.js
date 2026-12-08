// SPDX-License-Identifier: GPL-2.0-or-later
// GetRealPrice (GUISTORE.py:1747–1801)
import assert from "node:assert/strict";
import test from "node:test";
import { getRealPrice, SHOP_NOREPADJ } from "../src/core/StorePricing.js";

const base = {
	price: 100,
	maxStack: 1,
	maxCharge: 0,
	usages0: 1,
	markup: 100,
	depreciation: 0,
	storeFlags: 0,
	chrBonus: 0,
	repMod: null,
	storeCount: 0,
	jewelry: false,
};

test("store sells: markup + charisma, then reputation unless NOREPADJ", () => {
	assert.equal(getRealPrice({ ...base, mode: "sell", markup: 150, chrBonus: -10 }), 140);
	assert.equal(getRealPrice({ ...base, mode: "sell", markup: 100, repMod: 50 }), 50);
	assert.equal(
		getRealPrice({ ...base, mode: "sell", markup: 100, repMod: 50, storeFlags: SHOP_NOREPADJ }),
		100,
	);
});

test("store buys: depreciation per copy held (floor 20%), jewelry exempt, stacks and charges scale", () => {
	const buy = { ...base, mode: "buy", markup: 50, depreciation: 15 };
	assert.equal(getRealPrice({ ...buy, storeCount: 0 }), 50);
	assert.equal(getRealPrice({ ...buy, storeCount: 2 }), 20);
	assert.equal(getRealPrice({ ...buy, storeCount: 9 }), 20, "never below 20 %");
	assert.equal(getRealPrice({ ...buy, storeCount: 2, jewelry: true }), 50);
	assert.equal(getRealPrice({ ...buy, maxStack: 20, usages0: 10 }), 500);
	assert.equal(getRealPrice({ ...buy, maxCharge: 10, usages0: 5 }), 25);
	assert.equal(getRealPrice({ ...buy, price: 1, markup: 10 }), 1, "1gp items still fetch 1gp");
});
