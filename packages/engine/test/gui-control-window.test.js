// Pins for GUI Control (value/action responder) + Window (close destroy vs hide, focus),
// Control.cpp / Window.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Control, ControlAction } from "../src/core/GUI/Control.js";
import { Window, WindowAction, WindowFlags } from "../src/core/GUI/Window.js";
import { BitOp } from "../src/core/globals.js";
import { Region } from "../src/core/Region.js";

test("Control: setValue fires ValueChange; action responder", () => {
	const c = new Control(new Region(0, 0, 10, 10));
	let changed = 0;
	c.setAction(ControlAction.ValueChange, () => changed++);
	assert.equal(c.supportsAction(ControlAction.ValueChange), true);
	c.setValue(5);
	assert.equal(c.value, 5);
	assert.equal(changed, 1);
	c.setAction(ControlAction.ValueChange, null);
	assert.equal(c.supportsAction(ControlAction.ValueChange), false);
	c.setValue(6);
	assert.equal(changed, 1);
});

test("Window: DestroyOnClose -> manager.closeWindow; else hide + orderBack", () => {
	const calls = [];
	const mgr = {
		closeWindow: (w) => calls.push(["close", w]),
		orderBack: (w) => calls.push(["back", w]),
	};
	const destroy = new Window(new Region(), mgr);
	destroy.setFlags(WindowFlags.DestroyOnClose, BitOp.OR);
	let closed = 0;
	destroy.setEventHandler(WindowAction.Closed, () => closed++);
	destroy.close();
	assert.equal(closed, 1);
	assert.equal(calls[0][0], "close");
	const keep = new Window(new Region(), mgr);
	keep.close();
	assert.equal(calls[1][0], "back");
	assert.equal(keep.isVisible(), false);
});

test("Window: focus gained/lost handlers; modal not draggable", () => {
	const w = new Window(new Region());
	let gained = 0;
	w.setEventHandler(WindowAction.GainedFocus, () => gained++);
	const v = {};
	w.setFocused(v);
	assert.equal(w.focusedView(), v);
	assert.equal(gained, 1);
	w.setFlags(WindowFlags.Modal, BitOp.OR);
	assert.equal(w.isDraggable(), false);
});
