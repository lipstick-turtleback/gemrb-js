// r1924 — the inn rent pane (GUISTORE:7) read against the oracle.
//
// `InitStoreRentWindow` / `UpdateStoreRentWindow` / `RentRoom` / `RentConfirm`
// (`GUISTORE.py:890–963`, `:1965–1994`, `:1935–1963`). Three laws the port had
// guessed at:
//   RT-1 the `RentIndex` seed (:906–913): the store dictionary spells an unavailable
//        room as None (`GUIScript.cpp:7129–7141`), `None or 0` is 0, so the seed test
//        `0 >= 0` always picks tier 0 — and the `SetVarAssoc` loop then overwrites the
//        variable with the *last* tier that has a truthy price (SET mirroring,
//        `GUIScript.cpp:1871–1882`). The port seeded the *first* available tier after
//        the loop instead, so its default room was the cheapest.
//   RT-2 `if not ok` (:919–921, :932–934) disables a None **or zero** price; the port
//        enabled every non-negative one.
//   PST's ids and its own room tables (:893–901, :85–86) and BG1's GUISTROC sprites
//        (:928–931) were missing.
// Documented deviations: RT-2's guard in RentRoom, RT-3's double-click guard and
// the refund of a refused rest (RENT-REFUND-1).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { bindStoreRentWindow, bindStoreSession } from "../src/GUIScripts/GUISTORE.js";
import {
	Button,
	ButtonState,
	ControlAction,
	getGuiDictionary,
	Label,
	Region,
	TextArea,
	WindowManager,
} from "../src/index.js";

function add(window, id, control) {
	control.controlId = id;
	window.addSubview(control);
	return control;
}

/** GUISTORE:7 as BG2/EE authors it: room icons 0–3, radio labels 4–7, RENTBTN 11,
 * RENTTA 12, RENTLBL 0x1000000d, STOTITLE 0x10000008, STOGOLD 0x10000009. */
function mkRentWindow({ pst = false } = {}) {
	const win = new WindowManager().createWindow(7, new Region(0, 0, 640, 480));
	for (let i = 0; i < 4; i++) {
		add(win, i, new Button(new Region(0, i * 30, 80, 28)));
		add(win, i + 4, new Button(new Region(90, i * 30, 200, 28)));
	}
	if (pst) {
		add(win, 8, new Button(new Region(400, 400, 80, 24)));
		add(win, 9, new TextArea(new Region(10, 200, 300, 120)));
		add(win, 0x1000000a, new Label(new Region()));
		add(win, 0x1000000b, new Label(new Region()));
		add(win, 0x1000000c, new Label(new Region()));
	} else {
		add(win, 11, new Button(new Region(400, 400, 80, 24)));
		add(win, 12, new TextArea(new Region(10, 200, 300, 120)));
		add(win, 0x10000008, new Label(new Region()));
		add(win, 0x10000009, new Label(new Region()));
		add(win, 0x1000000d, new Label(new Region()));
	}
	return win;
}

function mkRentConfirmWindow() {
	const win = new WindowManager().createWindow(11, new Region(0, 0, 300, 120));
	add(win, 0, new Button(new Region(0, 80, 80, 24)));
	add(win, 1, new Button(new Region(90, 80, 80, 24)));
	add(win, 3, new TextArea(new Region(0, 0, 280, 60)));
	return win;
}

