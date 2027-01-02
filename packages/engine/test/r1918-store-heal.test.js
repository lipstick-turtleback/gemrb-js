// r1918 — GUISTORE's heal pane (temple cures) read against the oracle.
//
// The pane is the only place a temple's cures are priced and bought, and three of its laws
// come from three different files, none of which the port had exercised:
//
//   * ItemButtonCount (GUISTORE.py:44–48) is `IsIWD2 () or IsAnyEE ()` → 6 rows, else 4. The
//     port tested `svc.isEE` only, so IWD2 lost two rows in every store pane.
//   * A cure's list description is `Cure['Description']` (GUISTORE.py:784–786), and that field
//     is `GetSpellDesc` → `speldesc.2da`'s DESCRIPTION (GUIScript.cpp:7818–7825, 7839–7840) —
//     *not* the SPL's own description, which the port was printing. The cure modal keeps the
//     SPL desc (GUISTORE.py:1852–1853), so the two windows disagree upstream on purpose.
//   * The price override reads raisdead.2da by CLASSLEVELSUM (GUISTORE.py:1735–1747) and the
//     purchase sound chain is storespl → (PST) speldesc → the spell's completion sound
//     (GUISTORE.py:1897–1904); storespl is not loaded on IWD2 at all (:206–209).
//
// Also pinned: the two deliberate port corrections recorded in decisions.md — Heal is gated on
// the same dead/non-living test that shades the row, and a missing raisdead.2da logs its
// fallback instead of failing silently (rule 12).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Table } from "../src/core/Table.js";
import {
	bindStoreHealWindow,
	bindStoreSession,
	keepPriceWhole,
} from "../src/GUIScripts/GUISTORE.js";
import {
	Button,
	ButtonState,
	ControlAction,
	Label,
	Region,
	ScrollBar,
	TextArea,
	WindowManager,
} from "../src/index.js";

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

function add(win, id, control) {
	control.controlId = id;
	win.addSubview(control);
	return control;
}

/** GUISTORE:5 — HWSBAR 7, HEALBTN 5, HWTA 23, HWPRICE 0x10000003, gold 0x10000001,
 * title 0x10000000, row buttons 8+i, row labels 0x1000000c+i on BG2 — the caption ids move
 * with the family (GUISTORE.py:753–755): 0x1000000d on IWD2, 0x10000008 on PST. */
function mkHealWindow(gameType = "bg2ee") {
	const win = new WindowManager().createWindow(5, new Region(0, 0, 640, 480));
	add(win, 0x10000000, new Label(new Region(0, 0, 200, 20)));
	add(win, 0x10000001, new Label(new Region(0, 20, 80, 20)));
	add(win, 0x10000003, new Label(new Region(0, 40, 80, 20)));
	add(win, 23, new TextArea(new Region(100, 100, 300, 120)));
	add(win, 5, new Button(new Region(0, 300, 80, 24)));
	add(win, 7, new ScrollBar(new Region(400, 100, 16, 200)));
	const labelBase =
		gameType === "iwd2"
			? 0x1000000d
			: gameType === "pst" || gameType === "pstee"
				? 0x10000008
				: 0x1000000c;
	for (let i = 0; i < 6; i++) {
		add(win, 8 + i, new Button(new Region(0, 60 + i * 30, 40, 28)));
		add(win, labelBase + i, new Label(new Region(45, 60 + i * 30, 200, 28)));
	}
	add(win, 99, new Label(new Region(0, 0, 1, 1))); // AddScrollbarProxy's sibling
	return win;
}

const SPELLS = {
	SPPR504: {
		SpellName: 500,
		SpellDesc: 999,
		CompletionSound: "CAS_RAISE",
		ext_headers: [{ Target: 3 }],
	},
	SPPR712: {
		SpellName: 501,
		SpellDesc: 998,
		CompletionSound: "CAS_RESURR",
		ext_headers: [{ Target: 3 }],
	},
	SPPR101: {
		SpellName: 502,
		SpellDesc: 997,
		CompletionSound: "CAS_CURE",
		ext_headers: [{ Target: 0 }],
	},
};

/**
 * A temple store: three cures (raise dead 500, resurrect 700, cure light 40). `gameType`
 * drives every GameCheck branch the pane has; the tables each law needs are built over real
 * 2DA text so the Table query path is the shipped one.
 */
