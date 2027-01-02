// SPDX-License-Identifier: GPL-2.0-or-later
// r1889 — the split (item amount) dialog's module state: `ItemAmountWindow`, `UsedSlot`
// and `StackAmount` (InventoryCommon.py:19,671–679) and the two laws that hang off them:
//   INV-20  `OnDragItem` must refuse to run while the dialog is up (:83–85);
//   INV-21  `OpenItemAmountWindow`/`DragItemAmount` redraw the source slot (UpdateSlot,
//           :681, :201) instead of repainting the whole page, and the Done press closes
//           the window (:211).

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
import { ControlAction } from "../src/core/GUI/Control.js";
import { WindowAction } from "../src/core/GUI/Window.js";
// The engine's own drag store (Interface.cpp) — installs a drag op headlessly.
import { dragItem } from "../src/core/Interface.js";
import { ASI, SLOT } from "../src/core/Inventory.js";
import {
	onDragItem,
	openItemAmountWindow as openAmount,
} from "../src/GUIScripts/InventoryCommon.js";
import {
	dropDraggedItem,
	getSlotType,
	isDraggingItem,
} from "../src/plugins/GUIScript/GUIScript.js";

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
const taken = () => lines.splice(0, lines.length);

/** A control that records the last text/state and the bound press handler. */
function fakeControl() {
	return {
		text: "",
		state: null,
		flags: 0,
		fn: null,
		setText(t) {
			this.text = t;
		},
		setState(s) {
			this.state = s;
		},
		setFlags() {},
		setPicture() {},
		stackPicture() {},
		setColor() {},
		// View.setFrameSize — what upstream's SetSize is (GUIClasses.py:112–116); CHU-40: the old
		// fake's `setSize` hid that no View has one
		setFrameSize(size) {
			this.size = size;
		},
		setTooltip() {},
		setAction(type, fn) {
			if (type === ControlAction.Click || type === ControlAction.CustomAction) this.fn = fn;
		},
		setActionInterval() {},
		makeDefault() {
			return this;
		},
		makeEscape() {
			return this;
		},
		queryText() {
			return this.text;
		},
	};
}

/**
 * One inventory page plus a split dialog source. `stack` items sit in slot 1, and the
 * `updateSlot` seam is stubbed by counting the redraws the law asks for.
 */
