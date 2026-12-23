// r1690 — the store pane's focus law: a press focuses the window before the release
// (Window.cpp:395–398), and `CreateTopWinLoader` registers the pane's selection handler as
// the window's focus handler (GUICommonWindows.py:190–192 `window.OnFocus(selectionHandler)`,
// port: createTopWinLoader in GUIScripts/GUICommonWindows.js). So `UpdateStoreShoppingWindow`
// (GUISTORE.py:435–465) runs on **every press** and upstream only re-ranges the two bars and
// redraws: the marked rows live in the engine's SHOP_SELECT bits, which a focus does not
// touch. The port's `selected` maps are that state; wiping them in the focus handler ate the
// row the player had just marked, `redraw` disabled BUY/SELL again, and the release over a
// disabled target is absorbed (Window.cpp:585–588) — the store window therefore never bought
// or sold anything, on any item (found-issues W10-UI-41, live AR0706).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { SLOT } from "../src/core/Inventory.js";
import { StoreType } from "../src/core/Store.js";
import {
	bindStoreSession,
	bindStoreShoppingWindow,
	bindStoreStealWindow,
} from "../src/GUIScripts/GUISTORE.js";
import {
	Button,
	ButtonState,
	ControlAction,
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

/** The GUISTORE:2 shopping window's controls the binding touches. */
function mkShoppingWindow(windows) {
	const win = windows.createWindow(2, new Region(0, 0, 640, 480));
	const button = (id) => add(win, id, new Button(new Region(0, id, 20, 20)));
	for (const id of [
		0, 1, 2, 3, 44, 50, 0x0fffffff, 0x10000003, 0x1000002a, 0x1000002e, 0x1000002b, 0x1000002c,
		0x1000002f, 0x10000030,
	])
		button(id);
	for (const id of [11, 12]) add(win, id, new ScrollBar(new Region(0, id, 10, 80)));
	for (let i = 0; i < 6; i++) {
		button(5 + i);
		button(13 + i);
		add(win, 0x10000012 + i, new Label(new Region()));
		add(win, 0x1000001e + i, new Label(new Region()));
		add(win, 0x10000043 + i, new Label(new Region()));
	}
	return win;
}

/** GUISTORE:6 (steal) — SWLBTN 4..9, SWRBTN 12..17 (11 + the EE offset), bars 9/10. */
function mkStealWindow(windows) {
	const win = windows.createWindow(6, new Region(0, 0, 640, 480));
	const button = (id) => add(win, id, new Button(new Region(0, id, 20, 20)));
	for (const id of [1, 2, 3, 5, 37, 0x10000002, 0x10000027, 0x10000023, 0x0fffffff, 0x10000003])
		button(id);
	for (let i = 0; i < 6; i++) {
		button(4 + i);
		button(12 + i);
		add(win, 0x1000000f + i, new Label(new Region()));
		add(win, 0x10000019 + i, new Label(new Region()));
	}
	// SWLSBAR = 9 + offset, SWRSBAR = 10 + offset (offset = 1 on the EEs)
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
		Flags: 1 | 2, // Buy | Sell (Store.h), so stockAvailable() is true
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
				// the Function word reads the extended headers (GUIScript.cpp:9164–9196)
				extHeaders: [],
				getItemName: () => 100,
			}),
		},
		purchasePrice: () => 10,
		salePrice: () => 5,
		saleQuote: () => 5,
		// SELECT (1) | SELL (2): the store row is buyable and the party row sellable
		isValidStoreItem: () => 3,
		canSteal: () => true,
		buy: (pc, index, count) => {
			calls.push({ op: "buy", index, count });
			return { ok: true };
		},
		sellSelected: (pc, indices) => {
			calls.push({ op: "sell", indices });
			return { ok: true };
		},
	};
}

function mkPc() {
	return {
		inventory: { getSlotItem: () => null }, // an empty backpack: every slot is free
		getName: () => "CHARNAME",
		getStat: () => 40,
		getMaxEncumbrance: () => 400,
	};
}

/** The default shopper, created ONCE: `GameGetSelectedPCSingle` answers the same
 * Actor instance every call (the engine's Game does), so the port's PC-change
 * law — `storePC` comparing identity, GUISTORE.py:995 — does not fire spuriously. */
const defaultPC = mkPc();

