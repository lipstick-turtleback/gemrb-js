// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import {
	changeMouseScrollSpeed,
	getEdgeScrollSpeed,
	getMouseScrollSpeed,
	getScrollFrameMs,
	mouseScrollSpeed,
} from "../src/core/Interface.js";
import { Video } from "../src/core/Video/Video.js";
import { EventType, Point, Region, ScrollBar, View, WindowManager } from "../src/index.js";

test("Interface::Main derives the edge-scroll step from refresh rate or FPS cap", () => {
	// Interface.cpp:996–1013 — unknown refresh and no cap keep (speed + 1), doubled by :3543.
	assert.equal(mouseScrollSpeed(15), 32);
	assert.equal(mouseScrollSpeed(10, 0, 0), 22);
	// 1080 * (15 / 36) / 60 = 7.5 → 7, so 14 px per frame at 60 Hz and 6 at 120 Hz.
	assert.equal(mouseScrollSpeed(15, 0, 60), 14);
	assert.equal(mouseScrollSpeed(15, 0, 120), 6);
	// A cap of 30 fps or more wins over the display; lower caps keep speed + 1.
	assert.equal(mouseScrollSpeed(15, 30, 144), 30);
	assert.equal(mouseScrollSpeed(15, 20, 60), 32);
	// The step never drops below one pixel before doubling.
	assert.equal(mouseScrollSpeed(1, 0, 240), 2);
});

test("EDGESPEED-1: the slider at the value it had leaves the speed as it was", () => {
	for (const [cap, refresh] of [
		[60, 0],
		[0, 120],
		[0, 0],
		[20, 60],
	]) {
		const started = mouseScrollSpeed(15, cap, refresh);
		assert.equal(changeMouseScrollSpeed(15), started, `cap ${cap}, display ${refresh}`);
		assert.ok(changeMouseScrollSpeed(30) > started, "a higher setting is faster");
	}
});

test("EDGESPEED-2: 0 stops the edges, at the start and from the slider, and the wheel still works", () => {
	mouseScrollSpeed(0, 60);
	assert.equal(getEdgeScrollSpeed(), 0);
	assert.ok(getMouseScrollSpeed() > 0, "the driver multiplies the wheel by this");
	changeMouseScrollSpeed(15);
	assert.equal(getEdgeScrollSpeed(), 14);
	changeMouseScrollSpeed(0);
	assert.equal(getEdgeScrollSpeed(), 0);
	assert.ok(getMouseScrollSpeed() > 0);
});

test("EDGESPEED-3: the step belongs to a frame of the rate it was derived from", () => {
	mouseScrollSpeed(15, 60);
	assert.equal(getScrollFrameMs(), 1000 / 60);
	mouseScrollSpeed(15, 0, 120);
	assert.equal(getScrollFrameMs(), 1000 / 120);
	mouseScrollSpeed(15);
	assert.equal(getScrollFrameMs(), 1000 / 30);
});

test("Video reports the host display refresh rate, 0 when unknown", () => {
	assert.equal(new Video({}).getDisplayRefreshRate(), 0);
	assert.equal(new Video({ getDisplayRefreshRate: () => 75 }).getDisplayRefreshRate(), 75);
});

test("View::MouseWheelScroll divides speed-scaled clicks back into scrollbar steps", () => {
	const windows = new WindowManager({ getMouseScrollSpeed: () => 14 });
	const win = windows.createWindow(0, new Region(0, 0, 100, 100));
	const bar = new ScrollBar(new Region(80, 0, 10, 100));
	win.addSubview(bar);
	bar.setValueRange(0, 10);
	bar.setValue(5);
	const wheel = (pos, y) =>
		win.dispatchEvent({ type: EventType.MouseScroll, pos, deltaX: 0, deltaY: y });

	// Over the bar itself: one click (14 px) is one step; a partial delta still moves one.
	wheel(new Point(85, 10), 14);
	assert.equal(bar.value, 4);
	wheel(new Point(85, 10), -3);
	assert.equal(bar.value, 5);
	wheel(new Point(85, 10), 42);
	assert.equal(bar.value, 2);

	// A per-pixel child that declines the event bubbles the unscaled delta to the window.
	const seen = [];
	const pane = new View(new Region(0, 0, 50, 50));
	pane.onMouseWheelScroll = (delta) => {
		seen.push(delta.y);
		return false;
	};
	win.addSubview(pane);
	wheel(new Point(10, 10), 28);
	assert.deepEqual(seen, [28]);

	// Declined again, it reaches the window, whose proxy applies the bar's step
	// scaling (View.cpp:673–684,751): two clicks are two steps.
	win.setEventProxy(bar);
	wheel(new Point(10, 10), 28);
	assert.deepEqual(seen, [28, 28]);
	assert.equal(bar.value, 0);
});

test("Window reads an EventMgr wheel event's Delta() = (deltaX, deltaY) (Window.cpp:557–567)", async () => {
	const { EventMgr } = await import("../src/core/GUI/EventMgr.js");
	const windows = new WindowManager({ getMouseScrollSpeed: () => 1 });
	const win = windows.createWindow(0, new Region(0, 0, 100, 100));
	const seen = [];
	const pane = new View(new Region(0, 0, 50, 50));
	pane.isPerPixelScrollable = () => true;
	pane.onMouseWheelScroll = (delta) => {
		seen.push([delta.x, delta.y]);
		return true;
	};
	win.addSubview(pane);
	// what SDL20VideoDriver::ProcessEvent dispatches for SDL_MOUSEWHEEL
	const e = EventMgr.createMouseWheelEvent(new Point(2, -3));
	e.pos = new Point(10, 10);
	win.dispatchEvent(e);
	assert.deepEqual(seen, [[2, -3]]);
});
