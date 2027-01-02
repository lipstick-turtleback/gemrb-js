// r1921 — the identify pane (GUISTORE:4) read against the oracle, plus the shared title law.
//
// Three divergences, all of the "which control id / which family" kind that the store panes keep
// producing:
//
//   * UpdateStoreCommon's title (`GUISTORE.py:970–989`) is the store name in upper case — except
//     on IWD2, which passes the raw StrRef to `SetText` because Targos' name "wouldn't fit as
//     uppercase either" (`:973–977`). The port upper-cased everywhere, and two panes (shopping,
//     steal) did not upper-case at all. One `storeTitleText()` now feeds all seven sites.
//   * The identify rows' caption ids move with the family (`:1405–1412`): 0x1000000c normally,
//     0x1000000d on IWD2 (`grrr`), 0x10000009 on PST. The port always used 0x1000000c — and the
//     cure pane has its own triple (`:753–755`: +1 on IWD2, 0x10000008 on PST), which is why
//     `r1918-store-heal.test.js`'s fixtures had to learn the family too.
//   * UpdateStoreCommon's name arm (`:978–985`) shows the **bag's** name when a container is
//     open; the identify pane always showed the PC's name.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { SLOT } from "../src/core/Inventory.js";
import { StoreType } from "../src/core/Store.js";
import { bindStoreIdentifyWindow, bindStoreSession } from "../src/GUIScripts/GUISTORE.js";
import {
	Button,
	ButtonState,
	ControlAction,
	IE_INV_ITEM,
	Label,
	Region,
	ScrollBar,
	TextArea,
	WindowManager,
} from "../src/index.js";

function add(window, id, control) {
	control.controlId = id;
	window.addSubview(control);
	return control;
}

/** GUISTORE:4's controls: IDBTN 8+i, IDSBar 7, IDLBTN 5, IDTA 23, IDPRICE 0x10000003,
 * gold 0x10000001, title 0x10000000, name 0x10000005, plus control 99 for the bar proxy. */
function mkIdentifyWindow(windows, gameType = "bg2ee") {
	const win = windows.createWindow(4, new Region(0, 0, 640, 480));
	const button = (id) => add(win, id, new Button(new Region(0, id, 20, 20)));
	for (const id of [5, 99, 0x10000000, 0x10000001, 0x10000005, 0x10000003]) button(id);
	add(win, 23, new TextArea(new Region(0, 200, 400, 100)));
	add(win, 7, new ScrollBar(new Region(400, 60, 16, 200)));
	// The caption ids are family-dependent (:1405–1412).
	const base =
		gameType === "iwd2"
			? 0x1000000d
			: gameType === "pst" || gameType === "pstee"
				? 0x10000009
				: 0x1000000c;
	for (let i = 0; i < 6; i++) {
		button(8 + i);
		add(win, base + i, new Label(new Region(45, 60 + i * 30, 200, 28)));
	}
	return win;
}

const ITEM = {
	Name: "SW1H01",
	MaxStackAmount: 1,
	extHeaders: [],
	ItemName: 300,
	ItemNameIdentified: 301,
	ItemDescIdentified: 302,
	getItemName: (identified) => (identified ? 301 : 300), // Item::GetItemName (Item.h)
	getItemDesc: (identified) => (identified ? 302 : 303),
};

/** One unidentified sword in slot 0; `identified` flips the state the pane reads. */
function mkPc(flags = 0) {
	const sword = { ItemResRef: "SW1H01", Usages: [1], Flags: flags };
	return {
		sword,
		inventory: { getSlotItem: (index) => (index === 0 ? sword : null) },
		getName: () => "CHARNAME",
		getStat: () => 40,
		getMaxEncumbrance: () => 400,
	};
}

function mkSession({ storeName = 100, type = StoreType.Store, idPrice = 100 } = {}) {
	const store = {
		Name: "SHOP05",
		StoreName: storeName,
		Type: type,
		IDPrice: idPrice,
		Flags: 1 | 2 | 4, // Buy | Sell | ID
		items: [],
		isBag: () => type === StoreType.Bag || type === StoreType.BG2Cont,
	};
	return {
		store,
		game: {
			partyGold: 1000,
			addGold(d) {
				this.partyGold += d;
			},
		},
		sv: { getItem: () => ITEM },
		// Buy | Sell; an unidentified item also reports ID, and reports SELECT only when its own
		// SELECTED bit is set — exactly what IsValidStoreItem reads (GUIScript.cpp:7278–7280).
		isValidStoreItem: (pc, item) => {
			if (!item) return 0;
			if (item.Flags & IE_INV_ITEM.IDENTIFIED) return 3;
			const selected = item.Flags & IE_INV_ITEM.SELECTED ? 0x20000 : 0;
			return 3 | 4 | selected;
		},
		identify: (pc, index) => {
			const item = pc.inventory.getSlotItem(index);
			if (!item?.Flags || item.Flags & IE_INV_ITEM.IDENTIFIED)
				return { ok: false, reason: "identified" };
			item.Flags |= IE_INV_ITEM.IDENTIFIED;
			return { ok: true, cost: 100 };
		},
	};
}

