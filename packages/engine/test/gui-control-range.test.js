// Control::MaxValueRange (Control.h:160, Control.cpp:24–29), GetValueRange
// (:163) and ScrollBar's copy keeping the range (ScrollBar.cpp:18–25).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Control, INVALID_VALUE } from "../src/core/GUI/Control.js";
import { ScrollBar } from "../src/core/GUI/ScrollBar.js";

test("ctor seeds the value range from MaxValueRange (:29)", () => {
	assert.deepEqual(Control.MaxValueRange, [0, INVALID_VALUE]);
	const c = new Control(new Region(0, 0, 10, 10));
	assert.deepEqual(c.getValueRange(), [0, INVALID_VALUE]);
	assert.equal(c.getValue(), INVALID_VALUE, "value starts unset (:218)");
});

test("SetValueRange clamps a set value, leaves an unset control unset (:134–146)", () => {
	const c = new Control(new Region(0, 0, 10, 10));
	assert.equal(c.setValueRange(1, 4), INVALID_VALUE, ":140 stays unset");
	c.setValue(9);
	assert.equal(c.setValueRange(1, 4), 4, "clamp to max");
	c.setValue(0);
	assert.equal(c.setValueRange(1, 4), 1, "clamp to min");
	assert.deepEqual(c.getValueRange(), [1, 4]);
});

test("ScrollBar copy carries the range (ScrollBar.cpp:24)", () => {
	const bar = new ScrollBar(new Region(0, 0, 4, 60), []);
	bar.setValueRange(0, 30);
	bar.stepIncrement = 3;
	const copy = bar.copy();
	assert.deepEqual(copy.getValueRange(), [0, 30]);
	assert.equal(copy.stepIncrement, 3);
});
