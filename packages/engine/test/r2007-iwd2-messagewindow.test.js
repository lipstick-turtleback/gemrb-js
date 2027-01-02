// SPDX-License-Identifier: GPL-2.0-or-later
// r2007 — iwd2/MessageWindow.py: IWD2 loads its own bottom HUD (options pane with the small
// message area, the portrait pane above it, a hidden window with the large area) and then
// *swaps the two text areas between those windows* when a dialogue starts, instead of resizing
// one pane as bg2 does. The pins drive `onLoad` and `updateControlStatus` over real engine
// windows, because the whole point of the file is view surgery.

import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { ColorRed } from "@gemrb-js/formats/core/RGBAColor.js";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { getScriptingView, registerScriptableControl } from "../src/core/GUI/GUIScriptInterface.js";
import { COLOR_TYPE, TextArea, TextAreaFlags } from "../src/core/GUI/TextArea.js";
import { ViewFlags } from "../src/core/GUI/View.js";
import { Window, WindowFlags, WindowPosition } from "../src/core/GUI/Window.js";
import { ScriptEngine } from "../src/core/ScriptEngine.js";
import * as Iwd2 from "../src/GUIScripts/iwd2/MessageWindow.js";
import { GS } from "../src/GUIScripts/MessageWindow.js";

// The scripting registry is process-global (ScriptEngine.cpp:11), so every case starts clean:
// a stale ref from an earlier HUD would answer `GetControl` by name instead of by position.
beforeEach(() => {
	ScriptEngine.GUIDict.clear();
	Iwd2.resetIwd2MessageWindow();
});

function captureLogs(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push({ level: m.level, owner: m.owner ?? "", message: m.message ?? "" });
		},
		flush() {},
	};
	addLogWriter(writer);
	try {
		fn();
	} finally {
		removeLogWriter(writer);
	}
	return lines;
}

/**
 * The authored controls each window carries: the options pane of an IWD2 HUD has the small
 * message area at 1, its scrollbar at 2 and the cheat field at 3; the portrait pane is buttons
 * 0–11 (`GetPortraitButtons` binds 0–5 as hotkeys); the large pane keeps the area at 1 and the
 * speaker portrait at 11.
 */
const WINDOW_LAYOUT = {
	0: { textAreaAt: [1], buttonsAt: [2, 3, 11] },
	1: { textAreaAt: [], buttonsAt: [...Array(12).keys()] },
	7: { textAreaAt: [1], buttonsAt: [11] },
};

function makeWindow(id, { w = 400, h = 100, x = 0, y = 400 } = {}) {
	const win = new Window(new Region(x, y, w, h));
	win.windowId = id;
	const layout = WINDOW_LAYOUT[id] ?? { textAreaAt: [1], buttonsAt: [11] };
	for (const controlId of layout.textAreaAt) {
		const area = new TextArea(new Region(0, 0, 200, 40));
		area.controlId = controlId;
		win.addSubview(area);
	}
	for (const controlId of layout.buttonsAt) {
		const button = new Button(new Region(0, 0, 20, 20));
		button.controlId = controlId;
		win.addSubview(button);
	}
	return win;
}

function makeSvc() {
	const loaded = [];
	const vars = new Map();
	const views = new Map();
	const svc = {
		loaded,
		views,
		gameType: "iwd2",
		game: {
			controlStatus: 0,
			setControlStatus() {},
			findPC: () => null,
			getPartySize: () => 0,
			selectedPCSingle: null,
		},
		dictionary: vars,
		windowPack: () => "GUIW",
		getString: (ref) => `strref:${ref}`,
		// The shared menu/portrait binders reach `svc.gs`, the GUIScript instance.
		gs: {
			getString: (ref) => `strref:${ref}`,
			getGame: () => svc.game,
			gameData: { loadTable: () => null },
		},
		getVar: (name) => vars.get(name) ?? 0,
		setVar: (name, value) => vars.set(name, value),
		getGUIFlags: () => svc.game.controlStatus,
		maxPartySize: 6,
		getPartySize: () => 0,
		// The portrait binder draws labels and states through these seams.
		getFont: () => ({ LineHeight: 10 }),
		getButtonFont: () => ({ LineHeight: 10 }),
		GameGetSelectedPCSingle: () => null,
		isEE: false,
		isIWD1: false,
		isIWD2: true,
		hasHOW: false,
		loadWindow: (id, pack, pos) => {
			loaded.push([id, pack, pos]);
			const win = makeWindow(id, id === 7 ? { h: 60, y: 300 } : {});
			views.set(`${pack}:${id}`, win);
			return win;
		},
		getView: (group, id = 0) => svc.aliasViews?.get(`${group}:${id}`) ?? null,
	};
	return svc;
}