function mkSvc(session, extra = {}) {
	const vars = new Map();
	// GUISTORE.py:195 — the session is the module global now (r2101).
	bindStoreSession(session);
	return {
		vars,
		isEE: true,
		getString: String,
		GameGetSelectedPCSingle: () => defaultPC,
		GetSlots: (pc, _slotType, flag = 1) =>
			[0, 1, 2, 3, 4, 5, 6, 7].filter((index) => {
				const item = pc?.inventory?.getSlotItem?.(index) ?? null;
				return flag === 0 ? true : flag > 0 ? Boolean(item) : !item;
			}),
		getFont: () => null,
		playDefaultSound: () => {},
		SetToken: () => {},
		gs: {
			gameData: {
				getItemSound: () => null,
				freeItem: () => {},
				getItem: (ref) => ({
					extHeaders: [], // a real Item always carries its headers
					Name: ref,
					ItemIcon: ref,
					DescriptionIcon: ref,
					MaxStackAmount: 1,
					UsabilityBitmask: 0,
					getItemName: () => 100,
				}),
				getAnySprite: () => null,
				getFactoryResource: () => null,
				exists: () => false,
			},
			setVar: (name, value) => vars.set(name, value),
			getVar: (name) => vars.get(name) ?? 0,
			itemTypes: {
				checkItemType: () => false,
				canUseItemType: () => SLOT.ANY,
			},
		},
		loadWindow: () => null,
		...extra,
	};
}

test("r1690: the store pane's focus handler keeps the marked row, so BUY still works (GUISTORE.py:435–465, W10-UI-41)", () => {
	const windows = new WindowManager();
	const win = mkShoppingWindow(windows);
	const session = mkSession(mkStore());
	const svc = mkSvc(session);
	const bound = bindStoreShoppingWindow(win, null, svc);
	const buy = win.getControl(2);
	const cost = win.getControl(0x1000002b);
	assert.equal(buy.state, ButtonState.DISABLED, "nothing marked yet: BUY starts dead");

	// mark the first store row (LBTN0 → control 5)
	win.getControl(5).performAction(ControlAction.Click);
	assert.equal(cost.text, "10", "COST shows the marked row's price");
	assert.equal(buy.state, ButtonState.UNPRESSED, "a marked row enables BUY");

	// a press focuses the window, which runs the focus handler before the release
	bound.selectPC();
	assert.equal(cost.text, "10", "the focus handler keeps the marked row (upstream SHOP_SELECT)");
	assert.equal(buy.state, ButtonState.UNPRESSED, "BUY must stay enabled across the press's focus");

	// …and the release's click therefore reaches transact(): CautionSum-splitting aside, the
	// session buys the marked row for one copy
	assert.equal(buy.performAction(ControlAction.Click), true);
	assert.deepEqual(session.calls, [{ op: "buy", index: 0, count: 1 }], "BUY buys the marked row");
	assert.equal(cost.text, "0", "the post-transaction redraw clears COST");
});

test("r1690: the focus handler does not rewind the scroll positions (GUISTORE.py:446–455)", () => {
	const windows = new WindowManager();
	const win = mkShoppingWindow(windows);
	const bound = bindStoreShoppingWindow(win, null, mkSvc(mkSession(mkStore({ items: 20 }))));
	const left = win.getControl(11);
	left.setValue(7);
	bound.selectPC(); // UpdateStoreShoppingWindow (SetupScrollBar keeps GetVar's position)
	assert.equal(left.value, 7, "LeftTopIndex survives a focus");
});

test("r1690: SELL keeps the marked party row across the press's focus (GUISTORE.py:435–465)", () => {
	const windows = new WindowManager();
	const win = mkShoppingWindow(windows);
	const session = mkSession(mkStore());
	const pc = mkPc();
	// a stable item instance: the port's selection is keyed by the slot's item object,
	// exactly like Inventory::GetSlotItem returns the same object every call
	const potion = { ItemResRef: "POTN08", Usages: [1], Flags: 0x10 };
	pc.inventory = { getSlotItem: (i) => (i === 0 ? potion : null) };
	const svc = mkSvc(session, { GameGetSelectedPCSingle: () => pc });
	const bound = bindStoreShoppingWindow(win, null, svc);
	const sell = win.getControl(3);
	const price = win.getControl(0x1000002c);
	win.getControl(13).performAction(ControlAction.Click); // mark the party's first row
	assert.equal(price.text, "5", "PRICE shows the sale quote");
	assert.equal(sell.state, ButtonState.UNPRESSED, "a marked party row enables SELL");
	bound.selectPC();
	assert.equal(sell.state, ButtonState.UNPRESSED, "SELL stays enabled across the focus");
	sell.performAction(ControlAction.Click);
	assert.equal(session.calls.length, 1);
	assert.equal(session.calls[0].op, "sell", "SELL sells the marked row");
});

test("r1690: the steal pane's focus handler also keeps the marked row (GUISTORE.py:609–629)", () => {
	const windows = new WindowManager();
	const win = mkStealWindow(windows);
	const session = mkSession(mkStore());
	const bound = bindStoreStealWindow(win, null, mkSvc(session));
	win.getControl(4).performAction(ControlAction.Click); // mark a store row to steal
	assert.equal(win.getControl(4).state, ButtonState.SELECTED, "the marked row shows selected");
	bound.selectPC(); // UpdateStoreStealWindow: re-read the backpack, do not unmark
	assert.equal(win.getControl(4).state, ButtonState.SELECTED, "the marked row survives a focus");
});
