// r1884 — two `OnDragItem` laws (InventoryCommon.py:80–159): the armour-in-combat
// refusal is per game family (:91–104 — only BG2/EE 62024, BGEE 24169 and PSTEE 68554
// ship a message; a family without one may swap) and the PST disguise bookkeeping after
// a drop (:140–148 — the dustman robe sets APPEARANCE 2 and repaints the paperdoll
// through the installed selection handler).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { dragItem, releaseDraggedItem } from "../src/core/Interface.js";
import { IE_INV_ITEM, SLOT } from "../src/core/Inventory.js";
import { setSelectionChangeHandler } from "../src/GUIScripts/GUICommonWindows.js";
import { applyDisguiseAfterDrop, onDragItem } from "../src/GUIScripts/InventoryCommon.js";
import { isDraggingItem } from "../src/plugins/GUIScript/GUIScript.js";

const DRAG = { ItemResRef: "DUSTROBE", Usages: [1, 0, 0], Flags: IE_INV_ITEM.IDENTIFIED };
const SWORD = { ItemResRef: "SW1H01", Usages: [1, 0, 0], Flags: IE_INV_ITEM.IDENTIFIED };

/**
 * `svc`/`gs` for OnDragItem: one authored target slot (`type`, `resref`), an optional
 * item in it, and a combat flag.
 */
function harness({
	gameType = "bg2ee",
	type = SLOT.ARMOUR,
	resref = "ARMOR",
	item = null,
	inCombat = false,
} = {}) {
	const strings = [];
	const globals = [];
	const table = {
		slots: Array.from({ length: 40 }, () => ({})),
		querySlot: (i) => i,
		querySlotEffects: () => 0,
		querySlotType: () => type,
		querySlotID: () => 2,
		querySlotTip: () => 0,
		querySlotFlags: () => 0,
		querySlotResRef: () => resref,
		findSlot: (i) => i,
	};
	const gs = {
		game: { slotTable: table },
		getGame: () => gs.game,
		getVar: () => 0,
		getString: (ref) => `<${ref}>`,
		gameData: {
			getItemSound: () => null,
			freeItem: () => {},
			getItem: () => ({ ItemIcon: "ISW1H01", AnimationType: "", MaxStackAmount: 1, ItemType: 0 }),
			getAnySprite: (ref) => ({ ref, Frame: { x: 0, y: 0, w: 10, h: 10 } }),
			getBAMSprite: () => null,
			// item_use.2da: empty, so no "used item" blocking rules exist.
			loadTable: () => null,
		},
		itemTypes: { canUseItemType: () => 0, checkItemType: () => false },
		displaymsg: { displayStringRef: (ref) => strings.push(ref) },
		setEventFlag: () => {},
	};
	const pc = {
		inventory: {
			getSlotItem: () => item,
			getEquippedSlot: () => 999,
			unEquipItem: () => true,
			// TryToUnequip hands the removed CREItem to the drag op.
			removeItem: () => item,
		},
		PCStats: { QuickWeaponSlots: [], getHeaderForSlot: () => -1 },
		getStat: () => 0,
		getQuickSlot: () => 0,
		getScriptName: () => "PC1",
		refreshEffects: () => {},
		reinitQuickSlots: () => {},
	};
	const svc = {
		gs,
		gameType,
		GameGetSelectedPCSingle: () => pc,
		getFont: () => ({}),
		// InventoryCommon.py:92 — `GemRB.EvaluateString ("ActuallyInCombat()", True)`: the
		// fake answers that trigger and reports any other, so a drifted call fails.
		evaluateString: (text) => {
			assert.equal(text, "ActuallyInCombat()");
			return inCombat;
		},
		SetGlobal: (name, area, value) => globals.push([name, area, value]),
		refresh: () => {},
	};
	return { svc, gs, pc, strings, globals };
}

test("OnDragItem: BG2/EE refuses an armour swap in combat with 62024 (:95–100)", () => {
	const bg2 = harness({ inCombat: true, item: SWORD });
	onDragItem(bg2.svc, { value: 2 });
	assert.deepEqual(bg2.strings, [62024]);
	assert.equal(isDraggingItem(bg2.gs), false, "nothing was picked up");

	// BGEE and PSTEE have their own refs.
	for (const [gameType, ref] of [
		["bgee", 24169],
		["pstee", 68554],
	]) {
		const other = harness({ gameType, inCombat: true, item: SWORD });
		onDragItem(other.svc, { value: 2 });
		assert.deepEqual(other.strings, [ref], gameType);
	}
});

