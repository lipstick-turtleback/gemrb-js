// SPDX-License-Identifier: GPL-2.0-or-later
// r2024 — PST's world overlay and bottom HUD. `pst/GUIWORLD.py` and `pst/MessageWindow.py` import
// each other upstream (the overlay's presses read `MessageWindow.MWindow`, the HUD wires the
// overlay's formation picker), so they land together and the port keeps the ES-module cycle instead
// of inventing a one-way seam. Both are separate modules from the shared bg2 files of the same
// names, resolved per GameType (GUIScript.cpp:13253–13266).

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button, ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { TextArea, TextAreaFlags } from "../src/core/GUI/TextArea.js";
import { Window, WindowFlags } from "../src/core/GUI/Window.js";
import * as SharedGuiWorld from "../src/GUIScripts/GUIWORLD.js";
import * as SharedMessage from "../src/GUIScripts/MessageWindow.js";
import { GS } from "../src/GUIScripts/MessageWindow.js";
import * as PstGuiWorld from "../src/GUIScripts/pst/GUIWORLD.js";
import * as PstMessage from "../src/GUIScripts/pst/MessageWindow.js";
import { PY_BINDINGS } from "../src/plugins/GUIScript/GUIScript.js";
import { resolveGuiScriptModule } from "../src/plugins/GUIScript/ScriptModules.js";

/** The manager seams Window::Close/Focus reach (`orderBack`, `closeWindow`, `focusWindow`). */
function fakeManager() {
	const calls = [];
	return {
		calls,
		screenSize: () => ({ w: 640, h: 480 }),
		closeWindow: (win) => calls.push(["closeWindow", win.windowId]),
		orderBack: (win) => calls.push(["orderBack", win.windowId]),
		focusWindow: (win) => calls.push(["focusWindow", win.windowId]),
	};
}

/** A real pack window: `ids` are authored control ids, control 1 a text area when asked. */
function makeWindow(manager, id, ids, messageArea = false) {
	const win = new Window(new Region(0, 0, 640, 80), manager);
	win.windowId = id;
	for (const cid of ids) {
		let control;
		if (cid === 1 && messageArea) control = new TextArea(new Region(0, 0, 200, 40));
		else control = new Button(new Region(0, 0, 20, 20));
		control.controlId = cid;
		win.addSubview(control);
	}
	return win;
}

/**
 * The facade the two modules run against, over real windows: window 0 ACTWIN (clock 0, select-all
 * 1, return 2, stop 3, formations 4), window 2 OPTWIN (button 10), window 7 MSGWIN (Continue 0,
 * message area 1, gold label 0x10000003), window 1 the GUIWORLD portrait pane, window 27 the
 * thirteen-button formation picker plus Done at 13.
 */
