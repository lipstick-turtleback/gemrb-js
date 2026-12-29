// r2093 — the reference the item cache hands out must be released on every path
// (found-issues INV-1…4): `getItem` bumps the ItemCache refCount and `freeItem` is the only
// release, so an early `return` between them pins the resource for the life of the session.
// The oracle releases before each refusal (Inventory.cpp:961, :981, :995, :1012, :1017 on the
// equip paths, :1467 in CacheWeaponInfo). Also pins INV-5: the container lookup must not
// create a pile (GUIScript.cpp:6947, :6937–6939).
//
// INV-6 (a negative slot is an `ieDword`/`(size_t)` index, so InvalidSlot should fire) is
// *not* fixed: making `getSlotItem` fatal turns every unconfigured-slot-table sentinel
// (`SLOT_FIST = -1` from `Inventory::Init`, Inventory.cpp:75–80) into an abort — measured as
// 8 red dialog-window tests when the guard was in place. The row stays open in the ledger.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";

import {
	CREItem,
	IE_INV_ITEM,
	Inventory,
	ITEM_AT,
	ITEM_LOC,
	ITMExtHeader,
	Item,
	SLOT_EFFECT,
} from "../src/index.js";

const cre = (o) => Object.assign(new CREItem(), o);
const hdr = (o) => Object.assign(new ITMExtHeader(), { Location: ITEM_LOC.WEAPON, ...o });

/** An inventory whose cache seam counts acquisitions and releases. */
function mkInv({ items = {}, slotEffects = {}, slots = {}, equipped = 1000, equippedHeader = 0 }) {
	Inventory.init(() => false);
	Inventory.setWeaponSlot(9); // SLOT_MELEE
	Inventory.setRangedSlot(12); // SLOT_RANGED
	Inventory.setFistSlot(33);
	Inventory.setHeadSlot(0);
	Inventory.setMagicSlot(-1);
	const refs = { get: 0, free: 0 };
	const inv = new Inventory({
		getItem: (ref) => {
			refs.get++;
			return items[ref] ?? null;
		},
		freeItem: (_itm, _ref, _free) => {
			refs.free++;
		},
		querySlotEffects: (slot) => slotEffects[slot] ?? 0,
	});
	inv.setSlotCount(40);
	for (const [s, c] of Object.entries(slots)) inv.Slots[Number(s)] = c;
	inv.Equipped = equipped;
	inv.EquippedHeader = equippedHeader;
	const owner = { weaponInfo: [{}, {}], isDualWielding: () => false };
	inv.setOwner(owner);
	inv.setEquippedSlot = () => true;
	inv.addSlotEffects = () => {};
	inv.removeSlotEffects = () => {};
	inv.cacheAllWeaponInfo = () => {};
	inv.updateWeaponAnimation = () => {};
	inv.updateShieldAnimation = () => true;
	return { inv, refs, owner };
}

test("equipItem releases the item on the fist refusal (Inventory.cpp:961)", () => {
	const fist = cre({ ItemResRef: "FIST", Usages: [1, 0, 0] });
	const { inv, refs } = mkInv({
		items: { FIST: Object.assign(new Item(), { extHeaders: [], AnimationType: "1A" }) },
		slotEffects: { 33: SLOT_EFFECT.FIST },
		slots: { 33: fist },
		equipped: 1000, // IW_NO_EQUIPPED
		equippedHeader: 0,
	});
	assert.equal(inv.equipItem(33), false, "already bare-handed → false");
	assert.deepEqual(refs, { get: 1, free: 1 }, "the acquired reference is released");
});

test("equipItem releases the item on the melee no-header refusal (Inventory.cpp:986)", () => {
	const sword = cre({ ItemResRef: "NOSUCHHEADER" });
	const { inv, refs } = mkInv({
		items: { NOSUCHHEADER: Object.assign(new Item(), { extHeaders: [], AnimationType: "1A" }) },
		slotEffects: { 9: SLOT_EFFECT.MELEE },
		slots: { 9: sword },
	});
	assert.equal(inv.equipItem(9), false, "a weapon without extended headers → false");
	assert.deepEqual(refs, { get: 1, free: 1 });
});

