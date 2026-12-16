// r1919 — the store shopping/steal redraw read against the oracle (SetupItems' label and
// price laws, the Inventory flag, and the two action captions).
//
// Five divergences, all in the same "which family, which mode" family:
//
//   * ST-6 `inventory = svc.inventoryMode ?? bag` — upstream's `Inventory` is
//     `GemRB.GetView ("WIN_INV") is not None` (GUISTORE.py:174), the same expression the
//     close/leave paths already read; `?? bag` made every container look like an open
//     inventory window.
//   * ST-7 SetupItems' label text (:1711–1727) had no family dispatch: the port printed
//     28337 (BG2/EE's caption) for every game, so IWD1/IWD2 never saw 24890 and the
//     remaining games never saw the item name / empty label.
//   * ST-8 the left column's own price ignored `if not Inventory:
//     Price = max(1, GetRealPrice (pc, "sell", …))` (:1669–1671).
//   * ST-9 the close-container button's redraw is inside `GameCheck.IsBG2OrEE ()`
//     (:1266–1276); the port flipped control 50 for every game.
//   * ST-10 the two action buttons' captions invert upstream's condition: with an
//     inventory window they read 51882/51883 (BG2/EE) or 26287/26288 (IWD1/IWD2) or
//     nothing, and without one they are always plain Buy/Sell (:374–405) — the port used
//     `bag` and showed the BG2 "put in backpack" caption for a normal shop's bag row.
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

/** GUISTORE:2's controls the binding touches. */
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

/** GUISTORE:6 (steal) — SWLBTN 4+i, SWRBTN 11+offset+i, bars 9+offset/10+offset where the
 * offset is 1 on the EEs (:554). The row count is ItemButtonCount, so only an EE window has
 * six rows and the collision-free id layout below. */
function mkStealWindow(windows, gameType = "bg2ee") {
	const ee = gameType === "bg2ee" || gameType === "bgee" || gameType === "pstee";
	const rows = ee || gameType === "iwd2" ? 6 : 4;
	const offset = ee ? 1 : 0;
	const win = windows.createWindow(6, new Region(0, 0, 640, 480));
	const button = (id) => add(win, id, new Button(new Region(0, id, 20, 20)));
	for (const id of [1, 2, 3, 37, 0x10000002, 0x10000027, 0x10000023, 0x0fffffff, 0x10000003])
		button(id);
	for (let i = 0; i < rows; i++) {
		button(4 + i);
		button(11 + offset + i);
		add(win, 0x1000000f + i, new Label(new Region()));
		add(win, 0x10000019 + i, new Label(new Region()));
	}
	for (const id of [9 + offset, 10 + offset])
		add(win, id, new ScrollBar(new Region(0, id, 10, 80)));
	return win;
}

const ITEM = {
	Name: "SW1H01",
	ItemType: 20,
	MaxStackAmount: 1,
	Price: 10,
	Flags: 0,
	Icon: "ISW1H01",
	// A real ITM always carries its extended headers; `itemFunction` reads them.
	extHeaders: [],
	getItemName: () => 100,
	getItemDesc: () => 200,
};

function mkStore({ items = 2, bag = false } = {}) {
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
		isBag: () => bag,
		getBagDepositRefusal: () => null,
		getRealStockSize: () => stock.length,
		Capacity: 0,
	};
}

function mkSession(store) {
	return {
		store,
		// no conditional stock in these fixtures: Store::GetRealStockSize/GetItem(idx, true)
		// answer the whole list (Store.cpp:65–77, :162–180), so the view is the store itself.
		stockView() {
			return this.store.items;
		},
		game: { partyGold: 100 },
		sv: { getItem: () => ITEM },
		purchasePrice: () => 10,
		salePrice: () => 5,
		saleQuote: () => 5,
		isValidStoreItem: () => 3,
		canSteal: () => true,
		buy: () => ({ ok: true }),
		sellSelected: () => ({ ok: true }),
	};
}

/** The open inventory window `GemRB.GetView ("WIN_INV")` answers (GUISTORE.py:174). */
const winInv = () => new WindowManager().createWindow(-1, new Region(0, 0, 1, 1));

const PC = {
	inventory: { getSlotItem: () => null },
	getName: () => "CHARNAME",
	getStat: () => 40,
	getMaxEncumbrance: () => 400,
};

