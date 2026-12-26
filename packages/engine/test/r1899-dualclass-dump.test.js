// r1899 — `DumpUnusableItems` (DualClass.py:126–147, called from the Done press at :238).
// It was missing from the port entirely: after a dual-class switch the gear the NEW class
// cannot use stayed equipped and kept granting its bonuses. This pins the law that replaces
// that hole.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { ASI, IE_INV_ITEM, SLOT } from "../src/core/Inventory.js";
import { dumpUnusableItems } from "../src/GUIScripts/DualClass.js";

const lines = [];
addLogWriter({
	writeLogMessage(msg) {
		if (msg.owner === "DualClass") lines.push([msg.level, msg.message]);
	},
	flush() {},
});
// Logging.cpp:28–36 — no Logger exists until ToggleLogging creates one.
toggleLogging(true);
const taken = () => lines.splice(0, lines.length);
function withDebug(run) {
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.DEBUG);
	try {
		return run();
	} finally {
		setMainLogLevel(previous);
	}
}

const SWORD = { ItemResRef: "SW1H01", Usages: [1, 0, 0], Flags: IE_INV_ITEM.IDENTIFIED };

/**
 * One authored equipment slot (`slotType`) holding `item`, plus a full inventory when
 * `inventoryFull`, and the two drop targets: `-3` adds to the inventory, `-2` to the pile.
 */
function harness({
	slotType = 0x0008 /* SLOT_WEAPON */,
	item = SWORD,
	usable = false,
	inventoryFull = false,
} = {}) {
	const deposits = [];
	const drops = [];
	const globals = [];
	const inventory = {
		getSlotItem: (id) => (id === 1 ? item : null),
		unEquipItem: () => true,
		removeItem: () => item,
		getEquipExclusion: () => 0,
		getUsedWeapon: () => ({ item: null }),
		whyCantEquip: () => 0,
		addSlotItem: (si, target) => {
			deposits.push([si.ItemResRef, target]);
			if (target === -3) return inventoryFull ? ASI.FAILED : ASI.SUCCESS;
			return ASI.SUCCESS;
		},
	};
	const table = {
		slots: Array.from({ length: 6 }, () => ({})),
		querySlot: (i) => i,
		querySlotEffects: () => 0,
		querySlotType: (i) => (i === 1 ? slotType : 0),
		querySlotID: () => 0,
		querySlotTip: () => 0,
		querySlotFlags: () => 0,
		querySlotResRef: () => "SW1H01",
	};
	const gs = {
		game: {
			slotTable: table,
			getSelectedPCSingle: () => pc,
			getPartySize: () => 1,
			findPC: () => pc,
			addGold: () => {},
		},
		getGame: () => gs.game,
		getVar: () => 0,
		gameData: {
			getItemSound: () => null,
			freeItem: () => {},
			GoldResRef: "GOLD",
			getItem: () => ({
				ItemIcon: "ISW1H01",
				AnimationType: "",
				MaxStackAmount: 1,
				ItemType: 0,
				ItemExcl: 0,
				getWeaponHeader: () => null,
				getExtHeader: () => null,
			}),
			getMiscRule: () => 0,
			getAnySprite: (ref) => ({ ref, Frame: { x: 0, y: 0, w: 8, h: 8 } }),
			loadTable: () => null,
			exists: () => false,
		},
		// The slot-type law serves two callers: the usability test (an equipment slot answers 0
		// when the new class cannot use the item) and `DropDraggedItem(-3)`'s own check, which
		// asks for the *inventory* type and would refuse the drop if that answered 0 too.
		itemTypes: {
			canUseItemType: (slotType) =>
				usable || slotType === -1 || slotType & SLOT.INVENTORY ? SLOT.INVENTORY : 0,
			checkItemType: () => false,
		},
		displaymsg: { displayStringRef() {}, displayConstantString() {}, getColor: () => 0 },
		// CanMoveItem (GUIScript.cpp:9407) asks for the gold check; 0 keeps the item path.
		hasFeature: () => 0,
		setEventFlag() {},
	};
	const pc = {
		InParty: 1,
		Pos: { x: 0, y: 0 },
		getScriptName: () => "PC1",
		refreshEffects() {},
		reinitQuickSlots() {},
		inventory,
		getCurrentArea: () => ({
			getPile: () => ({
				addItem: (ci) => {
					drops.push(ci.ItemResRef);
					return ASI.SUCCESS;
				},
				inventory: { getSlotCount: () => 0, getSlotItem: () => null },
			}),
		}),
	};
	const svc = { gs, gameType: "bg2ee", SetGlobal: (a, b, c) => globals.push([a, b, c]) };
	return { pc, svc, deposits, drops, globals };
}

test("an equipped item the new class cannot use is pushed into the inventory (:141–144)", () => {
	const h = harness({ usable: false });
	dumpUnusableItems(h.pc, h.svc);
	assert.deepEqual(h.deposits, [["SW1H01", -3]], "one drop at -3, inventory slots only");
	assert.deepEqual(h.drops, [], "it fit, so nothing went to the ground");
});

test("a full inventory sends the item to the ground instead (:144–146)", () => {
	const h = harness({ usable: false, inventoryFull: true });
	taken();
	dumpUnusableItems(h.pc, h.svc);
	assert.deepEqual(h.deposits, [["SW1H01", -3]], "the -3 attempt still happens first");
	assert.deepEqual(h.drops, ["SW1H01"], "then the -2 fallback");
	const line = taken().find(([, text]) => /dropping it to the ground/.test(text));
	assert.ok(line, "the fallback is reported (rule 12)");
	assert.equal(line[0], LogLevel.MESSAGE);
});

test("an item the new class CAN use stays equipped (:138)", () => {
	const h = harness({ usable: true });
	dumpUnusableItems(h.pc, h.svc);
	assert.deepEqual(h.deposits, []);
	assert.deepEqual(h.drops, []);
});

test("only the twelve equipment types are visited — carried inventory is never dumped", () => {
	// SLOT.INVENTORY (0x8000) is a carried slot; an unusable item there must be left alone.
	// The harness's slot 1 answers `slotType`, so the type list is what decides.
	const carried = harness({ slotType: SLOT.INVENTORY, usable: false });
	dumpUnusableItems(carried.pc, carried.svc);
	assert.deepEqual(carried.deposits, [], "the carried inventory is not in DumpUnusableItems' list");
});

test("every listed equipment type is visited, quiver included (:129)", () => {
	for (const type of [
		SLOT.ARMOUR,
		SLOT.SHIELD,
		SLOT.HELM,
		SLOT.RING,
		SLOT.CLOAK,
		SLOT.BOOT,
		SLOT.AMULET,
		SLOT.GLOVE,
		SLOT.BELT,
		SLOT.ITEM,
		SLOT.WEAPON,
		SLOT.QUIVER,
	]) {
		const h = harness({ slotType: type, usable: false });
		dumpUnusableItems(h.pc, h.svc);
		assert.deepEqual(h.deposits, [["SW1H01", -3]], `slot type ${type} is dumped`);
	}
});

test("a slot type with nothing in it is skipped without touching the actor", () => {
	const h = harness({ usable: false });
	// Slot 1 is of type 0, which matches none of the twelve masks.
	const table = h.svc.gs.game.slotTable;
	table.querySlotType = () => 0;
	dumpUnusableItems(h.pc, h.svc);
	assert.deepEqual(h.deposits, []);
});
