// r2191 — wave-17 S6 store rows, verified against the oracle:
//   S6-16  the shopping pane's backpack icon is PRESSED only when the backpack has no empty
//          slot left; the port tested the FILLED list for emptiness (tautologically true) and
//          always read PRESSED (GUISTORE.py:1236–1243, `free_slots == 0`).
//   S6-17  `StealPressed` feeds `GetVar("LeftIndex")`, the button's row, to ChangeStoreItem raw
//          (:568–569,1584–1592), so upstream steals another item after a scroll. The port kept
//          that until STEAL-SCROLL-1 (r2215): the marked item is the stolen one.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";

import { SLOT } from "../src/core/Inventory.js";
import { StoreType } from "../src/core/Store.js";
import {
	bindStoreSession,
	bindStoreStealWindow,
	openStoreStealWindow,
} from "../src/GUIScripts/GUISTORE.js";
import {
	Button,
	ButtonState,
	ControlAction,
	getSelectionChangeHandler,
	Label,
	Region,
	ScrollBar,
	WindowManager,
} from "../src/index.js";

function add(window, id, control) {
	control.controlId = id;
	window.addSubview(control);
	return control;
}

/** GUISTORE:6 (steal) on an EE: SWLBTN 4..9, SWRBTN 12..17, bars 10/11, backpack 37. */
function mkStealWindow(windows) {
	const win = windows.createWindow(6, new Region(0, 0, 640, 480));
	const button = (id) => add(win, id, new Button(new Region(0, id, 20, 20)));
	for (const id of [1, 2, 3, 37, 0x10000002, 0x10000027, 0x10000023, 0x0fffffff, 0x10000003])
		button(id);
	for (let i = 0; i < 6; i++) {
		button(4 + i);
		button(12 + i);
		add(win, 0x1000000f + i, new Label(new Region()));
		add(win, 0x10000019 + i, new Label(new Region()));
	}
	for (const id of [10, 11]) add(win, id, new ScrollBar(new Region(0, id, 10, 80)));
	return win;
}

function mkStore({ items = 8 } = {}) {
	const stock = Array.from({ length: items }, (_, i) => ({
		ItemResRef: `ITEM000${i}`,
		Usages: [1],
		Flags: 0,
		AmountInStock: 3,
	}));
	return {
		Name: "SHOP05",
		StoreName: 100,
		Type: StoreType.Store,
		Flags: 1 | 2, // Buy | Sell
		items: stock,
		storeType: 0,
		isBag: () => false,
		getBagDepositRefusal: () => null,
		getRealStockSize: () => stock.length,
		Capacity: 0,
	};
}

function mkSession(store) {
	const calls = [];
	return {
		store,
		// no conditional stock in these fixtures: Store::GetRealStockSize/GetItem(idx, true)
		// answer the whole list (Store.cpp:65–77, :162–180), so the view is the store itself.
		stockView() {
			return this.store.items;
		},
		calls,
		game: { partyGold: 100 },
		sv: {
			getItem: (ref) => ({
				Name: ref,
				ItemResRef: ref,
				ItemType: 20,
				MaxStackAmount: 1,
				Price: 10,
				Flags: 0,
				extHeaders: [],
				getItemName: () => 100,
			}),
		},
		purchasePrice: () => 10,
		salePrice: () => 5,
		saleQuote: () => 5,
		isValidStoreItem: () => 3,
		canSteal: () => true,
		steal: (pc, index) => {
			calls.push({ op: "steal", index });
			return { ok: true };
		},
		buy: () => ({ ok: true }),
		sellSelected: () => ({ ok: true }),
	};
}

/** A backpack of 8 slots: `filled` lists the occupied ones (a null item = empty slot). */
function mkPc(filled = []) {
	const set = new Set(filled);
	return {
		inventory: { getSlotItem: (index) => (set.has(index) ? { ItemResRef: `ITEM${index}` } : null) },
		getName: () => "CHARNAME",
		getStat: () => 40,
		getMaxEncumbrance: () => 400,
	};
}

function mkSvc(session, pc) {
	const vars = new Map();
	bindStoreSession(session); // GUISTORE.py:195 — the store is the module global
	return {
		vars,
		isEE: true,
		getString: String,
		GameGetSelectedPCSingle: () => pc,
		GetSlots: (p, _slotType, flag = 1) =>
			[0, 1, 2, 3, 4, 5, 6, 7].filter((index) => {
				const item = p?.inventory?.getSlotItem?.(index) ?? null;
				return flag === 0 ? true : flag > 0 ? Boolean(item) : !item;
			}),
		getFont: () => null,
		playDefaultSound: () => {},
		SetToken: () => {},
		gs: {
			gameData: {
				getItem: (ref) => ({
					extHeaders: [], // a real Item always carries its headers
					Name: ref,
					ItemIcon: ref,
					DescriptionIcon: ref,
					MaxStackAmount: 1,
					UsabilityBitmask: 0,
					getItemName: () => 100,
				}),
				freeItem() {},
				getAnySprite: () => null,
				getFactoryResource: () => null,
				exists: () => false,
			},
			setVar: (name, value) => vars.set(name, value),
			getVar: (name) => vars.get(name) ?? 0,
			itemTypes: { checkItemType: () => false, canUseItemType: () => SLOT.ANY },
		},
		loadWindow: () => null,
	};
}

