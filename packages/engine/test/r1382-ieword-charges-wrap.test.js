// r1382 — ieWord (uint16) charge/stock fields wrap mod 2^16 in C++: CREItem.Usages
// (Inventory.h:148), STOItem.PurchasedAmount (Store.h:75). ieDword stock fields
// (AmountInStock, Store.h:81) wrap mod 2^32. Sites: Interface.cpp:3247 (gold
// charge reroll), Inventory.cpp:549–550 (split), :2168–2169 (merge),
// :706–707 (buy), GUIScript.cpp:7406–7408 (sell), Store.cpp:293 (restock).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { readItem } from "../src/core/Interface.js";
import { ASI, CREItem, IE_INV_ITEM, Inventory } from "../src/core/Inventory.js";

test("r1382 gold charge reroll wraps Usages[0] mod 2^16 (Interface.cpp:3247)", () => {
	const itm = new CREItem();
	itm.ItemResRef = "GOLD";
	itm.Usages = [0xffff, 10, 0];
	const out = readItem(itm, {
		game: null,
		goldResRef: "GOLD",
		roll: () => 100, // Usages[0] += 100 -> 0x10063 -> wraps to 0x63
		useAsLibrary: false,
		resolveRandomItem: () => true,
		hasFeature: () => false,
	});
	assert.equal(out.Usages[0], 99, "0xffff + 100 wraps mod 2^16, not 65635");
	assert.equal(out.Usages[1], 0, "second gold charge consumed");
});

function arrow(usages, max = 65535) {
	const c = new CREItem();
	c.ItemResRef = "ARROW";
	c.Usages = [usages, 0, 0];
	c.MaxStackAmount = max;
	c.Weight = 1;
	c.Flags = IE_INV_ITEM.STACKED | IE_INV_ITEM.MOVABLE;
	return c;
}

test("r1382 MergeItems caps at MaxStackAmount and keeps remainder (Inventory.cpp:2152–2177)", () => {
	const inv = new Inventory({});
	const slot = arrow(60000);
	inv.Slots.push(slot);
	const incoming = arrow(10000);
	const r = inv.mergeItems(0, incoming);
	assert.equal(r, ASI.PARTIAL);
	assert.equal(slot.Usages[0], 65535);
	assert.equal(incoming.Usages[0], 4465);
});

test("r1382 MergeItems to exactly full returns SUCCESS and empties the item", () => {
	const inv = new Inventory({});
	const slot = arrow(65000);
	inv.Slots.push(slot);
	const incoming = arrow(535);
	const r = inv.mergeItems(0, incoming);
	assert.equal(r, ASI.SUCCESS);
	assert.equal(slot.Usages[0], 65535);
	assert.equal(incoming.Usages[0], 0);
});

test("r1382 addStoreItem decrements AmountInStock (ieDword) and PurchasedAmount (ieWord) (Inventory.cpp:706–707)", () => {
	Inventory.init(() => false);
	const inv = new Inventory({});
	const storeItem = {
		ItemResRef: "POTN",
		Usages: [1, 0, 0],
		Flags: 0,
		Weight: 1,
		MaxStackAmount: 0,
		InfiniteSupply: 5,
		AmountInStock: 3,
		PurchasedAmount: 1,
	};
	const ret = inv.addStoreItem(storeItem, 0);
	assert.equal(ret, ASI.SUCCESS);
	assert.equal(storeItem.PurchasedAmount, 0);
	assert.equal(storeItem.AmountInStock, 2);
	assert.equal(inv.Slots.length, 1);
});
