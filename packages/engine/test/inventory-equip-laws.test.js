// SPDX-License-Identifier: GPL-2.0-or-later
// Inventory::WhyCantEquip (Inventory.cpp:2017–2062): the hand-slot gate, the
// magic weapon lock, the shield-slot law, and the two-handed offhand rules for
// BG2 and IWD2 weapon sets.

import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { Inventory } from "../src/core/Inventory.js";
import { HCStrings } from "../src/includes/strrefs.js";

function configure(iwd2) {
	Inventory.init((flag) => iwd2 && flag === GFFlags.HAS_WEAPON_SETS);
	Inventory.setArmorSlot(1);
	Inventory.setShieldSlot(9);
	for (const slot of [10, 11, 12, 13]) Inventory.setWeaponSlot(slot);
}

function ctx({ magic = false, shield = HCStrings.count, blocked = false } = {}) {
	const calls = [];
	return {
		calls,
		magicSlotEquipped: () => magic,
		canUseShieldSlot: (slot, ranged) => (calls.push([slot, ranged]), shield),
		isSlotBlocked: () => blocked,
	};
}

const why = (c, slot, twohanded = 0, ranged = false) =>
	Inventory.prototype.whyCantEquip.call(c, slot, twohanded, ranged);

test("BG2: only hand slots are checked; magic weapons lock them", () => {
	configure(false);
	assert.equal(why(ctx({ magic: true }), 1), HCStrings.count, "armor is not a hand slot");
	assert.equal(why(ctx({ magic: true }), 14), HCStrings.count, "past the last melee slot");
	assert.equal(why(ctx({ magic: true }), 10), HCStrings.MagicWeapon);
	assert.equal(why(ctx({ magic: true }), 9), HCStrings.MagicWeapon);
	assert.equal(why(ctx(), 10), HCStrings.count);
});

test("BG2: the shield slot asks CanUseShieldSlot once per melee slot, then two-handed rules", () => {
	configure(false);
	const c = ctx({ shield: HCStrings.TwohandedUsed });
	assert.equal(why(c, 9, 0, true), HCStrings.TwohandedUsed);
	assert.deepEqual(c.calls, [[9, true]], "stops at the first refusal");
	assert.equal(why(ctx(), 9, 1), HCStrings.NotInOffhand);
	assert.equal(why(ctx({ blocked: true }), 10, 1), HCStrings.OffhandUsed);
	assert.equal(
		why(ctx({ blocked: true }), 10, 0),
		HCStrings.count,
		"one-handed ignores the offhand",
	);
});

test("IWD2: weapon sets pair each melee slot with the next as its shield", () => {
	configure(true);
	assert.equal(why(ctx(), 14), HCStrings.count, "the last set's shield slot is a hand slot");
	assert.equal(why(ctx({ magic: true }), 14), HCStrings.MagicWeapon);
	assert.equal(why(ctx({ magic: true }), 9), HCStrings.count, "SLOT_LEFT is not special on IWD2");
	const c = ctx({ shield: HCStrings.TwohandedUsed });
	assert.equal(why(c, 11), HCStrings.TwohandedUsed);
	assert.deepEqual(c.calls, [[11, false]]);
	assert.equal(why(ctx(), 11, 1), HCStrings.NotInOffhand, "odd offset = offhand");
	assert.equal(why(ctx({ blocked: true }), 12, 1), HCStrings.OffhandUsed);
});