test("equipItem releases the item when the same weapon is already equipped (Inventory.cpp:1000)", () => {
	const sword = cre({ ItemResRef: "SW1H01" });
	const { inv, refs } = mkInv({
		items: {
			SW1H01: Object.assign(new Item(), {
				extHeaders: [hdr({ AttackType: ITEM_AT.MELEE })],
				AnimationType: "1A",
			}),
		},
		slotEffects: { 9: SLOT_EFFECT.MELEE },
		slots: { 9: sword },
		equipped: 0, // weaponslot 0 → equip === Equipped
		equippedHeader: 0,
	});
	assert.equal(inv.equipItem(9), false, "same equip + header → false");
	assert.deepEqual(refs, { get: 1, free: 1 });
});

test("equipItem releases ammo with no launcher (Inventory.cpp:1022)", () => {
	const arrow = cre({ ItemResRef: "AROW01" });
	const { inv, refs } = mkInv({
		items: {
			AROW01: Object.assign(new Item(), {
				extHeaders: [hdr({ AttackType: ITEM_AT.PROJECTILE, ProjectileQualifier: 1 })],
				AnimationType: "1A",
			}),
		},
		slotEffects: { 12: SLOT_EFFECT.MISSILE },
		slots: { 12: arrow },
	});
	inv.findTypedRangedWeapon = () => Inventory.fistSlot ?? 33;
	assert.equal(inv.equipItem(12), false, "no launcher of that projectile type → false");
	assert.deepEqual(refs, { get: 1, free: 1 }, "the arrow is not pinned in the cache");
});

test("equipItem releases a headerless missile (Inventory.cpp:1017)", () => {
	const dart = cre({ ItemResRef: "DART" });
	const { inv, refs } = mkInv({
		items: { DART: Object.assign(new Item(), { extHeaders: [], AnimationType: "1A" }) },
		slotEffects: { 12: SLOT_EFFECT.MISSILE },
		slots: { 12: dart },
	});
	assert.equal(inv.equipItem(12), false);
	assert.deepEqual(refs, { get: 1, free: 1 });
});

test("cacheWeaponInfo releases a weapon with no headers (Inventory.cpp:1481)", () => {
	const moonblade = cre({ ItemResRef: "MISC3B" });
	const { inv, refs } = mkInv({});
	inv.Slots[9] = moonblade;
	inv.Equipped = 0;
	inv.EquippedHeader = 0;
	inv.getItem = () => null; // the slot's ITM is looked up through svc; force the empty-header path
	const holder = new Inventory({
		getItem: () => {
			refs.get++;
			return Object.assign(new Item(), { extHeaders: [] });
		},
		freeItem: () => {
			refs.free++;
		},
		querySlotEffects: () => SLOT_EFFECT.MELEE,
	});
	holder.setSlotCount(40);
	holder.Slots[9] = moonblade;
	holder.Equipped = 0;
	holder.EquippedHeader = 0;
	const owner = { weaponInfo: [{}, {}], isDualWielding: () => false };
	holder.setOwner(owner);
	holder.cacheWeaponInfo(false);
	assert.equal(owner.weaponInfo[0].extHeader, null, "no header → the cached entry stays empty");
	assert.deepEqual(refs, { get: 1, free: 1 }, "and the reference is released");
});

test("ChangeContainerItem looks the pile up instead of creating one (GUIScript.cpp:6947)", async () => {
	const { changeContainerItem } = await import("../src/plugins/GUIScript/GUIScript.js");
	let created = 0;
	let looked = 0;
	const actor = {
		Pos: { x: 100, y: 200 },
		inventory: { getSlotCount: () => 10, getSlotItem: () => null },
		getCurrentArea: () => ({
			tileMap: {
				getContainer: () => {
					looked++;
					return null; // no pile in this cell
				},
			},
			addContainer: () => {
				created++;
				return { inventory: { getSlotCount: () => 10 } };
			},
			getPile: () => {
				created++;
				return { inventory: { getSlotCount: () => 10 } };
			},
		}),
		getScriptName: () => "TESTER",
	};
	const gs = {
		getGame: () => ({
			getActorByGlobalID: () => actor,
			findPC: () => actor,
			getFirstSelectedPC: () => actor,
		}),
		hasFeature: () => false,
		gameData: { GoldResRef: "GOLD" },
		getCurrentContainer: () => null,
	};
	const result = changeContainerItem(gs, 1001, 0, 0);
	assert.equal(created, 0, "no pile is materialised on a miss");
	assert.equal(looked, 1, "the tile map is asked for the pile");
	assert.equal(result, null, "the oracle refuses with 'No current container!' (rule 12: logged)");
});