function mkSvc(session, { gameType = "bg2ee", winInv = null } = {}) {
	const vars = new Map();
	const tokens = new Map();
	// GUISTORE.py:195 — the store session is the module global now (r2101).
	bindStoreSession(session);
	const svc = {
		vars,
		tokens,
		gameType,
		isEE: gameType === "bg2ee" || gameType === "bgee" || gameType === "pstee",
		isIWD2: gameType === "iwd2",
		getString: (ref) => String(ref),
		GameGetSelectedPCSingle: () => PC,
		GetSlots: (pc, _slotType, flag = 1) =>
			[0, 1, 2, 3].filter((index) => {
				const item = pc?.inventory?.getSlotItem?.(index) ?? null;
				return flag === 0 ? true : flag > 0 ? Boolean(item) : !item;
			}),
		getFont: () => null,
		playDefaultSound: () => {},
		getVar: (name) => vars.get(name) ?? 0,
		setVar: (name, value) => vars.set(name, value),
		SetToken: (name, value) => tokens.set(name, value),
		gs: {
			gameData: {
				getItemSound: () => null,
				freeItem: () => {},
				getItem: () => ITEM,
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
	if (winInv) svc.getView = (name) => (name === "WIN_INV" ? winInv : null);
	return svc;
}

test("r1919: SetupItems' label text is per family (GUISTORE.py:1711–1727)", () => {
	// A normal shop row without an inventory window: the itemnamecost caption (10162).
	let svc = mkSvc(mkSession(mkStore()), {});
	let win = mkShoppingWindow(new WindowManager());
	bindStoreShoppingWindow(win, null, svc);
	// A store row also carries the stock suffix (Slot["Amount"] != -1), so the caption is
	// the strref plus " (3)" — the shape proves the amount law runs after the text law.
	assert.equal(win.getControl(0x10000012).text, "10162 (3)", "plain shop caption + stock");

	// With an inventory window BG2/EE uses 28337…
	svc = mkSvc(mkSession(mkStore({ bag: true })), { winInv: winInv() });
	win = mkShoppingWindow(new WindowManager());
	bindStoreShoppingWindow(win, null, svc);
	assert.equal(win.getControl(0x10000012).text, "28337 (3)");

	// …while IWD1 and IWD2 use 24890 for the same slot.
	for (const gameType of ["iwd", "iwd2"]) {
		svc = mkSvc(mkSession(mkStore({ bag: true })), { gameType, winInv: winInv() });
		win = mkShoppingWindow(new WindowManager());
		bindStoreShoppingWindow(win, null, svc);
		assert.equal(win.getControl(0x10000012).text, "24890 (3)", `${gameType} uses 24890`);
	}

	// PST is excluded from the inventory/steal branch entirely.
	svc = mkSvc(mkSession(mkStore({ bag: true })), { gameType: "pst", winInv: winInv() });
	win = mkShoppingWindow(new WindowManager());
	bindStoreShoppingWindow(win, null, svc);
	// PST's itemnamecost is 45374 (GUISTORE.py:88); the BG2 strref was pinned here (CHU-71).
	assert.equal(win.getControl(0x10000012).text, "45374 (3)", "PST keeps the plain caption");
});

test("r1919: a steal row's caption follows the same law; only the unclaimed games see the name", () => {
	// BG2/EE steal rows carry 28337 (the steal arm sits *after* the BG2 branch).
	let svc = mkSvc(mkSession(mkStore()), {});
	let win = mkStealWindow(new WindowManager(), "bg2ee");
	bindStoreStealWindow(win, null, svc);
	assert.equal(win.getControl(0x1000000f).text, "28337");

	// IWD1/IWD2 again 24890.
	svc = mkSvc(mkSession(mkStore()), { gameType: "iwd" });
	win = mkStealWindow(new WindowManager(), "iwd");
	bindStoreStealWindow(win, null, svc);
	assert.equal(win.getControl(0x1000000f).text, "24890");

	// BG1 is claimed by no tier, so `elif steal: LabelText = Name` shows the item name.
	svc = mkSvc(mkSession(mkStore()), { gameType: "bg1" });
	win = mkStealWindow(new WindowManager(), "bg1");
	bindStoreStealWindow(win, null, svc);
	assert.equal(win.getControl(0x1000000f).text, "100", "the item-name strref, not a caption");
	assert.equal(svc.tokens.get("ITEMNAME"), "100");
});

test("r1919: the close-container button's redraw is BG2/EE-only (GUISTORE.py:1266–1276)", () => {
	// The Init half is unconditional (24892 + DISABLED, :400–403)…
	let svc = mkSvc(mkSession(mkStore()), { gameType: "bg1", winInv: winInv() });
	let win = mkShoppingWindow(new WindowManager());
	bindStoreShoppingWindow(win, null, svc);
	const closeBag = win.getControl(50);
	assert.equal(closeBag.text, "24892", "Init keeps its hint text on every game");
	assert.equal(closeBag.state, ButtonState.DISABLED, "…and stays disabled");

	// …while the redraw only touches it on BG2/EE, where it flips to the live bag label.
	svc = mkSvc(mkSession(mkStore()), { gameType: "bg2ee", winInv: winInv() });
	win = mkShoppingWindow(new WindowManager());
	bindStoreShoppingWindow(win, null, svc);
	assert.equal(win.getControl(50).text, "", "BG2/EE clears the caption outside a bag");
	assert.equal(win.getControl(50).state, ButtonState.LOCKED);
});

test("CHU-72: the bag window's title is per family (GUISTORE.py:322–328)", () => {
	for (const [gameType, title] of [
		["bg2", "51881"],
		["bg2ee", "51881"],
		["iwd", "26291"],
		["iwd2", "26291"],
		["bg1", ""],
	]) {
		const svc = mkSvc(mkSession(mkStore({ bag: true })), { gameType, winInv: winInv() });
		const win = mkShoppingWindow(new WindowManager());
		bindStoreShoppingWindow(win, null, svc);
		assert.equal(win.getControl(0x0fffffff).text, title, gameType);
	}
});

test("CHU-76: PST shows encumbrance on button 25, BG2 on the backpack's label pair (GUISTORE.py:413–422, :1294–1297)", () => {
	const pstWin = mkShoppingWindow(new WindowManager());
	add(pstWin, 25, new Button(new Region(0, 25, 20, 20)));
	bindStoreShoppingWindow(pstWin, null, mkSvc(mkSession(mkStore()), { gameType: "pst" }));
	const enc = pstWin.getControl(25);
	assert.match(String(enc.text), /^\d+:\n\n400:$/, "encumbrance:\\n\\nmax: on PST's one button");
	assert.equal(enc.state, 4 /* LOCKED */);

	const bg2Win = mkShoppingWindow(new WindowManager());
	bindStoreShoppingWindow(bg2Win, null, mkSvc(mkSession(mkStore()), { gameType: "bg2" }));
	assert.equal(bg2Win.getControl(0x10000044).text, "400:", "the max label");
});
