// Equipment-slot law (slotmatrix from ITEMTYPE, SLOTTYPE row-name domain +
// col0 masks + col4 EFFECT bands, CanEquipMask's single AND, the AUTOEQUIP
// walk with its pack-band and hand-slot gates) against synthetic tables.
// Real-disc table values live in equip-real-disc.test.js.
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
	equippedMainHand,
	ITEM_NOT_OFFHAND,
	ITEM_TWO_HANDED,
	SLOT_ANY,
	SLOT_INVENTORY,
	SLOT_MASK,
	unequipSlot,
} from "../src/equip.js";

// Synthetic ITEMTYPE.2DA in file order (row index = itemType):
//   0 WEAPON: weapon(8) + quiver? cols are bits
//   1 ARMOUR: armor bit
//   2 RING:   ring bit
//   3 GEMS:   pack only, no equip slot (BG2's real POTIONS row carries the
//             Item bit and does land in a Quick Item row — see disc test)
// Column j bit = SLOT_MASK value (col0=helm … col8=weapon …).
function fakeItemtype() {
	const rows = new Map();
	rows.set("WEAPON", ["0", "0", "0", "0", "0", "0", "0", "0", "1", "1"]);
	rows.set("ARMOUR", ["0", "1", "1", "0", "0", "0", "0", "0", "0", "0"]);
	rows.set("RING", ["0", "0", "0", "0", "1", "0", "0", "0", "0", "0"]);
	rows.set("GEMS", ["0", "0", "0", "0", "0", "0", "0", "0", "0", "0"]);
	return { rows };
}

// Synthetic SLOTTYPE.2DA: ROW NAME = slot index (Interface.cpp:2740–2743).
// Header column law: col0 mask, col4 EFFECT, col5 FLAGS (stealability only).
// A BG2-shaped layout: 1 armor (mask 2, FLAGS 0 — proves FLAGS is not an
// existence gate), 9 off-hand (shield|weapon mask, EFFECT 6 LEFT, FIRST
// weapon match), 12 ring, 16 magic weapon (mask 0, EFFECT 3), 18–19 pack
// band (ITEM|INVENTORY — AUTOEQUIP must never land here), 20 melee weapon
// (EFFECT 4), 25 bare-fists twin (mask 0).
function fakeSlottype() {
	const rows = new Map();
	rows.set("1", [String(SLOT_MASK.armor), "1", "ARMOR", "", "0", "0"]);
	rows.set("9", [String(SLOT_MASK.shield | SLOT_MASK.weapon), "9", "OFFHAND", "", "6", "0"]);
	rows.set("12", [String(SLOT_MASK.ring), "12", "RINGS", "", "0", "0"]);
	rows.set("16", ["0", "16", "MAGIC", "", "3", "0"]);
	rows.set("18", [String(SLOT_MASK.item | SLOT_INVENTORY), "18", "PACK", "", "0", "1"]);
	rows.set("19", [String(SLOT_MASK.item | SLOT_INVENTORY), "19", "PACK", "", "0", "1"]);
	rows.set("20", [String(SLOT_MASK.weapon), "20", "MELEE", "", "4", "0"]);
	rows.set("25", ["0", "25", "FISTS", "", "0", "0"]);
	return { rows };
}

const matrix = buildSlotMatrix(fakeItemtype());
const { slotTypes, slotEffect, packSlot, handSlot } = deriveSlotTypes(fakeSlottype());
const itemTypeOf = (r) => ({ SW1H: 0, SW2H: 0, PLAT: 1, RING: 2, GEMS: 3 })[r];
// flags: SW2H carries the ITM two-handed bit; BOWBIT a not-for-off-hand item
const itemFlagsOf = (r) => ({ SW2H: ITEM_TWO_HANDED, BOWBIT: ITEM_NOT_OFFHAND })[r] ?? 0;
const ctx = { slotTypes, slotEffect, packSlot, handSlot, matrix, itemTypeOf, itemFlagsOf };

test("slotmatrix: nonzero column sets its bit, INVENTORY always set", () => {
	assert.equal(matrix[0], SLOT_MASK.weapon | SLOT_MASK.quiver | SLOT_INVENTORY);
	assert.equal(matrix[1], SLOT_MASK.armor | SLOT_MASK.shield | SLOT_INVENTORY);
	assert.equal(matrix[3], SLOT_INVENTORY); // gems fit nothing but the pack
});

test("CanEquipMask core AND (Interface.cpp:2972)", () => {
	assert.ok(canEquipType(matrix, 0, SLOT_MASK.weapon)); // sword → weapon slots
	assert.ok(!canEquipType(matrix, 0, SLOT_MASK.armor)); // not armor
	assert.ok(canEquipType(matrix, 3, SLOT_INVENTORY)); // pack accepts all
	assert.ok(!canEquipType(matrix, 999, SLOT_ANY)); // unknown type fails
});

