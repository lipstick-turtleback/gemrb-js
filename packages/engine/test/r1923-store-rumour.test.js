// r1923 — the tavern rumour pane (GUISTORE:8) read against the oracle.
//
// `InitStoreRumourWindow` / `UpdateStoreRumourWindow` / `GulpDrink`
// (`GUISTORE.py:806–886`, `:1906–1930`) carry five family branches the port had
// flattened into the BG2 shape:
//   RS-1 the tavern-quality BAM (`TVRNQUL%d`) is BG1 and BG2/EE only (:826–831);
//   RS-2 the five classic price labels are *deleted*, not hidden, unless IWD2 or
//        BG1 fills them (:820–823);
//   RS-3 the drink list's scrollbar (upstream asks for control 5, which on BG2:EE's
//        shipped GUISTORE window 8 is the sixth drink row — measured, see the report);
//   RS-4 `SetFlags(IE_GUI_TEXTAREA_AUTOSCROLL)` replaces the TextArea flag word
//        (View_SetFlags defaults to SET, `GUIScript.cpp:2290–2310`);
//   RS-5 PST's title/gold remap + `DeleteControl(16)`, the IWD2 row offset (40) and
//        extra row, and BG1's own name/price pair (:806–817, :851–885).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { bindStoreRumourWindow, bindStoreSession } from "../src/GUIScripts/GUISTORE.js";
import {
	BitOp,
	Button,
	ButtonState,
	ControlAction,
	getGuiDictionary,
	Label,
	Region,
	ScrollBar,
	TextArea,
	TextAreaFlags,
	WindowManager,
} from "../src/index.js";

function add(window, id, control) {
	control.controlId = id;
	window.addSubview(control);
	return control;
}

function drinks(count) {
	return Array.from({ length: count }, (_, i) => ({
		DrinkName: 20000 + i,
		Price: 10 + i,
		Strength: 5,
	}));
}

/** GUISTORE:8 as the shipped BG2:EE CHU authors it: seven drink rows (0–6), the
 * drink scrollbar at 7, the caption TextArea at 11, the tavern-quality button at 12,
 * the rumour TextArea at 13, the text scrollbar at 14, the five classic price labels
 * 0x10000005–9, the title/gold labels 0x10000011/12 and an unused control 16. */
function mkRumourWindow({
	gameType = "bg2ee",
	rowIds = [0, 1, 2, 3, 4, 5, 6],
	barId = 7,
	titleId = 0x10000011,
	goldId = 0x10000012,
	priceLabelIds = [0x10000005, 0x10000006, 0x10000007, 0x10000008, 0x10000009],
	extraIds = [16],
} = {}) {
	const win = new WindowManager().createWindow(8, new Region(0, 0, 864, 598));
	for (const id of rowIds) add(win, id, new Button(new Region(0, id * 10, 300, 45)));
	add(win, barId, new ScrollBar(new Region(391, 155, 16, 392)));
	add(win, 11, new TextArea(new Region(489, 155, 155, 93)));
	add(win, 12, new Button(new Region(650, 155, 127, 93)));
	add(win, 13, new TextArea(new Region(489, 251, 297, 296)));
	add(win, 14, new ScrollBar(new Region(805, 249, 16, 296)));
	for (const id of priceLabelIds) add(win, id, new Label(new Region()));
	add(win, titleId, new Label(new Region(268, 62, 330, 24)));
	add(win, goldId, new Label(new Region(268, 90, 330, 25)));
	for (const id of extraIds) add(win, id, new Button(new Region()));
	return win;
}

function mkSvc({
	gameType = "bg2ee",
	gold = 100,
	drinkList = drinks(12),
	intox = 0,
	rumour = 42,
} = {}) {
	const vars = new Map();
	getGuiDictionary().set("TopIndex", 0);
	vars.set("TopIndex", 0);
	const tokens = [];
	const sounds = [];
	const sprites = [];
	const rumours = [];
	const bases = new Map([[31 /* IE_INTOXICATION */, intox]]);
	const store = {
		StoreName: 100,
		Flags: 1 << 9, // tavern quality 1
		DrinksCount: drinkList.length,
		RumoursTavern: "TAV01",
		drinks: drinkList,
		getDrink(index) {
			return index >= this.DrinksCount ? null : this.drinks[index];
		},
	};
	const session = {
		store,
		buyDrink(index) {
			const d = store.getDrink(index);
			if (!d) return { ok: false, reason: "missing" };
			if (svc.game.partyGold < d.Price) return { ok: false, reason: "gold", cost: d.Price };
			svc.game.addGold(-d.Price);
			return { ok: true, cost: d.Price };
		},
	};
	const pc = {
		getName: () => "CHARNAME",
		getStat: (stat) => bases.get(stat) ?? 0,
		getBase: (stat) => bases.get(stat) ?? 0,
		setBase(stat, value) {
			bases.set(stat, value);
		},
	};
	// GUISTORE.py:195 — the store is the module global now (r2101).
	bindStoreSession(session);
	const svc = {
		gameType,
		isEE: ["bg2ee", "bgee", "pstee"].includes(gameType),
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
		getVar: (name) => getGuiDictionary().get(name) ?? vars.get(name) ?? 0,
		setVar: (name, value) => vars.set(name, value),
		GameGetSelectedPCSingle: () => pc,
		GetRumour: (chance, table) => {
			rumours.push({ chance, table });
			return rumour;
		},
		PlaySound: (ref) => sounds.push(ref), // GemRB.PlaySound(DEF_DRUNK), GUISTORE.py:1929
		loadWindow: () => null,
	};
	return { svc, store, pc, tokens, sounds, sprites, rumours, bases, vars };
}