function mkSvc({ gameType = "bg2ee", gold = 100, prices = [5, 0, 20, 0], rest = {} } = {}) {
	getGuiDictionary().set("RentIndex", 0);
	const sounds = [];
	const left = [];
	const sprites = [];
	const tokens = [];
	const thrown = [];
	const views = new Map();
	let restInfo = { Error: false, ErrorMsg: 0, Cutscene: false, ...rest };
	const store = {
		Name: "INN01",
		StoreName: 100,
		Type: 2, // Inn
		Flags: 128,
		RoomPrices: [...prices],
		AvailableRooms: prices.reduce((mask, price, i) => (price === null ? mask : mask | (1 << i)), 0),
		drinks: [],
	};
	const session = {
		store,
		getRoomPrice(tier) {
			if (!Number.isInteger(tier) || tier < 0 || tier >= 4) return null;
			if (!(store.AvailableRooms & (1 << tier))) return null;
			return store.RoomPrices[tier] ?? 0;
		},
		rentRoom(tier) {
			const cost = this.getRoomPrice(tier);
			if (cost === null) return { ok: false, reason: "unavailable" };
			if (svc.game.partyGold < cost) return { ok: false, reason: "gold", cost };
			svc.game.addGold(-cost);
			return { ok: true, cost };
		},
	};
	// GUISTORE.py:195 — the store is the module global now (r2101).
	bindStoreSession(session);
	let confirmWindows = 0;
	const svc = {
		gameType,
		isEE: gameType === "bg2ee",
		game: {
			partyGold: gold,
			addGold(delta) {
				this.partyGold += delta;
			},
		},
		gs: {
			gameData: {
				getFactoryResource: (ref) => {
					sprites.push(ref);
					return { getFrame: () => null };
				},
			},
			SetToken: (name, value) => tokens.push([name, value]),
		},
		getString: (ref) => `s${ref}`,
		// GemRB.GetVar answers None for a missing/None entry (GUIScript.cpp:4054–4068), and
		// boot's own seam mirrors that; the fake must too or `SetVar(RentIndex, None)` looks
		// like a 0.
		getVar: (name) => {
			const value = getGuiDictionary().get(name);
			return value === undefined ? null : value;
		},
		setVar: (name, value) => {
			if (value === null || value === undefined) getGuiDictionary().delete(name);
			else getGuiDictionary().set(name, value);
		},
		storeRef: "INN01",
		SetToken: (name, value) => tokens.push([name, value]),
		getView: (name) => views.get(name) ?? null,
		loadWindow: (id) => {
			if (id !== 11) return null;
			confirmWindows++;
			return mkRentConfirmWindow();
		},
		RestParty: async (...args) => {
			thrown.push(args);
			return restInfo;
		},
		// GUISTORE.py:123 — the binding (`GemRB.LeaveStore ()`), not an invented member (r2101).
		LeaveStore: () => left.push(store.Name),
		gamePause: () => {},
		playDefaultSound: (ref) => sounds.push(ref),
	};
	return {
		svc,
		store,
		sounds,
		left,
		sprites,
		tokens,
		thrown,
		setRest: (info) => {
			restInfo = info;
		},
		confirmCount: () => confirmWindows,
	};
}

test("r1924: the RentIndex seed lands on the LAST tier with a truthy price (RT-1)", () => {
	const { svc } = mkSvc({ prices: [5, 0, 20, 0] });
	const win = mkRentWindow();
	bindStoreRentWindow(win, null, svc);
	assert.equal(
		getGuiDictionary().get("RentIndex"),
		2,
		"SetVarAssoc mirrors each bound tier (:919–921)",
	);
	assert.equal(win.getControl(12).text, "s17521", "the seeded tier's description (:957)");
	assert.equal(win.getControl(0x1000000d).text, "20", "and its price (:960)");
	assert.equal(win.getControl(11).isDisabled(), false, "Rent is live (:962)");
});

test("r1924: a None or zero price disables its room (RT-2)", () => {
	const { svc } = mkSvc({ prices: [5, 0, null, 0] });
	const win = mkRentWindow();
	bindStoreRentWindow(win, null, svc);
	assert.equal(win.getControl(0).isDisabled(), false, "tier 0 is available");
	assert.equal(win.getControl(1).isDisabled(), true, "a zero price is falsy upstream (:919–921)");
	assert.equal(win.getControl(6).isDisabled(), true, "the radio too (:932–934)");
	assert.equal(win.getControl(2).isDisabled(), true, "None (no AvailableRooms bit) is disabled");
	assert.equal(win.getControl(3).isDisabled(), true);
});

test("r1924: a store with no rooms still seeds tier 0 and leaves Rent enabled (RT-1 quirk)", () => {
	const { svc } = mkSvc({ prices: [null, null, null, null] });
	const win = mkRentWindow();
	bindStoreRentWindow(win, null, svc);
	assert.equal(getGuiDictionary().get("RentIndex"), 0, "the seed's `0 >= 0` always picks tier 0");
	assert.equal(win.getControl(0x1000000d).text, "0", "a None price reads as 0 (:960)");
	assert.equal(win.getControl(11).isDisabled(), false, "and Rent stays enabled (:962)");
	for (const i of [0, 1, 2, 3, 4, 5, 6, 7]) {
		assert.equal(win.getControl(i).isDisabled(), true, `control ${i} is disabled`);
	}
});

test("r1924: PST remaps the rent controls and its own room tables (:893–901, :85–86)", () => {
	const { svc } = mkSvc({ gameType: "pst", prices: [7, 0, 0, 0] });
	const win = mkRentWindow({ pst: true });
	bindStoreRentWindow(win, null, svc);
	assert.equal(
		win.getControl(8).text,
		"s45306",
		"RENTBTN is control 8 on PST, PST's rent strref (:88)",
	);
	assert.equal(
		win.getControl(9).text,
		"s66865",
		"RENTTA is control 9 and PST has its own description",
	);
	assert.equal(win.getControl(0x1000000c).text, "7", "RENTLBL 0x1000000c (:899)");
	assert.equal(win.getControl(4).text, "s45308", "PST's own room name (:86)");
	assert.equal(win.getControl(0x1000000a).text, "S100", "STOTITLE 0x1000000a (:898)");
	assert.equal(win.getControl(0x1000000b).text, "100", "STOGOLD 0x1000000b (:898)");
});

