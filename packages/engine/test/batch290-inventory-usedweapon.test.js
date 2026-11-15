// Round 667 (Batch 290): Inventory used-weapon resolution.
// Faithful pins for GetUsedWeapon (Inventory.cpp:1561–1597) and
// GetEquippedExtHeader (Inventory.cpp:1387–1397), on the BG2 slot layout
// (quivers 11–14 below melee 35–38, so ammo codes are negative).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	CREItem,
	Inventory,
	ITEM_AT,
	ITEM_LOC,
	ITMExtHeader,
	Item,
	IW_NO_EQUIPPED,
	SLOT_EFFECT,
} from "../src/index.js";

const FIST = 10;
const MELEE = 35;
const SHIELD = 9;
const MAGIC = 34;

function configSlots() {
	Inventory.init();
	Inventory.setFistSlot(FIST);
	Inventory.setMagicSlot(MAGIC);
	Inventory.setShieldSlot(SHIELD);
	Inventory.setWeaponSlot(35);
	Inventory.setWeaponSlot(36);
	Inventory.setWeaponSlot(37);
	Inventory.setWeaponSlot(38);
	Inventory.setRangedSlot(11);
	Inventory.setRangedSlot(12);
	Inventory.setRangedSlot(13);
	Inventory.setRangedSlot(14);
}

const cre = (o) => Object.assign(new CREItem(), o);
const header = (o) => Object.assign(new ITMExtHeader(), o);
const bow = (q) =>
	header({ Location: ITEM_LOC.WEAPON, AttackType: ITEM_AT.BOW, ProjectileQualifier: q });
const ammo = (q) =>
	header({
		Location: ITEM_LOC.WEAPON,
		AttackType: ITEM_AT.PROJECTILE,
		ProjectileQualifier: q,
		Charges: 20,
	});
const melee = () => header({ Location: ITEM_LOC.WEAPON, AttackType: ITEM_AT.MELEE });
function mkItem(...headers) {
	const it = new Item();
	it.extHeaders = headers;
	return it;
}

// querySlotEffects per the BG2 slottype EFFECT column.
const slotEffects = (slot) => {
	if (slot === MAGIC) return SLOT_EFFECT.MAGIC;
	if (slot === FIST) return SLOT_EFFECT.FIST;
	if (slot === SHIELD) return SLOT_EFFECT.LEFT;
	if (slot >= 11 && slot <= 14) return SLOT_EFFECT.MISSILE;
	if (slot >= 35 && slot <= 38) return SLOT_EFFECT.MELEE;
	return SLOT_EFFECT.NONE;
};

function usedInv() {
	configSlots();
	const items = {
		BOW01: mkItem(bow(1)),
		SW1H01: mkItem(melee()),
		AROW01: mkItem(ammo(1)),
		SHLD01: mkItem(header({ Location: ITEM_LOC.EQUIPMENT, AttackType: ITEM_AT.MAGIC })),
		MAGE01: mkItem(header({ Location: ITEM_LOC.WEAPON, AttackType: ITEM_AT.MAGIC })),
		FIST01: mkItem(melee()),
	};
	const i = new Inventory({ getItem: (ref) => items[ref] ?? null, querySlotEffects: slotEffects });
	i.setSlotCount(39);
	i.Slots[35] = cre({ ItemResRef: "BOW01" });
	i.Slots[38] = cre({ ItemResRef: "SW1H01" });
	i.Slots[11] = cre({ ItemResRef: "AROW01" });
	i.Slots[SHIELD] = cre({ ItemResRef: "SHLD01" });
	i.Slots[FIST] = cre({ ItemResRef: "FIST01" });
	return i;
}

test("GetUsedWeapon: equipped main-hand weapon (Inventory.cpp:1585–1596)", () => {
	const i = usedInv();
	i.setEquipped(3, 0); // weapon slot 38 (sword)
	const { item, slot } = i.getUsedWeapon(false);
	assert.equal(slot, 38);
	assert.equal(item.ItemResRef, "SW1H01");
});

test("GetUsedWeapon: magic slot overrides everything (Inventory.cpp:1565–1571)", () => {
	const i = usedInv();
	i.Slots[MAGIC] = cre({ ItemResRef: "MAGE01" });
	i.setEquipped(3, 0); // sword equipped, but magic slot wins
	const { item, slot } = i.getUsedWeapon(false);
	assert.equal(slot, MAGIC);
	assert.equal(item.ItemResRef, "MAGE01");
	// empty-resref magic slot does not override
	i.Slots[MAGIC] = cre({ ItemResRef: "" });
	assert.equal(i.getUsedWeapon(false).item.ItemResRef, "SW1H01");
});

test("GetUsedWeapon: leftorright reads the shield, never the fist (Inventory.cpp:1572–1584)", () => {
	const i = usedInv();
	const { item, slot } = i.getUsedWeapon(true);
	assert.equal(slot, SHIELD);
	assert.equal(item.ItemResRef, "SHLD01");
	// empty shield → null, not the fist
	i.Slots[SHIELD] = null;
	const empty = i.getUsedWeapon(true);
	assert.equal(empty.item, null);
	assert.equal(empty.slot, SHIELD);
});

test("GetUsedWeapon: equipped quiver resolves to its launcher (Inventory.cpp:1586–1588)", () => {
	const i = usedInv();
	i.setEquipped(11 - MELEE, 0); // ammo code -24 → quiver 11 (arrows)
	const { item, slot } = i.getUsedWeapon(false);
	assert.equal(slot, 35, "resolved to the longbow");
	assert.equal(item.ItemResRef, "BOW01");
});

test("GetUsedWeapon: unequipped falls back to the fist (Inventory.cpp:1590–1594)", () => {
	const i = usedInv();
	i.setEquipped(IW_NO_EQUIPPED, 0);
	const { item, slot } = i.getUsedWeapon(false);
	assert.equal(slot, FIST);
	assert.equal(item.ItemResRef, "FIST01");
});

test("GetEquippedExtHeader: main-hand weapon header (Inventory.cpp:1387–1397)", () => {
	const i = usedInv();
	i.setEquipped(3, 0); // sword
	const ext = i.getEquippedExtHeader(0);
	assert.equal(ext.AttackType, ITEM_AT.MELEE);
	// quiver equipped → resolves to the launcher's header
	i.setEquipped(11 - MELEE, 0);
	assert.equal(i.getEquippedExtHeader(0).AttackType, ITEM_AT.BOW);
	// out-of-range header → null
	assert.equal(i.getEquippedExtHeader(99), null);
});
