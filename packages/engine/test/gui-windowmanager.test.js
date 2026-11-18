// Pins for GUI WindowManager (WindowManager.cpp): window stack ordering, modal
// presentation + focus guard, close (gameWin protected).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Window } from "../src/core/GUI/Window.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";

test("WindowManager: create + order front/back", () => {
	const mgr = new WindowManager();
	const a = mgr.createWindow(1);
	const b = mgr.createWindow(2);
	assert.deepEqual(mgr.windows, [a, b]);
	mgr.orderFront(b);
	assert.deepEqual(mgr.windows, [b, a]);
	mgr.orderBack(b);
	assert.deepEqual(mgr.windows, [a, b]);
});

test("WindowManager: modal presentation + focus", () => {
	const mgr = new WindowManager();
	const a = mgr.createWindow(1);
	const b = mgr.createWindow(2);
	assert.equal(mgr.presentModalWindow(b), true);
	assert.equal(mgr.modalWindow(), b);
	assert.equal(b.isDisabled(), false);
	assert.equal(mgr.focusWindow(a), true, "focus below-modal window orders it front");
	const stray = new Window();
	assert.equal(mgr.presentModalWindow(stray), false, "not open -> false");
});

test("WindowManager: close removes; gameWin protected", () => {
	const mgr = new WindowManager();
	const game = mgr.createWindow(0);
	mgr.gameWin = game;
	const a = mgr.createWindow(1);
	mgr.closeWindow(a);
	assert.equal(mgr.isOpenWindow(a), false);
	mgr.closeWindow(game);
	assert.equal(mgr.isOpenWindow(game), true, "gameWin not closed");
});