test("W17-S6-16: the backpack icon is PRESSED only when the backpack is full (GUISTORE.py:1236–1243)", () => {
	// every slot filled → no free slot → PRESSED
	let win = mkStealWindow(new WindowManager());
	bindStoreStealWindow(win, null, mkSvc(mkSession(mkStore()), mkPc([0, 1, 2, 3, 4, 5, 6, 7])));
	assert.equal(
		win.getControl(37).state,
		ButtonState.PRESSED,
		"free_slots == 0 → IE_GUI_BUTTON_PRESSED",
	);

	// one free slot left → LOCKED
	win = mkStealWindow(new WindowManager());
	bindStoreStealWindow(win, null, mkSvc(mkSession(mkStore()), mkPc([0, 1, 2, 3, 4, 5, 6])));
	assert.equal(win.getControl(37).state, ButtonState.LOCKED, "a free slot → LOCKED");

	// the old tautology: a NON-empty backpack (all filled) read PRESSED for the wrong reason,
	// and a partially filled one also read PRESSED because `every()` over filled slots is true.
	win = mkStealWindow(new WindowManager());
	bindStoreStealWindow(win, null, mkSvc(mkSession(mkStore()), mkPc([3])));
	assert.equal(win.getControl(37).state, ButtonState.LOCKED, "one item is not a full backpack");
});

test("STEAL-SCROLL-1: a scrolled page steals the marked item, not the one its row held at the top", () => {
	const windows = new WindowManager();
	const win = mkStealWindow(windows);
	const session = mkSession(mkStore({ items: 8 }));
	const pc = mkPc(); // empty backpack: hasRoom
	bindStoreStealWindow(win, null, mkSvc(session, pc));

	// scroll to the end (8 items, 6 rows), so pane row 2 shows store item 4
	win.getControl(10).setValue(4);
	assert.equal(win.getControl(4).state, ButtonState.UNPRESSED, "store row 0 is selectable");

	// mark pane row 2 and steal it
	win.getControl(4 + 2).performAction(ControlAction.Click);
	assert.equal(
		win.getControl(4 + 2).state,
		ButtonState.SELECTED,
		"the highlighted row is the absolute one (store item 4)",
	);
	win.getControl(1).performAction(ControlAction.Click);
	assert.deepEqual(session.calls, [{ op: "steal", index: 4 }], "store item 4 is the marked one");

	// unscrolled, the row and the store index coincide
	session.calls.length = 0;
	const win2 = mkStealWindow(new WindowManager());
	bindStoreStealWindow(win2, null, mkSvc(session, pc));
	win2.getControl(10).setValue(0); // the bars share LeftTopIndex
	win2.getControl(4 + 2).performAction(ControlAction.Click);
	win2.getControl(1).performAction(ControlAction.Click);
	assert.deepEqual(session.calls, [{ op: "steal", index: 2 }], "row 2 = store index 2 at the top");
});

test("W17-S6-17: the steal button stays disabled without a marked row or without room", () => {
	const windows = new WindowManager();
	const win = mkStealWindow(windows);
	const session = mkSession(mkStore());
	bindStoreStealWindow(win, null, mkSvc(session, mkPc([0, 1, 2, 3, 4, 5, 6, 7])));
	assert.equal(win.getControl(1).state, ButtonState.DISABLED, "full backpack → steal disabled");
	win.getControl(1).performAction(ControlAction.Click);
	assert.equal(session.calls.length, 0, "a disabled press steals nothing");
});

test("STEAL-PC-1: choosing another portrait changes who steals (GUISTORE.py:632)", () => {
	const win = mkStealWindow(new WindowManager());
	const session = mkSession(mkStore());
	const fighter = mkPc();
	const thief = mkPc();
	session.canSteal = (_entry, pc) => pc === thief;
	let selected = fighter;
	const svc = mkSvc(session, null);
	svc.GameGetSelectedPCSingle = () => selected;
	svc.loadWindow = () => win;
	svc.game = { controlStatus: 0 };
	openStoreStealWindow(svc);
	assert.equal(win.getControl(4).state, ButtonState.DISABLED, "the fighter picks no pockets");
	assert.equal(
		win.getControl(4).isDisabled(),
		true,
		"greyed out, as on the buy page (STEAL-GREY-1)",
	);
	selected = thief;
	getSelectionChangeHandler()();
	assert.equal(win.getControl(4).state, ButtonState.UNPRESSED, "the thief does");
});
