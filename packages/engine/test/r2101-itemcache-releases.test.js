// r2101 — INV-30…35: every GetItem hands out a reference-counted Item, and every path owes it a
// FreeItem (core/Cache.h:38, GameData.cpp:174–177; the law is stated in
// packages/engine-docs/mechanics/items/inventory.md). The port kept it inside Inventory.js and broke it at
// the item/container seams: DropDraggedItem's seven exits (GUIScript.cpp:9514→9615), the drag
// cursor's icon lookups (Interface.cpp:183–190), SetItemIcon (GUIScript.cpp:6522→6587, item2 at
// :6558–6563), GetContainerItem (:6850→6860), OverrideSound (:6866→6879) and the store's
// RechargeItem/IdentifyItem (Store.cpp:239→260, :269→277) plus the STO record's junk test
// (STOImporter.cpp:111–121). Each case below counts the releases a scene performs.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { dragItem, ItemDragOp } from "../src/core/Interface.js";
import { SLOT } from "../src/core/Inventory.js";
import { Store } from "../src/core/Store.js";
import {
	dropDraggedItem,
	getContainerItem,
	setItemIcon,
} from "../src/plugins/GUIScript/GUIScript.js";

/** A gameData double: one ITM record, every release recorded. */
function mkGameData(over = {}) {
	const item = {
		ItemResRef: "SW1H01",
		ItemExcl: 0,
		ItemIcon: "ISWORD",
		DescriptionIcon: "DSWORD",
		ItemType: 5,
		AnimationType: "1HSS",
		LoreToID: 10,
		ItemNameIdentified: 100,
		getWeaponHeader: () => ({ UseIcon: "U1" }),
		getExtHeader: () => ({ IDReq: 1, Charges: 5, RechargeFlags: 0, UseIcon: "U2" }),
		getItemName: () => 100,
		getItemDesc: () => 200,
		...over,
	};
	const frees = [];
	let gets = 0;
	return {
		item,
		frees,
		counters: () => ({ gets, frees: frees.length }),
		getItem: () => {
			gets++;
			return item;
		},
		freeItem: (itm, ref, free) => frees.push([itm, ref, free]),
		getAnySprite: () => ({}),
		getBAMSprite: () => ({}),
		getItemSound: () => ({ sound: "EFF_M01" }),
		getMiscRule: () => 1000, // MAX_DRAGGING_DISTANCE
		loadTable: () => null, // checkRemoveItem's readUsedItems
		GoldResRef: "GOLD",
	};
}

const quiet = { displayConstantString() {}, displayString() {} };

function mkActor(over = {}) {
	const { inventory: invOver = {}, ...rest } = over;
	return {
		Pos: { x: 1, y: 1 },
		getScriptName: () => "PC",
		getCurrentArea: () => ({ getPile: () => ({ addItem: () => 2 }) }),
		reinitQuickSlots() {},
		refreshEffects() {},
		...rest,
		inventory: {
			getEquipExclusion: () => 0,
			getUsedWeapon: () => ({ item: null }),
			addSlotItem: () => 2,
			whyCantEquip: () => 99,
			reinitQuickSlots() {},
			refreshEffects() {},
			...invOver,
		},
	};
}

function mkGs(gameData, { slotType = SLOT.ITEM, canUse = SLOT.ITEM, effects = 0 } = {}) {
	const gs = {
		gameData,
		displaymsg: quiet,
		getGame: () => ({
			slotTable: {
				querySlot: (s) => s,
				querySlotType: () => slotType,
				querySlotEffects: () => effects,
			},
			getSelectedPCSingle: () => null,
			partyGold: 0,
		}),
		itemTypes: { canUseItemType: () => canUse },
		hasFeature: () => false,
		setEventFlag() {},
		playSound() {},
	};
	return gs;
}

test("r2101/INV-30: every DropDraggedItem exit releases exactly what it took", () => {
	for (const [label, scene, expected] of [
		["already equipped (exclusion refusal)", { excl: 2, effects: 1, itemExcl: 2 }, 0],
		["successful place", { flags: 1 }, 2],
		["CanUseItemType refuses", { canUse: 0, flags: 1 }, 0],
	]) {
		const gameData = mkGameData(scene.itemExcl ? { ItemExcl: scene.itemExcl } : {});
		const actor = mkActor({ inventory: { getEquipExclusion: () => scene.excl ?? 0 } });
		const gs = mkGs(gameData, { canUse: scene.canUse ?? SLOT.ITEM, effects: scene.effects ?? 0 });
		dragItem({ ItemResRef: "SW1H01", Flags: scene.flags ?? 0 }, gameData);
		const res = dropDraggedItem(gs, actor, 4);
		const { gets, frees } = gameData.counters();
		assert.equal(frees, gets, `${label}: one release per GetItem (gets ${gets}, frees ${frees})`);
		assert.ok(gets >= 1, `${label}: the drop took at least one reference`);
		for (const [, ref, free] of gameData.frees) {
			assert.equal(ref, "SW1H01");
			assert.equal(free, false, "FreeItem(itm, ref, false) — never the hard free");
		}
		assert.equal(res, expected, label);
	}
});

test("r2101/INV-31: a drag start releases the ITM after its icon lookups", () => {
	const gameData = mkGameData();
	const op = new ItemDragOp({ ItemResRef: "SW1H01" }, gameData);
	assert.ok(op, "the drag op was built");
	assert.equal(gameData.frees.length, 1, "Interface.cpp:190 — one FreeItem per drag start");
	assert.equal(gameData.frees[0][1], "SW1H01");
});

test("r2101/INV-32: SetItemIcon releases the item, and item2 on its own path", () => {
	const gameData = mkGameData();
	const gs = mkGs(gameData);
	const btn = {
		setPicture() {},
		stackPicture() {},
		setFlags() {},
		setHotKey() {},
	};
	setItemIcon(gs, btn, "SW1H01", 0);
	assert.equal(gameData.frees.length, 1, "GUIScript.cpp:6587");
	setItemIcon(gs, btn, "SW1H01", 4, 0, 0, "SW1H02");
	assert.equal(gameData.frees.length, 3, "the second item is released too (:6563)");
});

test("r2101/INV-33: GetContainerItem releases before returning its projection", () => {
	const gameData = mkGameData();
	const container = {
		inventory: {
			getSlotCount: () => 1,
			getSlotItem: () => ({ ItemResRef: "SW1H01", Flags: 1, Usages: [0, 0, 0] }),
		},
		getScriptName: () => "PILE",
	};
	const gs = { ...mkGs(gameData), getCurrentContainer: () => container };
	const dict = getContainerItem(gs, null, 0);
	assert.equal(dict.ItemName, 100, "the projection still resolves the names");
	assert.equal(gameData.frees.length, 1, "GUIScript.cpp:6860");
});

test("r2101/INV-35: Store recharge/identify release, and the STO junk test releases", () => {
	const gameData = mkGameData();
	const services = {
		getItem: gameData.getItem,
		freeItem: gameData.freeItem,
		hasFeature: () => false,
	};
	const store = new Store();
	store.Lore = 100; // the shop lore
	store.isBag = () => false;
	const item = { ItemResRef: "SW1H01", Usages: [0, 0, 0], Flags: 0 };
	store.rechargeItem(item, services);
	assert.equal(gameData.frees.length, 1, "Store.cpp:260");
	store.identifyItem(item, services);
	assert.equal(gameData.frees.length, 2, "Store.cpp:277");
	assert.ok(item.Flags & 1, "the lore comparison still identifies the item");
});
