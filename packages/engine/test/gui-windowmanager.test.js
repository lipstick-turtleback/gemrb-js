// Pins for GUI WindowManager (WindowManager.cpp): window stack ordering, modal
// presentation + focus guard, close (gameWin protected).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { PixelFormat } from "@gemrb-js/formats/core/Video/Pixels.js";
import { Button } from "../src/core/GUI/Button.js";
import { Control, ControlAction } from "../src/core/GUI/Control.js";
import {
	ControllerButton,
	EventMgr,
	EventType,
	GEM_KEY,
	GEM_MB,
} from "../src/core/GUI/EventMgr.js";
import { ScrollBar } from "../src/core/GUI/ScrollBar.js";
import { ViewFlags } from "../src/core/GUI/View.js";
import { Window, WindowFlags } from "../src/core/GUI/Window.js";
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

test("WindowManager routes screen points and keeps drag and release with the pressed window", () => {
	const manager = new WindowManager();
	const events = new EventMgr({ windowManager: manager });
	const first = manager.createWindow(1, new Region(100, 50, 65, 80));
	const second = manager.createWindow(2, new Region(140, 100, 100, 100));
	const bar = new ScrollBar(new Region(32, 8, 12, 70));
	first.addSubview(bar);
	const other = new Control(new Region(0, 0, 100, 100));
	second.addSubview(other);
	let otherDowns = 0;
	other.onMouseDown = () => ++otherDowns;
	const mouse = (type, x, y, buttonStates = GEM_MB.ACTION) =>
		events.dispatchEvent({ type, pos: new Point(x, y), button: GEM_MB.ACTION, buttonStates });
	assert.equal(mouse(EventType.MouseUp, 135, 68, 0), false);
	assert.equal(mouse(EventType.MouseDown, 135, 68), true);
	assert.equal(bar.value, 10);
	assert.equal(manager.trackingWin, first);
	assert.equal(mouse(EventType.MouseMove, 180, 150), true);
	assert.equal(bar.value, bar.max);
	assert.equal(mouse(EventType.MouseUp, 180, 150, 0), false);
	assert.equal(bar.state, 0);
	assert.equal(manager.trackingWin, null);
	assert.equal(otherDowns, 0);
	assert.equal(mouse(EventType.MouseDown, 180, 150), true);
	assert.equal(manager.getFocusWindow(), second);
	assert.equal(otherDowns, 1);
	manager.closeWindow(second);
	assert.equal(manager.trackingWin, null);
});

test("WindowManager: modal controls receive press and release while the world is blocked", () => {
	const manager = new WindowManager();
	const events = new EventMgr({ windowManager: manager });
	const game = manager.createWindow(0, new Region(0, 0, 120, 120));
	manager.gameWin = game;
	const world = new Control(game.frame);
	game.addSubview(world);
	let worldDowns = 0;
	world.onMouseDown = () => ++worldDowns;
	const modal = manager.createWindow(3, new Region(0, 0, 120, 120));
	const back = new Button(new Region(20, 70, 80, 30));
	modal.addSubview(back);
	let clicks = 0;
	back.setAction(ControlAction.Click, () => {
		clicks++;
		modal.close();
	});
	assert.equal(manager.presentModalWindow(modal), true);
	const point = new Point(60, 85);
	assert.equal(
		events.dispatchEvent({
			type: EventType.MouseDown,
			pos: point,
			button: GEM_MB.ACTION,
			buttonStates: GEM_MB.ACTION,
		}),
		true,
	);
	assert.equal(manager.trackingWin, modal);
	assert.equal(
		events.dispatchEvent({
			type: EventType.MouseUp,
			pos: point,
			button: GEM_MB.ACTION,
			buttonStates: 0,
		}),
		false,
	);
	assert.equal(clicks, 1);
	assert.equal(manager.modalWindow(), null);
	assert.equal(manager.trackingWin, null);
	assert.equal(worldDowns, 0);
});

test("WindowManager draws and reorders at the live pointer position during and after capture", () => {
	const manager = new WindowManager();
	const events = new EventMgr({ windowManager: manager });
	manager.createWindow(1, new Region(10, 10, 50, 50));
	const other = manager.createWindow(2, new Region(100, 100, 100, 100));
	const cursorPoints = [];
	manager.drawCursor = (_video, pos) => cursorPoints.push(pos);

	events.dispatchEvent(EventMgr.createMouseBtnEvent(new Point(20, 20), GEM_MB.ACTION, true));
	events.dispatchEvent(EventMgr.createMouseMotionEvent(new Point(120, 120), 0));
	manager.drawMouse(null);
	events.dispatchEvent(EventMgr.createMouseBtnEvent(new Point(140, 140), GEM_MB.ACTION, false));
	manager.drawMouse(null);
	manager.orderFront(other);

	assert.deepEqual(cursorPoints, [new Point(120, 120), new Point(140, 140)]);
	assert.ok(manager.hoverWin === other, "reorder hit-tests at the release position");
});

