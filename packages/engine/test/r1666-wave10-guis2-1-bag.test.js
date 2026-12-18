// r1666 (w10-GUIS2-1) — the store window's container ("bag") law. Upstream
// `InitStoreShoppingWindow` leaves control 50 DISABLED with text 24892 and a `CloseBag` press
// (GUISTORE.py:401–405); `RedrawStoreShoppingWindow` flips it to text 37452 + ENABLED +
// NO_IMAGE **cleared** while a container is open, and back to no text + LOCKED + NO_IMAGE set
// otherwise (:1264–1272). The right column's double press is `OpenBag` (:362, all non-temple
// stores): inside a container it sets that row's take amount via
// `OpenItemAmountWindow(Window, STORE_BAG)` (:1136–1141), otherwise a container item in the
// PC's pack becomes the righthand store (:1144–1156). The port set NO_IMAGE|LOCKED once at
// bind, never touched the button again and bound no OpenBag at all.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { SLOT } from "../src/core/Inventory.js";
import { StoreType } from "../src/core/Store.js";
import * as guistore from "../src/GUIScripts/GUISTORE.js";
import { bindStoreSession, bindStoreShoppingWindow } from "../src/GUIScripts/GUISTORE.js";
import {
	Button,
	ButtonFlags,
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
function mkWindow(windows) {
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
		add(win, 0x10000043 + i, new Label(new Region())); // encumbrance labels (pull model)
	}
	return win;
}

function mkStore({ bag = false, type = StoreType.Store } = {}) {
	const items = [{ ItemResRef: "SW1H01", Usages: [1], Flags: 0, AmountInStock: 3 }];
	return {
		Name: bag ? "BAG01" : "STORE01",
		StoreName: 100,
		Type: type,
		Flags: 1,
		items,
		storeType: bag ? 5 : 0,
		isBag: () => bag,
		getBagDepositRefusal: () => null,
		getRealStockSize: () => items.length,
		Capacity: 0,
	};
}

function mkSession(store, { containerItem = null } = {}) {
	return {
		store,
		// no conditional stock in these fixtures: Store::GetRealStockSize/GetItem(idx, true)
		// answer the whole list (Store.cpp:65–77, :162–180), so the view is the store itself.
		stockView() {
			return this.store.items;
		},
		game: { partyGold: 100 },
		sv: {
			// Every real ITM carries its extended headers — the Function word reads them.
			getItem: (ref) =>
				ref === containerItem?.Name
					? containerItem
					: { Name: ref, ItemType: 20, MaxStackAmount: 1, Price: 10, Flags: 0, extHeaders: [] },
		},
		purchasePrice: () => 10,
		salePrice: () => 5,
		saleQuote: () => 5,
		// IsValidStoreItem (GUIScript.cpp:7245–7285) returns the sell flags of the item, so a
		// `1` is not "sellable": `1 & F.Sell` is 0, which leaves every right-column row
		// IE_GUI_BUTTON_DISABLED (GUISTORE.py:1703) and its press refused. Return the whole mask.
		isValidStoreItem: () => 0xffff,
		buy: () => ({ ok: true }),
		sellSelected: () => ({ ok: true }),
	};
}

/** The encumbrance labels read two stats off the selected pc — SetEncumbranceLabels
 * (InventoryCommon.py:1154–1194). */
function mkPc(ref = "SW1H01") {
	return {
		inventory: { getSlotItem: () => ({ ItemResRef: ref, Usages: [1], Flags: 0 }) },
		getName: () => "CHARNAME",
		getStat: () => 40,
		getMaxEncumbrance: () => 400,
	};
}

/** One stable Actor instance: GameGetSelectedPCSingle never invents a new one. */
const defaultPC = mkPc();