function harness({
	stack = 6,
	maxStack = 10,
	gameType = "bg2ee",
	classId = 2,
	effects = 0,
	berserk = false,
	resRef = "",
} = {}) {
	const controls = new Map();
	const displays = [];
	const redraws = [];
	const closes = [];
	const windows = [];
	const svc = {
		gameType,
		GameGetSelectedPCSingle: () => ({ InParty: 1 }),
		getString: (ref) => `s${ref}`,
		refresh: () => redraws.push("page"),
		updateSlot: (s, sl) => redraws.push(sl),
		SetGlobal: () => {},
		// InventoryCommon.py:92 — the combat law is the EvaluateString trigger (r2095).
		evaluateString: (text) => text === "ActuallyInCombat()" && false,
		loadWindow: (id) => {
			const win = {
				id,
				closed: false,
				handlers: {},
				getControl(cid) {
					if (!controls.has(cid)) controls.set(cid, fakeControl());
					return controls.get(cid);
				},
				setFlags() {},
				setEventHandler(action, fn) {
					win.handlers[action] = fn;
				},
				close() {
					win.closed = true;
					closes.push(id);
					win.handlers[WindowAction.Closed]?.();
				},
				setEventProxy() {},
				displayModal() {},
				setFocused() {},
			};
			windows.push(win);
			return win;
		},
		gs: {
			gameData: {
				getItemSound: () => null,
				freeItem: () => {},
				getItem: () => ({
					ItemResRef: "POTN01",
					MaxStackAmount: maxStack,
					ItemType: 9,
					extHeaders: [],
					DescriptionIcon: "IPOTN01",
					ItemIcon: "IPOTN01",
					getWeaponHeader: () => null,
					getExtHeader: () => null,
					getItemName: () => "potion",
					getItemDesc: () => 4000,
				}),
				getAnySprite: (ref) => ({ ref, Frame: { x: 0, y: 0, w: 8, h: 8 } }),
				exists: () => false,
				loadTable: () => null,
				getMiscRule: () => 0,
				GoldResRef: "GOLD",
			},
			game: {
				slotTable: {
					slots: Array.from({ length: 54 }, () => ({})),
					querySlot: (i) => i,
					querySlotEffects: () => effects,
					querySlotType: () => SLOT.INVENTORY,
					querySlotID: () => 0,
					querySlotTip: () => 0,
					querySlotFlags: () => 0,
					querySlotResRef: () => resRef,
				},
				getSelectedPCSingle: () => pc,
				getPartySize: () => 1,
				findPC: () => pc,
			},
			getGame() {
				return this.game;
			},
			getVar: () => 0,
			itemTypes: { checkItemType: () => false, canUseItemType: () => SLOT.ALL },
			displaymsg: {
				displayStringRef: (ref) => displays.push(ref),
				displayConstantString: () => {},
			},
			hasFeature: () => 0,
			setEventFlag() {},
		},
	};
	const pc = {
		InParty: 1,
		Pos: { x: 0, y: 0 },
		getScriptName: () => "PC1",
		refreshEffects() {},
		reinitQuickSlots() {},
		inventory: {
			getSlotItem: () => ({ ItemResRef: "POTN01", Usages: [stack, 0, 0], Flags: 0 }),
			removeItem: () => ({ ItemResRef: "POTN01", Usages: [1, 0, 0], Flags: 0 }),
			unEquipItem: () => ({ ItemResRef: "POTN01", Usages: [1, 0, 0], Flags: 0 }),
			addSlotItem: () => ASI.SUCCESS,
			getEquipExclusion: () => 0,
			getUsedWeapon: () => ({ item: null }),
		},
		PCStats: { getHeaderForSlot: () => 0 },
		getQuickSlot: () => 0xffff,
		getAbilityBonus: () => 0,
		getStat: (stat) => {
			if (stat === IE.IE_CLASS) return classId;
			if (stat === IE.IE_STATE_ID) return berserk ? IE.STATE_BERSERK : 0;
			return 0;
		},
	};
	svc.gs.getGame = () => svc.gs.game;
	svc.GameGetSelectedPCSingle = () => pc;
	return { svc, pc, redraws, closes, windows, controls, displays };
}

test("INV-20: OnDragItem refuses while the split dialog is up, and runs again once closed", () => {
	const h = harness({ stack: 6 });
	withDebug(() => openAmount(h.svc, { value: 1 }, false));
	taken();
	withDebug(() => onDragItem(h.svc, { value: 1 }));
	assert.match(taken()[0] ?? "", /OnDragItem ignored: the item amount window is open/);
	assert.deepEqual(h.closes, [], "the guard returns before any slot work");

	// Closing clears the guard (ItemAmountWindowClosed, :664–670), and the handler now
	// reaches the ordinary slot law: an empty slot is its first refusal.
	h.windows.at(-1).close();
	h.pc.inventory.getSlotItem = () => null;
	taken();
	withDebug(() => onDragItem(h.svc, { value: 1 }));
	const after = taken().join("\n");
	assert.doesNotMatch(after, /ignored/);
	assert.match(after, /OnDragItem: slot 1 is empty/);
});

test("INV-21: the split dialog seeds half the stack and paints no page refresh", () => {
	const h = harness({ stack: 7 });
	openAmount(h.svc, { value: 1 }, false);
	assert.deepEqual(h.redraws, [], "nothing is dragging, so no UpdateSlot runs (:680)");
	const edit = h.controls.get(6);
	assert.equal(edit.text, "3", "StackAmount // 2 (:724)");
	// The globals are module state (a Python global upstream): close the dialog so the
	// next test starts with `ItemAmountWindow = None`.
	h.windows.at(-1).close();
});