test("r1924: BG1 gives the room labels their GUISTROC sprites (:928–931)", () => {
	const bg1 = mkSvc({ gameType: "bg1" });
	bindStoreRentWindow(mkRentWindow(), null, bg1.svc);
	assert.deepEqual(bg1.sprites, ["GUISTROC", "GUISTROC", "GUISTROC", "GUISTROC"]);

	const bg2 = mkSvc({ gameType: "bg2ee" });
	bindStoreRentWindow(mkRentWindow(), null, bg2.svc);
	assert.deepEqual(bg2.sprites, [], "BG2/EE draws no room sprites");
});

test("r1924: RentRoom refuses a room the party cannot afford (GUISTORE.py:1971–1974)", async () => {
	const { svc, confirmCount } = mkSvc({ gold: 3, prices: [5, 0, 0, 0] });
	const win = mkRentWindow();
	bindStoreRentWindow(win, null, svc);
	await win.getControl(11).performAction(ControlAction.Click);
	// The error window is unavailable in this fixture, so only the modal count tells:
	assert.equal(confirmCount(), 0, "no confirm modal opens");
	assert.equal(svc.game.partyGold, 3, "nothing is charged");
});

test("r1924: RentRoom opens the GUISTORE:11 confirm modal (GUISTORE.py:1976–1994)", async () => {
	const { svc, confirmCount } = mkSvc({ gold: 100, prices: [5, 0, 0, 0] });
	const win = mkRentWindow();
	bindStoreRentWindow(win, null, svc);
	await win.getControl(11).performAction(ControlAction.Click);
	assert.equal(confirmCount(), 1);
});

test("r1924: RentConfirm pays, rests and reports the healed HP (GUISTORE.py:1935–1963)", async () => {
	const { svc, tokens, thrown } = mkSvc({ gold: 100, prices: [5, 0, 0, 0] });
	const win = mkRentWindow();
	bindStoreRentWindow(win, null, svc);
	await win.getControl(11).performAction(ControlAction.Click);
	const confirm = mkRentConfirmWindow();
	// Drive the real flow: RentRoom loaded its own confirm window, so mirror the press.
	svc.loadWindow = () => confirm;
	await win.getControl(11).performAction(ControlAction.Click);
	await confirm.getControl(0).performAction(ControlAction.Click);
	assert.equal(svc.game.partyGold, 95, "the room's price is paid");
	assert.deepEqual(thrown.at(-1), [18, 1, 0], "RestParty(18, 1, healFor) (:1943)");
	assert.deepEqual(tokens.at(-1), ["HP", "0"], "the restedfor HP token (:1957)");
	assert.equal(win.getControl(12).text, "s16476", "restedfor (:1958)");
	assert.equal(getGuiDictionary().get("RentIndex"), undefined, "RentIndex is cleared (:1959)");
	assert.equal(win.getControl(4).state, ButtonState.ENABLED, "the room icon is re-enabled (:1961)");
});

test("DEADOPT-1: with Enable Confirmation off a room is rented without a question", async (t) => {
	getGuiDictionary().set("Enable Confirmation", 0);
	t.after(() => getGuiDictionary().delete("Enable Confirmation"));
	const { svc, confirmCount, thrown } = mkSvc({ gold: 100, prices: [5, 0, 0, 0] });
	const win = mkRentWindow();
	bindStoreRentWindow(win, null, svc);
	await win.getControl(11).performAction(ControlAction.Click);
	await new Promise(setImmediate); // the night passes
	assert.equal(confirmCount(), 0);
	assert.equal(svc.game.partyGold, 95, "once");
	assert.deepEqual(thrown.at(-1), [18, 1, 0]);
});

test("r1924: a refused rest gives the gold back (RENT-REFUND-1)", async () => {
	const { svc } = mkSvc({ gold: 100, prices: [5, 0, 0, 0], rest: { Error: true, ErrorMsg: 4242 } });
	const win = mkRentWindow();
	bindStoreRentWindow(win, null, svc);
	const confirm = mkRentConfirmWindow();
	svc.loadWindow = () => confirm;
	await win.getControl(11).performAction(ControlAction.Click);
	await confirm.getControl(0).performAction(ControlAction.Click);
	assert.equal(svc.game.partyGold, 100, "no night, no payment");
	assert.match(win.getControl(0x10000009).text, /100/, "the purse on the page says so");
});

test("r1924: a cutscene closes the store (GUISTORE.py:1953–1955)", async () => {
	const { svc, left } = mkSvc({ gold: 100, prices: [5, 0, 0, 0], rest: { Cutscene: true } });
	const win = mkRentWindow();
	bindStoreRentWindow(win, null, svc);
	const confirm = mkRentConfirmWindow();
	svc.loadWindow = () => confirm;
	await win.getControl(11).performAction(ControlAction.Click);
	await confirm.getControl(0).performAction(ControlAction.Click);
	assert.deepEqual(left, ["INN01"], "CloseStoreWindow leaves the store (:1954)");
});
