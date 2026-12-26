// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button, ButtonFlags } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { EventMgr, GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { ViewFlags } from "../src/core/GUI/View.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import {
	CloseContinueWindow,
	DialogEnded,
	DialogStarted,
	GetContinueWindow,
	NextDialogState,
	OpenContinueMessageWindow,
	OpenEndMessageWindow,
} from "../src/GUIScripts/GUIWORLD.js";

/** The window stack GUIWORLD.py drives: window 9 (the continue/end button) and
 * window 12 (MSGWIN, the message pane). */
function makeStack() {
	const manager = new WindowManager();
	const events = new EventMgr({ windowManager: manager });
	manager.setEventMgr(events);
	const buttonWin = manager.createWindow(9, new Region(0, 0, 846, 58));
	const button = new Button(new Region(0, 0, 846, 58));
	button.controlId = 0;
	buttonWin.addSubview(button);
	const msgWin = manager.createWindow(12, new Region(37, 498, 1206, 300));
	const optWin = manager.createWindow(0, new Region(0, 300, 90, 300));
	const portWin = manager.createWindow(1, new Region(1240, 300, 40, 300));
	let controlStatus = 0;
	const vars = { DialogOption: 3, DialogChoose: -3 };
	const svc = {
		windowManager: manager,
		windowPack: () => "GUIW13",
		getView: (name) =>
			name === "MSGWIN" ? msgWin : name === "OPTWIN" ? optWin : name === "PORTWIN" ? portWin : null,
		game: {
			setControlStatus(flag) {
				controlStatus |= flag;
			},
		},
		dictionary: {
			get: (k, d = 0) => (k in vars ? vars[k] : d),
			set: (k, v) => {
				vars[k] = v;
			},
		},
		getString: (ref) => `[${ref}]`,
		updateActionBar: () => {},
	};
	manager.setGUIFactory({
		// r1522: the stub stands in for one pack only (lesson 27: check the name).
		loadWindowPack: (ref) => ref === "GUIW13",
		getWindow: () => buttonWin,
		getWindowsCount: () => 1,
	});
	return {
		manager,
		events,
		buttonWin,
		button,
		msgWin,
		optWin,
		portWin,
		svc,
		vars,
		status: () => controlStatus,
	};
}

test("DialogStarted opens the continue button window (GUIWORLD.py:49–56)", () => {
	const { manager, buttonWin, msgWin, svc, status } = makeStack();
	DialogStarted(svc);
	assert.equal(GetContinueWindow(), buttonWin, "ContinueWindow global set");
	// GUIWORLD.py:27 — SetFlags(IE_GUI_VIEW_IGNORE_EVENTS, OP_OR)
	assert.ok(buttonWin.flags & ViewFlags.IgnoreEvents, "button window ignores events");
	// GUIWORLD.py:32–34 vertical law; horizontal is the r1102 deviation: original
	// BG2:EE centres the button under the pane (GemRB uses the pane's left edge).
	assert.equal(
		buttonWin.frame.x,
		msgWin.frame.x + Math.round((msgWin.frame.w - buttonWin.frame.w) / 2),
		"button centred under the pane",
	);
	assert.equal(buttonWin.frame.y, msgWin.frame.y + msgWin.frame.h);
	// GUIWORLD.py:55 — GameSetScreenFlags(GS_DIALOG, OP_OR)
	assert.equal(status() & 8, 8, "GS_DIALOG raised");
	assert.ok(manager.windows.includes(buttonWin), "button window in the stack");
});

test("OpenContinueMessageWindow labels 9372 and dispatches DialogOption (GUIWORLD.py:69–72,93–105)", () => {
	const { button, buttonWin, svc, vars } = makeStack();
	DialogStarted(svc);
	OpenContinueMessageWindow(svc);
	assert.equal(button.text, "[9372]", "Continue label");
	assert.ok(button.isVisible(), "button visible");
	assert.ok(!button.isDisabled(), "button enabled");
	assert.ok(button.flags & ButtonFlags.NO_TOOLTIP, "NO_TOOLTIP flag");
	button.performAction(ControlAction.Click);
	// CloseContinueWindow: DialogChoose = DialogOption, window stays open (no flicker)
	assert.equal(vars.DialogChoose, vars.DialogOption);
	assert.ok(button.isVisible(), "window stays open to avoid flicker");
	assert.equal(GetContinueWindow(), buttonWin, "still the same ContinueWindow");
});

test("OpenEndMessageWindow labels 9371 (GUIWORLD.py:81–91)", () => {
	const { button, svc, vars } = makeStack();
	DialogStarted(svc);
	OpenEndMessageWindow(svc);
	assert.equal(button.text, "[9371]", "End Dialog label");
	button.performAction(ControlAction.Click);
	assert.equal(vars.DialogChoose, vars.DialogOption);
});

test("NextDialogState hides the button and refocuses MSGWIN (GUIWORLD.py:74–79)", () => {
	const { manager, button, msgWin, svc } = makeStack();
	DialogStarted(svc);
	OpenContinueMessageWindow(svc);
	// the button window took the front (GUIWORLD.py:83 ContinueWindow.Focus())
	assert.equal(manager.windows[0], GetContinueWindow());
	NextDialogState(svc);
	assert.ok(!button.isVisible(), "NextDialogState hides the button");
	assert.ok(button.isDisabled(), "button disabled");
	// GUIWORLD.py:79 MSGWIN.Focus(): the button window ignores events (GUIWORLD.py:27),
	// so GetFocusWindow (WindowManager.cpp:334–349) already reports MSGWIN; Focus() on
	// the focused window only re-fires focusGained, it does not reorder the stack.
	assert.equal(manager.getFocusWindow(), msgWin, "MSGWIN holds the focus");
});

test("DialogEnded closes the continue window (GUIWORLD.py:57–64)", () => {
	const { manager, buttonWin, svc } = makeStack();
	DialogStarted(svc);
	OpenContinueMessageWindow(svc);
	DialogEnded(svc);
	assert.equal(GetContinueWindow(), null, "ContinueWindow reset");
	assert.ok(!manager.windows.includes(buttonWin), "button window removed from the stack");
});

test("Enter follows Continue and End only while the dialogue button is active", () => {
	const { events, svc, vars } = makeStack();
	const enter = () => {
		events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RETURN, true));
		events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RETURN, false));
	};
	DialogStarted(svc);
	OpenContinueMessageWindow(svc);
	enter();
	assert.equal(vars.DialogChoose, 3);
	vars.DialogChoose = -3;
	NextDialogState(svc);
	enter();
	assert.equal(vars.DialogChoose, -3, "Enter leaves the numbered choices alone");
	vars.DialogOption = -1;
	OpenEndMessageWindow(svc);
	enter();
	assert.equal(vars.DialogChoose, -1);
	DialogEnded(svc);
	vars.DialogChoose = -3;
	enter();
	assert.equal(vars.DialogChoose, -3, "Enter stops acting on the ended dialogue");
});

test("CloseContinueWindow writes DialogChoose from DialogOption (GUIWORLD.py:69–72)", () => {
	const vars = { DialogOption: 5, DialogChoose: -3 };
	CloseContinueWindow({
		dictionary: {
			get: (k, d = 0) => (k in vars ? vars[k] : d),
			set: (k, v) => {
				vars[k] = v;
			},
		},
	});
	assert.equal(vars.DialogChoose, 5);
});
