// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for the Inventory batch verified r1220: SanitizeCharges
// (Interface.cpp:3260–3292), SanitizeItem (Interface.cpp:3298–3356),
// InvalidSlot (Inventory.cpp:46–50), KillSlot (Inventory.cpp:329–474 —
// FreeItem calls added at :455/:473, hard GetItem(true) at :393/:439).

import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { CHG, IE_ITEM, IE_ITEM_RECHARGE, ITEM_AT } from "@gemrb-js/formats/core/Item.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import {
	CREItem,
	EQUIP,
	IE_INV_ITEM,
	Inventory,
	IW_NO_EQUIPPED,
	ieInventoryType,
	SLOT_EFFECT,
	sanitizeItem,
} from "../src/core/Inventory.js";

// Game slot table (BG2-style): fist 13, magic 9, melee 0..4, quick 14..18.
Inventory.init();
Inventory.setFistSlot(13);
Inventory.setMagicSlot(9);
for (let s = 0; s <= 4; s++) Inventory.setWeaponSlot(s);
for (let q = 14; q <= 18; q++) Inventory.setQuickSlot(q);

function mkItem(itmOverrides = {}, svcExtra = {}) {
	const svc = {
		getItem: () => ({
			Flags: 0,
			MaxStackAmount: 0,
			LoreToID: 0,
			ItemExcl: 0,
			AnimationType: "2",
			getExtHeader: () => undefined,
			useCharge: () => CHG.BREAK,
			...itmOverrides,
		}),
		freeItem: () => {},
		hasFeature: () => false,
		useAsLibrary: false,
		...svcExtra,
	};
	return svc;
}

test("sanitizeItem: bit resets, IWD magicbit, flag copy, stacks, <<8, stolen, identify", () => {
	const freed = [];
	const item = {
		ItemResRef: "sw01",
		Flags: IE_INV_ITEM.STACKED | IE_INV_ITEM.EQUIPPED | IE_INV_ITEM.UNDROPPABLE,
		Usages: [0],
		MaxStackAmount: 0,
	};
	sanitizeItem(
		item,
		mkItem(
			{
				Flags: IE_ITEM.NO_DISPEL | IE_ITEM.NOT_OFFHAND | IE_ITEM.ADAMANTINE | IE_ITEM.MAGICAL,
				LoreToID: 10,
				getExtHeader: () => undefined,
				useCharge: () => CHG.BREAK,
			},
			{ hasFeature: (f) => f === GFFlags.MAGICBIT, freeItem: (i, ref) => freed.push(ref) },
		),
	);
	assert.equal(item.Flags & (IE_INV_ITEM.STACKED | IE_INV_ITEM.EQUIPPED), 0, ":3305 reset");
	assert.ok(item.Flags & IE_INV_ITEM.MAGICAL, "IWD undroppable→magical (:3307–3311)");
	assert.equal(item.Flags & IE_INV_ITEM.UNDROPPABLE, 0, "undroppable cleared");
	assert.ok(item.Flags & IE_INV_ITEM.NO_DISPEL, ":3318");
	assert.ok(item.Flags & IE_INV_ITEM.NOT_OFFHAND, ":3319");
	assert.ok(item.Flags & IE_INV_ITEM.ADAMANTINE, ":3320");
	assert.ok(item.Flags & IE_INV_ITEM.DESTRUCTIBLE, "destructible unless critical (:3343)");
	assert.equal(item.Flags & IE_INV_ITEM.STOLEN, 0);
	assert.equal(item.Flags & IE_INV_ITEM.IDENTIFIED, 0, "LoreToID keeps unidentified (:3350)");
	assert.ok(item.Flags & (IE_ITEM.NOT_OFFHAND << 8), "item flags mirrored <<8 (:3336)");
	assert.ok(
		item.Flags <= 0xffffffff,
		"Flags stay in the 32-bit ieDword window (NO_DISPEL<<8 wraps away, as upstream)",
	);
	// (IE_ITEM.MAGICAL<<8 == IE_INV_ITEM.MAGICAL — the MAGICBIT branch clears it pre-shift, handled above)
	assert.deepEqual(freed, ["sw01"], "freeItem (:3354)");

	// stolen2 → stolen outside PST; PST keeps steel meaning
	const stolen = { ItemResRef: "ring", Flags: IE_INV_ITEM.STOLEN2, Usages: [0] };
	sanitizeItem(
		stolen,
		mkItem({ Flags: 0, LoreToID: 0, getExtHeader: () => undefined, useCharge: () => CHG.BREAK }),
	);
	assert.ok(stolen.Flags & IE_INV_ITEM.STOLEN, ":3346–3349");
	assert.ok(stolen.Flags & IE_INV_ITEM.IDENTIFIED, "LoreToID 0 auto-identifies");
	const pst = { ItemResRef: "ring", Flags: IE_INV_ITEM.STOLEN2, Usages: [0] };
	sanitizeItem(pst, mkItem({}, { hasFeature: (f) => f === GFFlags.PST_STATE_FLAGS }));
	assert.equal(pst.Flags & IE_INV_ITEM.STOLEN, 0, "PST: steel, not stolen (:3346)");

	// stacks: MaxStackAmount marks STACKED and seeds Usages[0]
	const stack = { ItemResRef: "bolt", Flags: 0, Usages: [0], MaxStackAmount: 0 };
	sanitizeItem(stack, mkItem({ MaxStackAmount: 20 }));
	assert.ok(stack.Flags & IE_INV_ITEM.STACKED, ":3323–3328");
	assert.equal(stack.Usages[0], 1, "stacked empty usage seeded");
	assert.equal(stack.MaxStackAmount, 20);

	// NO_UNDROPPABLE games strip the bit without the magicbit conversion
	const nodrop = { ItemResRef: "axe", Flags: IE_INV_ITEM.UNDROPPABLE, Usages: [0] };
	sanitizeItem(nodrop, mkItem({}, { hasFeature: (f) => f === GFFlags.NO_UNDROPPABLE }));
	assert.equal(nodrop.Flags & IE_INV_ITEM.UNDROPPABLE, 0, ":3313–3315");
	assert.equal(nodrop.Flags & IE_INV_ITEM.MAGICAL, 0);

	// missing item: silent-return upstream (:3317) — bits reset first (:3305)
	const ghost = { ItemResRef: "zzzz", Flags: IE_INV_ITEM.STACKED, Usages: [0] };
	sanitizeItem(ghost, mkItem({}, { getItem: () => null }));
	assert.equal(
		ghost.Flags & IE_INV_ITEM.STACKED,
		0,
		"reset precedes the lookup (:3305 before :3317)",
	);
});