function mkSvc(session, { gameType = "bg2ee", flags = 0 } = {}) {
	// GUISTORE.py:195 — the store is the module global now (r2101).
	bindStoreSession(session);
	const vars = new Map();
	const tokens = new Map();
	const pc = mkPc(flags);
	const svc = {
		session,
		vars,
		tokens,
		pc,
		game: session.game,
		gameType,
		isEE: gameType === "bg2ee" || gameType === "bgee" || gameType === "pstee",
		isIWD2: gameType === "iwd2",
		// Upper case comes from the port, so the fixture must not pre-upper-case.
		getString: (ref) => (ref === 0xffffffff ? "" : `name${ref}`),
		SetToken: (name, value) => tokens.set(name, value),
		GameGetSelectedPCSingle: () => pc,
		GetSlots: (pc, _slotType, flag = 1) =>
			[0].filter((index) => {
				const item = pc?.inventory?.getSlotItem?.(index) ?? null;
				return flag === 0 ? true : flag > 0 ? Boolean(item) : !item;
			}),
		getFont: () => null,
		playDefaultSound: () => {},
		getVar: (name) => vars.get(name) ?? 0,
		setVar: (name, value) => vars.set(name, value),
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
			SetToken: (name, value) => tokens.set(name, value),
			itemTypes: { checkItemType: () => false, canUseItemType: () => SLOT.ANY },
		},
		loadWindow: () => null,
	};
	return svc;
}

test("r1921: the store title is upper-cased everywhere but IWD2 (GUISTORE.py:973–992)", () => {
	// The Enhanced Editions write it as a heading (HEADCASE-1), but a name with a number in it stays: gui-inventory.test.js has a real one.
	for (const [gameType, expected] of [
		["bg2ee", "NAME100"],
		["bg2", "NAME100"],
		["iwd", "NAME100"],
		["iwd2", "name100"],
		["pst", "NAME100"],
	]) {
		const win = mkIdentifyWindow(new WindowManager(), gameType);
		bindStoreIdentifyWindow(win, null, mkSvc(mkSession(), { gameType }));
		assert.equal(win.getControl(0x10000000).text, expected, `${gameType} title`);
	}
	// StoreName == -1 leaves the label alone (:970–971).
	const win = mkIdentifyWindow(new WindowManager());
	bindStoreIdentifyWindow(win, null, mkSvc(mkSession({ storeName: -1 })));
	assert.equal(win.getControl(0x10000000).text, "", "an unnamed store writes nothing");
});

test("r1921: the identify rows' captions live at the family's ids (GUISTORE.py:1406–1413)", () => {
	for (const [gameType, base] of [
		["bg2ee", 0x1000000c],
		["iwd2", 0x1000000d],
		["pst", 0x10000009],
	]) {
		const win = mkIdentifyWindow(new WindowManager(), gameType);
		bindStoreIdentifyWindow(win, null, mkSvc(mkSession(), { gameType }));
		// itemnamecost is per game (GUISTORE.py:75, :88): PST's is 45374 (CHU-71).
		const ref = gameType === "pst" ? 45374 : 10162;
		assert.equal(win.getControl(base).text, `name${ref}`, `${gameType} caption id`);
	}
});

test("r1921: a container's identify pane shows the bag's name (:978–985)", () => {
	// A container store keeps its own name in StoreName, so the name label is the bag's.
	const win = mkIdentifyWindow(new WindowManager());
	bindStoreIdentifyWindow(win, null, mkSvc(mkSession({ type: StoreType.Bag, storeName: 555 })));
	assert.equal(win.getControl(0x10000005).text, "name555", "the bag's own name");
	// A normal store shows the shopper's name instead.
	const shop = mkIdentifyWindow(new WindowManager());
	bindStoreIdentifyWindow(shop, null, mkSvc(mkSession()));
	assert.equal(shop.getControl(0x10000005).text, "CHARNAME");
});

