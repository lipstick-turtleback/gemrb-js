// Pins for GUIScripts/CommonWindow.py — the GS_* screen-flag toggles the
// Hide_Interface/Right_Interface keymap rows call, and AddScrollbarProxy
// (CommonWindow.py:8–41).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp, setBits } from "@gemrb-js/formats/core/globals.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Control } from "../src/core/GUI/Control.js";
import { ScrollBar } from "../src/core/GUI/ScrollBar.js";
import { Window } from "../src/core/GUI/Window.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import {
	addScrollbarProxy,
	isGameGUIHidden,
	portraitPanePress,
	setGameGUIHidden,
	toggleGUIHidden,
} from "../src/GUIScripts/CommonWindow.js";
import { GS } from "../src/GUIScripts/MessageWindow.js";

/** Game::SetControlStatus (Game.cpp:1405–1412) without booting a campaign. */
function fakeGame() {
	const game = { controlStatus: 0 };
	game.setControlStatus = (value, mode) => {
		const status = setBits(game.controlStatus, value, mode);
		if (status === null) return false;
		game.controlStatus = status >>> 0;
		return true;
	};
	return game;
}

const { HIDEGUI, PORTRAITPANE, DIALOG } = GS;

test("SetGameGUIHidden/IsGameGUIHidden/ToggleGUIHidden flip only GS_HIDEGUI", () => {
	const game = fakeGame();
	game.setControlStatus(DIALOG, BitOp.OR);
	assert.equal(isGameGUIHidden(game), 0, "IsGameGUIHidden returns the masked flag");
	setGameGUIHidden(game, true);
	assert.equal(isGameGUIHidden(game), HIDEGUI);
	assert.equal(game.controlStatus & DIALOG, DIALOG, "other status bits survive");
	setGameGUIHidden(game, true);
	assert.equal(isGameGUIHidden(game), HIDEGUI, "hiding twice is idempotent");
	toggleGUIHidden(game);
	assert.equal(isGameGUIHidden(game), 0);
	assert.equal(game.controlStatus & DIALOG, DIALOG);
	toggleGUIHidden(game);
	assert.equal(isGameGUIHidden(game), HIDEGUI);
});

test("PortraitPanePress toggles GS_PORTRAITPANE", () => {
	const game = fakeGame();
	portraitPanePress(game);
	assert.ok(game.controlStatus & PORTRAITPANE);
	portraitPanePress(game);
	assert.equal(game.controlStatus & PORTRAITPANE, 0);
});

test("AddScrollbarProxy spans the column from the left control to the bar", () => {
	const manager = new WindowManager();
	const win = new Window(new Region(0, 0, 300, 200), manager);
	// AddSubview without a sibling inserts at the back (View.cpp:398–404), so
	// adding in reverse reproduces a CHU stack with control 99 behind the rows.
	const bar = new ScrollBar(new Region(240, 40, 16, 100));
	win.addSubview(bar);
	const firstRow = new Control(new Region(30, 40, 200, 20));
	firstRow.controlId = 5;
	win.addSubview(firstRow);
	const back = new Control(new Region(0, 0, 290, 190));
	back.controlId = 99;
	win.addSubview(back);

	const proxy = addScrollbarProxy(win, bar, firstRow);
	// CommonWindow.py:21–25 — frame = bar frame, w = bar.x − leftctl.x, x = leftctl.x.
	assert.equal(proxy.frame.x, 30);
	assert.equal(proxy.frame.y, 40);
	assert.equal(proxy.frame.w, 210);
	assert.equal(proxy.frame.h, 100);
	assert.equal(proxy.controlId, 1000, "AddScrollbarProxy.proxyID starts at 1000");
	// Added in front of control 99, behind every list button (CommonWindow.py:29).
	// Window is a ScrollView, so the attach lands in its content view.
	const order = win.contentView.subViews.map((v) => v.controlId ?? null);
	assert.deepEqual(order, [99, 1000, 5, 0]); // the bar keeps its default id 0
	assert.equal(proxy.getEventProxy(), bar, "the proxy forwards to the scrollbar");

	const next = addScrollbarProxy(win, bar, firstRow);
	assert.equal(next.controlId, 1001, "proxy ids increment");
});

test("AddScrollbarProxy forwards wheel steps to the scrollbar", () => {
	const manager = new WindowManager();
	const win = new Window(new Region(0, 0, 300, 200), manager);
	const back = new Control(new Region(0, 0, 290, 190));
	back.controlId = 99;
	win.addSubview(back);
	const firstRow = new Control(new Region(30, 40, 200, 20));
	win.addSubview(firstRow);
	const bar = new ScrollBar(new Region(240, 40, 16, 100));
	bar.setValueRange(0, 10);
	bar.setValue(5);
	win.addSubview(bar);

	const proxy = addScrollbarProxy(win, bar, firstRow);
	// ScrollBar.cpp:211–221 — up-wheel (−y) steps the value up.
	proxy.mouseWheelScroll(new Point(0, -1));
	assert.equal(bar.value, 6);
	proxy.mouseWheelScroll(new Point(0, 1));
	assert.equal(bar.value, 5);
	// The proxy is a plain view over the column: it takes hit tests there.
	const screen = proxy.convertPointToScreen(new Point(10, 50));
	assert.ok(win.hitTest(screen));
});