test("sanitizeCharges: library skip, empty/melee headers, depleted gems (:3260–3292)", () => {
	const headers = [
		{ features: [], AttackType: ITEM_AT.MAGIC, Charges: 3, RechargeFlags: 0 }, // empty → 0
		{ features: [1], AttackType: ITEM_AT.MELEE, Charges: 8, RechargeFlags: 0 }, // melee → 0
		{ features: [1], AttackType: ITEM_AT.MAGIC, Charges: 0, RechargeFlags: 0 }, // used-up wand → 1
		{ features: [1], AttackType: ITEM_AT.MAGIC, Charges: 2, RechargeFlags: 0 }, // depleted today → keep
		{ features: [1], AttackType: ITEM_AT.MAGIC, Charges: 5, RechargeFlags: 0 }, // 0-charged gem hack → 5
		{
			features: [1],
			AttackType: ITEM_AT.MAGIC,
			Charges: 2,
			RechargeFlags: IE_ITEM_RECHARGE.RECHARGE,
		}, // rechargeable → keep 0
	];
	const mk = () => ({
		Usages: [7, 3, 4, 6, 0, 0],
		Flags: 0,
		ItemResRef: "wand",
		MaxStackAmount: 0,
	});
	const svcOf = (useCharge) =>
		mkItem({ MaxStackAmount: 0, getExtHeader: (i) => headers[i], useCharge });

	// UseCharge answers per header: only header 3 is depleted for today.
	const usedUp = (i) => (i === 3 ? CHG.DAY : CHG.BREAK);
	const item = mk();
	sanitizeItem(item, svcOf(usedUp));
	assert.deepEqual(item.Usages, [0, 0, 1, 6, 5, 0], ":3268–3290 sweep");

	// CHG.NONE also continues for header 3 (same law)
	const item2 = mk();
	sanitizeItem(
		item2,
		svcOf((i) => (i === 3 ? CHG.NONE : CHG.BREAK)),
	);
	assert.deepEqual(item2.Usages, [0, 0, 1, 6, 5, 0]);

	// library mode: untouched
	const libItem = mk();
	sanitizeItem(
		libItem,
		mkItem(
			{ MaxStackAmount: 0, getExtHeader: (i) => headers[i], useCharge: () => CHG.BREAK },
			{ useAsLibrary: true },
		),
	);
	assert.deepEqual(libItem.Usages, mk().Usages, "UseAsLibrary returns early (:3261)");
});

