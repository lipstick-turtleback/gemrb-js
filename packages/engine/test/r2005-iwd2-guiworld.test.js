// SPDX-License-Identifier: GPL-2.0-or-later
// r2005 — iwd2/GUIWORLD.py: IWD2's own world overlay. Every case is paired with the shared
// module, because the point of the file is that IWD2 keeps a *separate* copy upstream: the
// pack places the continue button, GS_DIALOG refreshes the message pane's control status, and
// the death reason travels in `QuitGame1` (IWD2 alone has a plot-critical death window).

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp, setBits } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { ViewFlags } from "../src/core/GUI/View.js";
import { ModalShadow, Window, WindowPosition } from "../src/core/GUI/Window.js";
import * as Shared from "../src/GUIScripts/GUIWORLD.js";
import { QuitPress as sharedQuitPress } from "../src/GUIScripts/GUIWORLD.js";
import * as Iwd2 from "../src/GUIScripts/iwd2/GUIWORLD.js";
import { bindMessageWindow, GS } from "../src/GUIScripts/MessageWindow.js";
import { resolveGuiScriptModule } from "../src/plugins/GUIScript/ScriptModules.js";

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

/** A window-shaped double whose frame and control 0 can be inspected afterwards. */
function fakeWindow(id, frame = new Region(10, 10, 100, 20)) {
	const controls = new Map();
	const window = {
		windowId: id,
		frame,
		flags: 0,
		focused: 0,
		closed: 0,
		modal: null,
		getControl(index) {
			if (index === 0x0fffffff) return window.label;
			if (!controls.has(index)) controls.set(index, fakeButton());
			return controls.get(index);
		},
		setFlags(value, op) {
			this.flags = op === BitOp.OR ? this.flags | value : value;
		},
		focus() {
			this.focused++;
		},
		setFrameOrigin(point) {
			this.frame = new Region(point.x, point.y, this.frame.w, this.frame.h);
		},
		setFrame(frame) {
			this.frame = frame;
		},
		close() {
			this.closed++;
		},
		displayModal(shadow) {
			this.modal = shadow;
		},
		label: {
			text: null,
			setText(v) {
				this.text = v;
			},
		},
	};
	return window;
}

/** A button double that records the state the two openers write. */
function fakeButton() {
	return {
		visible: false,
		disabled: true,
		text: null,
		hotKey: "untouched",
		defaultButton: false,
		action: null,
		flags: 0,
		setVisible(v) {
			this.visible = v;
		},
		setDisabled(v) {
			this.disabled = v;
		},
		setText(v) {
			this.text = v;
		},
		setAction(key, fn) {
			if (key === ControlAction.Click) this.action = fn;
		},
		setFlags(value, op) {
			this.flags = op === BitOp.OR ? this.flags | value : value;
		},
		setHotKey(key, id, global) {
			this.hotKey = [key, id, global];
		},
		makeDefault(v) {
			this.defaultButton = v;
		},
	};
}

/**
 * The facade both modules run against: a window stack that records loads, a dictionary, a
 * view registry, and every GemRB binding as a recorder. `gameType: "demo"` makes the shared
 * module take its demo strref branches, which IWD2's copy does not have at all.
 */
function makeSvc(overrides = {}) {
	const calls = [];
	const game = {
		controlStatus: 0,
		setControlStatus(value, op) {
			this.controlStatus = setBits(this.controlStatus, value, op) ?? this.controlStatus;
		},
	};
	const views = new Map();
	const svc = {
		calls,
		gameType: "demo",
		game,
		dictionary: new Map([["DialogOption", 3]]),
		windowPack: () => "GUIW",
		getWindowPack: () => "GUIW",
		getString: (strref) => `strref:${strref}`,
		loadWindow: (...args) => {
			calls.push(["loadWindow", ...args]);
			return fakeWindow(args[0]);
		},
		windowManager: {
			loadWindow: (id, pack, position) => {
				calls.push(["wm.loadWindow", id, pack, position]);
				return fakeWindow(id);
			},
		},
		getView: (name) => views.get(name) ?? null,
		views,
		updateActionBar: () => calls.push(["updateActionBar"]),
		loadMusicPL: (ref, playing) => calls.push(["loadMusicPL", ref, playing]),
		setTimedEvent: (fn, delay) => {
			calls.push(["setTimedEvent", delay]);
			svc.timed = fn;
		},
		gamePause: (pause, flags) => calls.push(["gamePause", pause, flags]),
		quitGame: () => calls.push(["quitGame"]),
		setNextScript: (name) => calls.push(["setNextScript", name]),
		...overrides,
	};
	return svc;
}