test("r1923: BG2:EE draws ItemButtonCount + 1 drink rows and arms the authored scrollbar", () => {
	const { svc } = mkSvc();
	const win = mkRumourWindow();
	bindStoreRumourWindow(win, null, svc);
	// ItemButtonCount is 6 on any EE game → seven drink rows on controls 0..6 (:851–854).
	for (let i = 0; i < 7; i++) {
		const row = win.getControl(i);
		assert.equal(row.isDisabled(), false, `row ${i} is live`);
		assert.equal(row.text, "s10162", "the itemnamecost caption (:869)");
	}
	// The authored scrollbar sits after the rows; upstream's control 5 is a drink row here.
	const bar = win.getControl(7);
	assert.equal(bar.max, 12 - 7, "the range matches the visible rows (RS-3)");
	assert.equal(win.getControl(11).text, "s14144", "the caption TextArea is 11 on BG2 (:825–829)");
});

test("r1923: the classic price labels are deleted for BG2/EE, not hidden (RS-2)", () => {
	const { svc } = mkSvc();
	const win = mkRumourWindow();
	bindStoreRumourWindow(win, null, svc);
	for (let i = 0; i < 5; i++) {
		assert.equal(win.getControl(0x10000005 + i), null, `label ${i} is gone (GUISTORE.py:820–823)`);
	}
});

test("r1923: the tavern-quality BAM loads for BG1/BG2-EE only (RS-1)", () => {
	const bg2 = mkSvc({ gameType: "bg2ee" });
	bindStoreRumourWindow(mkRumourWindow(), null, bg2.svc);
	assert.deepEqual(bg2.sprites, ["TVRNQUL1"], "BG2/EE draws the quality image (:827–831)");

	for (const gameType of ["iwd2", "pst"]) {
		const other = mkSvc({ gameType });
		bindStoreRumourWindow(
			mkRumourWindow(
				gameType === "iwd2"
					? { extraIds: [0, 1, 2, 3, 4, 5, 6] }
					: { titleId: 0x1000000a, goldId: 0x1000000b },
			),
			null,
			other.svc,
		);
		assert.deepEqual(other.sprites, [], `${gameType} must not load a tavern-quality BAM`);
	}
});

test("r1923: IWD2 starts the rows at control 40 and keeps one extra row (RS-5)", () => {
	const { svc } = mkSvc({ gameType: "iwd2" });
	const win = mkRumourWindow({
		gameType: "iwd2",
		rowIds: Array.from({ length: 8 }, (_, i) => 40 + i),
		barId: 5,
		priceLabelIds: Array.from({ length: 8 }, (_, i) => 0x10000000 + 29 + i),
		extraIds: [0, 1, 2, 3, 4, 5, 6],
	});
	bindStoreRumourWindow(win, null, svc);
	// IWD2 writes the drink's own name and puts the price in its own label (:860–863).
	assert.equal(win.getControl(40).text, "s20000");
	assert.equal(win.getControl(0x1000001d).text, "10");
	assert.equal(win.getControl(47).text, "s20007", "the eighth row is kept on IWD2");
	assert.equal(win.getControl(47).isDisabled(), false);
});