function mkSvc({
	gameType = "bg2ee",
	cures = null,
	gold = 1000,
	tables = null,
	dead = false,
} = {}) {
	const vars = new Map([["Index", 0]]);
	const tokens = new Map();
	const played = [];
	const applied = [];
	const store = {
		Name: "TMPL01",
		StoreName: 100,
		StoreOwnerID: 77,
		CuresCount: 0,
		cures: [],
		getCure(idx) {
			if (idx >= this.CuresCount) return null;
			return this.cures[idx];
		},
	};
	store.cures = cures ?? [
		{ CureResRef: "SPPR504", Price: 500 },
		{ CureResRef: "SPPR712", Price: 700 },
		{ CureResRef: "SPPR101", Price: 40 },
	];
	store.CuresCount = store.cures.length;
	const tableSet = {
		raisdead: new Table("2DA V1.0\n*\nVALUE\n7 100\n8 150\n"),
		speldesc: new Table(
			"2DA V1.0\n*\nDESCRIPTION SOUND_EFFECT\nSPPR504 4242 RAID\nSPPR712 4243 RESU\nSPPR101 4244 HEAL\n",
		),
		storespl: new Table("2DA V1.0\n*\nSOUND\nSPPR504 TEMPLE\nSPPR712 TEMPLE2\nSPPR101 CURECAST\n"),
		...tables,
	};
	const pc = {
		getStat: (id) => {
			if (id === IE.IE_STATE_ID) return dead ? IE.STATE_DEAD : 0;
			if (id === IE.IE_CLASSLEVELSUM) return 7;
			return 0;
		},
		getFeat: () => 0,
	};
	const game = {
		partyGold: gold,
		addGold(delta) {
			this.partyGold += delta;
		},
	};
	// GUISTORE.py:195 — the store is the module global now (r2101). The gold write is
	// `GameSetPartyGold` (`StoreSession#setPartyGold`, STORE17-F1/r2107), so the fake must
	// carry the session's own game — production binds the same Game as `svc.game`.
	bindStoreSession({
		store,
		game,
		setPartyGold(total) {
			game.partyGold = total >>> 0;
		},
	});
	const svc = {
		gameType,
		isEE: gameType === "bg2ee" || gameType === "bgee" || gameType === "pstee",
		isIWD2: gameType === "iwd2",
		game,
		getString: (ref) => (ref === 0xffffffff || ref === -1 || ref == null ? "" : `str${ref}`),
		SetToken: (name, value) => tokens.set(name, value),
		getVar: (name) => vars.get(name) ?? 0,
		setVar: (name, value) => vars.set(name, value),
		GameGetSelectedPCSingle: () => pc,
		getSpell: (ref) => SPELLS[ref] ?? null,
		playSound: (ref) => played.push(ref),
		// GemRB.ApplySpell (globalID, resref[, casterID]) — the binding resolves both sides
		// through GET_ACTOR_GLOBAL, so the script hands over ids and the fake records them
		// (GUIScript.cpp:11301–11339; r2089/FA-51).
		ApplySpell: (globalID, ref, casterID = 0) => applied.push({ ref, target: globalID, casterID }),
		gameData: {
			loadTable: (name) => tableSet[name] ?? null,
			getSpell: (ref) => SPELLS[ref] ?? null,
			getFactoryResource: () => ({ cycles: [{ FramesCount: 1 }], getFrame: () => null }),
		},
		gs: {
			gameData: {
				getSpell: (ref) => SPELLS[ref] ?? null,
				getFactoryResource: () => ({ cycles: [{ FramesCount: 1 }], getFrame: () => null }),
			},
		},
		getView: () => null,
		loadWindow: (id) => (id === 10 ? mkErrorWindow() : null),
	};
	return { svc, store, vars, tokens, played, applied, pc, game };
}

function mkErrorWindow() {
	const win = new WindowManager().createWindow(10, new Region(0, 0, 300, 120));
	add(win, 3, new Label(new Region(0, 0, 280, 60)));
	add(win, 0, new Button(new Region(0, 80, 80, 24)));
	return win;
}

/** The row's radio press → Index + redraw, exactly like GUISTORE.py:718–721. */
function selectRow(win, index) {
	win.getControl(8 + index).performAction(ControlAction.Click);
}

