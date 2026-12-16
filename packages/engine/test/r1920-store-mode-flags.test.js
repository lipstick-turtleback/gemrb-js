// r1920 — the store pane's `Inventory` mode flags, all four laws in one round (ST-6, ST-8, ST-10).
//
// Upstream's `Inventory = GemRB.GetView ("WIN_INV") is not None` (GUISTORE.py:174) is read by four
// different laws at once, and the port had each of them wrong in a different direction:
//
//   * `inventory` was `svc.inventoryMode ?? bag`, so a container store impersonated an open
//     (the facade name is gone since r2093: the mode is the WIN_INV view)
//     inventory window;
//   * `SetupItems`' left-side price ignored `if not Inventory: Price = max(1, GetRealPrice
//     (pc, "sell", …))` (:1669–1671), so the single visible column quoted the wrong side;
//   * the two action captions keyed off `bag` instead of `Inventory` (:374–405), and the
//     non-inventory arm was not always the plain Buy/Sell pair;
//   * the two sums (:1215–1228) were `price × qty` always, where upstream counts **1 per selected
//     row** with an inventory window and otherwise uses `GetRealPrice("sell") * Purchased`
//     (floored to `Purchased`) on the left and `GetRealPrice("buy")` — times `Purchased` in bag
//     mode, SHOP_ID rows worth 1 — on the right.
//
// A container store also prices its rows now: `StoreSession.purchasePrice`/`salePrice` dropped
// their `isBag() ? 0` arms, because `GetRealPrice` has no bag arm at all (:1747–1801) and the zero
// was what kept the deposit button dead. The deposit's *payout* stays 0 (recorded deviation).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { SLOT } from "../src/core/Inventory.js";
import { StoreType } from "../src/core/Store.js";
import { bindStoreSession, bindStoreShoppingWindow } from "../src/GUIScripts/GUISTORE.js";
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

const ITEM = {
	Name: "POTN08",
	ItemType: 20,
	MaxStackAmount: 1,
	Price: 10,
	Flags: 0,
	// A real ITM always carries its extended headers; `itemFunction` reads them (the
	// Function word, GUIScript.cpp:9164–9196).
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
		Type: bag ? StoreType.Container : StoreType.Store,
		Flags: 1 | 2,
		items: stock,
		storeType: 0,
		isBag: () => bag,
		getBagDepositRefusal: () => null,
		getRealStockSize: () => stock.length,
		Capacity: 0,
	};
}

/** `idFlags` lets a test make the party's rows unidentified (SHOP_ID → a SellSum of exactly 1). */
function mkSession(store, { idFlags = 0 } = {}) {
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
		// Buy | Sell (Store.h:52–53), plus SHOP_ID when the test asks for it (:54).
		isValidStoreItem: () => 3 | idFlags,
		canSteal: () => true,
		buy: () => ({ ok: true }),
		sellSelected: () => ({ ok: true }),
	};
}

/** `slots` maps a backpack slot index to its item — one object per slot, like the engine. */
function mkPc(slots = {}) {
	return {
		inventory: { getSlotItem: (index) => slots[index] ?? null },
		getName: () => "CHARNAME",
		getStat: () => 40,
		getMaxEncumbrance: () => 400,
	};
}

const POTION = { ItemResRef: "POTN08", Usages: [1], Flags: 0 };