/** Point `svc.getView` at the real scripting aliases plus a few named views. */
function wireViews(svc, extra = {}) {
	const aliasViews = new Map();
	for (const name of ["MSGWIN", "MSGWINLG", "MsgSys", "MTA_SM", "MTA_LG", "OPTWIN", "ACTWIN"]) {
		const view = getScriptingView(name, 0) ?? null;
		if (view) aliasViews.set(`${name}:0`, view);
	}
	aliasViews.set("MsgSys:1", getScriptingView("MsgSys", 1) ?? null);
	for (const [key, view] of Object.entries(extra)) aliasViews.set(key, view);
	svc.aliasViews = aliasViews;
}

test("OnLoad (iwd2/MessageWindow.py:17–65) loads three windows and aliases them", () => {
	Iwd2.resetIwd2MessageWindow();
	const svc = makeSvc();
	const opt = Iwd2.onLoad(svc);

	assert.equal(opt, svc.loaded[0] ? svc.views.get("GUIW:0") : null);
	assert.deepEqual(
		svc.loaded.map(([id]) => id),
		[0, 1, 7],
		":19,43,55 — options pane, portrait pane (OpenPortraitWindow's window 1), large pane",
	);
	for (const [, pack, pos] of svc.loaded) {
		assert.equal(pack, "GUIW");
		assert.equal(pos, WindowPosition.Bottom | WindowPosition.Hmid, "WINDOW_BOTTOM|WINDOW_HCENTER");
	}

	const { smallID, largeID } = Iwd2.getHudState();
	assert.equal(smallID, 1, ":35 smallID = smallMTA.ID");
	assert.equal(largeID, 1, ":63 largeID = largeMTA.ID");

	// :20 — borderless + ignore events on the options pane.
	assert.equal(opt.flags & WindowFlags.Borderless, WindowFlags.Borderless);
	assert.equal(opt.flags & ViewFlags.IgnoreEvents, ViewFlags.IgnoreEvents);
	// :37–38 — the scrollbar tracks height and the right edge.
	const sbar = opt.getControl(2);
	assert.equal(typeof sbar.autoResizeFlags, "number");
	// :41 — the cheat input field is gone.
	assert.equal(opt.getControl(3), null, ":40–41 RemoveSubview(GetControl(3))");

	// :32–34 — the small area's flags and its two option colours.
	const small = opt.getControl(1);
	assert.equal(
		small.flags,
		TextAreaFlags.AutoScroll | TextAreaFlags.ClearHistory,
		":32 SetFlags(AUTOSCROLL|HISTORY) — OP_SET by default (GUIScript.cpp:2294), so nothing else survives",
	);
	assert.equal(
		small.colors.options?.[0] ?? small.colors.options,
		ColorRed,
		":33 SetColor(ColorRed, TA_COLOR_OPTIONS)",
	);

	// :45–47, :57–59 — the aliases every other script reaches for.
	assert.equal(getScriptingView("OPTWIN", 0), opt);
	assert.equal(
		getScriptingView("MSGWIN", 0),
		opt,
		":27 the options pane *is* the small message window",
	);
	assert.equal(getScriptingView("MsgSys", 0), small, ":30");
	assert.equal(getScriptingView("MTA_SM", 0), small, ":31");
	const dlg = svc.views.get("GUIW:7");
	assert.equal(getScriptingView("MSGWINLG", 0), dlg, ":57");
	assert.equal(getScriptingView("MTA_LG", 0), dlg.getControl(1), ":62");
	// :56 — the large window starts hidden.
	assert.equal(dlg.flags & ViewFlags.Invisible, ViewFlags.Invisible);

	// :52–53 — the portrait pane sits directly above the options pane.
	const act = svc.views.get("GUIW:1");
	assert.equal(act.frame.y, 400 - 100, "actframe.y -= optframe.h");
	assert.equal(getScriptingView("ACTWIN", 0), act, ":45");
});

