// r1892 — the cursed-berserk drop law (InventoryCommon.py:155–158):
//
//   # drop item if it caused us to disable the inventory view
//   # (example: cursed berserking sword)
//   if GemRB.GetPlayerStat (pc, IE_STATE_ID) & (STATE_BERSERK) and GemRB.IsDraggingItem ():
//       GemRB.DropDraggedItem (pc, -3)
//
// The law only exists because a *swap* can leave an item on the cursor: the berserking
// sword lands in the slot, its equip effect sets STATE_BERSERK, and the weapon it
// displaced is still being dragged — so the cursor item is pushed into the inventory
// (`-3`: inventory slots only, never the equippable ones) instead of staying on a
// cursor the now-disabled inventory page can no longer serve.
//
// This drives the real `onDragItem` → `DropDraggedItem` chain (GUIScript.cpp:9443–9615,
// including its swap arm) over a fake actor/slot table, so the pin is the whole law and
// not a stub: the deposits recorded below are the calls the ported binding makes.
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
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { dragItem, releaseDraggedItem } from "../src/core/Interface.js";
import { ASI, IE_INV_ITEM, SLOT } from "../src/core/Inventory.js";
import { onDragItem } from "../src/GUIScripts/InventoryCommon.js";
import { HCStrings } from "../src/includes/strrefs.js";
import { isDraggingItem } from "../src/plugins/GUIScript/GUIScript.js";

const lines = [];
addLogWriter({
	writeLogMessage(msg) {
		if (msg.owner === "GUIScript") lines.push(msg.message);
	},
	flush() {},
});
// Logging.cpp:28–36 — no Logger exists until ToggleLogging creates one.
toggleLogging(true);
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
const AXE = { ItemResRef: "AX1H01", Usages: [1, 0, 0], Flags: IE_INV_ITEM.IDENTIFIED };

/**
 * `svc` for OnDragItem over a one-slot inventory:
 *  - slot `slot` is an authored inventory slot holding `AXE`,
 *  - the first deposit into it fails (the slot is taken), which sends
 *    `DropDraggedItem` down its swap arm: unequip `AXE` and retry,
 *  - the retry succeeds, so the cursor carries `AXE` afterwards,
 *  - `berserkAfterEquip` models the berserking sword's equip effect: the state only
 *    reads STATE_BERSERK once the deposit has gone in, which is exactly the ordering
 *    the law depends on (`:155` reads the stat *after* `:145`'s drop).
 *
 * No `PCStats`: `GetSlotType` hides a quick-weapon slot's resref when the actor has
 * `PCStats` and the slot is unassigned (`GUIScript.cpp:5680–5690`), and an empty resref
 * sends `OnDragItem` down its "slot takes no items" refusal instead of the drop.
 */