test("killSlot: HEAP erase, empty slot, effectless slot (:329–360)", () => {
	const cached = [];
	const inv = new Inventory({ cacheAllWeaponInfo: () => cached.push(1) });
	inv.InventoryType = ieInventoryType.HEAP;
	inv.Slots = [{ ItemResRef: "a" }, { ItemResRef: "b" }];
	inv.killSlot(1);
	assert.deepEqual(
		inv.Slots.map((s) => s.ItemResRef),
		["a"],
		"HEAP erase (:331–334)",
	);

	inv.InventoryType = ieInventoryType.CREATURE;
	inv.Slots = [null, { ItemResRef: "bow" }];
	inv.killSlot(0);
	assert.deepEqual(cached, [1], "empty slot → CacheAllWeaponInfo (:337–340)");
	assert.equal(inv.Slots[1].ItemResRef, "bow", "other slots untouched");

	const removed = [];
	const inv2 = new Inventory({
		querySlotEffects: () => 0,
		cacheAllWeaponInfo: () => cached.push(2),
		removeSlotEffects: (i) => removed.push(i),
	});
	inv2.InventoryType = ieInventoryType.CREATURE;
	inv2.Slots = [null, { ItemResRef: "ring" }];
	inv2.calculateWeight = () => {};
	inv2.killSlot(1);
	assert.equal(inv2.Slots[1], null, "slot nulled (:348)");
	assert.deepEqual(removed, [], "no slot effects → cache path (:352–355)");
	assert.deepEqual(cached, [1, 2]);
});

test("killSlot: quickslot EF_ACTION, ItemExcl, invalid item abort (:342–399)", () => {
	const flags = [];
	const cached = [];
	const freed = [];
	const inv = new Inventory({
		querySlotEffects: () => SLOT_EFFECT.ITEM,
		removeSlotEffects: () => {},
		cacheAllWeaponInfo: () => cached.push(1),
		getItem: () => null, // invalid item
		freeItem: (i, ref) => freed.push(ref),
		setEventFlag: (f) => flags.push(f),
	});
	inv.InventoryType = ieInventoryType.CREATURE;
	inv.Owner = { isSelected: () => true };
	inv.Slots = [{ ItemResRef: "amulet" }];
	inv.calculateWeight = () => {};
	inv.killSlot(0);
	assert.deepEqual(flags, [8], "selected owner → EF_ACTION (:342–344)");
	assert.equal(inv.Slots[0], null);
	assert.deepEqual(cached, [1], "invalid item: logged abort still recaches");
	assert.deepEqual(freed, [], "nothing to free");

	// valid item: ItemExcl reset + tail FreeItem (:399, :473)
	const inv2 = new Inventory({
		querySlotEffects: () => SLOT_EFFECT.ALIAS,
		removeSlotEffects: () => {},
		cacheAllWeaponInfo: () => {},
		getItem: () => ({ ItemExcl: 0x40, AnimationType: "2", getWeaponHeader: () => null }),
		freeItem: (i, ref) => freed.push(ref),
	});
	inv2.InventoryType = ieInventoryType.CREATURE;
	inv2.ItemExcl = 0x60;
	inv2.Slots = [{ ItemResRef: "helm" }];
	inv2.calculateWeight = () => {};
	inv2.killSlot(0);
	assert.equal(inv2.ItemExcl, 0x20, "ItemExcl &= ~itm->ItemExcl (:399)");
	assert.deepEqual(freed, ["helm"], "tail FreeItem (:473)");
});

