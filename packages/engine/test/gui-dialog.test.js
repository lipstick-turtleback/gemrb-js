// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { Region } from "../src/core/Region.js";
import {
	closeContinueWindow,
	nextDialogState,
	openContinueMessageWindow,
	openEndMessageWindow,
} from "../src/GUIScripts/GUIWORLD.js";

const makeWindow = () => {
	const manager = new WindowManager();
	const win = manager.createWindow(9, new Region(0, 0, 640, 45));
	const button = new Button(new Region(0, 0, 640, 45));
	button.controlId = 0;
	win.addSubview(button);
	return { manager, win, button };
};

test("GUIWORLD continue button shows Continue, dispatches DialogOption, and hides", () => {
	const { manager, win, button } = makeWindow();
	let chose = 0;
	const svc = { getString: (ref) => `[${ref}]`, continueDialog: () => chose++ };
	openContinueMessageWindow(win, svc);
	assert.equal(button.text, "[9372]", "Continue label");
	assert.ok(button.isVisible(), "button visible");
	assert.equal(button.state, ButtonState.UNPRESSED, "button enabled");
	button.performAction(ControlAction.Click);
	assert.equal(chose, 1, "click selects DialogOption (CloseContinueWindow)");
	assert.ok(button.isVisible(), "window stays open to avoid flicker");

	openEndMessageWindow(win, svc);
	assert.equal(button.text, "[9371]", "End Dialog label");
	button.performAction(ControlAction.Click);
	assert.equal(chose, 2);

	nextDialogState(win);
	assert.ok(!button.isVisible(), "NextDialogState hides the button");
	assert.equal(button.state, ButtonState.DISABLED);

	// GUIWORLD.py:79 GemRB.GetView("MSGWIN").Focus() — the pane takes the front.
	const msgWin = manager.createWindow(12, new Region(0, 0, 640, 100));
	manager.orderFront(win);
	assert.equal(manager.windows[0], win);
	nextDialogState(win, msgWin);
	assert.equal(manager.windows[0], msgWin, "MSGWIN is focused back");
});

test("GUIWORLD closeContinueWindow selects DialogOption without a window", () => {
	let chose = 0;
	closeContinueWindow({ continueDialog: () => chose++ });
	assert.equal(chose, 1);
});