function harness({ berserkAfterEquip = true, slot = 1 } = {}) {
	const deposits = [];
	const stateReads = [];
	const globals = [];
	let equipped = false;
	const item = () => ({
		ItemIcon: "ISW1H01",
		AnimationType: "",
		MaxStackAmount: 1,
		ItemType: 0,
		extHeaders: [],
		ItemExcl: 0,
		getWeaponHeader: () => null,
		getExtHeader: () => null,
	});
	const table = {
		slots: Array.from({ length: 40 }, () => ({})),
		querySlot: (i) => i,
		querySlotEffects: () => 0,
		querySlotType: () => SLOT.INVENTORY,
		querySlotID: () => 2,
		querySlotTip: () => 0,
		querySlotFlags: () => 0,
		querySlotResRef: () => "SW1H01",
	};
	const gs = {
		game: { slotTable: table, getSelectedPCSingle: () => pc, getPartySize: () => 1 },
		getGame: () => gs.game,
		getVar: () => 0,
		gameData: {
			getItemSound: () => null,
			freeItem: () => {},
			GoldResRef: "GOLD",
			getItem: () => item(),
			getAnySprite: (ref) => ({ ref, Frame: { x: 0, y: 0, w: 8, h: 8 } }),
			getMiscRule: () => 0,
			loadTable: () => null,
			exists: () => false,
		},
		// The slot laws' per-family usability table (Inventory.cpp CanUseItemType).
		itemTypes: { canUseItemType: () => SLOT.INVENTORY, checkItemType: () => false },
		displaymsg: { displayStringRef() {}, displayConstantString() {}, getColor: () => 0 },
		setEventFlag() {},
	};
	const pc = {
		InParty: 1,
		Pos: { x: 0, y: 0 },
		getScriptName: () => "PC1",
		refreshEffects() {},
		reinitQuickSlots() {},
		getStat: (stat) => {
			if (stat !== IE.IE_STATE_ID) return 0;
			// Record how many deposits had happened when the state was read.
			stateReads.push(deposits.length);
			return equipped ? IE.STATE_BERSERK : 0;
		},
		inventory: {
			getSlotItem: (s) => (s === slot ? AXE : null),
			unEquipItem: (s) => s === slot,
			removeItem: (s) => (s === slot ? AXE : null),
			getEquipExclusion: () => 0,
			getUsedWeapon: () => ({ item: null }),
			whyCantEquip: () => HCStrings.count,
			addSlotItem: (si, target) => {
				deposits.push([si.ItemResRef, target]);
				if (target === -3) return ASI.SUCCESS; // there is inventory room
				// The authored slot is taken on the first try; the swap retry succeeds.
				const intoSlot = deposits.filter(([, t]) => t === slot).length;
				if (intoSlot === 1) return ASI.FAILED;
				equipped = berserkAfterEquip;
				return ASI.SUCCESS;
			},
		},
	};
	const svc = {
		gs,
		gameType: "bg2ee",
		GameGetSelectedPCSingle: () => pc,
		inCombat: () => false,
		SetGlobal: (name, area, value) => globals.push([name, area, value]),
		refresh: () => {},
		hasResource: () => true,
	};
	return { svc, gs, pc, deposits, stateReads, globals };
}

test("the berserk drop pushes the swapped-out item into the inventory (:155–158)", () => {
	const h = harness();
	dragItem(SWORD, h.gs.gameData);
	assert.equal(isDraggingItem(h.gs), true, "the sword is on the cursor");
	withDebug(() => onDragItem(h.svc, { value: 1 }));
	// The swap: slot deposit fails, AXE is unequipped, the retry puts the sword in.
	assert.deepEqual(h.deposits.slice(0, 2), [
		["SW1H01", 1],
		["SW1H01", 1],
	]);
	// The law's third deposit: the displaced axe goes to -3 (inventory, not equipment).
	assert.deepEqual(h.deposits[2], ["AX1H01", -3]);
	assert.equal(h.deposits.length, 3, "exactly one berserk drop");
	assert.equal(isDraggingItem(h.gs), false, "the cursor is empty again");
	// The state is read after the deposit, not before — a sword that sets BERSERK while
	// equipping is caught only in that order (:145 drop, then :155 stat read).
	assert.deepEqual(h.stateReads, [2], "the stat read saw both slot deposits");
});

test("without BERSERK the swapped-out item stays on the cursor (:157)", () => {
	const h = harness({ berserkAfterEquip: false });
	dragItem(SWORD, h.gs.gameData);
	withDebug(() => onDragItem(h.svc, { value: 1 }));
	assert.deepEqual(h.deposits, [
		["SW1H01", 1],
		["SW1H01", 1],
	]);
	assert.equal(isDraggingItem(h.gs), true, "a plain swap leaves the old item dragged");
	assert.deepEqual(h.stateReads, [2], "the law still asks the state — and gets 0");
	releaseDraggedItem(h.gs.gameData);
});

test("a berserk state without a live drag drops nothing extra (:157)", () => {
	// No cursor item at all: the handler lifts AXE instead (the drag's first arm), and
	// the berserk check never sees a drag, so nothing is pushed into the inventory.
	const h = harness();
	withDebug(() => onDragItem(h.svc, { value: 1 }));
	assert.deepEqual(h.deposits, [], "nothing was dropped: there was nothing dragged");
	assert.equal(isDraggingItem(h.gs), true, "AXE was lifted instead");
	releaseDraggedItem(h.gs.gameData);
});
