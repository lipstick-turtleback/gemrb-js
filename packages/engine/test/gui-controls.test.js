// Pins for GUI Slider (value clamp/range), TextEdit (maxLength), TextArea (scrollbar
// attach), ScrollBar — Slider.cpp/TextEdit.cpp/TextArea.cpp/ScrollBar.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { ControlAction } from "../src/core/GUI/Control.js";
import { ScrollBar } from "../src/core/GUI/ScrollBar.js";
import { Slider, SliderImage } from "../src/core/GUI/Slider.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { TextEdit } from "../src/core/GUI/TextEdit.js";
import { Point, Region } from "../src/core/Region.js";
import { Sprite2D } from "../src/core/Sprite2D.js";

test("Slider: value clamps to range + ValueChange", () => {
	const s = new Slider(new Region());
	s.setValueRange(0, 10);
	let changes = 0;
	s.setAction(1, () => changes++);
	s.setValue(5);
	assert.equal(s.value, 5);
	s.setValue(99);
	assert.equal(s.value, 10);
	assert.equal(changes, 2);
});

test("Slider draws the active knob at its step and only notifies on a changed point selection", () => {
	const slider = new Slider(new Region(10, 20, 60, 10), new Point(2, 3), 6, 8);
	const knob = new Sprite2D(new Region(1, 2, 3, 4));
	const grabbed = new Sprite2D(new Region(1, 2, 4, 5));
	slider.setImage(SliderImage.Knob, knob);
	slider.setImage(SliderImage.GrabbedKnob, grabbed);
	const selections = [];
	slider.setAction(ControlAction.ValueChange, () => selections.push(slider.getPosition()));
	slider.setPosition(8);
	slider.setPosition(9);
	assert.equal(slider.getPosition(), 8, "direct assignment accepts the last authored step");
	slider.setPositionFromPoint({ x: 100 });
	slider.setPositionFromPoint({ x: 100 });
	assert.equal(slider.getPosition(), 7, "point beyond the range selects count - 1");
	slider.setPositionFromPoint({ x: 13 });
	assert.equal(slider.getPosition(), 1, "GemRB's comparison adds KnobStep to the first index");
	const blits = [];
	const video = { blitSprite: (...args) => blits.push(args) };
	slider.drawImage(video);
	slider.setState(SliderImage.GrabbedKnob);
	slider.drawImage(video);
	slider.setState(SliderImage.Background);
	slider.drawImage(video);
	assert.deepEqual(blits, [
		[knob, new Point(18, 23), slider.frame],
		[grabbed, new Point(18, 23), slider.frame],
	]);
	slider.setPositionFromPoint({ x: 0 });
	assert.deepEqual(selections, [7, 1, 0]);
});

test("TextEdit: truncates to maxLength", () => {
	const e = new TextEdit(new Region(), 4);
	e.setText("abcdef");
	assert.equal(e.text, "abcd");
});

test("TextArea + ScrollBar: mutual attach", () => {
	const ta = new TextArea(new Region());
	const sb = new ScrollBar(new Region());
	ta.setScrollbar(sb);
	assert.equal(ta.scrollbar, sb);
	assert.equal(sb.textarea, ta);
});