test("killSlot: HEAD/ITEM/default effect limbs (:457–470)", () => {
	const helmets = [];
	const mkCreature = (extra = {}) => {
		const bases = extra.bases ?? [];
		const inv = new Inventory({
			querySlotEffects: () => extra.effect,
			removeSlotEffects: () => {},
			cacheAllWeaponInfo: () => extra.cached?.push(1),
			getItem: () => ({ ItemExcl: 0, AnimationType: extra.anim ?? "2" }),
			freeItem: () => {},
		});
		inv.InventoryType = ieInventoryType.CREATURE;
		inv.Owner = {
			isSelected: () => false,
			setUsedHelmet: (s) => helmets.push(s),
			getBase: (stat) => bases[stat],
			setBase: (stat, v) => (bases[stat] = v),
		};
		inv.Slots = [{ ItemResRef: "x" }];
		inv.calculateWeight = () => {};
		inv.updateWeaponAnimation = () => {};
		inv.updateShieldAnimation = () => {};
		return inv;
	};

	const cached1 = [];
	mkCreature({ effect: SLOT_EFFECT.HEAD, cached: cached1 }).killSlot(0);
	assert.deepEqual(helmets, [""], "helmet cleared (:457–459)");
	assert.deepEqual(cached1, [], "recache=false skips CacheAllWeaponInfo (:471)");

	// ITEM: armor type reset only when this item owns it
	const cached2 = [];
	const armorBases = [];
	const armorInv = mkCreature({
		effect: SLOT_EFFECT.ITEM,
		anim: "3",
		cached: cached2,
		bases: armorBases,
	}); // AnimationType '3' → 2
	armorInv.Owner.getBase = (s) => (s === IE.IE_ARMOR_TYPE ? 2 : 0);
	armorInv.killSlot(0);
	assert.equal(armorBases[IE.IE_ARMOR_TYPE], 0, "armor type cleared (:463–465)");
	assert.deepEqual(cached2, [], "ITEM recache=false");

	const cached3 = [];
	const otherBases = [];
	const otherInv = mkCreature({
		effect: SLOT_EFFECT.ITEM,
		anim: "2",
		cached: cached3,
		bases: otherBases,
	}); // '2' → 1 ≠ armor 2
	otherInv.Owner.getBase = (s) => (s === IE.IE_ARMOR_TYPE ? 2 : 0);
	otherInv.killSlot(0);
	assert.equal(otherBases.length, 0, "non-owner item keeps armor type (setBase never called)");

	const cached4 = [];
	mkCreature({ effect: 42, cached: cached4 }).killSlot(0);
	assert.deepEqual(cached4, [1], "unknown effect → FATAL log, recache (:467–469)");
});

test("killSlot: MISSILE quiver re-equip (:401–415)", () => {
	const removed = [];
	const cached = [];
	const equipped = [];
	const anim = [];
	const inv = new Inventory({
		querySlotEffects: () => SLOT_EFFECT.MISSILE,
		removeSlotEffects: (i) => removed.push(i),
		cacheAllWeaponInfo: () => cached.push(1),
		getItem: (ref) =>
			ref === "quiver"
				? { ItemExcl: 0, AnimationType: "2", getWeaponHeader: () => ({ ProjectileQualifier: 2 }) }
				: { ItemExcl: 0, AnimationType: "2" },
		freeItem: () => {},
	});
	inv.InventoryType = ieInventoryType.CREATURE;
	inv.Owner = { isSelected: () => false };
	inv.Equipped = -1; // ranged weapon equipped (negative marker)
	inv.Slots = [null, { ItemResRef: "quiver" }, null, { ItemResRef: "arrow01" }];
	inv.calculateWeight = () => {};
	inv.getEquippedSlot = () => 1;
	inv.findTypedRangedWeapon = () => 2;
	inv.findRangedProjectile = () => 14; // quick slot
	inv.equipItem = (slot) => {
		equipped.push(slot);
		return true;
	};
	inv.updateWeaponAnimation = () => anim.push(1);
	inv.killSlot(1);
	assert.deepEqual(removed, [1, 2], "own effects + launcher effects removed (:407–408)");
	assert.deepEqual(
		equipped,
		[Inventory.getWeaponSlotFromQuick(14)],
		"new projectile equipped (:410–412)",
	);
	assert.deepEqual(cached, [], "successful equip → recache=false");
	assert.deepEqual(anim, [1], "weapon animation refreshed (:414)");

	// no projectile left → equipBestWeapon(MELEE)
	const inv2 = new Inventory({
		querySlotEffects: () => SLOT_EFFECT.MISSILE,
		removeSlotEffects: () => {},
		cacheAllWeaponInfo: () => cached.push(2),
		getItem: () => ({
			ItemExcl: 0,
			AnimationType: "2",
			getWeaponHeader: () => ({ ProjectileQualifier: 2 }),
		}),
		freeItem: () => {},
	});
	inv2.InventoryType = ieInventoryType.CREATURE;
	inv2.Equipped = -1;
	inv2.Slots = [{ ItemResRef: "quiver" }];
	inv2.calculateWeight = () => {};
	inv2.getEquippedSlot = () => 0;
	inv2.findTypedRangedWeapon = () => 3;
	inv2.findRangedProjectile = () => IW_NO_EQUIPPED;
	inv2.equipBestWeapon = (mask) => {
		assert.equal(mask, EQUIP.MELEE, ":413");
		return false;
	};
	inv2.updateWeaponAnimation = () => {};
	inv2.killSlot(0);
	assert.deepEqual(cached, [2], "failed best-weapon equip still recaches");
});