test("r1918: ItemButtonCount is IsIWD2 OR IsAnyEE → 6 rows, everything else 4", () => {
	const cures = Array.from({ length: 10 }, (_, i) => ({ CureResRef: "SPPR101", Price: 10 + i }));
	for (const [gameType, rows] of [
		["bg2", 4],
		["bg2ee", 6],
		["bgee", 6],
		["pstee", 6],
		["iwd2", 6],
	]) {
		const win = mkHealWindow(gameType);
		const { svc } = mkSvc({ gameType, cures });
		bindStoreHealWindow(win, null, svc);
		// GUISTORE.py:740–743 — ScrollBar range is CuresCount - ItemButtonCount, so the
		// scrollbar is the pane's own witness of how many rows it owns.
		assert.equal(win.getControl(7).max, 10 - rows, `${gameType} owns ${rows} rows`);
		// The 5th row exists only on the 6-row tail: on bg2 control 12 is never touched.
		// pstee takes PST's label base (0x10000008), as it runs the pst scripts on PST's CHUs.
		const fifth = win.getControl((gameType === "pstee" ? 0x10000008 : 0x1000000c) + 4).text;
		assert.equal(
			fifth !== "",
			rows === 6,
			`${gameType} fifth row label ${fifth === "" ? "blank" : "filled"}`,
		);
	}
});

test("r1918: the cure list shows speldesc's DESCRIPTION, not the SPL's own description", () => {
	const win = mkHealWindow();
	const { svc } = mkSvc({ gameType: "bg2ee" });
	bindStoreHealWindow(win, null, svc);
	// Row 0 is selected (Index 0) and its description comes from GUIScript.cpp:7858.
	assert.equal(win.getControl(23).text, "str4242");
	assert.notEqual(win.getControl(23).text, "str999", "the SPL's SpellDesc is not the list text");
	// The row caption and its two tokens are the itemnamecost law (:782–786).
	assert.equal(win.getControl(0x1000000c).text, "str10162");
});

test("r1918: without speldesc.2da the description is INVALID, and the row tokens still carry the cure", () => {
	const win = mkHealWindow();
	const { svc, tokens } = mkSvc({ gameType: "bg2ee", tables: { speldesc: null } });
	bindStoreHealWindow(win, null, svc);
	assert.equal(win.getControl(23).text, "", "GetSpellDesc returns INVALID when the table is gone");
	// The tokens are set per row (:780–782), so the last drawn row owns them.
	assert.equal(tokens.get("ITEMNAME"), "str502");
	assert.equal(tokens.get("ITEMCOST"), "40");
});

test("r1918: GetRealCurePrice keeps the STO price except for the raise/resurrect pair", () => {
	// A dead PC may press the non-living rows (:768–780), which is what makes the pair
	// reachable at all; row 0 is selected on open.
	const win = mkHealWindow();
	const { svc } = mkSvc({ gameType: "bg2ee", dead: true });
	bindStoreHealWindow(win, null, svc);
	assert.equal(win.getControl(0x1000000c + 0).text, "str10162");
	assert.equal(win.getControl(0x10000003).text, "100", "raisdead VALUE for CLASSLEVELSUM 7");
	selectRow(win, 1);
	assert.equal(win.getControl(0x10000003).text, "150", "sppr712 is 150 % of the raise price");

	// Any other cure keeps the STO price (GUISTORE.py:1746–1747).
	const live = mkHealWindow();
	const living = mkSvc({ gameType: "bg2ee" });
	bindStoreHealWindow(live, null, living.svc);
	selectRow(live, 2);
	assert.equal(live.getControl(0x10000003).text, "40");
});

test("r1918: a missing raisdead.2da logs its fallback instead of failing silently", () => {
	const win = mkHealWindow();
	const { svc } = mkSvc({ gameType: "bg2ee", tables: { raisdead: null } });
	const { lines } = captureLogs(() => bindStoreHealWindow(win, null, svc));
	assert.ok(
		lines.some((l) => /raisdead\.2da is unavailable/.test(l)),
		`the fallback names itself (rule 12); saw: ${lines.join(" | ")}`,
	);
	assert.equal(win.getControl(0x10000003).text, "500", "the STO price is the fallback");
});

