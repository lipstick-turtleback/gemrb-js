// r1378 — CREItem.Weight and Inventory.Weight are SIGNED int (Inventory.h:156,
// :194 "LEAVE IT SIGNED"), while Item.Weight is ieDword (Item.h:195). So
// CopySTOItem narrows ieDword→int (| 0) and CalculateWeight's
// `Weight += slot->Weight * count` (Inventory.cpp:164) wraps as signed int32.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { CREItem, IE_INV_ITEM, Inventory } from "../src/core/Inventory.js";

test("r1378 CopySTOItem narrows ieDword item weight to signed int (Inventory.h:171)", () => {
	const sto = {
		ItemResRef: "BULLET",
		Usages: [1, 0, 0],
		Flags: 0,
		Weight: 0x80000000,
		MaxStackAmount: 1,
	};
	const cre = new CREItem(sto);
	assert.equal(cre.Weight, -2147483648, "0x80000000 as int is INT_MIN, not 2147483648");
});

test("r1378 CalculateWeight wraps the weight sum as signed int32 (Inventory.cpp:164)", () => {
	const inv = new Inventory({ getItem: () => null, freeItem: () => {} });
	const slot = new CREItem();
	slot.Weight = 0x40000000; // positive int
	slot.Usages = [3, 0, 0];
	slot.MaxStackAmount = 10; // stacked -> count = Usages[0] = 3
	slot.Flags = IE_INV_ITEM.MOVABLE;
	inv.Slots.push(slot);
	inv.calculateWeight();
	// C++: 0x40000000 * 3 = 0xC0000000 -> as int = -1073741824 (signed wrap)
	assert.equal(inv.Weight, -1073741824, "wraps as signed int32, not 3221225472");
});

test("r1378 CalculateWeight skips non-positive weights (Inventory.cpp:163 guard)", () => {
	const inv = new Inventory({ getItem: () => null, freeItem: () => {} });
	const zero = new CREItem();
	zero.Weight = 0;
	zero.Flags = IE_INV_ITEM.MOVABLE;
	inv.Slots.push(zero);
	inv.calculateWeight();
	assert.equal(inv.Weight, 0, "Weight > 0 guard: zero-weight slots are not added");
});

test("r1378 CalculateWeight normal range unchanged", () => {
	const inv = new Inventory({ getItem: () => null, freeItem: () => {} });
	const slot = new CREItem();
	slot.Weight = 100;
	slot.Usages = [5, 0, 0];
	slot.MaxStackAmount = 20;
	slot.Flags = IE_INV_ITEM.MOVABLE;
	inv.Slots.push(slot);
	inv.calculateWeight();
	assert.equal(inv.Weight, 500);
	// unstacked: count 1
	const inv2 = new Inventory({ getItem: () => null, freeItem: () => {} });
	const s2 = new CREItem();
	s2.Weight = 7;
	s2.Usages = [0, 0, 0];
	s2.Flags = IE_INV_ITEM.MOVABLE;
	inv2.Slots.push(s2);
	inv2.calculateWeight();
	assert.equal(inv2.Weight, 7);
});