test("r1921: an unidentified row is selectable, priced and identified on press (GUISTORE.py:1415–1488)", () => {
	const svc = mkSvc(mkSession());
	const win = mkIdentifyWindow(new WindowManager());
	bindStoreIdentifyWindow(win, null, svc);
	// Unidentified: the row is pressable, its price token is the store's ID price, and the
	// aggregate price starts at 0 because nothing is marked yet.
	assert.equal(win.getControl(8).isDisabled(), false, "an unidentified row is pressable");
	assert.equal(svc.tokens.get("ITEMCOST"), "100", "the row quotes IDPrice");
	assert.equal(win.getControl(0x10000003).text, "0", "nothing marked");
	assert.equal(win.getControl(5).isDisabled(), true, "Identify starts dead");

	win.getControl(8).performAction(ControlAction.Click);
	assert.equal(win.getControl(8).state, ButtonState.SELECTED, "the row is marked");
	assert.equal(win.getControl(0x10000003).text, "100", "IDPrice × 1");
	assert.equal(win.getControl(5).isDisabled(), false, "Identify lights up");

	// The press charges the store's price, identifies the item and appends its text.
	win.getControl(5).performAction(ControlAction.Click);
	// IE_INV_ITEM.IDENTIFIED is bit 0. The SELECTED bit is deliberately left alone: upstream's
	// ID action only sets IDENTIFIED (GUIScript.cpp:7562–7568) and the mark is cleared by the
	// next UnselectNoRedraw, not by this press.
	assert.equal(svc.pc.sword.Flags & IE_INV_ITEM.IDENTIFIED, IE_INV_ITEM.IDENTIFIED);
	const textarea = win.getControl(23).text;
	assert.ok(textarea.includes("name301"), `the identified name is appended: ${textarea}`);
	assert.ok(textarea.includes("name302"), "the identified description is appended");
	// After the redraw the row is no longer selectable and the price returns to 0.
	assert.equal(win.getControl(8).isDisabled(), true, "an identified row is dead");
	assert.equal(win.getControl(0x10000003).text, "0");
});

test("r1921: no gold → the refusal, no identification (GUISTORE.py:1467–1471)", () => {
	const session = mkSession({ idPrice: 5000 });
	const svc = mkSvc(session);
	svc.game.partyGold = 10;
	const win = mkIdentifyWindow(new WindowManager());
	bindStoreIdentifyWindow(win, null, svc);
	win.getControl(8).performAction(ControlAction.Click);
	win.getControl(5).performAction(ControlAction.Click);
	assert.equal(svc.pc.sword.Flags & IE_INV_ITEM.IDENTIFIED, 0, "the item stays unidentified");
	assert.equal(win.getControl(23).text, "", "nothing is appended");
	assert.equal(svc.game.partyGold, 10, "no gold leaves the party");
});

// r2154 (ST-20) — the identify rows' IWD icon override, and the last pane gap the row named.
// GUISTORE.py:507–508 repaints every IDBTN from `GUISTMSC` (cycle 0, unpressed 1, pressed 2,
// selected 0, disabled 3) on IWD1/IWD2 only; every other game keeps the CHU-authored picture.
// The sprite *data* needs an IWD install — which is why the row sat open — but the law does
// not: a fixture gameData that hands back distinguishable frames proves the call, its
// arguments and its family gate.
function frameSpy() {
	const calls = [];
	const af = {
		getFrame: (index, cycle) => {
			const frame = { index, cycle };
			calls.push(frame);
			return frame;
		},
	};
	return {
		calls,
		gameData: {
			getFactoryResource: (resref) => (resref === "GUISTMSC" ? af : null),
			freeItem: () => {},
			getItemSound: () => null,
		},
	};
}

test("r2154: IWD1/IWD2 repaint the identify rows from GUISTMSC (GUISTORE.py:507–508)", () => {
	for (const gameType of ["iwd", "how", "iwd2"]) {
		const svc = mkSvc(mkSession(), { gameType });
		const spy = frameSpy();
		// Keep the fixture's getItem/getAnySprite/exists: the redraw path needs them.
		svc.gs.gameData = { ...svc.gs.gameData, ...spy.gameData };
		const win = mkIdentifyWindow(new WindowManager(), gameType);
		bindStoreIdentifyWindow(win, null, svc);
		// Four images per row button (unpressed/pressed/selected/disabled) at cycle 0.
		// ItemButtonCount is 6 on IWD2 and EE, 4 otherwise (GUISTORE.py:1042 arm).
		const rows = spy.calls.length / 4;
		assert.equal(spy.calls.length, rows * 4, `${gameType}: four frames per row`);
		assert.equal(rows, gameType === "iwd2" ? 6 : 4, `${gameType}: every identify row is repainted`);
		assert.deepEqual(
			spy.calls.slice(0, 4).map((f) => f.index),
			[1, 2, 0, 3],
			`${gameType}: GUISTMSC 0, 1,2,0,3`,
		);
		assert.ok(
			spy.calls.every((f) => f.cycle === 0),
			`${gameType}: cycle 0 for every frame`,
		);
	}
});

test("r2154: BG2/PST keep the CHU picture and never ask for GUISTMSC (GUISTORE.py:507–508)", () => {
	for (const gameType of ["bg2", "bg2ee", "bgee", "pst", "pstee"]) {
		const svc = mkSvc(mkSession(), { gameType });
		const spy = frameSpy();
		// Keep the fixture's getItem/getAnySprite/exists: the redraw path needs them.
		svc.gs.gameData = { ...svc.gs.gameData, ...spy.gameData };
		const win = mkIdentifyWindow(new WindowManager(), gameType);
		bindStoreIdentifyWindow(win, null, svc);
		assert.equal(spy.calls.length, 0, `${gameType}: no GUISTMSC frames`);
	}
});