test("r1918: the dead/non-living shading is BG2-only and gates Heal with it", () => {
	// A living PC may only receive the living cures: raise dead (Target 3) is shaded.
	let win = mkHealWindow();
	let { svc } = mkSvc({ gameType: "bg2ee" });
	bindStoreHealWindow(win, null, svc);
	assert.equal(win.getControl(8).isDisabled(), true, "raise dead is shaded while alive");
	assert.equal(win.getControl(10).isDisabled(), false, "cure light wounds is offered");
	// The port correction: Heal follows the same test, so a shaded row cannot be bought by
	// scrolling it under the selection (GUISTORE.py:788–794 sets Heal enabled regardless).
	assert.equal(win.getControl(5).isDisabled(), true);

	// A dead PC gets the mirror image: only the non-living cures are pressable.
	win = mkHealWindow();
	({ svc } = mkSvc({ gameType: "bg2ee", dead: true }));
	bindStoreHealWindow(win, null, svc);
	assert.equal(win.getControl(8).isDisabled(), false, "raise dead is offered to the dead");
	assert.equal(win.getControl(10).isDisabled(), true, "cure light wounds is shaded for the dead");

	// IWD1 and PST skip the whole target test (GUISTORE.py:768–770).
	for (const gameType of ["iwd", "pst"]) {
		win = mkHealWindow(gameType);
		({ svc } = mkSvc({ gameType }));
		bindStoreHealWindow(win, null, svc);
		assert.equal(win.getControl(8).isDisabled(), false, `${gameType} offers raise dead`);
		assert.equal(win.getControl(10).isDisabled(), false, `${gameType} offers the cure`);
	}
});

test("r1918: BuyHeal refuses on gold, else casts from the store owner for the non-living spell", () => {
	const win = mkHealWindow();
	const poor = mkSvc({ gameType: "bg2ee", gold: 20 });
	bindStoreHealWindow(win, null, poor.svc);
	selectRow(win, 2); // cure light wounds, 40 gp, available to the living
	win.getControl(5).performAction(ControlAction.Click);
	assert.equal(poor.game.partyGold, 20, "no gold leaves the party");
	assert.equal(poor.applied.length, 0, "nothing is cast");
	assert.equal(poor.played.length, 0);

	// Enough gold for the resurrect (Index 1 → 150): the non-living arm casts from the owner.
	const rich = mkSvc({ gameType: "bg2ee", gold: 1000, dead: true });
	const win2 = mkHealWindow();
	bindStoreHealWindow(win2, null, rich.svc);
	selectRow(win2, 1);
	win2.getControl(5).performAction(ControlAction.Click);
	assert.equal(rich.game.partyGold, 1000 - 150);
	assert.equal(rich.applied.length, 1);
	assert.equal(rich.applied[0].ref, "SPPR712");
	assert.equal(
		rich.applied[0].casterID,
		77,
		"GUISTORE.py:1888–1891 — the temple teleport casts from Store['StoreOwner']",
	);
	assert.equal(rich.applied[0].target, rich.pc, "the spell still lands on the PC");
	assert.deepEqual(rich.played, ["TEMPLE2"], "the storespl SOUND arm");
});

test("r1918: the purchase sound chain is storespl → (PST) speldesc → the spell's completion", () => {
	// IWD2 does not load storespl (GUISTORE.py:206–209) and is not PST: the SPL's own sound.
	let win = mkHealWindow("iwd2");
	let run = mkSvc({ gameType: "iwd2", gold: 1000 });
	bindStoreHealWindow(win, null, run.svc);
	selectRow(win, 2); // cure light wounds, Target 0 → cast from the pc
	win.getControl(5).performAction(ControlAction.Click);
	assert.deepEqual(run.played, ["CAS_CURE"], "IWD2 falls through to Completion");
	assert.equal(
		run.applied[0].casterID,
		0,
		"a living cure passes no caster: the binding uses the target",
	);

	// PST uses speldesc's SOUND_EFFECT arm.
	win = mkHealWindow("pst");
	run = mkSvc({
		gameType: "pst",
		gold: 1000,
		tables: {
			storespl: null,
			speldesc: new Table("2DA V1.0\n*\nDESCRIPTION SOUND_EFFECT\nSPPR101 4244 HEALPST\n"),
		},
	});
	bindStoreHealWindow(win, null, run.svc);
	selectRow(win, 2);
	win.getControl(5).performAction(ControlAction.Click);
	assert.deepEqual(run.played, ["HEALPST"], "the PST speldesc SOUND_EFFECT arm");
});

test("a price is not torn from its coins at the end of a line", () => {
	const label = { frame: { w: 160 }, font: { stringSizeWidth: (text) => text.length * 8 } };
	assert.equal(keepPriceWhole(label, "Cure Light Wounds - 10 GP"), "Cure Light Wounds -\n10 GP");
	assert.equal(keepPriceWhole(label, "Cure Wounds - 120 GP (5)"), "Cure Wounds -\n120 GP (5)");
	assert.equal(keepPriceWhole(label, "Aid - 60 GP"), "Aid - 60 GP", "it fits");
	const long = "Mirabel's Gown of the Northern Court - 9 GP";
	assert.equal(keepPriceWhole(label, long), long, "a name of two lines breaks by itself");
});