test("deriveSlotTypes: row-name domain, mask + EFFECT bands, FLAGS is not a gate", () => {
	assert.equal(slotTypes[1], SLOT_MASK.armor); // FLAGS 0 rows still exist
	assert.ok(packSlot[18] && packSlot[19]); // Interface.cpp:2761–2764 band
	assert.ok(!packSlot[9] && !packSlot[20]);
	assert.ok(handSlot[9] && handSlot[20]); // WhyCantEquip hand gate domain
	assert.ok(!handSlot[1]);
	assert.equal(slotEffect[16], 3); // MAGIC
});

test("equip/unequip moves location and swaps occupants", () => {
	const inv = {
		items: [
			{ resref: "PLAT", location: -1 },
			{ resref: "RING", location: -1 },
		],
	};
	const r = equipEntry({ inv, index: 0, slot: 1, ...ctx });
	assert.ok(r.ok);
	assert.equal(inv.items[0].location, 1);

	// equip into an occupied slot swaps the first back to the pack
	const r2 = equipEntry({ inv, index: 0, slot: 1, ...ctx });
	assert.ok(r2.ok && r2.swapped === inv.items[0]);

	// wrong type for the slot is rejected without touching state
	assert.equal(equipEntry({ inv, index: 1, slot: 1, ...ctx }).reason, "wrong-slot");
	assert.equal(inv.items[1].location, -1);

	// mask-0 row (bare fists) rejects; a row beyond the table rejects too
	assert.equal(equipEntry({ inv, index: 1, slot: 25, ...ctx }).reason, "no-slot");
	assert.equal(equipEntry({ inv, index: 1, slot: 99, ...ctx }).reason, "no-slot");

	// manual AddSlotItem into a pack-band row is legal (only AUTOEQUIP skips it)
	assert.ok(equipEntry({ inv, index: 1, slot: 18, ...ctx }).ok);

	assert.deepEqual(equippedBySlot(inv), { 1: inv.items[0], 18: inv.items[1] });
	assert.ok(unequipSlot({ inv, slot: 1 }).ok);
	assert.equal(inv.items[0].location, -1);
});

test("AUTOEQUIP walks rows in order: off-hand before melee, never the pack", () => {
	// one-handed sword: row 9 (mask shield|weapon, EFFECT 6) is the first
	// mask match — GemRB's own loop result on BG2-shaped data
	const inv = { items: [{ resref: "SW1H", location: -1 }] };
	const r = autoEquip({ inv, index: 0, ...ctx });
	assert.ok(r.ok && r.slot === 9);
	assert.equal(inv.items[0].location, 9);

	// two-handed sword: WhyCantEquip refuses the off-hand (:2051–2052), so
	// the first legal slot is the melee band row 20
	const inv2 = { items: [{ resref: "SW2H", location: -1 }] };
	const r2 = autoEquip({ inv: inv2, index: 0, ...ctx });
	assert.ok(r2.ok && r2.slot === 20);

	// gems fit no equip slot — the pack-band rows are skipped by the
	// AUTOEQUIP band filter (Inventory.cpp:638–640), so the walk fails
	const inv3 = { items: [{ resref: "GEMS", location: -1 }] };
	assert.equal(autoEquip({ inv: inv3, index: 0, ...ctx }).slot, -1);
	assert.equal(inv3.items[0].location, -1);

	// an off-hand already holding a not-for-off-hand item blocks row 9
	const inv4 = {
		items: [
			{ resref: "BOWBIT", location: 9 },
			{ resref: "SW1H", location: -1 },
		],
	};
	assert.equal(autoEquip({ inv: inv4, index: 1, ...ctx }).slot, 20);
});

test("equippedMainHand: melee band first, AUTOEQUIP's left-hand landing as fallback", () => {
	// nothing carried → no dice (combat.attackRoll falls back to fists)
	assert.deepEqual(equippedMainHand({ inv: { items: [] }, ...ctx }), { slot: -1, entry: null });

	// AUTOEQUIP put the lone one-handed sword in the left-hand row 9; its
	// mask accepts weapons, so it is the fallback main hand (deviation from
	// GemRB's fist-until-selected rule, see equip.js)
	const inv = { items: [{ resref: "SW1H", location: 9 }] };
	assert.equal(equippedMainHand({ inv, ...ctx }).slot, 9);

	// an occupied Quick Weapon row is the real main hand and wins over 9
	const both = {
		items: [
			{ resref: "SW1H", location: 9 },
			{ resref: "SW2H", location: 20 },
		],
	};
	const pick = equippedMainHand({ inv: both, ...ctx });
	assert.equal(pick.slot, 20);
	assert.equal(pick.entry, both.items[1]);

	// a non-weapon equip slot (ring) is never a main hand
	const ringOnly = { items: [{ resref: "RING", location: 12 }] };
	assert.equal(equippedMainHand({ inv: ringOnly, ...ctx }).slot, -1);
});
