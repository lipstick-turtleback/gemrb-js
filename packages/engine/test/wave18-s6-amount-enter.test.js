// SPDX-License-Identifier: GPL-2.0-or-later
// Wave-18 S6-07 — Enter on the item-amount field must not confirm the purchase (W18-S6-07).
//
// GUISTORE.py:1329–1334 gives control 6 only `SetText`/`SetFlags`/`Focus`. Upstream's TextEdit
// performs `Action::Done` on Return (TextEdit.cpp:52–56) and OpenItemAmountWindow leaves that
// action unset, so Enter is a no-op there; the only confirm path is the Done button
// (:1361–1364, `Button.OnPress (Confirm)`). The port bound the purchase to
// `ControlAction.CustomAction` — the port's `TextEdit.Action.Done` (TextEdit.js:37) — which made
// Enter confirm: an undocumented QoL deviation, removed here.
//
// The window is built from the engine's own controls so the TextEdit's Return law is the real
// one; the store pane is bound from a synthetic session (the row's DoubleClick is the one path
// that opens the amount window, GUISTORE.py:1330–1334).

import assert from "node:assert/strict";
import { test } from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { TextEdit } from "../src/core/GUI/TextEdit.js";
import { Window } from "../src/core/GUI/Window.js";
import { StoreType } from "../src/core/Store.js";
import { bindStoreSession, bindStoreShoppingWindow } from "../src/GUIScripts/GUISTORE.js";

/** A real Window whose controls materialise on demand, so the panes' View plumbing (sub-labels,
 * subview insertion) is the engine's. Control 6 of the amount pane is a real TextEdit. */
function mkWindow({ textEditIds = [] } = {}) {
	const controls = new Map();
	const win = new Window(new Region(0, 0, 640, 480));
	win.controls = controls;
	win.closed = false;
	win.getControl = (id) => {
		if (!controls.has(id)) {
			const frame = new Region(0, 0, 20, 20);
			controls.set(id, textEditIds.includes(id) ? new TextEdit(frame) : new Button(frame));
		}
		return controls.get(id);
	};
	win.close = () => {
		win.closed = true;
	};
	return win;
}

const STOCK = {
	ItemResRef: "ITEM0001",
	Usages: [1],
	Flags: 1, // identified
	AmountInStock: 5,
	InfiniteSupply: 0,
	Purchased: 0,
};

function mkSvc(pc, amountWindow) {
	const session = {
		store: {
			Name: "SHOP05",
			StoreName: 100,
			Type: StoreType.Store,
			Flags: 1 | 2, // Buy | Sell
			items: [STOCK],
			storeType: 0,
			isBag: () => false,
			getBagDepositRefusal: () => null,
			getRealStockSize: () => 1,
			Capacity: 0,
		},
		// Store::GetRealStockSize/GetItem(idx, true) (Store.cpp:65–77, :162–180): this fixture's
		// store holds no conditional stock, so the trigger-aware view is the whole list.
		stockView() {
			return this.store.items;
		},
		game: { partyGold: 100, addGold() {} },
		sv: {
			getItem: (ref) => ({ Name: ref, ItemResRef: ref, MaxStackAmount: 1, getItemName: () => 100 }),
		},
		purchasePrice: () => 10,
		salePrice: () => 5,
		saleQuote: () => 5,
		isValidStoreItem: () => 3,
		buy: () => ({ ok: true }),
		sellSelected: () => ({ ok: true }),
	};
	const vars = new Map();
	return {
		session,
		isEE: true,
		gameType: "bg2", // GameCheck.IsBG2OrEE → the 16-pane amount window (:1302–1310)
		game: session.game,
		getString: (ref) => `str${ref}`,
		getVar: (name) => vars.get(name) ?? 0,
		setVar: (name, value) => vars.set(name, value),
		GameGetSelectedPCSingle: () => pc,
		GetSlots: () => [0, 1],
		getFont: () => null,
		SetToken: () => {},
		PlaySound: () => {},
		gs: {
			gameData: {
				getItem: (ref) => ({
					extHeaders: [], // a real Item always carries its headers
					Name: ref,
					ItemIcon: ref,
					MaxStackAmount: 1,
					getItemName: () => 100,
				}),
				freeItem() {},
				getAnySprite: () => null,
				getFactoryResource: () => null,
				exists: () => false,
				getStore: () => null,
			},
			getGame: () => ({ slotTable: { querySlot: (row) => row } }),
			itemTypes: { checkItemType: () => false, canUseItemType: () => 0 },
		},
		loadWindow: (id) => (id === 16 ? amountWindow : null),
	};
}

const pc = {
	inventory: { getSlotItem: () => null },
	getName: () => "CHARNAME",
	getStat: () => 40,
	getMaxEncumbrance: () => 400,
	getEquippedSlot: () => -1,
};

/** Bind the shop pane and double-click the first stock row — the only path to the amount window. */
function openAmountWindow() {
	STOCK.Purchased = 0;
	const amountWindow = mkWindow({ textEditIds: [6] });
	const svc = mkSvc(pc, amountWindow);
	bindStoreSession(svc.session);
	const win = mkWindow();
	bindStoreShoppingWindow(win, null, svc);
	win.getControl(5).performAction(ControlAction.DoubleClick);
	assert.ok(amountWindow.controls.has(6), "the amount window opened (GUISTORE.py:1300–1385)");
	return { amountWindow, shop: win };
}

test("W18-S6-07: Enter in the amount field does not confirm (GUISTORE.py:1329–1334)", () => {
	const { amountWindow, shop } = openAmountWindow();
	const edit = amountWindow.getControl(6);
	const buy = shop.getControl(2);
	const price = shop.getControl(0x1000002b);
	// :1331–1334 — the field starts at the row's quantity and takes the focus
	assert.equal(edit.queryText(), "1");
	assert.equal(buy.state, ButtonState.DISABLED, "nothing selected yet");
	assert.equal(price.text, "0");

	// the player types a quantity and presses Return: TextEdit.cpp:52–56 fires Action::Done
	edit.setText("2");
	edit.performAction(ControlAction.CustomAction);
	assert.equal(price.text, "0", "no selection was made — Enter must not confirm");
	assert.equal(buy.state, ButtonState.DISABLED, "the Buy button stays dead");
	assert.equal(amountWindow.closed, false, "and the window stays open");

	// the Done button is the confirm path (:1361–1364)
	amountWindow.getControl(2).performAction(ControlAction.Click);
	assert.equal(price.text, "20", "2 × GetRealPrice(buy)");
	assert.equal(buy.state, ButtonState.UNPRESSED, "the selection enables Buy");
	assert.equal(amountWindow.closed, true, "Done closes the window");
});

test("W18-S6-07: Cancel closes without a selection, Enter clamps nothing", () => {
	const { amountWindow, shop } = openAmountWindow();
	const edit = amountWindow.getControl(6);
	edit.setText("99"); // past the row's stock of 5 — only ConfirmItemAmount clamps (:1374–1380)
	edit.performAction(ControlAction.CustomAction);
	assert.equal(shop.getControl(2).state, ButtonState.DISABLED, "Enter did not clamp or confirm");
	amountWindow.getControl(1).performAction(ControlAction.Click);
	assert.equal(amountWindow.closed, true, "Cancel closes too");
	assert.equal(shop.getControl(2).state, ButtonState.DISABLED, "but selects nothing");
});