function mkSvc(session, extra = {}) {
	const vars = new Map();
	const calls = [];
	// GUISTORE.py:195 — the store session is the module global now (r2101).
	bindStoreSession(session);
	const svc = {
		calls,
		vars,
		// The whole pin is the BG2/EE CHU pack's: control 50's redraw sits inside
		// `GameCheck.IsBG2OrEE ()` (GUISTORE.py:1266), so the harness has to say which
		// family it is instead of relying on `isEE` alone (r1919).
		gameType: "bg2ee",
		isEE: true,
		getString: String,
		setVar: (name, value) => vars.set(name, value),
		getVar: (name) => vars.get(name) ?? 0,
		GameGetSelectedPCSingle: () => defaultPC,
		GetSlots: (pc, _slotType, flag = 1) =>
			[0, 1, 2, 3].filter((index) => {
				const item = pc?.inventory?.getSlotItem?.(index) ?? null;
				return flag === 0 ? true : flag > 0 ? Boolean(item) : !item;
			}),
		getFont: () => null,
		playDefaultSound: () => {},
		SetToken: () => {},
		gs: {
			// SetItemIcon (GUIScript.cpp:6513–6590) reads the item + its icon through gs.gameData
			gameData: {
				getItemSound: () => null,
				freeItem: () => {},
				getItem: (ref) => ({
					Name: ref,
					ItemIcon: ref,
					DescriptionIcon: ref,
					MaxStackAmount: 1,
					UsabilityBitmask: 0,
					// the Function word reads the extended headers (GUIScript.cpp:9164–9196)
					extHeaders: [],
					getItemName: () => 100,
				}),
				getAnySprite: () => null,
				getFactoryResource: () => null,
				exists: () => false,
			},
			setVar: (name, value) => vars.set(name, value),
			getVar: (name) => vars.get(name) ?? 0,
			itemTypes: {
				// ITM_F_CONTAINER = SLOT_BAG membership (GUIScript.cpp:9199–9204)
				checkItemType: (item, slot) => Boolean(item.IsBag && slot === SLOT.BAG),
				canUseItemType: () => SLOT.ANY,
			},
		},
		loadWindow: () => null,
		...extra,
	};
	return svc;
}

test("r1666: control 50 is bound as the close-container button, dead outside a container (GUISTORE.py:401–405, :1264–1272)", () => {
	const windows = new WindowManager();
	const win = mkWindow(windows);
	const svc = mkSvc(mkSession(mkStore()));
	let closed = 0;
	svc.LeaveStore = () => closed++; // GUISTORE.py:123 — the binding, not a bag member
	bindStoreShoppingWindow(win, null, svc);
	const close = win.getControl(50);
	// InitStoreShoppingWindow sets DISABLED + text 24892 (:403–405); the redraw that runs at
	// the end of the same bind applies the "no container" half of :1270–1272 over it.
	assert.equal(close.state, ButtonState.LOCKED, "IE_GUI_BUTTON_LOCKED while no bag is open");
	assert.equal(close.text ?? "", "", "SetText (None) clears the 24892 label");
	assert.ok(close.flags & ButtonFlags.NO_IMAGE, "NO_IMAGE set while no container is open");
	// the press is bound to CloseBag, which refuses outside a container
	assert.equal(close.performAction(ControlAction.Click), true);
	assert.equal(closed, 0, "CloseBag returns early without a container (:1159–1160)");
});