test("r1923: BG1 keeps its price labels, uses the drink name and the price label (RS-5)", () => {
	const { svc } = mkSvc({ gameType: "bg1", rowIds: [0, 1, 2, 3, 4], barId: 5 });
	const win = mkRumourWindow({ gameType: "bg1", rowIds: [0, 1, 2, 3, 4], barId: 5 });
	bindStoreRumourWindow(win, null, svc);
	assert.notEqual(win.getControl(0x10000005), null, "BG1's price labels are not deleted");
	assert.equal(win.getControl(0).text, "s20000", "the drink's own name (:873)");
	assert.equal(win.getControl(0x10000005).text, "10", "the price beside it (:872)");
	// An empty row clears the price label too (:884–885).
	const win2 = mkRumourWindow({ gameType: "bg1", rowIds: [0, 1, 2, 3, 4], barId: 5 });
	bindStoreRumourWindow(win2, null, mkSvc({ gameType: "bg1", drinkList: drinks(2) }).svc);
	assert.equal(win2.getControl(0x10000007).text, "");
	assert.equal(win2.getControl(2).isDisabled(), true);
});

test("r1923: PST remaps title/gold, drops control 16 and captions control 13 (RS-5)", () => {
	const { svc } = mkSvc({ gameType: "pst" });
	const win = mkRumourWindow({ titleId: 0x1000000a, goldId: 0x1000000b });
	bindStoreRumourWindow(win, null, svc);
	assert.equal(win.getControl(16), null, "GUISTORE.py:815 deletes control 16");
	assert.equal(win.getControl(0x1000000a).text, "S100", "STOTITLE 0x1000000a (:814)");
	assert.equal(win.getControl(0x1000000b).text, "100", "STOGOLD 0x1000000b (:814)");
	// PST's strrefs["rumors"] is 0 upstream (GUISTORE.py:88), kept verbatim (CHU-71).
	assert.equal(win.getControl(13).text, "s0", "the caption goes on control 13 (:825–829)");
});

test("r1923: GulpDrink refuses a drunk PC before touching the gold (GUISTORE.py:1913–1916)", () => {
	const { svc, bases, rumours } = mkSvc({ intox: 81 });
	const win = mkRumourWindow();
	bindStoreRumourWindow(win, null, svc);
	win.getControl(0).performAction(ControlAction.Click);
	assert.equal(svc.game.partyGold, 100, "no gold is spent on a refusal");
	assert.deepEqual(rumours, [], "no rumour is drawn");
	assert.equal(win.getControl(13).text, "s10832\n\n", "the toodrunk text is appended");
	assert.equal(bases.get(31), 81, "intoxication is unchanged");
});

test("r1923: GulpDrink buys the drink, raises intoxication and appends the rumour", () => {
	const { svc, bases, sounds, rumours } = mkSvc({ intox: 20 });
	const win = mkRumourWindow();
	bindStoreRumourWindow(win, null, svc);
	win.getControl(0).performAction(ControlAction.Click);
	assert.equal(svc.game.partyGold, 90, "the drink's price is paid (:1921)");
	assert.equal(bases.get(31), 25, "SetPlayerStat(pc, IE_INTOXICATION, intox + Strength) (:1923)");
	assert.deepEqual(
		rumours,
		[{ chance: 5, table: "TAV01" }],
		"GetRumour(Strength, TavernRumour) (:1924)",
	);
	assert.equal(win.getControl(13).text, "s42\n\n");
	assert.deepEqual(sounds, [27], "DEF_DRUNK = 27 (:1929)");
});

test("r1923: GulpDrink refuses a drink the party cannot afford (GUISTORE.py:1919–1920)", () => {
	const { svc } = mkSvc({ gold: 5, intox: 10 });
	const win = mkRumourWindow();
	bindStoreRumourWindow(win, null, svc);
	win.getControl(0).performAction(ControlAction.Click);
	assert.equal(svc.game.partyGold, 5, "nothing is paid");
	assert.equal(win.getControl(13).text, "", "no rumour text");
});

test("r1923: GulpDrink replaces the TextArea flag word, it does not or it in (RS-4)", () => {
	const { svc } = mkSvc();
	const win = mkRumourWindow();
	bindStoreRumourWindow(win, null, svc);
	const area = win.getControl(13);
	area.setFlags(TextAreaFlags.Editable, BitOp.OR);
	assert.equal(area.flags, TextAreaFlags.Editable);
	win.getControl(0).performAction(ControlAction.Click);
	assert.equal(area.flags, TextAreaFlags.AutoScroll, "View_SetFlags defaults to SET (:1910)");
});

test("r1923: an empty drink row disables its button (GUISTORE.py:876–878)", () => {
	const { svc } = mkSvc({ drinkList: drinks(3) });
	const win = mkRumourWindow();
	bindStoreRumourWindow(win, null, svc);
	for (let i = 0; i < 3; i++) assert.equal(win.getControl(i).isDisabled(), false);
	for (let i = 3; i < 7; i++) {
		assert.equal(win.getControl(i).isDisabled(), true, `row ${i} is empty`);
		assert.equal(win.getControl(i).text, "");
	}
	assert.equal(win.getControl(0).state, ButtonState.ENABLED);
});