test("killSlot: MAGIC/MELEE limbs incl. SLOT_MAGIC special (:417–456)", () => {
	const calls = [];
	const mkMagic = (effect, eqslot, equipped, index, header = null) => {
		const inv = new Inventory({
			querySlotEffects: () => effect,
			removeSlotEffects: () => {},
			cacheAllWeaponInfo: () => calls.push("cache"),
			getItem: () => ({ ItemExcl: 0, AnimationType: "2", getWeaponHeader: () => header }),
			freeItem: () => {},
		});
		inv.InventoryType = ieInventoryType.CREATURE;
		inv.Owner = { isSelected: () => false };
		inv.Equipped = equipped;
		inv.Slots = Array.from({ length: Math.max(index + 1, 2) }, (_, i) =>
			i === index ? { ItemResRef: "sword" } : i === index + 1 ? { ItemResRef: "claw" } : null,
		);
		inv.calculateWeight = () => {};
		inv.getEquippedSlot = () => eqslot;
		inv.setEquippedSlot = (slot, hdr) => calls.push(`equip:${slot}:${hdr}`);
		inv.updateWeaponAnimation = () => calls.push("anim");
		inv.equipBestWeapon = (mask) => {
			calls.push(`best:${mask}`);
			return true;
		};
		inv.findTypedRangedWeapon = () => Inventory.getFistSlot();
		inv.killSlot(index);
		return inv;
	};

	// removed slot was the equipped magic slot → equipBestWeapon all styles
	mkMagic(SLOT_EFFECT.MAGIC, 9, 0, 9);
	assert.deepEqual(calls, ["best:7"], "SLOT_MAGIC → MELEE|RANGED|FORCE (:423–425)");
	calls.length = 0;

	// removed equipped melee slot → clear equipped, keep anim
	mkMagic(SLOT_EFFECT.MELEE, 2, 2, 2);
	assert.deepEqual(calls, [`equip:${IW_NO_EQUIPPED}:0`, "anim"], ":427–429");
	assert.deepEqual(calls.includes("cache"), false, "recache=false (:426)");
	calls.length = 0;

	// not equipped slot, weapon still equipped → just animation refresh
	mkMagic(SLOT_EFFECT.MELEE, 0, 5, 1);
	assert.deepEqual(calls, ["anim", "cache"], ":432–434 + recache");
	calls.length = 0;

	// Equipped<0 (bow killed), typed ranged slot is fist → equipBestWeapon(MELEE)
	mkMagic(SLOT_EFFECT.MELEE, 0, -1, 1, { ProjectileQualifier: 2 });
	assert.deepEqual(calls, ["best:1", "anim"], ":444–447 (successful equip → recache=false)");

	// Equipped<0 but no projectile header → animation refresh only (:437–440)
	calls.length = 0;
	mkMagic(SLOT_EFFECT.MELEE, 0, -1, 1, null);
	assert.deepEqual(calls, ["anim", "cache"], ":437–440");
});

test("INV-6: a negative slot neither takes an item nor gives one", () => {
	const inv = new Inventory();
	inv.setSlotCount(4);
	assert.throws(() => inv.setSlotItem(new CREItem(), -1), /Invalid slot: -1/);
	assert.equal(inv.Slots[-1], undefined);
	assert.equal(inv.removeItem(-1), null);
});