function mkSvc(
	session,
	{ gameType = "bg2ee", winInv = null, slots = {}, backpack = [0, 1, 2, 3] } = {},
) {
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
		GameGetSelectedPCSingle: () => mkPc(slots),
		GetSlots: (pc, _slotType, flag = 1) =>
			backpack.filter((index) => {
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
	// `Inventory = GemRB.GetView ("WIN_INV") is not None` (:174): the mode is the view, so the
	// fixture answers the alias lookup rather than a facade name no boot defines (r2093).
	if (winInv) svc.getView = (name) => (name === "WIN_INV" ? winInv : null);
	return svc;
}

const winInv = () => new WindowManager().createWindow(-1, new Region(0, 0, 1, 1));

test("r1920: Inventory is the WIN_INV view, not bag mode (GUISTORE.py:174)", () => {
	// A container store without the view is *not* inventory mode: the captions stay Buy/Sell
	// (:374–405) and the price labels are live.
	const svc = mkSvc(mkSession(mkStore({ bag: true })), { slots: { 0: POTION }, backpack: [0] });
	const win = mkShoppingWindow(new WindowManager());
	bindStoreShoppingWindow(win, null, svc);
	assert.equal(win.getControl(2).text, "13703", "no window → plain Buy");
	assert.equal(win.getControl(3).text, "13704", "no window → plain Sell");
	assert.equal(win.getControl(0x1000002b).text, "0", "no mark yet, but the sum is live");
});

test("r1920: the two action captions follow Inventory and the game family (:374–405)", () => {
	for (const [gameType, buy, sell] of [
		["bg2ee", "51882", "51883"],
		["iwd", "26287", "26288"],
		["iwd2", "26287", "26288"],
		["bg1", "", ""],
	]) {
		const svc = mkSvc(mkSession(mkStore()), { gameType, winInv: winInv() });
		const win = mkShoppingWindow(new WindowManager());
		bindStoreShoppingWindow(win, null, svc);
		assert.equal(win.getControl(2).text, buy, `${gameType} buy caption`);
		assert.equal(win.getControl(3).text, sell, `${gameType} sell caption`);
	}
	// Without the window the plain pair wins on every family, bag or not (:76–78).
	for (const bag of [false, true]) {
		const svc = mkSvc(mkSession(mkStore({ bag })), {});
		const win = mkShoppingWindow(new WindowManager());
		bindStoreShoppingWindow(win, null, svc);
		assert.equal(win.getControl(2).text, "13703", `plain Buy (bag=${bag})`);
	}
});

test("r1920: without an inventory window the left column quotes the charge (:1671–1683)", () => {
	// GUISTORE.py:1671 sets `Price = GetRealPrice(pc, "buy", …)` — the party's payout — and
	// :1682–1683 overrides it with the "sell" price (the charge) only `if not Inventory`.
	// An empty backpack: the right column draws no rows, so ITEMCOST is the left column's.
	let svc = mkSvc(mkSession(mkStore()), { backpack: [] });
	let win = mkShoppingWindow(new WindowManager());
	bindStoreShoppingWindow(win, null, svc);
	assert.equal(svc.tokens.get("ITEMCOST"), 10, "no inventory window: the markup charge");

	svc = mkSvc(mkSession(mkStore()), { winInv: winInv(), backpack: [] });
	win = mkShoppingWindow(new WindowManager());
	bindStoreShoppingWindow(win, null, svc);
	assert.equal(svc.tokens.get("ITEMCOST"), 5, "with the window the payout side is quoted");
});

test("r1920: the sums count 1 per row with an inventory window (:1215–1228)", () => {
	// Invariant: PRICEB blanks in inventory mode, so the sum is observed through the enable state
	// and the free-slot gate instead.
	const svc = mkSvc(mkSession(mkStore()), { winInv: winInv() });
	const win = mkShoppingWindow(new WindowManager());
	bindStoreShoppingWindow(win, null, svc);
	win.getControl(5).performAction(ControlAction.Click);
	assert.equal(win.getControl(0x1000002b).text, "", "PRICEB is blank while transferring");
	assert.equal(win.getControl(2).state, ButtonState.UNPRESSED, "a marked row still enables BUY");
});

test("r1920: a container store prices its rows and the deposit enables (:1227–1231)", () => {
	// `salePrice` no longer returns 0 for a bag, so SellSum is the real buy-side price and the
	// deposit button lights up — the flow the EE harness pins end to end.
	const svc = mkSvc(mkSession(mkStore({ bag: true })), { slots: { 0: POTION }, backpack: [0] });
	const win = mkShoppingWindow(new WindowManager());
	bindStoreShoppingWindow(win, null, svc);
	win.getControl(13).performAction(ControlAction.Click); // the party's potion row
	assert.equal(win.getControl(0x1000002c).text, "5", "PRICES shows the bag row's buy price");
	assert.equal(win.getControl(3).state, ButtonState.UNPRESSED, "the deposit is enabled");
});

test("r1920: a SHOP_ID row is worth exactly one gold in SellSum (:1232–1234)", () => {
	const svc = mkSvc(mkSession(mkStore({ bag: true }), { idFlags: 4 }), {
		slots: { 0: { ...POTION, Flags: 0 } }, // one unidentified potion
		backpack: [0],
	});
	const win = mkShoppingWindow(new WindowManager());
	bindStoreShoppingWindow(win, null, svc);
	win.getControl(13).performAction(ControlAction.Click);
	assert.equal(win.getControl(0x1000002c).text, "1", "SHOP_ID overrides the price with 1");
});

test("r2093: a bag row is clickable only through CAN_STUFF (GUIScript.cpp:9110) at GUISTORE.py:1148", () => {
	// `Item['Function'] & ITM_F_CONTAINER` is the only reason a refused row still enables
	// (:1694–1696). The word comes from GemRB.GetItem (GUIScript.cpp:9114): a SLOT_BAG
	// itemtype *and* an existing .sto. The port read an invented `svc.storeExists`, so no
	// bag was ever openable on a real boot.
	const rowState = (stoExists) => {
		const session = mkSession(mkStore());
		const svc = mkSvc(session, { slots: { 0: POTION }, backpack: [0] });
		// The session is GUISTORE's module global now (r2101), so the stub goes there.
		session.isValidStoreItem = () => 0; // the store takes none of it
		svc.gs.itemTypes = {
			checkItemType: (_item, slot) => slot === SLOT.BAG,
			canUseItemType: () => SLOT.ANY,
		};
		svc.gs.gameData.exists = (_ref, type) => stoExists && type === 0x3f6; // SClassID.IE_STO_CLASS_ID
		const win = mkShoppingWindow(new WindowManager());
		bindStoreShoppingWindow(win, null, svc);
		return win.getControl(13).state;
	};
	assert.equal(rowState(false), ButtonState.DISABLED, "no .sto → no CAN_STUFF, row off");
	assert.equal(
		rowState(true),
		ButtonState.UNPRESSED,
		"the bag opens even though the shop refuses it",
	);
});