test("WindowManager clears controller capture after the tracked release callback", () => {
	const manager = new WindowManager();
	const events = new EventMgr({ windowManager: manager });
	const win = manager.createWindow(1, new Region(10, 10, 50, 50));
	const control = new Control(new Region(0, 0, 50, 50));
	win.addSubview(control);
	let trackedDuringRelease = false;
	control.controllerButtonUp = () => {
		trackedDuringRelease = manager.trackingWin === win;
	};

	events.dispatchEvent(EventMgr.createMouseMotionEvent(new Point(20, 20), 0));
	events.dispatchEvent(EventMgr.createControllerButtonEvent(ControllerButton.A, true));
	assert.ok(manager.trackingWin === win);
	assert.equal(
		events.dispatchEvent(EventMgr.createControllerButtonEvent(ControllerButton.A, false)),
		true,
	);
	assert.equal(trackedDuringRelease, true);
	assert.equal(manager.trackingWin, null);
});

test("WindowManager treats disabled and modal windows as input barriers", () => {
	const manager = new WindowManager();
	const top = manager.createWindow(1, new Region(0, 0, 60, 60));
	top.setFlags(WindowFlags.DestroyOnClose, BitOp.NAND);
	const game = manager.createWindow(0, new Region(0, 0, 120, 120));
	manager.gameWin = game;
	const control = new Control(new Region(0, 0, 120, 120));
	game.addSubview(control);
	let worldDowns = 0;
	let worldKeys = 0;
	control.onMouseDown = () => ++worldDowns;
	control.onKeyPress = () => ++worldKeys;
	const mouse = (x, y) =>
		manager.dispatchEvent({
			type: EventType.MouseDown,
			pos: new Point(x, y),
			button: GEM_MB.ACTION,
			buttonStates: GEM_MB.ACTION,
		});
	const key = (keycode) => manager.dispatchEvent(EventMgr.createKeyEvent(keycode, true));
	top.setDisabled(true);
	assert.equal(mouse(10, 10), true);
	assert.equal(worldDowns, 0);
	manager.cancelPointerTracking();
	assert.equal(key(97), true);
	assert.equal(worldKeys, 0);
	assert.equal(key(GEM_KEY.ESCAPE), true);
	assert.equal(top.isVisible(), false);
	assert.equal(key(97), true);
	assert.equal(worldKeys, 1);
	assert.equal(manager.presentModalWindow(top), true);
	assert.equal(mouse(90, 90), true, "outside a modal never targets the world");
	assert.equal(worldDowns, 0);
	manager.cancelPointerTracking();
	assert.equal(key(97), false, "unhandled modal key never reaches the world");
	assert.equal(worldKeys, 1);
	top.dirty = game.dirty = false;
	assert.equal(manager.dispatchEvent({ type: EventType.RedrawRequest }), true);
	assert.ok(top.needsDraw() && game.needsDraw());
});

test("Escape closes an open window once, and a disabled one too (ESCAPETWICE-1)", () => {
	const manager = new WindowManager();
	const closed = [];
	const closeWindow = manager.closeWindow.bind(manager);
	manager.closeWindow = (win) => {
		closed.push(win.windowId);
		closeWindow(win);
	};
	const pressEscape = () =>
		manager.dispatchEvent({
			type: EventType.KeyDown,
			keycode: GEM_KEY.ESCAPE,
			keyboard: { keycode: GEM_KEY.ESCAPE },
			mod: 0,
		});
	manager.createWindow(1, new Region(0, 0, 50, 50)).focus();
	assert.ok(pressEscape());
	assert.deepEqual(closed, [1], "the window did it itself");
	const disabled = manager.createWindow(2, new Region(0, 0, 50, 50));
	disabled.focus();
	disabled.setDisabled(true);
	assert.ok(pressEscape());
	assert.deepEqual(closed, [1, 2]);
});