test("CHU-40: IWD2's split dialog sizes the amount field 40×40 (InventoryCommon.py:721–723)", () => {
	const h = harness({ stack: 7, gameType: "iwd2" });
	h.svc.isIWD2 = true; // boot spreads the GameCheck flags into the svc (boot/gui-script-services.js:167)
	openAmount(h.svc, { value: 1 }, false);
	const edit = h.controls.get(6);
	assert.deepEqual([edit.size?.w, edit.size?.h], [40, 40]);
	assert.equal(edit.text, "3");
	h.windows.at(-1).close();
});

test("INV-21: Done drags the typed amount and closes the window", () => {
	const h = harness({ stack: 6 });
	withDebug(() => openAmount(h.svc, { value: 1 }, false));
	const edit = h.controls.get(6);
	edit.text = "4";
	const done = h.controls.get(2).fn;
	assert.ok(done, "the Done button is bound");
	done();
	assert.deepEqual(h.closes, [4], "the split window closed (:211)");
	// The guard is released by the close hook: park the split's cursor item and the
	// handler reaches the slot law's first refusal (an empty slot) again.
	withDebug(() => dropDraggedItem(h.svc.gs, h.pc, -3));
	h.pc.inventory.getSlotItem = () => null;
	taken();
	withDebug(() => onDragItem(h.svc, { value: 1 }));
	const after = taken().join("\n");
	assert.doesNotMatch(after, /ignored/);
	assert.match(after, /OnDragItem: slot 1 is empty/);
});

test("INV-21: the steppers clamp to [1, StackAmount] like Increase/DecreaseStackAmount", () => {
	const h = harness({ stack: 4 });
	openAmount(h.svc, { value: 1 }, false);
	const edit = h.controls.get(6);
	const up = h.controls.get(3).fn;
	const down = h.controls.get(4).fn;
	up();
	assert.equal(edit.text, "3", "2 + 1");
	up();
	up();
	assert.equal(edit.text, "4", "clamped at the stack size");
	down();
	assert.equal(edit.text, "3");
	for (let i = 0; i < 6; i++) down();
	assert.equal(edit.text, "1", "clamped at 1");
	// `int("0" + Amount)`: an empty field is 0, so "+" gives 1 (the port used to read it
	// as 1 and give 2), and "-" from 0 floors at 1.
	edit.setText("");
	up();
	assert.equal(edit.text, "1", 'int("0") + 1');
	edit.setText("0");
	down();
	assert.equal(edit.text, "1", "Decrease floors at 1");
	h.windows.at(-1).close();
});

test("A non-stackable item never opens the dialog", () => {
	// MaxStackAmount 1 is the "is it stackable at all?" exit (:694–695). A stackable item of a
	// single unit is a *different* exit that still owes UpdateSlot (:701–703, r2112 DRAG22-F3),
	// pinned in r2112-round22-pins.test.js; this harness has no WIN_INV view for it to paint.
	const h = harness({ stack: 1, maxStack: 1 });
	openAmount(h.svc, { value: 1 }, false);
	assert.equal(h.windows.length, 0);
	assert.deepEqual(h.redraws, [], "no redraw on this exit");
});

test("OnDragItem's monk check refuses the offhand and shows 61355 (:105–110)", () => {
	const h = harness({ classId: 20, effects: 6 });
	dragItem({ ItemResRef: "POTN01", Usages: [1, 0, 0], Flags: 0 }, h.svc.gs.gameData);
	assert.equal(isDraggingItem(h.svc.gs), true, "the drag op is installed");
	const slotType = getSlotType(h.svc.gs, 1, h.pc);
	assert.equal(slotType.Effects, 6, "TYPE_OFFHAND");
	assert.equal(h.pc.getStat(IE.IE_CLASS), 20, "the monk class id");
	withDebug(() => onDragItem(h.svc, { value: 1 }));
	assert.deepEqual(h.displays, [61355], "the monk refusal string");
	assert.equal(isDraggingItem(h.svc.gs), true, "the item never landed");
});