function fakeFacade() {
	const manager = fakeManager();
	const wins = new Map();
	const made = [];
	const make = (id, ids, messageArea = false) => {
		const win = makeWindow(manager, id, ids, messageArea);
		wins.set(id, win);
		made.push(id);
		return win;
	};
	make(0, [0, 1, 2, 3, 4]);
	make(2, [10]);
	make(7, [0, 1, 0x10000003], true);
	make(1, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
	make(27, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
	const game = {
		controlStatus: 0,
		partyGold: 4321,
		formations: [3, 0, 0, 0, 0],
		whichFormation: 0,
		setControlStatus(bits, op) {
			this.controlStatus = op === BitOp.OR ? this.controlStatus | bits : this.controlStatus & ~bits;
			return true;
		},
	};
	const variables = new Map();
	const svc = {
		game,
		variables,
		made,
		manager,
		getVar: (name) => variables.get(name) ?? 0,
		setVar: (name, value) => variables.set(name, value),
		getGUIFlags: () => game.controlStatus,
		gameGetPartyGold: () => game.partyGold,
		getString: (ref) => `str${ref}`,
		// Button.SetText (int) is Control_SetText: a number is a strref (CHU-56).
		Control_SetText: (ctrl, text) =>
			PY_BINDINGS.Control_SetText({ getString: (ref) => `str${ref}` }, ctrl, text),
		windowPack: () => "GUIW",
		getWindowPack: () => "GUIW",
		loadWindow: (id) => wins.get(id) ?? null,
		getView: () => null,
		gs: {
			// the bindings read Game:: off `gs.game` (GameGetFormation, GUIScript.cpp:4949–4971)
			game: { formations: game.formations, whichFormation: game.whichFormation },
			// GetPlayerPortrait reads the slot's actor (GUIScript.cpp:6047–6087); no party here.
			getGame: () => ({
				formations: game.formations,
				whichFormation: game.whichFormation,
				findPC: () => null,
			}),
			getString: (ref) => `str${ref}`,
			gameData: {
				getAnySprite: () => ({ Frame: { x: 0, y: 0, w: 4, h: 4 } }),
				getBAMSprite: () => ({ Frame: { x: 0, y: 0, w: 4, h: 4 } }),
				getFactoryResource: () => ({
					fps: 15,
					getCycle: () => ({
						fps: 15,
						flags: 0,
						gameAnimation: false,
						currentFrame: () => ({ Frame: { x: 0, y: 0, w: 4, h: 4 } }),
						nextFrame: () => null,
						getFrame: () => ({ Frame: { x: 0, y: 0, w: 4, h: 4 } }),
					}),
				}),
			},
		},
	};
	return { svc, wins, game, manager, made, variables };
}

test("pst/GUIWORLD and pst/MessageWindow resolve to PST's modules, not the shared ones", () => {
	assert.equal(resolveGuiScriptModule("pst", "GUIWORLD"), PstGuiWorld);
	assert.equal(resolveGuiScriptModule("pst", "MessageWindow"), PstMessage);
	assert.equal(resolveGuiScriptModule("bg2", "GUIWORLD"), SharedGuiWorld);
	assert.equal(resolveGuiScriptModule("bg2", "MessageWindow"), SharedMessage);
	assert.notEqual(PstGuiWorld, SharedGuiWorld);
	assert.notEqual(PstMessage, SharedMessage);
});

test("OnLoad builds PST's own windows 0/2/7 plus the portrait pane (MessageWindow.py:32–56)", () => {
	PstMessage.resetPstMessageWindow();
	const { svc, made } = fakeFacade();
	const mwin = PstMessage.OnLoad(svc);
	assert.ok(mwin, "OnLoad returned no message window");
	assert.deepEqual(made.slice(0, 4), [0, 2, 7, 1], "the panes, then the portrait window");
	const state = PstMessage.getPstHudState();
	assert.equal(state.messageWindow, mwin);
	assert.equal(state.actionsWindow.windowId, 0);
	assert.equal(state.optionsWindow.windowId, 2);
	assert.equal(state.portraitWindow.windowId, 1);
	assert.equal(PstMessage.getMessageWindow(), mwin, "the module global GUIWORLD reads");
	assert.equal(PstGuiWorld.getBoundSvc(), svc, "the facade the overlay's presses use");
	PstMessage.resetPstMessageWindow();
});

test("the message text area's flags are REPLACED, not OR-ed (MessageWindow.py:59)", () => {
	PstMessage.resetPstMessageWindow();
	const { svc } = fakeFacade();
	const mwin = PstMessage.OnLoad(svc);
	const area = mwin.getControl(1);
	assert.equal(area.flags & TextAreaFlags.AutoScroll, TextAreaFlags.AutoScroll, "autoscroll");
	assert.equal(
		area.flags & TextAreaFlags.ClearHistory,
		TextAreaFlags.ClearHistory,
		"history (the Python HISTORY constant)",
	);
	// the two-argument SetFlags *replaces* the word: nothing the author set survives
	assert.equal(area.flags & TextAreaFlags.SCROLLBARS, 0, "OP_SET cleared the authored bits");
	PstMessage.resetPstMessageWindow();
});

test("the portrait pane is shifted 16 px left (MessageWindow.py:54–56)", () => {
	PstMessage.resetPstMessageWindow();
	const { svc, wins } = fakeFacade();
	const seen = [];
	const portrait = wins.get(1);
	const original = portrait.setFrame.bind(portrait);
	portrait.setFrame = (frame) => {
		seen.push({ x: frame.x, y: frame.y, w: frame.w, h: frame.h });
		original(frame);
	};
	PstMessage.OnLoad(svc);
	assert.equal(seen.length, 1, "SetFrame was not called on the portrait window");
	assert.equal(seen[0].x, -16, "x moved left by 16 (the authored x is 0)");
	assert.equal(seen[0].y, 0, "y untouched");
	PstMessage.resetPstMessageWindow();
});

test("the message pane is not destroyed on close (MessageWindow.py:45)", () => {
	PstMessage.resetPstMessageWindow();
	const { svc } = fakeFacade();
	const mwin = PstMessage.OnLoad(svc);
	assert.equal(mwin.flags & WindowFlags.DestroyOnClose, 0, "WF_DESTROY_ON_CLOSE is cleared");
	mwin.close();
	assert.equal(mwin.isVisible(), false, "a closed pane hides instead of being destroyed");
	PstMessage.resetPstMessageWindow();
});

test("UpdateControlStatus paints the gold under a dialog flag, else closes (MessageWindow.py:106–113)", () => {
	PstMessage.resetPstMessageWindow();
	const { svc, game } = fakeFacade();
	const mwin = PstMessage.OnLoad(svc);
	const gold = mwin.getControl(0x10000003);

	// no dialog flag at all: the pane is closed instead of painted
	assert.equal(mwin.isVisible(), false, "closed when no dialog flag is up");

	// The test is a mask, so the two observable dialog sizes count, and GS_DIALOG alone as well.
	// GS_SMALLDIALOG is 0 (GUIDefines.py:177), so "small dialog" cannot be observed through the
	// flags at all — upstream's own blind spot, kept as it is.
	assert.equal(GS.SMALLDIALOG, 0);
	for (const bits of [GS.MEDIUMDIALOG, GS.LARGEDIALOG, GS.DIALOG]) {
		game.controlStatus = 0;
		mwin.setVisible(true);
		game.setControlStatus(bits, BitOp.OR);
		PstMessage.UpdateControlStatus();
		assert.equal(String(gold.queryText()), "4321", `gold under flag ${bits}`);
		assert.equal(mwin.isVisible(), true, `pane stays open under flag ${bits}`);
	}
	PstMessage.resetPstMessageWindow();
});

test("DialogStarted blanks and disables the Continue button; DialogEnded restores it", () => {
	PstMessage.resetPstMessageWindow();
	const { svc, game } = fakeFacade();
	const mwin = PstMessage.OnLoad(svc);
	const button = mwin.getControl(0);

	game.controlStatus = 0;
	PstGuiWorld.DialogStarted(svc);
	assert.equal(String(button.queryText()), "", "the label is cleared (GUIWORLD.py:33)");
	assert.equal(button.isDisabled(), true, "the button is disabled (:34)");
	assert.equal(button.flags & ButtonFlags.NO_IMAGE, ButtonFlags.NO_IMAGE, "no image (:35)");
	assert.equal(game.controlStatus & GS.DIALOG, GS.DIALOG, "GS_DIALOG is set (:29)");

	PstGuiWorld.DialogEnded(svc);
	assert.equal(
		String(button.queryText()),
		"str28082",
		"SetText (28082) resolves the strref (:41, CHU-56)",
	);
	assert.equal(button.isDisabled(), false, "enabled again (:40)");
	assert.equal(button.flags & ButtonFlags.NO_IMAGE, 0, "the image is restored (:42)");
	PstMessage.resetPstMessageWindow();
});

test("NextDialogState drops the press, and a missing pane is not a failure (GUIWORLD.py:48–53)", () => {
	PstMessage.resetPstMessageWindow();
	// no window at all: upstream's plain return
	PstGuiWorld.NextDialogState();

	const { svc } = fakeFacade();
	const mwin = PstMessage.OnLoad(svc);
	const button = mwin.getControl(0);
	assert.equal(button.supportsAction(ControlAction.Click), true, "OnLoad wired the press");
	PstGuiWorld.NextDialogState();
	assert.equal(button.supportsAction(ControlAction.Click), false, "the press is gone");
	PstMessage.resetPstMessageWindow();
});

test("the End/Continue labels are PST's own strrefs, both copying DialogOption", () => {
	PstMessage.resetPstMessageWindow();
	const { svc, variables } = fakeFacade();
	const mwin = PstMessage.OnLoad(svc);
	const button = mwin.getControl(0);

	PstGuiWorld.OpenEndMessageWindow();
	assert.equal(String(button.queryText()), "str34602", "the End label (:57, CHU-56)");
	variables.set("DialogOption", 3);
	button.performAction(ControlAction.Click);
	assert.equal(variables.get("DialogChoose"), 3, "CloseContinueWindow copies it (:46)");

	PstGuiWorld.OpenContinueMessageWindow();
	assert.equal(String(button.queryText()), "str34603", "the Continue label (:65, CHU-56)");
	variables.set("DialogOption", 7);
	button.performAction(ControlAction.Click);
	assert.equal(variables.get("DialogChoose"), 7);
	PstMessage.resetPstMessageWindow();
});

test("OpenFormationWindow wires thirteen buttons plus Done (GUIWORLD.py:72–90)", () => {
	PstMessage.resetPstMessageWindow();
	PstGuiWorld.resetPstGuiWorld();
	const { svc, variables, manager } = fakeFacade();
	const win = PstGuiWorld.OpenFormationWindow(svc);
	assert.ok(win, "no formation window");
	assert.equal(PstGuiWorld.getGuiWorldState().formationWindow, win);

	// Done: strref 1403, closes the window (:80–81)
	const done = win.getControl(13);
	assert.equal(String(done.queryText()), "str1403", "a strref, not the digits (CHU-56)");
	done.performAction(ControlAction.Click);
	assert.deepEqual(manager.calls.at(-1), ["closeWindow", 27], "Done closed the window");

	// the thirteen: the SelectedFormation association, the tooltip shift, the shared press
	for (let i = 0; i < 13; i++) {
		const button = win.getControl(i);
		assert.equal(button.dictVariable(), "SelectedFormation", `button ${i} var`);
		assert.equal(button.value, i, `button ${i} value`);
		const tip = i === 6 ? 48152 : 44957 + i;
		assert.equal(button.tooltip, `str${tip}`, `button ${i} tooltip`);
		assert.equal(button.supportsAction(ControlAction.Click), true, `button ${i} press`);
	}
	// :89 seeds the variable from GameGetFormation(0), i.e. formations[0] = 3
	assert.equal(variables.get("SelectedFormation"), 3);
	assert.equal(win.getControl(3).state, ButtonState.SELECTED);
	PstGuiWorld.resetPstGuiWorld();
	PstMessage.resetPstMessageWindow();
});

test("SelectFormation is a two-state paint from `last_formation` (GUIWORLD.py:92–104)", () => {
	PstGuiWorld.resetPstGuiWorld();
	const { svc, variables } = fakeFacade();
	const win = PstGuiWorld.OpenFormationWindow(svc);
	assert.equal(win.getControl(3).state, ButtonState.SELECTED);
	assert.equal(PstGuiWorld.getGuiWorldState().lastFormation, 3);

	// moving to formation 5 un-presses 3 and selects 5
	variables.set("SelectedFormation", 5);
	PstGuiWorld.SelectFormation(svc);
	assert.equal(win.getControl(3).state, ButtonState.UNPRESSED, "the old button goes back");
	assert.equal(win.getControl(5).state, ButtonState.SELECTED, "the new one is selected");
	assert.equal(PstGuiWorld.getGuiWorldState().lastFormation, 5);

	// choosing the *same* formation again must not un-press it (:97 guards last != formation)
	PstGuiWorld.SelectFormation(svc);
	assert.equal(win.getControl(5).state, ButtonState.SELECTED, "the same formation stays selected");
	PstGuiWorld.resetPstGuiWorld();
});

test("SetupClockWindowControls wires the actions pane's five buttons (MessageWindow.py:78–104)", () => {
	PstMessage.resetPstMessageWindow();
	PstGuiWorld.resetPstGuiWorld();
	const { svc, wins } = fakeFacade();
	PstMessage.OnLoad(svc);
	const actions = wins.get(0);
	for (const [id, tip] of [
		[1, 41659],
		[2, 41627],
		[3, 41655],
		[4, 44945],
	]) {
		const button = actions.getControl(id);
		assert.equal(button.tooltip, `str${tip}`, `control ${id} tooltip`);
		assert.equal(button.supportsAction(ControlAction.Click), true, `control ${id} press`);
	}
	// the clock is PST's dial: WMTIME animation, PICTURE-flagged, LOCKED (pst/Clock.py:11–13)
	const clock = actions.getControl(0);
	assert.equal(clock.state, ButtonState.LOCKED, "the clock is locked");
	assert.equal(clock.flags & ButtonFlags.PICTURE, ButtonFlags.PICTURE, "picture");
	assert.ok(clock.animation, "the WMTIME animation is set");
	// pressing the formation button opens pack window 27
	actions.getControl(4).performAction(ControlAction.Click);
	assert.equal(PstGuiWorld.getGuiWorldState().formationWindow, wins.get(27));
	PstGuiWorld.resetPstGuiWorld();
	PstMessage.resetPstMessageWindow();
});