test("WindowManager orders relative to the named window and hits controls on transparent art", () => {
	const manager = new WindowManager();
	const first = manager.createWindow(1);
	const center = manager.createWindow(2, new Region(0, 0, 35, 35));
	const last = manager.createWindow(3);
	assert.ok(manager.orderRelativeTo(last, center, true));
	assert.deepEqual(manager.windows, [first, last, center]);
	assert.ok(manager.orderRelativeTo(first, last, false));
	assert.deepEqual(manager.windows, [last, first, center]);
	center.setBackground(
		new Sprite2D(new Region(0, 0, 1, 1), new Uint8Array(4), PixelFormat.rgba32Bit()),
	);
	const control = new Control(new Region(5, 5, 10, 10));
	center.addSubview(control);
	assert.equal(center.hitTest(new Point(6, 6)), true);
	// Window.h:139 — a window is opaque exactly when AlphaChannel is clear, whatever its
	// background pixels say, so the whole frame is hit.
	assert.equal(center.hitTest(new Point(30, 30)), true, "an opaque window hits everywhere");
	// with the alpha channel the View transparency test applies again (View.cpp:491–498)
	center.setFlags(WindowFlags.AlphaChannel, BitOp.OR);
	assert.equal(center.hitTest(new Point(6, 6)), true, "the control still hits");
	assert.equal(center.hitTest(new Point(30, 30)), false, "a transparent pixel does not");
});

test("IgnoreEvents HUD panes take clicks, are never focus, and are never raised (Window.cpp:257,395; WindowManager.cpp:341)", () => {
	const manager = new WindowManager();
	const normal = manager.createWindow(1, new Region(0, 0, 200, 40));
	const hud = manager.createWindow(12, new Region(0, 40, 200, 40));
	hud.setFlags(WindowFlags.Borderless | ViewFlags.IgnoreEvents, BitOp.OR);
	const game = manager.createWindow(0, new Region(0, 80, 200, 20));
	manager.gameWin = game;
	const button = new Control(new Region(0, 0, 40, 40));
	let clicks = 0;
	button.onMouseDown = () => {
		clicks += 1;
		return true;
	};
	hud.addSubview(button);
	// Window::IsReceivingEvents (Window.cpp:257–260) ignores the flag on the window itself.
	assert.equal(hud.isReceivingEvents(), true);
	// GetFocusWindow's flag loop (WindowManager.cpp:341) skips it.
	assert.equal(manager.getFocusWindow(), normal);
	assert.equal(
		manager.dispatchEvent({
			type: EventType.MouseDown,
			pos: new Point(10, 50),
			button: GEM_MB.ACTION,
			buttonStates: GEM_MB.ACTION,
		}),
		true,
	);
	assert.equal(clicks, 1, "the pane's control still receives the click");
	manager.cancelPointerTracking();
	// DispatchMouseDown (Window.cpp:395–397): an event-ignoring window does not Focus().
	assert.deepEqual(manager.windows, [normal, hud, game], "the click does not raise the pane");
});

test("DROPACROSS-1: an item dragged from one window lands on a button of another in one movement", () => {
	let hand = null;
	const manager = new WindowManager({ getDraggedItem: () => hand });
	const events = new EventMgr({ windowManager: manager });
	const bag = manager.createWindow(1, new Region(0, 0, 100, 100));
	const faces = manager.createWindow(2, new Region(0, 100, 100, 50));
	const slot = new Button(new Region(10, 10, 30, 30));
	slot.setAction(ControlAction.DragDropCreate, () => {
		hand = "axe";
	});
	bag.addSubview(slot);
	const got = [];
	const face = new Button(new Region(10, 10, 30, 30));
	face.setAction(ControlAction.DragDropDest, () => {
		got.push(hand);
		hand = null;
	});
	faces.addSubview(face);
	const mouse = (type, x, y, buttonStates = GEM_MB.ACTION) =>
		events.dispatchEvent({ type, pos: new Point(x, y), button: GEM_MB.ACTION, buttonStates });
	const drag = (x, y) => {
		mouse(EventType.MouseMove, 20, 20, 0);
		mouse(EventType.MouseDown, 20, 20);
		mouse(EventType.MouseMove, 34, 20);
		mouse(EventType.MouseMove, x, y);
		mouse(EventType.MouseUp, x, y, 0);
	};
	drag(20, 120);
	assert.deepEqual(got, ["axe"], "the face under the pointer gets it, also before the timers run");
	drag(80, 140);
	assert.deepEqual(got, ["axe"], "beside the faces nobody gets it");
});