/** Install the message pane's bound handler (MessageWindow.py:177–245) over real controls. */
function bindPane() {
	const win = new Window(new Region(0, 300, 400, 100));
	const expand = new Button(new Region(350, 0, 20, 20));
	const area = new TextArea(new Region(0, 0, 300, 80));
	const contract = new Button(new Region(350, 40, 20, 20));
	for (const [id, control] of [
		[0, expand],
		[1, area],
		[3, contract],
	]) {
		control.controlId = id;
		win.addSubview(control);
	}
	const game = {
		controlStatus: 0,
		setControlStatus(value, op) {
			this.controlStatus = setBits(this.controlStatus, value, op) ?? this.controlStatus;
		},
	};
	bindMessageWindow(win, {
		game,
		getWindowPack: () => "GUIW",
		getImage: () => ({ Frame: { w: 400, h: 160 } }),
		getSprite: () => ({ w: 400, h: 160 }),
		hasResource: () => true,
	});
	return { win, game };
}

test("boot: `GUIWORLD` resolves to IWD2's own module for iwd2 and the shared one otherwise", () => {
	assert.equal(resolveGuiScriptModule("iwd2", "GUIWORLD"), Iwd2, "iwd2 gets its own copy");
	assert.notEqual(resolveGuiScriptModule("bg2", "GUIWORLD"), Iwd2, "bg2 keeps the shared module");
	assert.notEqual(
		resolveGuiScriptModule("how", "GUIWORLD"),
		Iwd2,
		"`how` aliases to the iwd dir (GUI_SCRIPT_GAME_DIR), not to iwd2",
	);
	assert.equal(resolveGuiScriptModule("bg2ee", "GUIWORLD"), Shared);
	// The registry the resolver reads (the table itself stays private to boot).
	assert.equal(
		resolveGuiScriptModule("iwd2", "GUIWORLD", { iwd2: { GUIWORLD: Iwd2 } }),
		Iwd2,
		"an injected overlay is honoured",
	);
});

test("OpenDialogButton (iwd2/GUIWORLD.py:22–26): the pack places the window, nothing moves it", () => {
	const svc = makeSvc();
	// A message pane exists — the shared module repositions the button under it (`:32–34`).
	const pane = fakeWindow(99, new Region(0, 400, 400, 100));
	svc.views.set("MSGWIN", pane);
	const win = Iwd2.OpenDialogButton(9, svc);
	assert.deepEqual(
		svc.calls[0],
		["wm.loadWindow", 9, "GUIW", WindowPosition.Bottom | WindowPosition.Hmid],
		":23 — WINDOW_BOTTOM|WINDOW_HCENTER, passed to LoadWindow",
	);
	assert.equal(win.flags & ViewFlags.IgnoreEvents, ViewFlags.IgnoreEvents, ":24");
	assert.deepEqual(
		{ x: win.frame.x, y: win.frame.y },
		{ x: 10, y: 10 },
		"the authored placement stands: no SetPos under the pane",
	);

	// The shared module, on the same facade, does move it under the pane — the difference is real.
	const sharedWin = Shared.OpenDialogButton(9, svc);
	assert.notDeepEqual(
		{ x: sharedWin.frame.x, y: sharedWin.frame.y },
		{ x: 10, y: 10 },
		"shared GUIWORLD repositions the button (GUIWORLD.py:32–34)",
	);
});

