// Responder stack pins — ViewInterfaces.h:57–64/:91, Window.cpp:618–627.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Control, ControlAction } from "../src/core/GUI/Control.js";
import { Window, WindowAction } from "../src/core/GUI/Window.js";

test("Control::PerformAction keeps the responder stack for the handler (:57–64)", () => {
	const win = new Window(new Region(0, 0, 100, 50));
	const ctrl = new Control(new Region(0, 0, 20, 20));
	win.addSubview(ctrl);
	let seenDuring = false;
	ctrl.setAction(ControlAction.Click, () => {
		seenDuring = ctrl.isExecutingResponseHandler();
	});
	assert.equal(ctrl.performAction(), true);
	assert.equal(seenDuring, true, "handler sees its own stack entry");
	assert.equal(ctrl.isExecutingResponseHandler(), false, "popped after return (:63)");
});

test("InActionHandler reports control and window handlers (:618–627)", () => {
	const win = new Window(new Region(0, 0, 100, 50));
	const ctrl = new Control(new Region(0, 0, 20, 20));
	win.addSubview(ctrl);
	assert.equal(win.inActionHandler(), false);
	let inside = null;
	ctrl.setAction(ControlAction.Click, () => {
		inside = win.inActionHandler(); // :620–623 the control's stack counts
	});
	ctrl.performAction();
	assert.equal(inside, true);
	// the window's own event handler stacks too (:626)
	let own = null;
	win.setEventHandler(WindowAction.LostFocus, () => {
		own = win.inActionHandler();
	});
	win.focusLost();
	assert.equal(own, true);
	assert.equal(win.inActionHandler(), false);
});

test("an exception still pops the stack (Responder destructor law)", () => {
	const ctrl = new Control(new Region(0, 0, 20, 20));
	ctrl.setAction(ControlAction.Click, () => {
		throw new Error("boom");
	});
	assert.throws(() => ctrl.performAction(), /boom/);
	assert.equal(ctrl.isExecutingResponseHandler(), false);
});
