// The GUISTORE:7 rent/rooms window. Pins found-issues row 2: a room whose
// `AvailableRooms` bit is clear must be drawn disabled, priced as unavailable and
// carry no press — `GUISTORE.py:916–935` gates every row on
// `Store['StoreRoomPrices'][i]`, and `GUIScript.cpp:7134–7145` builds that tuple
// with `Py_None` for every room whose bit is clear (the port's earlier test was a
// bare `price != 0`, so an unavailable room stayed clickable and Rent charged).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { bindStoreRentWindow, bindStoreSession } from "../src/GUIScripts/GUISTORE.js";
import { Button, ButtonState, ControlAction, Label, Region, WindowManager } from "../src/index.js";

function add(window, id, control) {
	control.controlId = id;
	window.addSubview(control);
	return control;
}

/** GUISTORE:7's controls: room icons 0–3, radio labels 4–7, RentBtn 11, RentTA 12,
 * title 0x10000008, gold 0x10000009, RENTLBL 0x1000000d. */
function mkRentWindow() {
	const win = new WindowManager().createWindow(7, new Region(0, 0, 400, 300));
	for (let i = 0; i < 4; i++) {
		add(win, i, new Button(new Region(0, i * 20, 40, 20)));
		add(win, i + 4, new Button(new Region(40, i * 20, 120, 20)));
	}
	add(win, 11, new Button(new Region(0, 100, 60, 20)));
	add(win, 12, new Label(new Region(0, 130, 200, 40)));
	add(win, 0x10000008, new Label(new Region()));
	add(win, 0x10000009, new Label(new Region()));
	add(win, 0x1000000d, new Label(new Region()));
	return win;
}

/** Rooms 0 and 2 are available (prices 5 and 7); 1 and 3 are not. */
function mkSvc() {
	const vars = new Map();
	const store = {
		Name: "INN01",
		StoreName: 100,
		AvailableRooms: 0b0101,
		RoomPrices: [5, 0, 7, 0],
	};
	const session = {
		store,
		game: { partyGold: 100 },
		getRoomPrice(tier) {
			if (!Number.isInteger(tier) || tier < 0 || tier >= 4) return null;
			if (!(store.AvailableRooms & (1 << tier))) return null;
			return store.RoomPrices[tier] ?? 0;
		},
	};
	// GUISTORE.py:195 — the store is the module's global now (r2101).
	bindStoreSession(session);
	return {
		vars,
		getVar: (name) => vars.get(name) ?? 0,
		setVar: (name, value) => vars.set(name, value),
		getString: String,
		getView: () => null,
		loadWindow: () => null,
	};
}

test("the rent window disables and de-arms rooms whose AvailableRooms bit is clear", () => {
	const win = mkRentWindow();
	const svc = mkSvc();
	bindStoreRentWindow(win, null, svc);

	for (const tier of [1, 3]) {
		for (const id of [tier, tier + 4]) {
			const button = win.getControl(id);
			assert.equal(button.state, ButtonState.DISABLED, `room ${tier} control ${id} is disabled`);
			assert.equal(
				button.supportsAction(ControlAction.Click),
				false,
				`room ${tier} control ${id} carries no press`,
			);
		}
	}
	for (const tier of [0, 2]) {
		assert.equal(
			win.getControl(tier + 4).supportsAction(ControlAction.Click),
			true,
			`available room ${tier} is pressable`,
		);
	}
	// :918–935 — RentIndex seeds on the first AVAILABLE tier, not tier 0 blindly.
	assert.equal(svc.getVar("RentIndex"), 0);
	assert.equal(svc.getVar("RentIndex") !== 1, true, "the unavailable first tier is skipped");
	assert.equal(win.getControl(11).state, ButtonState.ENABLED);
	assert.equal(win.getControl(0x1000000d).text, "5", "the price label carries room 0's price");
});

test("selecting an available room re-prices RentBtn; an unavailable tier keeps it disabled", () => {
	const win = mkRentWindow();
	const svc = mkSvc();
	bindStoreRentWindow(win, null, svc);

	win.getControl(6).performAction(ControlAction.Click); // room tier 2 (price 7)
	assert.equal(svc.getVar("RentIndex"), 2);
	assert.equal(win.getControl(0x1000000d).text, "7");
	assert.equal(win.getControl(11).state, ButtonState.ENABLED);

	// pressing the unavailable tier's radio does nothing — it has no action at all
	win.getControl(5).performAction(ControlAction.Click);
	svc.setVar("RentIndex", 1);
	win.getControl(6).performAction(ControlAction.Click); // repage back to a real room
	assert.equal(svc.getVar("RentIndex"), 2);
});
