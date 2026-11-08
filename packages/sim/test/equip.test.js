// Equipment-slot law (slotmatrix from ITEMTYPE, SLOTTYPE col0 masks,
// CanEquipMask's single AND, equip/unequip/AUTOEQUIP) against synthetic
// tables. Real-disc table values live in equip-real-disc.test.js.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import {
	autoEquip,
	buildSlotMatrix,
	canEquipType,
	deriveSlotTypes,
	equipEntry,
	equippedBySlot,
	SLOT_ANY,
	SLOT_INVENTORY,
	SLOT_MASK,
	unequipSlot,
} from "../src/equip.js";

// Synthetic ITEMTYPE.2DA in file order (row index = itemType):
//   0 WEAPON: helmet/armor bit off, weapon(8) + quiver? cols are bits
//   1 ARMOUR: armor bit
//   2 RING:   ring bit
//   3 POTIONS: potion bit only (pack+usable, no equip slot)
// Column j bit = SLOT_MASK value (col0=helm … col8=weapon …).
function fakeItemtype() {
	const rows = new Map();
	rows.set("WEAPON", ["0", "0", "0", "0", "0", "0", "0", "0", "1", "1"]);
	rows.set("ARMOUR", ["0", "1", "1", "0", "0", "0", "0", "0", "0", "0"]);
	rows.set("RING", ["0", "0", "0", "0", "1", "0", "0", "0", "0", "0"]);
	rows.set("POTIONS", ["0", "0", "0", "0", "0", "0", "0", "0", "0", "0"]);
	return { rows };
}

// Synthetic SLOTTYPE.2DA: name = slot index; col0 slot mask, col5 FLAGS.
// Slots: 5 ring, 7 weapon(left hand, magic-effect), 8 melee weapon,
//        9 shield, 10 armor. Slot 20 does not exist (FLAGS 0).
function fakeSlottype() {
	const rows = new Map();
	rows.set("5", [String(SLOT_MASK.ring), "5", "RINGS", "", "0", "1"]);
	rows.set("7", ["0", "7", "OFFHAND", "3", "0", "1"]); // magic effect
	rows.set("8", [String(SLOT_MASK.weapon), "8", "MELEE", "", "0", "1"]);
	rows.set("9", [String(SLOT_MASK.shield), "9", "SHIELD", "", "0", "1"]);
	rows.set("10", [String(SLOT_MASK.armor), "10", "ARMOR", "", "0", "1"]);
	rows.set("20", ["0", "20", "GHOST", "", "0", "0"]);
	return { rows };
}

const matrix = buildSlotMatrix(fakeItemtype());
const { slotTypes, slotExists } = deriveSlotTypes(fakeSlottype());
const slotEffect = [];
for (const [name, cols] of fakeSlottype().rows) slotEffect[Number(name)] = Number(cols[3]);
const itemTypeOf = (r) => ({ SW1H: 0, PLAT: 1, RING: 2, POTN: 3 })[r];

test("slotmatrix: nonzero column sets its bit, INVENTORY always set", () => {
	assert.equal(matrix[0], SLOT_MASK.weapon | SLOT_MASK.quiver | SLOT_INVENTORY);
	assert.equal(matrix[1], SLOT_MASK.armor | SLOT_MASK.shield | SLOT_INVENTORY);
	assert.equal(matrix[3], SLOT_INVENTORY); // potions fit nothing but the pack
});

test("CanEquipMask core AND (Interface.cpp:2972)", () => {
	assert.ok(canEquipType(matrix, 0, SLOT_MASK.weapon)); // sword → weapon slots
	assert.ok(!canEquipType(matrix, 0, SLOT_MASK.armor)); // not armor
	assert.ok(canEquipType(matrix, 3, SLOT_INVENTORY)); // pack accepts all
	assert.ok(!canEquipType(matrix, 999, SLOT_ANY)); // unknown type fails
});

test("equip/unequip moves location and swaps occupants", () => {
	const inv = {
		items: [
			{ resref: "PLAT", location: -1 },
			{ resref: "RING", location: -1 },
		],
	};
	const r = equipEntry({ inv, index: 0, slot: 10, slotTypes, slotExists, matrix, itemTypeOf });
	assert.ok(r.ok);
	assert.equal(inv.items[0].location, 10);

	// equip into an occupied slot swaps the first back to the pack
	const r2 = equipEntry({ inv, index: 0, slot: 10, slotTypes, slotExists, matrix, itemTypeOf });
	assert.ok(r2.ok && r2.swapped === inv.items[0]);

	// wrong type for the slot is rejected without touching state
	assert.equal(
		equipEntry({ inv, index: 1, slot: 10, slotTypes, slotExists, matrix, itemTypeOf }).reason,
		"wrong-slot",
	);
	assert.equal(inv.items[1].location, -1);

	// nonexistent slot rejected
	assert.equal(
		equipEntry({ inv, index: 1, slot: 20, slotTypes, slotExists, matrix, itemTypeOf }).reason,
		"no-slot",
	);

	assert.deepEqual(equippedBySlot(inv), { 10: inv.items[0] });
	assert.ok(unequipSlot({ inv, slot: 10 }).ok);
	assert.equal(inv.items[0].location, -1);
	assert.deepEqual(equippedBySlot(inv), {});
});

test("AUTOEQUIP picks first legal non-magic existing slot", () => {
	const inv = { items: [{ resref: "SW1H", location: -1 }] };
	const r = autoEquip({
		inv,
		index: 0,
		slotTypes,
		slotExists,
		slotEffect,
		matrix,
		itemTypeOf,
	});
	// slot 7 (weapon) shares the mask but is SLOT_EFFECT_MAGIC → skipped;
	// slot 8 is the first legal one.
	assert.ok(r.ok && r.slot === 8);
	assert.equal(inv.items[0].location, 8);

	// potions fit no equip slot at all
	const inv2 = { items: [{ resref: "POTN", location: -1 }] };
	assert.equal(
		autoEquip({ inv: inv2, index: 0, slotTypes, slotExists, slotEffect, matrix, itemTypeOf }).slot,
		-1,
	);
	assert.equal(inv2.items[0].location, -1);
});