test("UpdateControlStatus (:67–84, :113–122): a dialogue swaps the two text areas", () => {
	Iwd2.resetIwd2MessageWindow();
	const svc = makeSvc();
	Iwd2.onLoad(svc);
	const small = svc.views.get("GUIW:0");
	const dlg = svc.views.get("GUIW:7");
	wireViews(svc);
	// The areas themselves, not a scripting-ref lookup (those are process-global here).
	// `Window.subViews` is the draw list; authored controls live in `Window.controls`.
	const areaIn = (win) =>
		Array.from(win.controls ?? []).find((view) => view instanceof TextArea) ?? null;
	const smallArea = areaIn(small);
	const largeArea = areaIn(dlg);
	assert.ok(smallArea && largeArea, "both windows carry a text area");

	const gold = { setText: (text) => (gold.text = text) };
	const { getControl } = dlg;
	dlg.getControl = (id) => (id === 0x10000009 ? gold : getControl.call(dlg, id));
	svc.game.partyGold = 462;
	svc.game.controlStatus = GS.DIALOG | GS.MEDIUMDIALOG;
	svc.gameGetFirstSelectedPC = () => null;
	Iwd2.updateControlStatus();
	assert.equal(gold.text, "462", "the party's gold beside the talk (TALKGOLD-1)");

	assert.equal(dlg.isVisible(), true, ":81 largeMW.SetVisible(True)");
	assert.equal(dlg.isDisabled?.(), false, ":82 largeMW.SetDisabled(False)");
	assert.equal(Iwd2.getHudState().mtasize, GS.LARGEDIALOG, ":80,104 — a dialogue is LARGEDIALOG");
	assert.equal(areaIn(dlg), smallArea, ":116–118 the small area now lives in the large window");
	assert.equal(areaIn(small), largeArea, ":120–122 the large area now lives in the small window");
	assert.equal(dlg.getControl(11).state, ButtonState.LOCKED, ":132 the portrait locks");

	// An unchanged size does no work at all (:101–102).
	const before = small.subViews.length + dlg.subViews.length;
	Iwd2.updateControlStatus();
	assert.equal(small.subViews.length + dlg.subViews.length, before, ":101–102 no second swap");

	// Leaving the dialogue hides the large window and scrolls the small pane to the bottom.
	let scrolled = null;
	largeArea.scrollTo = (point) => {
		scrolled = point;
	};
	svc.game.controlStatus = GS.SMALLDIALOG;
	Iwd2.updateControlStatus();
	assert.equal(dlg.isVisible(), false, ":84 largeMW.SetVisible(False)");
	assert.ok(
		scrolled instanceof Point,
		":138 → Scrollable_Scroll → TextArea::ScrollTo(Point) (CHU-26)",
	);
	assert.deepEqual([scrolled.x, scrolled.y], [0, -9999], ":138 ScrollTo(0, -9999)");
});

test("every dialogue finds the text area, not only the first (GUIScript.cpp:1953–1954; MSGSWAP-1)", () => {
	const svc = makeSvc();
	// a real window gives its controls their names as it loads (GUIScriptInterface.cpp RegisterScriptableControl)
	const load = svc.loadWindow;
	svc.loadWindow = (...args) => {
		const win = load(...args);
		for (const area of [...win.controls].filter((view) => view instanceof TextArea))
			registerScriptableControl(area, area.controlId);
		return win;
	};
	Iwd2.onLoad(svc);
	svc.getView = (group, id = 0) => getScriptingView(group, id);
	svc.gameGetFirstSelectedPC = () => null;
	const areaIn = (win) => [...win.controls].find((view) => view instanceof TextArea);
	const [small, large] = [svc.views.get("GUIW:0"), svc.views.get("GUIW:7")];
	for (let talk = 1; talk <= 3; talk++) {
		svc.game.controlStatus = GS.DIALOG | GS.LARGEDIALOG;
		Iwd2.updateControlStatus();
		const shown = getScriptingView("MsgSys", 0);
		assert.ok(shown, `dialogue ${talk}: MsgSys is there`);
		assert.equal(shown, areaIn(large), `dialogue ${talk}: and in the large window`);
		svc.game.controlStatus = GS.SMALLDIALOG;
		Iwd2.updateControlStatus();
		assert.equal(getScriptingView("MsgSys", 0), areaIn(small), `after dialogue ${talk}`);
	}
});

test("UpdateControlStatus (:86–99): an inventory sheet gets its own MsgSys overlay", () => {
	Iwd2.resetIwd2MessageWindow();
	const svc = makeSvc();
	const opt = Iwd2.onLoad(svc);
	wireViews(svc);
	svc.aliasViews.set("WIN_INV:0", { isVisible: () => true });

	const before = Array.from(opt.controls).length;
	Iwd2.updateControlStatus();
	const overlay = getScriptingView("MsgSys", 1);
	assert.ok(overlay, ':96 AddAlias("MsgSys", 1)');
	assert.deepEqual(
		[overlay.colors.normal.r, overlay.colors.normal.g, overlay.colors.normal.b],
		[215, 215, 215],
		":94 SetColor(ColorWhitish) — GUIDefines.py:71, not ColorWhite (CHU-26)",
	);
	assert.equal(Array.from(opt.controls).length, before + 1, ":93 one CreateTextArea");
	assert.equal(svc.getView("MsgSys", 0).isVisible(), false, ":98 the main area hides behind it");
	assert.equal(
		Iwd2.getHudState().mtasize,
		GS.SMALLDIALOG,
		":99 — the overlay branch returns before the size logic",
	);
});

test("UpdateControlStatus refuses when the HUD was never bound (rule 12)", () => {
	Iwd2.resetIwd2MessageWindow();
	const lines = captureLogs(() => Iwd2.updateControlStatus());
	assert.ok(
		lines.some((line) => line.level <= LogLevel.ERROR && /HUD was never bound/.test(line.message)),
		"a named refusal, not a TypeError",
	);
});

test("the module answers the names the engine resolves (registration: r2019)", () => {
	// r2008 left the registry on the shared binder on purpose; r2019 flipped it once
	// iwd2/Game.js called this module's OnLoad, and pins the resolution in
	// r2019-iwd2-message-window-wiring.test.js.
	assert.equal(typeof Iwd2.onLoad, "function");
	assert.equal(typeof Iwd2.updateControlStatus, "function", "the name-resolved export exists");
});
