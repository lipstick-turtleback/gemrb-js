// r1922 — the donate pane (GUISTORE:9) read against the oracle, plus DT-1.
//
// `InitStoreDonateWindow` / `UpdateStoreDonateWindow` / `DonateGold` (`GUISTORE.py:634–698`,
// `:1802–1835`) are small but three laws meet in them: the amount clamp against the party's gold,
// the reputation purchase (`IncreaseReputation`, `GUIScript.cpp:4845–4860` — repmod.2da rows 8 and
// 4), and the rumour chance (`donarumr.2da`, capped at 100, "the cap is from the original").
//
// DT-1: the +/− handlers read the field with `Number(text)`, where upstream calls
// `Field.QueryInteger()` (`GUIScript.cpp:10536–10542`). An empty or garbage entry therefore
// produced `NaN`, and "+" wrote the literal string "NaN" into the field and left Donate enabled.
// The port now parses once, tolerantly, and every reader shares that parse.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Table } from "../src/core/Table.js";
import { bindStoreDonateWindow, bindStoreSession } from "../src/GUIScripts/GUISTORE.js";
import { DS } from "../src/includes/defsounds.js";
import {
	Button,
	ButtonState,
	ControlAction,
	Label,
	Region,
	TextArea,
	TextEdit,
	WindowManager,
} from "../src/index.js";

function add(window, id, control) {
	control.controlId = id;
	window.addSubview(control);
	return control;
}

/** GUISTORE:9 — DONATE 3, field 5, + 6, − 7, graphics 10, textarea 0, title 0x10000007,
 * gold 0x10000008 (GUISTORE.py:648–652). */
function mkDonateWindow(windows) {
	const win = windows.createWindow(9, new Region(0, 0, 640, 480));
	add(win, 0, new TextArea(new Region(0, 100, 400, 200)));
	add(win, 3, new Button(new Region(0, 320, 80, 24)));
	add(win, 5, new TextEdit(new Region(200, 320, 100, 24)));
	add(win, 6, new Button(new Region(300, 320, 24, 24)));
	add(win, 7, new Button(new Region(330, 320, 24, 24)));
	add(win, 10, new Button(new Region(0, 0, 1, 1)));
	add(win, 0x10000007, new Label(new Region()));
	add(win, 0x10000008, new Label(new Region()));
	return win;
}

function mkStore({ storeName = 100 } = {}) {
	return {
		Name: "TMPL01",
		StoreName: storeName,
		Type: 3, // Temple
		Flags: 1 | 2 | 16,
		items: [],
		RumoursTemple: "TEMP01",
		isBag: () => false,
	};
}

function mkSvc({ gold = 1000, repMods = { 4: 1, 8: 100 }, rumour = 42, factor = 3 } = {}) {
	const vars = new Map();
	const sounds = [];
	const rumours = [];
	let reputation = 10;
	const store = mkStore();
	const game = {
		partyGold: gold,
		get reputation() {
			return reputation;
		},
		setReputation(value) {
			reputation = value;
		},
		addGold(delta) {
			this.partyGold += delta;
		},
	};
	// GUISTORE.py:195 — the store is the module global now (r2101). The gold write is
	// `GameSetPartyGold` (`StoreSession#setPartyGold`, STORE17-F1/r2107), so the fake session
	// carries the same Game the script reads.
	bindStoreSession({
		store,
		game,
		setPartyGold(total) {
			game.partyGold = total >>> 0;
		},
	});
	const svc = {
		gameType: "bg2ee",
		isEE: true,
		game,
		gameData: {
			// GetReputationMod (TableMgr) — repmod.2da column 1, row 8 = the donation floor,
			// row 4 = how much reputation one donation buys (GUIScript.cpp:4852–4858).
			getReputationMod: (row) => repMods[row] ?? 0,
			loadTable: (name) =>
				name === "donarumr" ? new Table(`2DA V1.0\n*\nVALUE\nRUMORRATE ${factor}\n`) : null,
		},
		getString: (ref) => `s${ref}`,
		getVar: (name) => vars.get(name) ?? 0,
		setVar: (name, value) => vars.set(name, value),
		GetRumour: (chance, table) => {
			rumours.push({ chance, table });
			return rumour;
		},
		playSound: (ref) => sounds.push(ref),
		GameGetSelectedPCSingle: () => ({ getName: () => "CHARNAME", getStat: () => 40 }),
		playDefaultSound: () => {},
		gs: {
			gameData: { getItem: () => null, getAnySprite: () => null, getFactoryResource: () => null },
			SetToken: () => {},
			itemTypes: { checkItemType: () => false, canUseItemType: () => 0 },
		},
		loadWindow: () => null,
	};
	return { svc, sounds, rumours, store };
}

test("r1922: the donation field clamps to the party's gold (GUISTORE.py:688–698)", () => {
	const { svc } = mkSvc({ gold: 40 });
	const win = mkDonateWindow(new WindowManager());
	bindStoreDonateWindow(win, null, svc);
	const field = win.getControl(5);
	field.setText("500");
	field.performAction(TextEdit.Action.Change);
	assert.equal(field.queryText(), "40", "the field rewrites itself to the gold");
	assert.equal(win.getControl(3).isDisabled(), false, "a clamped non-zero donation stays live");
	assert.equal(win.getControl(0x10000008).text, "40", "the gold label");
});

