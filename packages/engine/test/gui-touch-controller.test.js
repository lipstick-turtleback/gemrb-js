// Pins the View HandleEvent law (proxy/disabled/bubble) and the touch +
// controller event routing through EventMgr → WindowManager → Window → View
// (View.cpp:667–684,773–892; Window.cpp:421–462,489–611; Control.cpp:306–345).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Control, ControlAction } from "../src/core/GUI/Control.js";
import {
	ControllerButton,
	EventMgr,
	EventType,
	GEM_KEY,
	GEM_MB,
	GEM_MOD,
	modState,
	setModState,
} from "../src/core/GUI/EventMgr.js";
import { View, ViewFlags } from "../src/core/GUI/View.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";

const touch = (x, y, numFingers = 1, down = true) =>
	EventMgr.createTouchEvent(
		Array.from({ length: numFingers }, () => ({ x, y })),
		numFingers,
		down,
	);

test("View entry points: proxy consumes, disabled blocks, unhandled bubbles with per-view points", () => {
	const root = new View(new Region(0, 0, 200, 200));
	const child = new View(new Region(50, 60, 100, 100));
	root.addSubview(child);
	const seen = [];

	child.onMouseDown = (p) => {
		seen.push(["child", p.x, p.y]);
		return false;
	};
	root.onMouseDown = (p) => {
		seen.push(["root", p.x, p.y]);
		return true;
	};
	child.mouseDown({ pos: new Point(70, 80), button: GEM_MB.ACTION }, 0);
	assert.deepEqual(seen, [
		["child", 20, 20],
		["root", 70, 80],
	]);

	seen.length = 0;
	child.onMouseDown = () => {
		seen.push(["child"]);
		return true;
	};
	child.mouseDown({ pos: new Point(70, 80), button: GEM_MB.ACTION }, 0);
	assert.deepEqual(seen, [["child"]], "a handled event never bubbles");

	seen.length = 0;
	child.onMouseDown = () => {
		seen.push(["child"]);
		return false;
	};
	child.setFlags(ViewFlags.Disabled, BitOp.OR);
	child.mouseDown({ pos: new Point(70, 80), button: GEM_MB.ACTION }, 0);
	assert.deepEqual(seen, [], "disabled views neither handle nor bubble");
	child.setFlags(ViewFlags.Disabled, BitOp.NAND);

	const proxy = new View(new Region(0, 0, 10, 10));
	proxy.onMouseDown = (p) => {
		seen.push(["proxy", p.x, p.y]);
	};
	child.setEventProxy(proxy);
	child.mouseDown({ pos: new Point(70, 80), button: GEM_MB.ACTION }, 0);
	assert.deepEqual(seen, [["proxy", 20, 20]], "the proxy consumes the event");
});

test("View touch defaults convert a one-finger touch into the left mouse button", () => {
	const view = new View(new Region(10, 20, 50, 50));
	const calls = [];
	view.onMouseDown = (p, me) => {
		calls.push(["down", p.x, p.y, me.button, me.buttonStates]);
		return true;
	};
	view.onMouseUp = (p, me) => {
		calls.push(["up", p.x, p.y, me.button, me.buttonStates]);
		return true;
	};
	view.onMouseDrag = (me) => {
		calls.push(["drag", me.pos.x, me.pos.y, me.buttonStates]);
		return true;
	};
	view.onMouseWheelScroll = (delta) => {
		calls.push(["wheel", delta.x, delta.y]);
		return true;
	};

	view.touchDown(touch(30, 40));
	view.touchUp(touch(30, 40, 1, false));
	assert.deepEqual(calls, [
		["down", 20, 20, GEM_MB.ACTION, GEM_MB.ACTION],
		["up", 20, 20, GEM_MB.ACTION, 0],
	]);
	assert.equal(view.onTouchDown(touch(30, 40, 2)), false, "two fingers never click");

	calls.length = 0;
	view.touchGesture(EventMgr.createTouchGesture({ numFingers: 1, pos: { x: 30, y: 40 } }, 0, 0));
	view.touchGesture(
		EventMgr.createTouchGesture(
			{ numFingers: 2, pos: { x: 30, y: 40 }, deltaX: -4, deltaY: 9 },
			0,
			0,
		),
	);
	assert.deepEqual(calls, [
		["drag", 20, 20, GEM_MB.ACTION],
		["wheel", -4, 9],
	]);
});

