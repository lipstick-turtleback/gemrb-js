// Round 652 (Batch 275): Inventory launcher/ammunition lookups.
// Faithful pins for FindRangedProjectile / FindTypedRangedWeapon /
// FindSlotRangedWeapon / FindRangedWeapon (Inventory.cpp:1095–1164), built on
// the private #getItemPointer helper (Inventory.cpp:66–72). Uses the real BG2
// slot numbering from unhardcoded/bg2/slottype.2da: quiver slots 11–14 sit
// BELOW melee slots 35–38, so ammo equipped codes (slot − SLOT_MELEE) are
// negative and FindRangedWeapon's `Equipped >= 0 → fist` guard works.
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
} from "../src/index.js";

// BG2 slot layout (unhardcoded/bg2/slottype.2da, EFFECT column):
//   fist=10 (EFFECT 2), magic=34 (EFFECT 3), melee=35..38 (EFFECT 4),
//   quiver/ranged=11..14 (EFFECT 5).
const FIST = 10;
const MELEE = 35;
function configBG2Slots() {
	Inventory.init();
	Inventory.setFistSlot(FIST);
	Inventory.setMagicSlot(34);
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
// A launcher's ranged weapon header (bow) — Location WEAPON so
// getWeaponHeader(true) finds it.
const bow = (qualifier, charges = 0) =>
	header({
		Location: ITEM_LOC.WEAPON,
		AttackType: ITEM_AT.BOW,
		ProjectileQualifier: qualifier,
		Charges: charges,
	});
// Ammunition carries a projectile weapon header (arrows/bolts/bullets).
const ammo = (qualifier) =>
	header({
		Location: ITEM_LOC.WEAPON,
		AttackType: ITEM_AT.PROJECTILE,
		ProjectileQualifier: qualifier,
		Charges: 20,
	});

function mkItem(...headers) {
	const it = new Item();
	it.extHeaders = headers;
	return it;
}

// A 39-slot creature inventory with a bow/crossbow/sling/sword in the melee
// slots and arrows/bolts/bullets in the quivers. getItem resolves by resref.
function rangedInv() {
	configBG2Slots();
	const items = {
		BOW01: mkItem(bow(1)), // longbow → arrows
		XBOW01: mkItem(bow(2)), // crossbow → bolts
		SLNG01: mkItem(bow(4)), // sling → bullets
		SW1H01: mkItem(
			header({ Location: ITEM_LOC.WEAPON, AttackType: ITEM_AT.MELEE, ProjectileQualifier: 0 }),
		),
		AROW01: mkItem(ammo(1)),
		BOLT01: mkItem(ammo(2)),
		BULL01: mkItem(ammo(4)),
	};
	const i = new Inventory({ getItem: (ref) => items[ref] ?? null });
	i.setSlotCount(39);
	i.Slots[35] = cre({ ItemResRef: "BOW01" });
	i.Slots[36] = cre({ ItemResRef: "XBOW01" });
	i.Slots[37] = cre({ ItemResRef: "SLNG01" });
	i.Slots[38] = cre({ ItemResRef: "SW1H01" });
	i.Slots[11] = cre({ ItemResRef: "AROW01" });
	i.Slots[12] = cre({ ItemResRef: "BOLT01" });
	i.Slots[14] = cre({ ItemResRef: "BULL01" });
	return i;
}

test("FindRangedProjectile: first quiver by header-0 qualifier, relative code (Inventory.cpp:1095–1115)", () => {
	const i = rangedInv();
	assert.equal(i.findRangedProjectile(1), 11 - MELEE, "arrows in quiver 11 → -24");
	assert.equal(i.findRangedProjectile(2), 12 - MELEE, "bolts in quiver 12 → -23");
	assert.equal(i.findRangedProjectile(4), 14 - MELEE, "bullets in quiver 14 → -21");
	assert.equal(i.findRangedProjectile(8), IW_NO_EQUIPPED, "no matching ammo");
	assert.equal(i.findRangedProjectile(0), IW_NO_EQUIPPED, "zero mask matches nothing");
	// ascending scan: first intersecting quiver wins even if a later one also matches
	i.Slots[13] = cre({ ItemResRef: "AROW01" }); // second arrow quiver
	assert.equal(i.findRangedProjectile(1), 11 - MELEE, "lowest quiver slot wins");
});

test("FindRangedProjectile: reads header zero, skips empty/unloadable (Inventory.cpp:1100–1108)", () => {
	configBG2Slots();
	// header 0 qualifier 1, header 1 qualifier 2 — must match on header 0 only
	const tricky = mkItem(ammo(1), ammo(2));
	const i = new Inventory({ getItem: (ref) => (ref === "MIX" ? tricky : null) });
	i.setSlotCount(39);
	i.Slots[11] = cre({ ItemResRef: "" }); // empty resref → skipped
	i.Slots[12] = cre({ ItemResRef: "NOPE" }); // unloadable → skipped
	i.Slots[13] = cre({ ItemResRef: "MIX" });
	assert.equal(i.findRangedProjectile(1), 13 - MELEE, "header-0 qualifier matched");
	assert.equal(i.findRangedProjectile(2), IW_NO_EQUIPPED, "header-1 qualifier ignored");
	// no ranged slots configured at all
	Inventory.init();
	assert.equal(i.findRangedProjectile(1), IW_NO_EQUIPPED, "empty ranged interval");
});

test("FindTypedRangedWeapon: bow/zero-charge projectile by qualifier, absolute slot (Inventory.cpp:1142–1164)", () => {
	const i = rangedInv();
	assert.equal(i.findTypedRangedWeapon(0), FIST, "type zero → fist");
	assert.equal(i.findTypedRangedWeapon(1), 35, "arrows → longbow slot 35");
	assert.equal(i.findTypedRangedWeapon(2), 36, "bolts → crossbow slot 36");
	assert.equal(i.findTypedRangedWeapon(4), 37, "bullets → sling slot 37");
	assert.equal(i.findTypedRangedWeapon(8), FIST, "no launcher → fist");
	assert.equal(i.findTypedRangedWeapon(3), 35, "bitmask 1|2 hits first bow");
});

test("FindTypedRangedWeapon: charged projectile excluded, zero-charge included (Inventory.cpp:1153–1156)", () => {
	configBG2Slots();
	const items = {
		// a throwing dagger / dart style: projectile header WITH charges → not a launcher
		CHARGED: mkItem(
			header({
				Location: ITEM_LOC.WEAPON,
				AttackType: ITEM_AT.PROJECTILE,
				ProjectileQualifier: 1,
				Charges: 5,
			}),
		),
		// a zero-charge projectile header acts as a launcher
		FREE: mkItem(
			header({
				Location: ITEM_LOC.WEAPON,
				AttackType: ITEM_AT.PROJECTILE,
				ProjectileQualifier: 1,
				Charges: 0,
			}),
		),
	};
	const i = new Inventory({ getItem: (ref) => items[ref] ?? null });
	i.setSlotCount(39);
	i.Slots[35] = cre({ ItemResRef: "CHARGED" });
	assert.equal(i.findTypedRangedWeapon(1), FIST, "charged projectile is not a launcher");
	i.Slots[36] = cre({ ItemResRef: "FREE" });
	assert.equal(i.findTypedRangedWeapon(1), 36, "zero-charge projectile matches");
	// melee header never matches even with a qualifier set
	i.Slots[35] = cre({ ItemResRef: "MELEE" });
	items.MELEE = mkItem(
		header({ Location: ITEM_LOC.WEAPON, AttackType: ITEM_AT.MELEE, ProjectileQualifier: 1 }),
	);
	assert.equal(i.findTypedRangedWeapon(1), 36, "melee header skipped");
});

test("FindSlotRangedWeapon: ammo slot → launcher; weapon/empty slot → fist (Inventory.cpp:1123–1138)", () => {
	const i = rangedInv();
	assert.equal(i.findSlotRangedWeapon(35), FIST, "slot >= SLOT_MELEE → fist");
	assert.equal(i.findSlotRangedWeapon(38), FIST, "last melee slot → fist");
	assert.equal(i.findSlotRangedWeapon(11), 35, "arrows → longbow");
	assert.equal(i.findSlotRangedWeapon(12), 36, "bolts → crossbow");
	assert.equal(i.findSlotRangedWeapon(14), 37, "bullets → sling");
	assert.equal(i.findSlotRangedWeapon(13), FIST, "empty quiver → fist");
	// ammo with no ranged header → qualifier 0 → fist
	i.Slots[13] = cre({ ItemResRef: "PLAIN" });
	i.services.getItem = (ref) =>
		ref === "PLAIN"
			? mkItem(header({ Location: ITEM_LOC.EQUIPMENT, AttackType: ITEM_AT.MAGIC }))
			: null;
	assert.equal(i.findSlotRangedWeapon(13), FIST, "no ranged header → fist");
});

test("FindRangedWeapon: equipped melee → fist; equipped ammo → its launcher (Inventory.cpp:1117–1121)", () => {
	const i = rangedInv();
	i.setEquipped(0, 0); // melee weapon code 0 (>= 0)
	assert.equal(i.findRangedWeapon(), FIST, "nonnegative equipped → fist");
	i.setEquipped(IW_NO_EQUIPPED, 0);
	assert.equal(i.findRangedWeapon(), FIST, "unequipped → fist");
	i.setEquipped(11 - MELEE, 0); // ammo code -24 → quiver 11 (arrows)
	assert.equal(i.findRangedWeapon(), 35, "equipped arrows → longbow");
	i.setEquipped(12 - MELEE, 0); // ammo code -23 → quiver 12 (bolts)
	assert.equal(i.findRangedWeapon(), 36, "equipped bolts → crossbow");
	i.setEquipped(14 - MELEE, 0); // ammo code -21 → quiver 14 (bullets)
	assert.equal(i.findRangedWeapon(), 37, "equipped bullets → sling");
});

test("round-trip: FindRangedProjectile code feeds FindRangedWeapon (Inventory.cpp)", () => {
	const i = rangedInv();
	// equip the ammo that FindRangedProjectile picks for bolts, then confirm
	// FindRangedWeapon resolves back to the crossbow that launches them.
	const code = i.findRangedProjectile(2);
	assert.equal(code, 12 - MELEE);
	i.setEquipped(code, 0);
	assert.equal(i.getEquippedSlot(), 12, "negative code recovers quiver slot");
	assert.equal(i.findRangedWeapon(), 36, "launcher round-trips to crossbow");
});
