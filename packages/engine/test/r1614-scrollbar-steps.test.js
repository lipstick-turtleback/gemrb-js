// SPDX-License-Identifier: GPL-2.0-or-later
// r1614 — ScrollBar::ScrollBySteps/ScrollUp/ScrollDown pinned (ScrollBar.cpp:86–102,
// ported but untested): ScrollBySteps adds steps * StepIncrement to the value and
// SetValue clamps to the value range; ScrollUp/Down are ±1 steps. Also pins that
// SetValue fires the ValueChange action only when the clamped value changes.

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { ScrollBar } from "../src/core/GUI/ScrollBar.js";

const mk = () => {
	const sb = new ScrollBar(new Region(0, 0, 16, 100));
	sb.setValueRange(0, 10);
	sb.setValue(5);
	const actions = [];
	sb.performAction = (a) => actions.push(a);
	sb._actions = actions;
	return sb;
};

test("r1614 ScrollBySteps: value += steps * stepIncrement, clamped to the range (ScrollBar.cpp:86–93)", () => {
	const sb = mk();
	sb.stepIncrement = 2;
	sb.scrollBySteps(3);
	assert.equal(sb.getValue(), 10, "5 + 3*2 = 11 → clamped to max 10");
	sb.scrollBySteps(-100);
	assert.equal(sb.getValue(), 0, "clamped to min 0");
	sb.scrollBySteps(2);
	assert.equal(sb.getValue(), 4);
});

test("r1614 ScrollUp/ScrollDown are ±1 step (ScrollBar.cpp:95–102)", () => {
	const sb = mk();
	sb.scrollUp();
	assert.equal(sb.getValue(), 4);
	sb.scrollDown();
	sb.scrollDown();
	assert.equal(sb.getValue(), 6);
});

test("r1614 SetValue fires ValueChange only on an actual change (Control.cpp:119–132)", () => {
	const sb = mk();
	sb._actions.length = 0;
	sb.setValue(7);
	assert.deepEqual(sb._actions, [ControlAction.ValueChange]);
	sb.setValue(7); // unchanged → no action
	assert.equal(sb._actions.length, 1);
	sb.setValue(99); // clamps to 10 → changed → action
	assert.deepEqual(sb._actions, [ControlAction.ValueChange, ControlAction.ValueChange]);
	assert.equal(sb.getValue(), 10);
});
