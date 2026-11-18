// Pins for GUI Slider (value clamp/range), TextEdit (maxLength), TextArea (scrollbar
// attach), ScrollBar — Slider.cpp/TextEdit.cpp/TextArea.cpp/ScrollBar.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { ScrollBar } from "../src/core/GUI/ScrollBar.js";
import { Slider } from "../src/core/GUI/Slider.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { TextEdit } from "../src/core/GUI/TextEdit.js";
import { Region } from "../src/core/Region.js";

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