test("OnDragItem: a family with no message (IWD1/IWD2) may swap armour in combat (:101–104)", () => {
	for (const gameType of ["iwd1", "iwd2"]) {
		const iwd = harness({ gameType, inCombat: true, item: SWORD });
		onDragItem(iwd.svc, { value: 2 });
		assert.deepEqual(iwd.strings, [], `${gameType} shows no refusal`);
		assert.equal(isDraggingItem(iwd.gs), true, `${gameType} lifts the armour instead`);
		releaseDraggedItem(iwd.gs.gameData);
	}
});

test("OnDragItem: out of combat the armour is lifted, not refused (:91)", () => {
	const calm = harness({ inCombat: false, item: SWORD });
	onDragItem(calm.svc, { value: 2 });
	assert.deepEqual(calm.strings, []);
	assert.equal(isDraggingItem(calm.gs), true);
	releaseDraggedItem(calm.gs.gameData);
});

test("ApplyDisguiseAfterDrop: the dustman robe in slot 2 sets APPEARANCE 2 and repaints (:140–145)", () => {
	const { svc, globals } = harness({ gameType: "pst" });
	const calls = [];
	setSelectionChangeHandler(() => calls.push("repaint"), svc);
	svc.gameGetFirstSelectedPC = () => null;

	applyDisguiseAfterDrop(svc, 2, DRAG, { AnimationType: "" });
	assert.deepEqual(globals, [["APPEARANCE", "GLOBAL", 2]]);
	assert.deepEqual(calls, ["repaint"], "the installed handler ran, not SelectionChanged()");
	setSelectionChangeHandler(null, svc);
});

test("ApplyDisguiseAfterDrop: any other animation-typed item below slot 21 clears it (:146–148)", () => {
	const { svc, globals } = harness({ gameType: "pst" });
	applyDisguiseAfterDrop(svc, 5, SWORD, { AnimationType: "S1" });
	assert.deepEqual(globals, [["APPEARANCE", "GLOBAL", 0]]);

	// Slot 21 and above never touch it (the inventory pages start there).
	const high = harness({ gameType: "pst" });
	applyDisguiseAfterDrop(high.svc, 21, SWORD, { AnimationType: "S1" });
	assert.deepEqual(high.globals, []);

	// An item without an animation type leaves it alone too.
	const plain = harness({ gameType: "pst" });
	applyDisguiseAfterDrop(plain.svc, 5, SWORD, { AnimationType: "" });
	assert.deepEqual(plain.globals, []);
});

test("ApplyDisguiseAfterDrop: the robe outside slot 2 is not a disguise (:140)", () => {
	const { svc, globals } = harness({ gameType: "pst" });
	const calls = [];
	setSelectionChangeHandler(() => calls.push("repaint"), svc);
	applyDisguiseAfterDrop(svc, 3, DRAG, { AnimationType: "" });
	assert.deepEqual(globals, [], "no APPEARANCE write from another slot");
	assert.deepEqual(calls, [], "and no repaint");

	// ...but its AnimationType still clears APPEARANCE like any other item.
	applyDisguiseAfterDrop(svc, 3, DRAG, { AnimationType: "DR" });
	assert.deepEqual(globals, [["APPEARANCE", "GLOBAL", 0]]);
	setSelectionChangeHandler(null, svc);
});

test("OnDragItem: the lifted item is the real drag op, not a copy (Interface::DragItem)", () => {
	const lifted = harness({ inCombat: false, item: SWORD });
	onDragItem(lifted.svc, { value: 7 });
	assert.equal(isDraggingItem(lifted.gs), true);
	// dragItem() installs the CREItem itself; GetSlotItem(0,0) reports it back.
	releaseDraggedItem(lifted.gs.gameData);
	assert.equal(isDraggingItem(lifted.gs), false);
	// And a direct install proves the same store the drag reads (sanity on the harness).
	dragItem(SWORD, lifted.gs.gameData);
	assert.equal(isDraggingItem(lifted.gs), true);
	releaseDraggedItem(lifted.gs.gameData);
});
