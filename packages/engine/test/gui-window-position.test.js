// SPDX-License-Identifier: GPL-2.0-or-later
// Window::SetPosition (Window.cpp:262–280) + WindowManager::ScreenSize
// (WindowManager.h:141, screen seeded at WindowManager.cpp:53). The GUI
// scripts place the HUD panes with these anchors: OptionsWin is
// WINDOW_LEFT|WINDOW_VCENTER (MessageWindow.py:52/54) and PortraitWin is
// WINDOW_RIGHT|WINDOW_VCENTER (PortraitWindow.py:255), where the WINDOW_*
// values are Window.h:38–44.

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Window, WindowPosition } from "../src/core/GUI/Window.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";

const LEFT_VCENTER = WindowPosition.Left | WindowPosition.Vmid; // WINDOW_LEFT|WINDOW_VCENTER
const RIGHT_VCENTER = WindowPosition.Right | WindowPosition.Vmid; // WINDOW_RIGHT|WINDOW_VCENTER

const make = (w, h, screenW, screenH) => {
	const manager = new WindowManager({ getScreenSize: () => ({ w: screenW, h: screenH }) });
	const win = new Window(new Region(37, 41, w, h), manager); // garbage origin: must reset to (0,0)
	return { manager, win };
};

test("WindowPosition mirrors Window.h:38–45 and the WINDOW_* script constants", () => {
	assert.deepEqual(
		{ ...WindowPosition },
		{ Top: 1, Bottom: 2, Vmid: 3, Left: 4, Right: 8, Hmid: 12, Centered: 15 },
	);
});

test("LoadWindow without a position centers the window (GUIScript.cpp:523)", () => {
	const { win } = make(200, 100, 1024, 768);
	win.setPosition(WindowPosition.Centered);
	assert.deepEqual([win.frame.x, win.frame.y], [412, 334]);
});

test("LEFT|VCENTER anchors the frame top-left, then centers vertically (OptionsWin)", () => {
	const { win } = make(256, 268, 1024, 768);
	win.setPosition(LEFT_VCENTER);
	assert.equal(win.frame.x, 0); // PosLeft: already at 0 (upstream starts top-left)
	assert.equal(win.frame.y, Math.trunc(768 / 2) - Math.trunc(268 / 2)); // 250
});

test("RIGHT|VCENTER puts the frame flush to the right edge (PortraitWin)", () => {
	const { win } = make(170, 268, 1024, 768);
	win.setPosition(RIGHT_VCENTER);
	assert.equal(win.frame.x, 1024 - 170);
	assert.equal(win.frame.y, 250);
});

test("HCENTER/VCENTER use integer halves of odd screens; BOTTOM/RIGHT flush to the edge", () => {
	const { win } = make(201, 101, 1025, 769);
	win.setPosition(WindowPosition.Hmid | WindowPosition.Vmid);
	assert.equal(win.frame.x, Math.trunc(1025 / 2) - Math.trunc(201 / 2)); // 512-100 = 412
	assert.equal(win.frame.y, Math.trunc(769 / 2) - Math.trunc(101 / 2)); // 384-50 = 334
	win.setPosition(WindowPosition.Bottom | WindowPosition.Right);
	assert.equal(win.frame.x, 1025 - 201);
	assert.equal(win.frame.y, 769 - 101);
	// TOP|LEFT (0 is not a flag; use an explicit 0 anchor) keeps the origin at (0,0).
	win.setPosition(0);
	assert.equal(win.frame.x, 0);
	assert.equal(win.frame.y, 0);
});

test("manager.screenSize() reports the ctor seed and follows the draw video", () => {
	const { manager, win } = make(100, 50, 1280, 800);
	assert.deepEqual(manager.screenSize(), { w: 1280, h: 800 });
	// DrawWindows realigns `screen` with the video device (WindowManager.cpp:53
	// keeps the upstream value in sync with the real mode).
	const video = {
		screenSize: { w: 800, h: 600 },
		drawRect() {},
		// DrawWindows creates the screen-sized HUD buffer before bailing out on
		// an empty window list (WindowManager.cpp:624–631).
		createBuffer: (rect) => ({
			rect: new Region(rect),
			clear() {},
			setOrigin() {},
		}),
		pushDrawingBuffer() {},
		popDrawingBuffer() {},
	};
	manager.drawWindows(video); // window is invisible → no draws; the size sync must run anyway
	assert.deepEqual(manager.screenSize(), { w: 800, h: 600 });
	win.setPosition(RIGHT_VCENTER);
	assert.equal(win.frame.x, 800 - 100);
	assert.equal(win.frame.y, 300 - 25);
});