test("DialogStarted (iwd2/GUIWORLD.py:28–39): no top-window close, and the pane is refreshed", () => {
	const svc = makeSvc();
	const top = fakeWindow(7);
	top.hasFocus = () => true;
	svc.views.set("WIN_TOP", top);

	Iwd2.DialogStarted(svc);
	assert.equal(top.closed, 0, ":31 — IWD2 closes only the container, never the top window");
	assert.equal(svc.game.controlStatus & GS.HIDEGUI, 0, ":34 SetGameGUIHidden(False)");
	assert.equal(svc.game.controlStatus & GS.DIALOG, GS.DIALOG, ":35 GameSetScreenFlags(GS_DIALOG)");
	assert.ok(Iwd2.GetContinueWindow(), ":39 the continue window is open");

	// The pane's own sizing runs through UpdateControlStatus (`:37`), so GS_DIALOG grows the
	// message pane to the large dialog size; the shared module never asks for that.
	const { game: paneGame } = bindPane();
	const iwd2Svc = makeSvc({ game: paneGame });
	Iwd2.resetIwd2GuiWorld();
	Iwd2.DialogStarted(iwd2Svc);
	assert.equal(
		paneGame.controlStatus,
		GS.LARGEDIALOG | GS.DIALOG,
		":37 — UpdateControlStatus sizes a dialogue to the maximum",
	);

	const sharedGame = { ...paneGame, controlStatus: 0 };
	const sharedSvc = makeSvc({
		game: {
			controlStatus: 0,
			setControlStatus(value, op) {
				this.controlStatus = setBits(this.controlStatus, value, op) ?? this.controlStatus;
			},
		},
	});
	Shared.DialogStarted(sharedSvc);
	assert.equal(
		sharedSvc.game.controlStatus & GS.DIALOGMASK,
		0,
		"shared GUIWORLD leaves the pane size alone (DialogHandler sizes it)",
	);
	void sharedGame;
	Iwd2.resetIwd2GuiWorld();
});

test("NextDialogState (iwd2/GUIWORLD.py:53–58): hide and disable, and no MSGWIN focus", () => {
	const svc = makeSvc();
	let focused = 0;
	svc.views.set("MSGWIN", { focus: () => focused++ });
	Iwd2.DialogStarted(svc);
	const window = Iwd2.GetContinueWindow();
	const button = window.getControl(0);
	button.visible = true;
	button.disabled = false;

	Iwd2.NextDialogState(svc);
	assert.equal(button.visible, false, ":57");
	assert.equal(button.disabled, true, ":58");
	assert.equal(focused, 0, ':53–58 — IWD2\'s copy has no GetView("MSGWIN").Focus()');
	assert.equal(window.focused, 0, "and no window focus either");
	Iwd2.resetIwd2GuiWorld();
});

test("the two openers (iwd2/GUIWORLD.py:60–77): 9371/9372 with no demo branch and no NO_TOOLTIP", () => {
	const svc = makeSvc(); // gameType "demo": the shared module would say 67 / 66
	const window = fakeWindow(9);
	const button = window.getControl(0);

	Iwd2.OpenEndMessageWindow(svc, window);
	assert.equal(button.text, "strref:9371", ":65 — a single strref, demo or not");
	assert.equal(button.visible, true);
	assert.equal(button.disabled, false);
	assert.equal(button.defaultButton, true, ":66 MakeDefault(True)");
	assert.equal(window.focused, 1, ":67 ContinueWindow.Focus()");
	assert.equal(button.flags & 0x00800000 /* IE_GUI_BUTTON_NO_TOOLTIP */, 0, ":60–67 sets no flags");

	Iwd2.OpenContinueMessageWindow(svc, window);
	assert.equal(button.text, "strref:9372", ":75");
	assert.equal(button.flags & 0x00800000, 0, ":69–77 sets no flags");

	// The shared module does have both demo branches and the tooltip flag.
	const sharedWindow = fakeWindow(9);
	const sharedButton = sharedWindow.getControl(0);
	Shared.OpenEndMessageWindow(svc, sharedWindow);
	assert.equal(sharedButton.text, "strref:67", "shared GUIWORLD.py:85 demo strref");
	assert.equal(
		sharedButton.flags & 0x00800000,
		0x00800000,
		"shared GUIWORLD.py:89 sets NO_TOOLTIP",
	);
});

