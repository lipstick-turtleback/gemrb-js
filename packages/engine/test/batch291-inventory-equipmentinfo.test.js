// Round 668 (Batch 291): Inventory GetEquipmentInfo.
// Faithful pin for GetEquipmentInfo (Inventory.cpp:1828–1892): equipment-header
// collection with ID-requirement gating, startindex/count pagination and the
// per-header charges rule.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { CREItem, IE_INV_ITEM, Inventory, ITEM_LOC, ITMExtHeader, Item } from "../src/index.js";

const cre = (o) => Object.assign(new CREItem(), o);
const eq = (o) => Object.assign(new ITMExtHeader(), { Location: ITEM_LOC.EQUIPMENT, ...o });
function mkItem(...headers) {
	const it = new Item();
	it.extHeaders = headers;
	return it;
}

// Slots 0-2 bear effects; getItem resolves by resref.
function eqInv() {
	Inventory.init();
	const items = {
		ITEM1: mkItem(eq({ IDReq: 0, Charges: 0 })), // No id requirement, no charges
		ITEM2: mkItem(eq({ IDReq: 1, Charges: 5 })), // must be identified, charged
		ITEM3: mkItem(eq({ IDReq: 2, Charges: 0 })), // must NOT be identified
	};
	const i = new Inventory({
		getItem: (ref) => items[ref] ?? null,
		querySlotEffects: (slot) => (slot < 3 ? 1 : 0),
	});
	i.setSlotCount(5);
	i.Slots[0] = cre({ ItemResRef: "ITEM1", Flags: IE_INV_ITEM.IDENTIFIED, Usages: [0, 0, 0] });
	i.Slots[1] = cre({ ItemResRef: "ITEM2", Flags: IE_INV_ITEM.IDENTIFIED, Usages: [7, 0, 0] });
	i.Slots[2] = cre({ ItemResRef: "ITEM3", Flags: 0, Usages: [0, 0, 0] });
	return i;
}

test("GetEquipmentInfo: collects equipment headers with resref/slot/index (Inventory.cpp:1828–1892)", () => {
	const i = eqInv();
	const list = [];
	assert.equal(i.getEquipmentInfo(list, 0, 10), false, "all fit → no more");
	assert.equal(list.length, 3);
	assert.equal(list[0].itemName, "ITEM1");
	assert.equal(list[0].slot, 0);
	assert.equal(list[0].headerindex, 0);
	assert.equal(list[1].itemName, "ITEM2");
	assert.equal(list[2].itemName, "ITEM3");
});

test("GetEquipmentInfo: ID requirement vs identified flag (Inventory.cpp:1848–1852)", () => {
	const i = eqInv();
	// ITEM2 needs identification → unidentify it, should drop out
	i.Slots[1].Flags = 0;
	// ITEM3 must NOT be identified → identify it, should drop out
	i.Slots[2].Flags = IE_INV_ITEM.IDENTIFIED;
	const list = [];
	i.getEquipmentInfo(list, 0, 10);
	assert.deepEqual(
		list.map((e) => e.itemName),
		["ITEM1"],
		"only the No-requirement item survives",
	);
});

test("GetEquipmentInfo: startindex/count pagination + has-more flag (Inventory.cpp:1854–1862)", () => {
	const i = eqInv();
	const skip = [];
	assert.equal(i.getEquipmentInfo(skip, 1, 10), false);
	assert.deepEqual(
		skip.map((e) => e.itemName),
		["ITEM2", "ITEM3"],
		"startindex skips the first",
	);
	const one = [];
	assert.equal(i.getEquipmentInfo(one, 0, 1), true, "more remain → true");
	assert.equal(one.length, 1);
	assert.equal(one[0].itemName, "ITEM1");
	const zero = [];
	assert.equal(i.getEquipmentInfo(zero, 0, 0), true, "count 0 → immediate has-more");
	assert.equal(zero.length, 0);
});

test("GetEquipmentInfo: charges rule — 0xffff when header has none, else Usages (Inventory.cpp:1872–1884)", () => {
	const i = eqInv();
	const list = [];
	i.getEquipmentInfo(list, 0, 10);
	assert.equal(list[0].Charges, 0xffff, "ITEM1 header has no charges");
	assert.equal(list[1].Charges, 7, "ITEM2 charged → Usages[0]");
});

test("GetEquipmentInfo: skips non-equipment headers and effect-less slots (Inventory.cpp:1836–1846)", () => {
	const i = eqInv();
	// a weapon-location header on ITEM1 is not equipment
	i.services.getItem = (ref) =>
		ref === "ITEM1"
			? mkItem(Object.assign(new ITMExtHeader(), { Location: ITEM_LOC.WEAPON }))
			: null;
	// an item in an effect-less slot is ignored
	i.Slots[3] = cre({ ItemResRef: "ITEM1", Flags: IE_INV_ITEM.IDENTIFIED });
	const list = [];
	i.getEquipmentInfo(list, 0, 10);
	assert.equal(list.length, 0, "weapon header + effect-less slot both skipped");
});