test("View controller defaults: sticks click, START/GUIDE/ALT, DPad keys (View.cpp:846–892)", () => {
	let paused = 0;
	let textInput = 0;
	const manager = new WindowManager({
		togglePause: () => paused++,
		startTextInput: () => textInput++,
	});
	const win = manager.createWindow(1, new Region(0, 0, 300, 300));
	const view = new View(new Region(10, 20, 50, 50));
	win.addSubview(view);
	const calls = [];
	view.onMouseDown = (p, me) => {
		calls.push(["down", p.x, p.y, me.button]);
		return true;
	};
	view.onMouseUp = () => {
		calls.push(["up"]);
		return true;
	};
	view.onMouseOver = () => {
		calls.push(["over"]);
		return true;
	};
	view.onMouseDrag = () => {
		calls.push(["drag"]);
		return true;
	};
	view.onKeyPress = (ke) => {
		calls.push(["key", ke.keycode, ke.isScreen]);
		return true;
	};
	view.onKeyRelease = (ke) => {
		calls.push(["keyup", ke.keycode]);
		return true;
	};

	view.onControllerButtonDown({ button: ControllerButton.A, axis: 0, axisDelta: 0 });
	assert.deepEqual(calls, [["down", -10, -20, GEM_MB.ACTION]]);
	calls.length = 0;
	view.onControllerButtonDown({ button: ControllerButton.B, axis: 0, axisDelta: 0 });
	view.onControllerButtonUp({ button: ControllerButton.B, axis: 0, axisDelta: 0 });
	assert.deepEqual(calls, [["down", -10, -20, GEM_MB.MENU], ["up"]]);

	calls.length = 0;
	// axis events always convert with down=true (View.cpp:837–844); the mapped
	// button decides drag vs hover
	view.onControllerAxis({ button: ControllerButton.DPAD_UP, axis: 0, axisDelta: 3 });
	assert.deepEqual(calls, [["over"]], "an unmapped button hovers");
	view.onControllerAxis({ button: ControllerButton.B, axis: 0, axisDelta: 3 });
	assert.deepEqual(calls, [["over"], ["drag"]], "a mapped button drags");

	setModState(GEM_MOD.ALT, false);
	assert.equal(view.onControllerButtonDown({ button: ControllerButton.RIGHTSTICK }), true);
	assert.equal(modState(GEM_MOD.ALT), true);
	assert.equal(view.onControllerButtonUp({ button: ControllerButton.RIGHTSTICK }), true);
	assert.equal(modState(GEM_MOD.ALT), false);

	calls.length = 0;
	view.onControllerButtonDown({ button: ControllerButton.DPAD_UP });
	assert.deepEqual(calls, [["key", GEM_KEY.UP, false]]);
	view.onControllerButtonUp({ button: ControllerButton.DPAD_UP });
	assert.deepEqual(calls, [
		["key", GEM_KEY.UP, false],
		["keyup", GEM_KEY.UP],
	]);

	assert.equal(view.onControllerButtonDown({ button: ControllerButton.START }), true);
	assert.equal(paused, 1);
	assert.equal(view.onControllerButtonDown({ button: ControllerButton.GUIDE }), true);
	assert.equal(textInput, 1);
	// any other button goes through KeyEventFromController (unmapped → keycode 0)
	assert.equal(view.onControllerButtonDown({ button: 99 }), true);
	assert.deepEqual(calls.at(-1), ["key", 0, false]);
});

test("Window touch dispatch tracks the control, clicks a short tap and absorbs outside presses", () => {
	const manager = new WindowManager();
	const win = manager.createWindow(1, new Region(100, 50, 200, 150));
	const ctrl = new Control(new Region(20, 30, 60, 40)); // screen 120..180, 80..120
	const calls = [];
	ctrl.setAction(ControlAction.Click, () => calls.push("click"));
	win.addSubview(ctrl);

	assert.equal(win.dispatchEvent(touch(140, 100)), true);
	assert.equal(win.trackingView, ctrl, "the pressed control tracks the pointer");
	assert.equal(win.focusedView(), ctrl, "TrySetFocus on touch down");
	assert.equal(ctrl.actionTimer?.interval, 500, "the control's long-press timer runs");

	assert.equal(win.dispatchEvent(touch(140, 100, 1, false)), true);
	assert.equal(win.trackingView, null);
	assert.equal(ctrl.actionTimer, null);
	assert.deepEqual(calls, ["click"], "the short tap converts to a mouse click");

	// outside the frame without tracking: absorbed, nothing dispatched
	assert.equal(win.dispatchEvent(touch(10, 10)), true);
	assert.equal(win.trackingView, null);

	// a disabled target absorbs the press
	ctrl.setFlags(ViewFlags.Disabled, BitOp.OR);
	assert.equal(win.dispatchEvent(touch(140, 100)), true);
	assert.equal(win.trackingView, null);
	assert.equal(ctrl.actionTimer, null);
	ctrl.setFlags(ViewFlags.Disabled, BitOp.NAND);

	// release while tracking but off-target: the press armed the control's
	// long-press timer, and Control::TracksMouseDown() is exactly "my action timer
	// runs" (Control.h:141), so the touch-up is still delivered to the tracking
	// view (Window.cpp:443–445) — which means "touch up before the timer
	// triggered", i.e. the press and release become one synthetic tap (a click)
	// on the control that was pressed (Control.cpp:313–325). Touch never creates a
	// drag operation, so nothing here takes the drop branch.
	assert.equal(win.dispatchEvent(touch(140, 100)), true);
	assert.equal(win.trackingView, ctrl);
	assert.ok(ctrl.actionTimer, "the long-press timer makes the control track the press");
	assert.equal(win.dispatchEvent(touch(220, 180, 1, false)), true);
	assert.equal(win.trackingView, null);
	assert.equal(ctrl.actionTimer, null, "the delivered touch-up cleared it");
	assert.deepEqual(calls, ["click", "click"]);
});