test("r1666: the close-container button lights up exactly while the RIGHTHAND store is open (GUISTORE.py:1264–1272)", () => {
	const windows = new WindowManager();
	const win = mkWindow(windows);
	// The current store is a container: upstream's `Bag` is `GemRB.GetStore (STORE_BAG)`, the
	// righthand pane, so this alone must NOT light the button (STORE17-F6, r2107).
	const bagStore = mkStore({ bag: true });
	const svc = mkSvc(mkSession(bagStore));
	bindStoreShoppingWindow(win, null, svc);
	const close = win.getControl(50);
	assert.equal(close.text, "", "no text without a righthand store");
	assert.equal(close.flags & ButtonFlags.NO_IMAGE, ButtonFlags.NO_IMAGE, "NO_IMAGE set");
	let lockedExits = 0;
	svc.LeaveStore = () => lockedExits++;
	close.performAction(ControlAction.Click);
	assert.equal(lockedExits, 0, "a locked button does not leave the store");
	assert.equal(win.isVisible(), true, "the store pane stays up");

	// Open the righthand bag through the real loader: now the button is live and closes it.
	svc.gameData = { ...svc.gameData, getStore: () => bagStore, saveStore: () => {} };
	const { loadRighthandStore } = guistore;
	loadRighthandStore(svc, "BAG1");
	bindStoreShoppingWindow(win, null, svc);
	const live = win.getControl(50);
	assert.equal(live.text, "37452", "text 37452 while the righthand store is open");
	assert.equal(live.state, ButtonState.UNPRESSED, "IE_GUI_BUTTON_ENABLED");
	assert.equal(live.flags & ButtonFlags.NO_IMAGE, 0, "NO_IMAGE is cleared (OP_NAND)");
	// CloseBag (:1158–1170) closes the righthand store and redraws — it does NOT LeaveStore
	// (the old assertion here pinned the divergent `current store is a container` arm).
	let exited = 0;
	svc.LeaveStore = () => exited++; // GUISTORE.py:123 — `GemRB.LeaveStore ()`
	assert.equal(live.performAction(ControlAction.Click), true);
	assert.equal(exited, 0, "CloseBag does not leave the store");
	assert.equal(guistore.getRighthandStore(), null, "CloseRighthandStore ran");
	for (const name of ["RightIndex", "RightTopIndex", "Index", "TopIndex"])
		assert.equal(svc.vars.get(name), 0, `${name} reset`);
});

test("r1666: CloseBag is a no-op outside a container (GUISTORE.py:1159–1160)", () => {
	const windows = new WindowManager();
	const win = mkWindow(windows);
	const svc = mkSvc(mkSession(mkStore()));
	let closed = 0;
	svc.LeaveStore = () => closed++; // GUISTORE.py:123 — the binding
	bindStoreShoppingWindow(win, null, svc);
	win.getControl(50).performAction(ControlAction.Click);
	assert.equal(closed, 0, "no righthand store to close");
});

test("r1666: inside a container the double press sets the take amount (GUISTORE.py:1136–1141)", () => {
	const windows = new WindowManager();
	const win = mkWindow(windows);
	const svc = mkSvc(mkSession(mkStore({ bag: true })));
	let amountWindow = null;
	svc.loadWindow = (id) => {
		amountWindow = { id };
		const w = windows.createWindow(id, new Region(0, 0, 200, 100));
		for (const cid of [0, 1, 2, 3, 4, 6]) {
			const b = add(w, cid, new Button(new Region(0, cid, 10, 10)));
			if (cid === 6) b.queryText = () => "2";
		}
		return w;
	};
	bindStoreShoppingWindow(win, null, svc);
	const stock = win.getControl(5);
	assert.equal(stock.performAction(ControlAction.DoubleClick), true);
	assert.equal(amountWindow?.id, 16, "OpenItemAmountWindow is GUISTORE:16");
});

test("r1666: the amount window follows the game type (GUISTORE.py:1302–1310)", () => {
	const amountWindowId = (gameType) => {
		const windows = new WindowManager();
		const win = mkWindow(windows);
		const svc = mkSvc(mkSession(mkStore({ bag: true })), {
			gameType,
			isEE: gameType.endsWith("ee"),
		});
		const ids = [];
		svc.loadWindow = (id) => {
			ids.push(id);
			const w = windows.createWindow(id, new Region(0, 0, 200, 100));
			for (const cid of [0, 1, 2, 3, 4, 6]) {
				const b = add(w, cid, new Button(new Region(0, cid, 10, 10)));
				if (cid === 6) b.queryText = () => "1";
			}
			return w;
		};
		bindStoreShoppingWindow(win, null, svc);
		win.getControl(5).performAction(ControlAction.DoubleClick);
		return ids[ids.length - 1];
	};
	assert.equal(amountWindowId("iwd2"), 20, "IWD2 uses GUISTORE:20");
	assert.equal(amountWindowId("iwd"), 20, "IWD1 uses GUISTORE:20");
	assert.equal(amountWindowId("bg2ee"), 16, "BG2/EE keep GUISTORE:16");
	assert.equal(amountWindowId("pst"), undefined, "no amount window for the other game types");
});

