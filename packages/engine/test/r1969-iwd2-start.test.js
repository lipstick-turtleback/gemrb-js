// SPDX-License-Identifier: GPL-2.0-or-later
// r1969 — iwd2/Start.py: IWD2's main menu (GUICONN window 0) is the whole entry path.
// No campaign chooser (bg2's Start.py picks SoA/ToB): New Game goes straight to SPParty,
// and the menu itself carries the intro movies, the defend default bar, the night artwork
// and the quicksave scan.

import assert from "node:assert/strict";
import test from "node:test";
import { Animation } from "@gemrb-js/formats/core/Animation.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { SpriteAnimation } from "../src/core/GUI/GUIAnimation.js";
import { ModalShadow, WindowAction } from "../src/core/GUI/Window.js";
import { ACT } from "../src/core/Scriptable/PCStatStruct.js";
import {
	loadPress,
	onLoad,
	optionsPress,
	protocolPress,
	quitPress,
	refreshProtocol,
} from "../src/GUIScripts/iwd2/Start.js";
import { resolveGuiScriptModule } from "../src/plugins/GUIScript/ScriptModules.js";

/** Collect engine log lines while a case runs. */
function captureLogs(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push({ level: m.level, message: m.message ?? "" });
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

function control(id) {
	return {
		id,
		text: null,
		state: undefined,
		flags: 0,
		hotkey: null,
		actions: new Map(),
		events: new Map(),
		background: undefined,
		animation: undefined,
		getControl: undefined,
		setText(t) {
			this.text = t;
		},
		setState(s) {
			this.state = s;
		},
		setFlags(v, op) {
			this.flags = op === BitOp.OR ? (this.flags | v) >>> 0 : v;
		},
		setHotKey(key, mod, glob) {
			this.hotkey = { key, mod, glob };
		},
		setAction(kind, fn) {
			this.actions.set(kind, fn);
		},
		setAnimation(a) {
			this.animation = a;
		},
		assignScriptingRef() {},
		bindDictVariable() {},
		setSelectOptions() {},
		setVarAssoc() {},
		setEventHandler(kind, fn) {
			this.events.set(kind, fn);
		},
	};
}

/** A GUICONN window: authored ids 0/1/2/3/7/8/0x0b, plus whatever the case adds. */
function menuWindow(extra = []) {
	const controls = new Map();
	for (const id of [0x00, 0x01, 0x02, 0x03, 0x07, 0x08, 0x0b, ...extra]) {
		controls.set(id, control(id));
	}
	const win = {
		controls,
		closed: false,
		focused: false,
		modal: null,
		events: new Map(),
		getControl: (id) => controls.get(id) ?? null,
		focus() {
			this.focused = true;
		},
		close() {
			this.closed = true;
		},
		displayModal(shadow) {
			this.modal = shadow;
		},
		setBackground(bg) {
			this.background = bg;
		},
		assignScriptingRef() {},
		addSubview(view) {
			if (view.controlId !== undefined) controls.set(view.controlId, view);
		},
		setEventHandler(kind, fn) {
			this.events.set(kind, fn);
		},
	};
	return win;
}

function spySvc({ hour = 12, saves = [], windows = {} } = {}) {
	const calls = [];
	const vars = new Map([
		["SkipIntroVideos", 0],
		["Last Protocol Used", 0],
	]);
	const svc = {
		calls,
		version: "test",
		getLocalHour: () => hour,
		getVar: (name) => vars.get(name) ?? 0,
		setVar: (name, v) => vars.set(name, v),
		getString: (ref) => `str${ref}`,
		getImage: (ref) => `picture of ${ref}`,
		gameData: {
			getFactoryResource: (ref) => ({
				fps: 15,
				getCycle: () => new Animation([{ ref, Frame: { x: 0, y: 0, w: 1, h: 1 } }]),
			}),
		},
		getFont: () => ({}),
		getButtonFont: () => ({}),
		getSaveGames: () => saves,
		playMovie: (ref, flag) => calls.push(["playMovie", ref, flag]),
		loadMusicPL: (ref, flag) => calls.push(["loadMusicPL", ref, flag]),
		SetToken: (name, v) => calls.push(["SetToken", name, v]),
		setNextScript: (name) => calls.push(["setNextScript", name]),
		startLoadScreen: () => calls.push(["startLoadScreen"]),
		setupLoadGame: (save) => calls.push(["loadGame", save]),
		enterGame: () => calls.push(["enterGame"]),
		quit: () => calls.push(["quit"]),
		SetDefaultActions: (q, s1, s2, s3) => calls.push(["SetDefaultActions", q, s1, s2, s3]),
		loadWindow: (id, pack) => {
			calls.push(["loadWindow", id, pack]);
			return windows[id] ?? null;
		},
	};
	svc.gs = svc;
	return svc;
}

test("r1969 OnLoad plays the four logos once, sets the IWD2 default bar and mpsave (Start.py:18–62)", () => {
	const win = menuWindow();
	const svc = spySvc({ windows: { 0: win } });
	const built = onLoad(svc);
	assert.equal(built, win);
	assert.deepEqual(svc.calls.slice(0, 6), [
		["playMovie", "BISLOGO", 1],
		["playMovie", "WOTC", 1],
		["playMovie", "NVIDIA", 1],
		["playMovie", "INTRO", 1],
		// :26–28 — "this has to be set before a game is started"
		["SetDefaultActions", 1, ACT.DEFEND, ACT.WEAPON1, ACT.OFFHAND],
		["loadWindow", 0, "GUICONN"],
	]);
	assert.equal(svc.getVar("SkipIntroVideos"), 1, "the intro flag is set (:24)");
	assert.deepEqual(
		svc.calls.find((c) => c[0] === "SetToken"),
		["SetToken", "SaveDir", "mpsave"],
	);
	assert.equal(
		svc.calls.some((c) => c[0] === "loadMusicPL" && c[1] === "Theme.mus"),
		true,
		':100 LoadMusicPL("Theme.mus") with no flag',
	);
});

test("r1969 the menu enables what IWD2 enables and names every button (Start.py:57–92)", () => {
	const win = menuWindow();
	const svc = spySvc({ windows: { 0: win } });
	onLoad(svc);
	const c = win.getControl;
	assert.equal(c(0x02).state, ButtonState.ENABLED, "New Game enabled (:58)");
	assert.equal(c(0x07).state, ButtonState.ENABLED, "Load enabled (:59)");
	assert.equal(c(0x0b).state, ButtonState.DISABLED, "Join Game disabled (:75)");
	assert.equal(c(0x08).state, ButtonState.ENABLED, "Options enabled (:76)");
	assert.equal(c(0x01).state, ButtonState.ENABLED, "Quit enabled (:77)");
	assert.equal(c(0x02).text, "str13963");
	assert.equal(c(0x07).text, "str13729");
	assert.equal(c(0x03).text, "str33508");
	assert.equal(c(0x0b).text, "str13964");
	assert.equal(c(0x08).text, "str13905");
	assert.equal(c(0x01).text, "str13731");
	assert.equal(c(0x01).hotkey?.key, GEM_KEY.ESCAPE, "Quit is MakeEscape (:91)");
	assert.equal(c(0x02).hotkey?.key, GEM_KEY.RETURN, "New Game is MakeDefault (:92)");
	assert.equal(win.focused, true, ":99 Focus()");
});

test("r1969 the quicksave is the row whose SaveID is 1, and QuickLoad uses it (Start.py:64–74, 164–170)", () => {
	const quicksave = { getSaveID: () => 1 };
	const other = { getSaveID: () => 2 };
	const win = menuWindow();
	const svc = spySvc({ saves: [other, quicksave], windows: { 0: win } });
	onLoad(svc);
	assert.equal(win.getControl(0x03).state, ButtonState.ENABLED, "QuickLoad enabled (:74)");
	win.getControl(0x03).actions.get(ControlAction.Click)();
	assert.deepEqual(
		svc.calls.slice(-3),
		[["startLoadScreen"], ["loadGame", quicksave], ["enterGame"]],
		"load screen, then the save, then entry (:167–169)",
	);

	// no quicksave in the list: the button stays disabled and a press is a logged refusal
	const bare = menuWindow();
	const bareSvc = spySvc({ saves: [other], windows: { 0: bare } });
	onLoad(bareSvc);
	assert.equal(bare.getControl(0x03).state, ButtonState.DISABLED, ":65 EnableQuickLoad");
	const lines = captureLogs(() => bare.getControl(0x03).actions.get(ControlAction.Click)());
	assert.equal(lines.at(-1).level, LogLevel.WARNING);
	assert.match(lines.at(-1).message, /no quicksave/);
});

test("r1969 the night artwork appears from 18:00 to 06:00 with the torch button (Start.py:33–44)", () => {
	for (const [hour, night] of [
		[18, true],
		[23, true],
		[6, true],
		[7, false],
		[17, false],
	]) {
		const win = menuWindow();
		const svc = spySvc({ hour, windows: { 0: win } });
		onLoad(svc);
		assert.equal(win.background === "picture of STARTN", night, `hour ${hour}`);
		const torch = win.getControl(0xfff0001);
		if (night) {
			assert.ok(torch, `hour ${hour}: CreateButton(0xfff0001) (:41)`);
			assert.ok(
				torch.animation instanceof SpriteAnimation,
				":42 the BAM is loaded, not its name set",
			);
			assert.equal(torch.state, ButtonState.LOCKED);
			assert.equal(torch.flags & ButtonFlags.CENTER_PICTURES, ButtonFlags.CENTER_PICTURES);
		} else {
			assert.equal(torch, null, `hour ${hour}: no torch by day`);
		}
	}
});

test("r1969 a facade without the hour seam is a logged warning and the day artwork (rule 12)", () => {
	const win = menuWindow();
	const svc = spySvc({ windows: { 0: win } });
	svc.getLocalHour = undefined;
	const lines = captureLogs(() => onLoad(svc));
	assert.equal(win.background, undefined, "day artwork: no background replacement");
	assert.equal(lines[0].level, LogLevel.WARNING);
	assert.match(lines[0].message, /getLocalHour/);
});

test("r1969 the protocol button names the last protocol and OnFocus refreshes it (Start.py:78–84, 147–158)", () => {
	const win = menuWindow();
	const svc = spySvc({ windows: { 0: win } });
	onLoad(svc);
	assert.equal(win.getControl(0x00).text, "str15413", "0 = single player (:80)");
	// the window-level GainedFocus action (:102)
	const handler = win.events.get(WindowAction.GainedFocus);
	assert.equal(typeof handler, "function");
	svc.setVar("Last Protocol Used", 2);
	handler(win);
	assert.equal(win.getControl(0x00).text, "str13968", "2 = TCP/IP (:84)");
	// a window with no protocol button is a logged refusal, not a crash
	const empty = { getControl: () => null };
	const lines = captureLogs(() => refreshProtocol(empty, svc));
	assert.equal(lines.at(-1).level, LogLevel.ERROR);
});

test("r1969 the protocol dialog is built with its radios bound to the variable (Start.py:106–145)", () => {
	const win = menuWindow([1, 2, 3, 6, 7, 9, 10]);
	const svc = spySvc({ windows: { 0: menuWindow(), 1: win } });
	const dialog = protocolPress(svc);
	assert.equal(dialog, win);
	for (const id of [2, 3, 9]) {
		assert.equal(win.getControl(id).state, ButtonState.DISABLED, `control ${id} disabled (:111)`);
		assert.equal(win.getControl(id).flags & ButtonFlags.NO_IMAGE, ButtonFlags.NO_IMAGE);
	}
	for (const [id, ref] of [
		[10, 15413],
		[0, 13967],
		[1, 13968],
	]) {
		assert.equal(win.getControl(id).flags & ButtonFlags.RADIOBUTTON, ButtonFlags.RADIOBUTTON);
		assert.equal(win.getControl(id).text, `str${ref}`);
	}
	assert.equal(win.getControl(7).text, "str11316", "the description text area (:137)");
	assert.equal(win.getControl(6).text, "str11973", "the Done button (:140)");
	win.getControl(6).actions.get(ControlAction.Click)();
	assert.equal(win.closed, true);
	assert.equal(win.focused, true, ":144 Focus()");
});

test("r1969 Quit asks first, modally, then quits (Start.py:176–191)", () => {
	const win = menuWindow();
	const svc = spySvc({ windows: { 0: menuWindow(), 22: win } });
	quitPress(svc);
	assert.equal(win.getControl(0).text, "str19532", "the question (:189)");
	assert.equal(win.getControl(2).text, "str13727", "Cancel (:187)");
	assert.equal(win.getControl(1).text, "str15417", "Quit (:188)");
	assert.equal(win.modal, ModalShadow.Gray, "ShowModal(MODAL_SHADOW_GRAY) (:190)");
	win.getControl(2).actions.get(ControlAction.Click)();
	assert.equal(win.closed, true, "Cancel closes without quitting");
	win.getControl(1).actions.get(ControlAction.Click)();
	assert.deepEqual(svc.calls.at(-1), ["quit"]);
});

test("r1969 the three navigation buttons go where IWD2 goes (Start.py:160–195)", () => {
	const svc = spySvc({ windows: { 0: menuWindow() } });
	onLoad(svc);
	const scripts = svc.calls.filter((c) => c[0] === "setNextScript").map((c) => c[1]);
	assert.deepEqual(scripts, [], "OnLoad itself navigates nowhere");
	loadPress(svc);
	optionsPress(svc);
	onLoad(svc);
	svc.calls.length = 0;
	svc.loadWindow = () => menuWindow();
	const win = onLoad(svc);
	win.getControl(0x02).actions.get(ControlAction.Click)(); // New Game
	win.getControl(0x07).actions.get(ControlAction.Click)(); // Load
	win.getControl(0x08).actions.get(ControlAction.Click)(); // Options
	assert.deepEqual(
		svc.calls.filter((c) => c[0] === "setNextScript").map((c) => c[1]),
		["SPParty", "GUILOAD", "Options"],
	);
});

test("r1969 iwd2 resolves Start from its own overlay, not the shared tree (rule 15)", () => {
	assert.equal(typeof resolveGuiScriptModule("iwd2", "Start").onLoad, "function");
	// bg2's Start.py is the campaign chooser and must keep answering through the shared module
	assert.notEqual(resolveGuiScriptModule("bg2", "Start"), resolveGuiScriptModule("iwd2", "Start"));
});