test("Window gestures go straight to the tracking view; two fingers scroll", () => {
	const manager = new WindowManager();
	const win = manager.createWindow(1, new Region(100, 50, 200, 150));
	const ctrl = new Control(new Region(20, 30, 60, 40));
	const calls = [];
	ctrl.onMouseDrag = (me) => {
		calls.push(["drag", me.pos.x, me.pos.y]);
		return true;
	};
	ctrl.onMouseWheelScroll = (delta) => {
		calls.push(["wheel", delta.x, delta.y]);
		return true;
	};
	win.addSubview(ctrl);

	win.dispatchEvent(touch(140, 100));
	win.dispatchEvent(EventMgr.createTouchGesture({ numFingers: 1, pos: { x: 150, y: 110 } }, 0, 0));
	win.dispatchEvent(
		EventMgr.createTouchGesture({ numFingers: 2, pos: { x: 150, y: 110 }, deltaY: 6 }, 0, 0),
	);
	assert.deepEqual(calls, [
		["drag", 30, 30],
		["wheel", 0, 6],
	]);
	win.cancelPointerTracking();
});

test("controller buttons act at MousePos and release to the tracking view", () => {
	const manager = new WindowManager();
	const events = new EventMgr({ windowManager: manager });
	const win = manager.createWindow(1, new Region(100, 50, 200, 150));
	const ctrl = new Control(new Region(20, 30, 60, 40));
	const calls = [];
	ctrl.onMouseDown = (p, me) => {
		calls.push(["down", p.x, p.y, me.button]);
		return true;
	};
	ctrl.onMouseUp = () => {
		calls.push(["up"]);
		return true;
	};
	win.addSubview(ctrl);

	events.dispatchEvent(EventMgr.createMouseMotionEvent(new Point(150, 100)));
	events.dispatchEvent(EventMgr.createControllerButtonEvent(ControllerButton.A, true));
	assert.deepEqual(calls, [["down", 30, 20, GEM_MB.ACTION]], "the target gets a local point");
	assert.equal(manager.trackingWin, win);
	assert.equal(win.trackingView, ctrl);

	events.dispatchEvent(EventMgr.createControllerButtonEvent(ControllerButton.A, false));
	assert.deepEqual(calls, [["down", 30, 20, GEM_MB.ACTION], ["up"]]);
	assert.equal(win.trackingView, null);

	// outside the frame without tracking: absorbed before any target lookup
	events.dispatchEvent(EventMgr.createMouseMotionEvent(new Point(1000, 1000)));
	assert.equal(
		win.dispatchEvent(EventMgr.createControllerButtonEvent(ControllerButton.B, true)),
		true,
	);
	assert.equal(win.trackingView, null);

	// a disabled target absorbs the controller press
	events.dispatchEvent(EventMgr.createMouseMotionEvent(new Point(150, 100)));
	ctrl.setFlags(ViewFlags.Disabled, BitOp.OR);
	assert.equal(
		win.dispatchEvent(EventMgr.createControllerButtonEvent(ControllerButton.B, true)),
		true,
	);
	assert.equal(win.trackingView, null);
	assert.deepEqual(calls, [["down", 30, 20, GEM_MB.ACTION], ["up"]]);
	ctrl.setFlags(ViewFlags.Disabled, BitOp.NAND);
});

test("a whole tap routed through EventMgr and WindowManager clicks the control", () => {
	const manager = new WindowManager();
	const events = new EventMgr({ windowManager: manager });
	EventMgr.TouchInputEnabled = true; // the Interface::Setup latch (Interface.cpp:322)
	const win = manager.createWindow(1, new Region(100, 50, 200, 150));
	const ctrl = new Control(new Region(20, 30, 60, 40));
	const calls = [];
	ctrl.setAction(ControlAction.Click, () => calls.push("click"));
	win.addSubview(ctrl);
	// module statics are shared across files — start from a released mouse
	events.dispatchEvent({
		type: EventType.MouseUp,
		pos: new Point(0, 0),
		button: GEM_MB.MENU,
		buttonStates: 0,
		isScreen: true,
	});

	assert.equal(events.dispatchEvent(touch(140, 100)), true);
	assert.equal(manager.trackingWin, win);
	assert.equal(win.trackingView, ctrl);
	assert.equal(
		events.dispatchEvent(touch(140, 100, 1, false)),
		false,
		"the release stays unconsumed",
	);
	assert.equal(manager.trackingWin, null);
	assert.equal(win.trackingView, null);
	assert.deepEqual(calls, ["click"]);
	EventMgr.TouchInputEnabled = false; // restore the EventMgr.cpp:49 default
});