test("r1666: a container item in the pack becomes the righthand store (GUISTORE.py:1144–1156)", () => {
	const windows = new WindowManager();
	const win = mkWindow(windows);
	// the PC's backpack holds a bag item
	const bagItem = {
		Name: "BAG03",
		ItemResRef: "BAG03", // a real ITM carries its resref; GetItem's CAN_STUFF asks for its .sto
		ItemType: 30,
		MaxStackAmount: 1,
		Price: 0,
		IsBag: true,
		extHeaders: [],
	};
	const session = mkSession(mkStore(), { containerItem: bagItem });
	session.sv.getItem = (ref) =>
		ref === bagItem.Name
			? bagItem
			: { Name: ref, ItemType: 20, MaxStackAmount: 1, Price: 10, extHeaders: [] };
	session.isValidStoreItem = () => 0xffff;
	const svc = mkSvc(session);
	// CAN_STUFF = SLOT_BAG *and* an existing .sto (GUIScript.cpp:9197–9206).
	svc.gs.gameData.exists = (ref, type) => type === 0x3f6 && ref === "BAG03";
	// SetupItems reads GemRB.GetItem (GUISTORE.py:1657), the same item the session sees
	const shownItem = svc.gs.gameData.getItem;
	svc.gs.gameData.getItem = (ref) => ({ ...shownItem(ref), ...session.sv.getItem(ref) });
	const bagPC = mkPc("BAG03");
	// one stable Actor: the PC-change law compares identity (GUISTORE.py:995)
	svc.GameGetSelectedPCSingle = () => bagPC;
	const bagStore = mkStore({ bag: true });
	const saved = [];
	svc.gameData = {
		getStore: (ref) => {
			assert.equal(ref, "BAG03");
			return bagStore;
		},
		saveStore: (store) => saved.push(store),
	};
	bindStoreShoppingWindow(win, null, svc);
	const right = win.getControl(13);
	assert.equal(right.performAction(ControlAction.DoubleClick), true);
	assert.equal(win.getControl(50).state, ButtonState.UNPRESSED);
	assert.equal(right.tooltip, "100");
	assert.equal(win.isVisible(), true);
	assert.equal(win.getControl(50).performAction(ControlAction.Click), true);
	assert.deepEqual(saved, [bagStore]);
	assert.equal(win.getControl(50).state, ButtonState.LOCKED);
	assert.equal(win.isVisible(), true);
});

test("r1666: a non-container pack item opens nothing (GUISTORE.py:1148)", () => {
	const windows = new WindowManager();
	const win = mkWindow(windows);
	const svc = mkSvc(mkSession(mkStore()));
	let loaded = null;
	svc.gameData = { getStore: (ref) => (loaded = ref) };
	bindStoreShoppingWindow(win, null, svc);
	win.getControl(13).value = 0;
	win.getControl(13).performAction(ControlAction.DoubleClick);
	assert.equal(loaded, null, "SW1H01 has no .sto and is not SLOT_BAG");
});

test("r1666: temples get no double-press bag opening (GUISTORE.py:360–363)", () => {
	const windows = new WindowManager();
	const win = mkWindow(windows);
	const bagItem = { Name: "BAG03", ItemResRef: "BAG03", ItemType: 30, IsBag: true, extHeaders: [] };
	const session = mkSession(mkStore({ type: StoreType.Temple }), { containerItem: bagItem });
	const svc = mkSvc(session);
	svc.gs.gameData.exists = (_ref, type) => type === 0x3f6;
	svc.GameGetSelectedPCSingle = () => mkPc("BAG03");
	let loaded = null;
	svc.gameData = { getStore: (ref) => (loaded = ref) };
	bindStoreShoppingWindow(win, null, svc);
	win.getControl(13).value = 0;
	win.getControl(13).performAction(ControlAction.DoubleClick);
	assert.equal(loaded, null, "StoreType 3 binds neither SelectSell nor OpenBag");
});
