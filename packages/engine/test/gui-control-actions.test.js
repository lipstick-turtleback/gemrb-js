// Pins Control's packed ActionKey law, keyed mouse dispatch and the held-button
// repeat timer (Control.cpp:34–96,215–347; Interface.cpp:1030–1039,4232–4236).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import {
	ACTION_DEFAULT_KEY,
	Control,
	ControlAction,
	controlActionKey,
} from "../src/core/GUI/Control.js";
import { GEM_KEY, GEM_MB, GEM_MOD } from "../src/core/GUI/EventMgr.js";
import { ViewFlags } from "../src/core/GUI/View.js";
import { updateTimers } from "../src/core/Interface.js";

const key = controlActionKey;

test("ActionKey packs type/mod/button/count into the low 8 bits each", () => {
	assert.equal(key(ControlAction.Click, 0, GEM_MB.ACTION, 1), 0x01010000);
	assert.equal(key(ControlAction.Click, 0, GEM_MB.MENU, 1), 0x01040000);
	assert.equal(key(ControlAction.Click, GEM_MOD.SHIFT, GEM_MB.ACTION, 1), 0x01010100);
	assert.equal(key(ControlAction.Click, GEM_MOD.CTRL, GEM_MB.ACTION, 1), 0x01010200);
	assert.equal(key(ControlAction.Click, 0, GEM_MB.ACTION, 2), 0x02010000);
	assert.equal(key(ControlAction.Click), 0); // bare action enum
	assert.equal(key(0x1ff, 0x1ff, 0x1ff, 0x1ff), 0xffffffff); // each field masked
	assert.equal(ACTION_DEFAULT_KEY, key(ControlAction.Click, 0, GEM_MB.ACTION, 1));
});

test("action selectors normalize to the GUIClasses sugar keys", () => {
	const ctrl = new Control(new Region(0, 0, 10, 10));
	const calls = [];
	const on = (selector, tag) => ctrl.setAction(selector, () => calls.push(tag));
	on(ControlAction.Click, "click");
	on(ControlAction.HoverBegin, "enter");
	on(ControlAction.RightClick, "right");
	on(ControlAction.ShiftClick, "shift");
	on(ControlAction.ControlClick, "ctrl");
	on(ControlAction.DoubleClick, "double");
	on(ControlAction.ValueChange, "change");
	on(key(ControlAction.Click, 0, GEM_MB.MIDDLE, 1), "middle");

	assert.equal(ctrl.supportsAction(ACTION_DEFAULT_KEY), true);
	assert.equal(ctrl.supportsAction(ControlAction.Click), true);
	assert.equal(ctrl.supportsAction(ControlAction.RightClick), true);
	assert.equal(ctrl.supportsAction(ControlAction.HoverBegin), true);
	assert.equal(ctrl.supportsAction(ControlAction.CustomAction), false);
	assert.equal(
		ctrl.supportsAction(controlActionKey(ControlAction.Click, 0, GEM_MB.ACTION, 3)),
		false,
	);

	assert.equal(ctrl.performAction(ControlAction.Click), true);
	assert.equal(ctrl.performAction(ControlAction.HoverBegin), true);
	assert.equal(ctrl.performAction(), true); // PerformAction() = ACTION_DEFAULT
	assert.equal(ctrl.performAction(ControlAction.EndReached), false);
	assert.deepEqual(calls, ["click", "enter", "click"]);

	ctrl.setAction(ControlAction.RightClick, null);
	assert.equal(ctrl.supportsAction(ControlAction.RightClick), false);
});

test("mouse release dispatches the packed (Click, mod, button, repeats) key", () => {
	const ctrl = new Control(new Region(0, 0, 10, 10));
	const calls = [];
	const on = (selector, tag) => ctrl.setAction(selector, () => calls.push(tag));

	on(ControlAction.Click, "click");
	ctrl.onMouseUp(undefined, { button: GEM_MB.ACTION, mod: 0, repeats: 1 });
	assert.deepEqual(calls, ["click"]);

	// right click needs its own handler; the plain click does not fire
	ctrl.onMouseUp(undefined, { button: GEM_MB.MENU, mod: 0, repeats: 1 });
	assert.deepEqual(calls, ["click"]);
	on(ControlAction.RightClick, "right");
	ctrl.onMouseUp(undefined, { button: GEM_MB.MENU, mod: 0, repeats: 1 });
	// menu + any modifier has no registered key
	ctrl.onMouseUp(undefined, { button: GEM_MB.MENU, mod: GEM_MOD.SHIFT, repeats: 1 });
	assert.deepEqual(calls, ["click", "right"]);

	on(ControlAction.ShiftClick, "shift");
	on(ControlAction.ControlClick, "ctrl");
	ctrl.onMouseUp(undefined, { button: GEM_MB.ACTION, mod: GEM_MOD.SHIFT, repeats: 1 });
	ctrl.onMouseUp(undefined, { button: GEM_MB.ACTION, mod: GEM_MOD.CTRL, repeats: 1 });
	ctrl.onMouseUp(undefined, { button: GEM_MB.ACTION, mod: GEM_MOD.ALT, repeats: 1 });
	assert.deepEqual(calls, ["click", "right", "shift", "ctrl"]);

	// secondary/middle clicks only reach their own handler
	on(key(ControlAction.Click, 0, GEM_MB.MIDDLE, 1), "middle");
	ctrl.onMouseUp(undefined, { button: GEM_MB.MIDDLE, mod: 0, repeats: 1 });
	assert.deepEqual(calls, ["click", "right", "shift", "ctrl", "middle"]);
});