test("DropItemAtLocation: slot and ResRef overloads, the death drop with gold (Inventory.cpp:794–891)", async () => {
	const { IE_INV_ITEM } = await import("../src/core/Inventory.js");
	const { IE } = await import("@gemrb-js/formats/includes/ie_stats.js");
	configure(false);
	Inventory.setFistSlot(0);
	Inventory.setMagicSlot(2);
	const item = (ref, flags = 0) => ({ ItemResRef: ref, Flags: flags });
	const make = () => {
		const dropped = [];
		const c = {
			Slots: [
				item("FIST"),
				item("SW1H01", IE_INV_ITEM.EQUIPPED),
				item("MAGIC"),
				item("CURSED", IE_INV_ITEM.UNDROPPABLE),
				item("POTN08"),
				item("POTN08"),
			],
			killSlot(i) {
				this.Slots[i] = null;
			},
			Owner: { BaseStats: { [IE.IE_GOLD]: 0 } },
			services: {},
		};
		const map = { addItemToLocation: (loc, it) => dropped.push([loc, it.ItemResRef, it.Flags]) };
		return { c, map, dropped };
	};
	const drop = (c, slot, map, flags = 0) =>
		Inventory.prototype.dropItemAtLocation.call(c, slot, flags, map, "here");

	// slot -1: the first droppable slot in slots.ids order, skipping fist/magic
	let { c, map, dropped } = make();
	assert.equal(drop(c, -1, map), true);
	assert.deepEqual(dropped, [["here", "SW1H01", IE_INV_ITEM.EQUIPPED]]);
	assert.equal(drop(c, 3, map), false, "undroppable without the flag");
	// ((flags ^ UNDROPPABLE) & Flags) != flags: passing UNDROPPABLE itself rejects every item
	assert.equal(drop(c, 3, map, IE_INV_ITEM.UNDROPPABLE), false);
	assert.equal(drop(c, 4, map, IE_INV_ITEM.UNDROPPABLE), false);
	assert.equal(drop(c, 2, map), false, "the magic slot never drops");
	assert.equal(drop(c, 99, map), false);
	assert.equal(drop(c, 0, null), false, "no map");

	// a ResRef drops only its first match
	({ c, map, dropped } = make());
	assert.equal(drop(c, "potn08", map), true);
	assert.deepEqual(dropped, [["here", "POTN08", 0]]);
	assert.equal(c.Slots[5]?.ItemResRef, "POTN08");

	// empty ResRef: every droppable item, unequipped, then the gold (zeroed even unmade)
	({ c, map, dropped } = make());
	c.Owner.BaseStats[IE.IE_GOLD] = 25;
	assert.equal(drop(c, "", map), true);
	assert.deepEqual(
		dropped.map(([, ref, flags]) => [ref, flags]),
		[
			["SW1H01", 0],
			["POTN08", 0],
			["POTN08", 0],
		],
	);
	assert.equal(c.Owner.BaseStats[IE.IE_GOLD], 0);
});

test("EquipBestWeapon/CanEquipRanged pick the highest damage potential (Inventory.cpp:1754–1826)", async () => {
	const { IE_INV_ITEM, EQUIP } = await import("../src/core/Inventory.js");
	configure(false);
	Inventory.setFistSlot(0);
	Inventory.setMagicSlot(2);
	for (const slot of [5, 6, 7]) Inventory.setRangedSlot(slot);
	// GetDamagePotential is -1 without a header of that kind (Item.cpp)
	const potential = { BOW: [6, -1], SLING: [3, -1], DAGGER: [2, 3], SWORD: [-1, 5], AXE: [-1, 7] };
	const make = (layout) => {
		const inv = new Inventory({
			getItem: (ref) => ({ getDamagePotential: (ranged) => potential[ref][ranged ? 0 : 1] }),
		});
		inv.setSlotCount(14);
		for (const [slot, ref, flags = 0] of layout)
			inv.Slots[slot] = { ItemResRef: ref, Flags: flags };
		const equipped = [];
		inv.equipItem = (slot) => (equipped.push(slot), true);
		inv.Equipped = 0;
		return { inv, equipped };
	};
	// ranged: SLOT_RANGED <= i < LAST_RANGED and SLOT_MELEE <= i < LAST_MELEE (exclusive ends)
	let { inv } = make([
		[5, "SLING"],
		[6, "BOW"],
		[7, "BOW"],
		[10, "DAGGER"],
	]);
	assert.deepEqual(inv.canEquipRanged(-1, 0), { maxDamage: 6, bestSlot: 6, ok: true });
	({ inv } = make([[7, "BOW"]]));
	assert.equal(inv.canEquipRanged(-1, 0).ok, false, "the last ranged slot is skipped");
	({ inv } = make([[5, "SLING", IE_INV_ITEM.CURSED]]));
	assert.deepEqual(inv.canEquipRanged(-1, 9), { maxDamage: -1, bestSlot: 0, ok: false });

	// melee: bows are skipped, the best potential wins
	let equipped;
	({ inv, equipped } = make([
		[10, "SWORD"],
		[11, "BOW", IE_INV_ITEM.BOW],
		[12, "AXE"],
	]));
	assert.equal(inv.equipBestWeapon(EQUIP.MELEE), true);
	assert.deepEqual(equipped, [12]);
	({ inv, equipped } = make([[10, "SWORD", IE_INV_ITEM.CURSED]]));
	assert.equal(inv.equipBestWeapon(EQUIP.MELEE), false, "a cursed weapon blocks the change");
	({ inv, equipped } = make([[10, "SWORD"]]));
	assert.equal(inv.equipBestWeapon(EQUIP.RANGED), false, "no ranged weapon without checkAll");
	assert.equal(inv.equipBestWeapon(EQUIP.RANGED | EQUIP.MELEE), true);
	assert.deepEqual(equipped, [10]);
	({ inv, equipped } = make([[10, "SWORD"]]));
	inv.Equipped = 2 - 10; // SLOT_MAGIC - SLOT_MELEE
	assert.equal(inv.equipBestWeapon(EQUIP.MELEE), false, "magic weapons hold without FORCE");
	assert.equal(inv.equipBestWeapon(EQUIP.MELEE | EQUIP.FORCE), true);
});