test("r1922: DT-1 — the +/− buttons parse an empty or garbage field as 0 (QueryInteger)", () => {
	const { svc } = mkSvc({ gold: 100 });
	const win = mkDonateWindow(new WindowManager());
	bindStoreDonateWindow(win, null, svc);
	const field = win.getControl(5);
	const plus = win.getControl(6);
	const minus = win.getControl(7);

	field.setText("");
	plus.performAction(ControlAction.Click);
	assert.equal(field.queryText(), "1", "an empty field reads 0, so + gives 1");

	field.setText("abc");
	plus.performAction(ControlAction.Click);
	assert.equal(field.queryText(), "1", "garbage reads 0 as well");

	field.setText("3");
	minus.performAction(ControlAction.Click);
	assert.equal(field.queryText(), "2");

	// The clamp holds here too: + on a field already at the gold ceiling stays there.
	field.setText("100");
	plus.performAction(ControlAction.Click);
	assert.equal(field.queryText(), "100");
	// …and − below zero floors at zero, which kills the button.
	field.setText("0");
	minus.performAction(ControlAction.Click);
	assert.equal(field.queryText(), "0");
	assert.equal(win.getControl(3).isDisabled(), true, "a zero donation disables Donate");
});

test("r1922: DonateGold pays, buys reputation past the floor, and appends both texts", () => {
	const { svc, sounds, rumours } = mkSvc({ gold: 500, repMods: { 4: 1, 8: 100 } });
	const win = mkDonateWindow(new WindowManager());
	bindStoreDonateWindow(win, null, svc);
	const field = win.getControl(5);
	field.setText("150");
	field.performAction(TextEdit.Action.Change); // the entry's OnChange (:662) enables Donate
	win.getControl(3).performAction(ControlAction.Click);

	// GUISTORE.py:1825–1828 — the gold leaves regardless, the feedback string depends on the
	// reputation result (10468 good / 10469 bad), and the rumour text follows when there is one.
	assert.equal(svc.game.partyGold, 350);
	assert.equal(svc.game.reputation, 11, "repmod row 4 = 1 point");
	assert.equal(win.getControl(0).text, "s10468\n\ns42\n\n");
	assert.deepEqual(sounds, [DS.DS_DONATE1]);
	// donarumr's RUMORRATE × donation, capped at 100 (:1815–1818), plus the store's own table.
	assert.deepEqual(rumours, [{ chance: 100, table: "TEMP01" }]);
});

test("r1922: a donation under the floor buys no reputation and plays the failure sound", () => {
	const { svc, sounds } = mkSvc({ gold: 500, repMods: { 4: 1, 8: 200 }, rumour: -1 });
	const win = mkDonateWindow(new WindowManager());
	bindStoreDonateWindow(win, null, svc);
	const field = win.getControl(5);
	field.setText("150");
	field.performAction(TextEdit.Action.Change);
	win.getControl(3).performAction(ControlAction.Click);
	assert.equal(svc.game.partyGold, 350, "the gold still leaves");
	assert.equal(svc.game.reputation, 10, "below the floor: no reputation");
	assert.equal(win.getControl(0).text, "s10469\n\n", "no rumour text when GetRumour says -1");
	assert.deepEqual(sounds, [DS.DS_DONATE2]);
});

test("r1922: the rumour chance never exceeds 100 and scales with the factor", () => {
	for (const [factor, donation, chance] of [
		[3, 10, 30],
		[3, 50, 100],
		[7, 10, 70],
	]) {
		const { svc, rumours } = mkSvc({ gold: 1000, factor, rumour: -1 });
		const win = mkDonateWindow(new WindowManager());
		bindStoreDonateWindow(win, null, svc);
		win.getControl(5).setText(String(donation));
		win.getControl(5).performAction(TextEdit.Action.Change);
		win.getControl(3).performAction(ControlAction.Click);
		assert.equal(rumours[0].chance, chance, `factor ${factor} × ${donation}`);
	}
});

test("W17-S6-18 disproven: DonatePress spends the typed amount unclamped (GUISTORE.py:1813)", () => {
	// The row read the redraw's clamp (:693–695, pinned above) as if it lived in the press.
	// Upstream's DonateGold reads `int("0"+Field.QueryText())` and subtracts it with no clamp,
	// so a typed overdraft goes through and the party can be driven past zero — a quirk the
	// port keeps. Only the redraw (SetItemAmount / UpdateStoreDonateWindow) clamps.
	const { svc } = mkSvc({ gold: 40, repMods: { 4: 1, 8: 1 } });
	const win = mkDonateWindow(new WindowManager());
	bindStoreDonateWindow(win, null, svc);
	const field = win.getControl(5);
	// arm the button through the normal path, then leave a larger value in the field
	field.setText("40");
	field.performAction(TextEdit.Action.Change);
	field.setText("500"); // no Change event: the press reads the field as typed, like DonateGold
	win.getControl(3).performAction(ControlAction.Click);
	// ieDword storage (Game.h:257): `-460` is the bit pattern, and `setPartyGold` keeps it
	// (rule 26 — never a negative JS number in a stored ieDword).
	assert.equal(
		svc.game.partyGold,
		(40 - 500) >>> 0,
		"GameSetPartyGold(gold - donation) with no clamp",
	);
	assert.equal(svc.game.partyGold | 0, -460);
	assert.equal(
		svc.game.reputation,
		11,
		"IncreaseReputation(500) clears the floor and buys a point",
	);
});

test("DONATE-ZERO-1: digits typed before the field's lone 0 replace it", () => {
	const { svc } = mkSvc({ gold: 5000 });
	const win = mkDonateWindow(new WindowManager());
	bindStoreDonateWindow(win, null, svc);
	const field = win.getControl(5);
	const type = (text) => {
		for (const digit of text) field.onTextInput({ text: digit });
	};
	field.textContainer.cursorHome(); // where a click left of the 0 puts the caret
	type("500");
	assert.equal(field.queryText(), "500", "not 5000, the whole purse");
	field.setText("1");
	field.performAction(TextEdit.Action.Change);
	field.textContainer.cursorEnd();
	type("0");
	assert.equal(field.queryText(), "10", "a 0 typed after another digit stays");
});