test("multiple clicks dispatch their own key and fall back to a single click", () => {
	const ctrl = new Control(new Region(0, 0, 10, 10));
	const calls = [];
	ctrl.setAction(ControlAction.Click, () => calls.push("click"));
	ctrl.setAction(ControlAction.DoubleClick, () => calls.push("double"));
	const me = (repeats) => ({ button: GEM_MB.ACTION, mod: 0, repeats });

	ctrl.onMouseUp(undefined, me(2));
	assert.deepEqual(calls, ["double"]);

	ctrl.setAction(ControlAction.DoubleClick, null);
	ctrl.onMouseUp(undefined, me(2));
	// there is never a triple+ handler: re-dispatch as a single click
	ctrl.onMouseUp(undefined, me(3));
	assert.deepEqual(calls, ["double", "click", "click"]);

	const bare = new Control(new Region(0, 0, 10, 10));
	assert.equal(bare.onMouseUp(undefined, me(4)), true); // always handled
});

test("held button repeats after ActionRepeatDelay, then at the control interval", () => {
	const ctrl = new Control(new Region(0, 0, 10, 10));
	let fires = 0;
	ctrl.setActionInterval(100);
	ctrl.setAction(ControlAction.Click, () => fires++);
	const me = { button: GEM_MB.ACTION, mod: 0, repeats: 1 };

	// release-only controls (repeatDelay 0) never start a timer
	const idle = new Control(new Region(0, 0, 10, 10));
	idle.setAction(ControlAction.Click, () => {});
	idle.onMouseDown(undefined, me);
	assert.equal(idle.actionTimer, null);

	assert.equal(ctrl.onMouseDown(undefined, me), true);
	const timer = ctrl.actionTimer;
	assert.ok(timer, "timer started");
	assert.equal(timer.interval, Control.ActionRepeatDelay); // first delay is always 250
	timer.fireDate = 500;
	updateTimers(499);
	assert.equal(fires, 0);
	updateTimers(500);
	assert.equal(fires, 1);
	assert.equal(timer.interval, 100); // handler switched to the control's interval
	assert.equal(timer.isRunning(), true);

	timer.fireDate = 800;
	updateTimers(800);
	assert.equal(fires, 2);

	// release fires the click once and clears the timer
	ctrl.onMouseUp(undefined, me);
	assert.equal(fires, 3);
	assert.equal(ctrl.actionTimer, null);
	assert.equal(timer.isRunning(), false);
	updateTimers(99999);
	assert.equal(fires, 3);

	// SetActionInterval retimes a live timer by the interval delta
	const live = new Control(new Region(0, 0, 10, 10));
	live.setActionInterval(100);
	live.setAction(ControlAction.Click, () => {});
	live.onMouseDown(undefined, me);
	live.actionTimer.fireDate = 5000;
	live.setActionInterval(30);
	assert.equal(live.actionTimer.interval, 30);
	assert.equal(live.actionTimer.fireDate, 5000 + 30 - Control.ActionRepeatDelay);
	live.clearActionTimer();
});

test("disabling a control clears its action timer and blocks the action", () => {
	const ctrl = new Control(new Region(0, 0, 10, 10));
	let fires = 0;
	ctrl.setActionInterval(100);
	ctrl.setAction(ControlAction.Click, () => fires++);
	ctrl.onMouseDown(undefined, { button: GEM_MB.ACTION, mod: 0, repeats: 1 });
	const timer = ctrl.actionTimer;
	assert.ok(timer);
	ctrl.setFlags(ViewFlags.Disabled, BitOp.OR);
	assert.equal(ctrl.actionTimer, null);
	assert.equal(timer.isRunning(), false);
	assert.equal(ctrl.performAction(ControlAction.Click), false);
	assert.equal(fires, 0);
});

test("Return performs the default action; other keys do not", () => {
	const ctrl = new Control(new Region(0, 0, 10, 10));
	let fires = 0;
	ctrl.setAction(ControlAction.Click, () => fires++);
	assert.equal(ctrl.onKeyPress({ keycode: GEM_KEY.ESCAPE }), false);
	assert.equal(fires, 0);
	assert.equal(ctrl.onKeyPress({ keycode: GEM_KEY.RETURN }), true);
	assert.equal(fires, 1);
});

test("touch long-press sends the menu click; a short tap clicks like a mouse", () => {
	const ctrl = new Control(new Region(0, 0, 10, 10));
	const calls = [];
	ctrl.setAction(ControlAction.RightClick, () => calls.push("menu"));
	ctrl.setAction(ControlAction.Click, () => calls.push("click"));

	assert.equal(ctrl.onTouchDown(), true);
	const timer = ctrl.actionTimer;
	assert.equal(timer.interval, 500);
	timer.fireDate = 1000;
	updateTimers(1000);
	assert.deepEqual(calls, ["menu"]);
	assert.equal(ctrl.actionTimer, null);
	assert.equal(ctrl.onTouchUp(), false); // already handled as a long press

	// a release before the 500 ms timer converts through the View one-finger
	// mouse path (Control.cpp:313–324), so it clicks
	const te = { numFingers: 1, pos: { x: 5, y: 5 } };
	ctrl.onTouchDown();
	assert.equal(ctrl.onTouchUp(te), true);
	assert.equal(ctrl.actionTimer, null);
	assert.deepEqual(calls, ["menu", "click"]);
	updateTimers(99999);
	assert.deepEqual(calls, ["menu", "click"], "the cleared timer never fires");
});