test("the button selects the option without closing the window (iwd2/GUIWORLD.py:49–51)", () => {
	const svc = makeSvc();
	const window = fakeWindow(9);
	Iwd2.OpenContinueMessageWindow(svc, window);
	window.getControl(0).action();
	assert.equal(
		svc.dictionary.get("DialogChoose"),
		3,
		":51 SetVar(DialogChoose, GetVar(DialogOption))",
	);
	assert.equal(window.closed, 0, ":50–51 — the window is deliberately left open");
	assert.equal(Iwd2.CloseContinueWindow, Shared.CloseContinueWindow, "one implementation, shared");
});

test("DeathWindowPlot (iwd2/GUIWORLD.py:79–85): IWD2's plot-death reason is 32848", () => {
	const svc = makeSvc();
	Iwd2.DeathWindowPlot(svc);
	assert.deepEqual(svc.calls[0], ["loadMusicPL", "Theme.mus", 1], ":80 — music, not a movie");
	assert.equal(svc.dictionary.get("QuitGame1"), 32848, ":82");
	assert.equal(svc.game.controlStatus & GS.HIDEGUI, GS.HIDEGUI, ":81 SetGameGUIHidden(True)");
	assert.deepEqual(svc.calls.at(-1), ["setTimedEvent", 10], ":83");
	const svc2 = makeSvc();
	Iwd2.DeathWindow(svc2);
	assert.equal(svc2.dictionary.get("QuitGame1"), 16498, ":89 — the ordinary death");
});

test("DeathWindowEnd (iwd2/GUIWORLD.py:95–116): reason from QuitGame1, no position flags", () => {
	const svc = makeSvc();
	svc.dictionary.set("QuitGame1", 32848);
	const window = Iwd2.DeathWindowEnd(svc);
	assert.deepEqual(svc.calls[0], ["gamePause", 1, 3], ":96");
	const load = svc.calls.find(([name]) => name === "loadWindow");
	assert.deepEqual(load, ["loadWindow", 17, "GUIW"], ":100 — no WINDOW_BOTTOM|HCENTER here");
	assert.equal(window.label.text, "strref:32848", ':103–105 — GetVar("QuitGame1")');
	assert.equal(window.getControl(1).text, "strref:15590", ":109");
	assert.equal(window.getControl(2).text, "strref:15417", ":113");
	assert.equal(window.modal, ModalShadow.Gray, ":115 MODAL_SHADOW_GRAY");

	// Quit and Load are upstream's two-line scripts, shared with the bg2 module.
	window.getControl(2).action();
	assert.deepEqual(svc.calls.at(-2), ["quitGame"]);
	assert.deepEqual(svc.calls.at(-1), ["setNextScript", "Start"], ":120–121");
	window.getControl(1).action();
	assert.deepEqual(svc.calls.at(-1), ["setNextScript", "GUILOAD"], ":125–126");
	assert.equal(
		Iwd2.QuitPress,
		sharedQuitPress,
		"QuitPress/LoadPress/CloseContinueWindow are shared",
	);
});

test("DialogEnded (iwd2/GUIWORLD.py:41–46): the action bar refreshes; a missing window is named", () => {
	const svc = makeSvc();
	Iwd2.resetIwd2GuiWorld();
	const lines = captureLogs(() => Iwd2.DialogEnded(svc));
	assert.deepEqual(svc.calls, [["updateActionBar"]], ":43 — the bar refreshes first, always");
	assert.ok(
		lines.some(
			(line) =>
				line.level <= LogLevel.ERROR && /DialogEnded: no continue window/.test(line.message),
		),
		"upstream would raise AttributeError; the port names the refusal (rule 12)",
	);

	const svc2 = makeSvc();
	Iwd2.DialogStarted(svc2);
	const window = Iwd2.GetContinueWindow();
	Iwd2.DialogEnded(svc2);
	assert.equal(window.closed, 1, ":44");
	assert.equal(Iwd2.GetContinueWindow(), null, ":45");
	assert.equal(window.getControl(0).hotKey, "untouched", ":41–46 — IWD2 never resets the hotkey");
});
