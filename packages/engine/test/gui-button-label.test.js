// Pins for GUI Button (text transform/anchor/flags) + Label (colors/alignment),
// Button.cpp / Label.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Button, ButtonFlags } from "../src/core/GUI/Button.js";
import { ControlType } from "../src/core/GUI/Control.js";
import { Label, LabelFlags } from "../src/core/GUI/Label.js";
import { IE_FONT_ALIGN_RIGHT, IE_FONT_ALIGN_TOP } from "../src/core/GUI/TextSystem/Font.js";
import { BitOp } from "../src/core/globals.js";
import { Region } from "../src/core/Region.js";

test("Button: type, CAPS text, anchor", () => {
	const b = new Button(new Region(0, 0, 10, 10));
	assert.equal(b.ControlType, ControlType.BUTTON);
	b.setText("Hello");
	b.setFlags(ButtonFlags.CAPS, BitOp.OR);
	assert.equal(b.buttonText(), "HELLO");
	b.setAnchor(5, 6);
	assert.deepEqual(b.anchor, { x: 5, y: 6 });
});

test("Label: type, colors, alignment, UseColor", () => {
	const l = new Label(new Region(0, 0, 10, 10), null, "Hi");
	assert.equal(l.ControlType, ControlType.LABEL);
	assert.equal(l.text, "Hi");
	l.setColors({ r: 1 }, { r: 2 });
	assert.deepEqual(l.textColor, { r: 1 });
	l.setAlignment(IE_FONT_ALIGN_RIGHT | IE_FONT_ALIGN_TOP);
	assert.equal(l.alignment, IE_FONT_ALIGN_RIGHT | IE_FONT_ALIGN_TOP);
	l.setFlags(LabelFlags.UseColor, BitOp.OR);
	assert.ok(l.flags & LabelFlags.UseColor);
});
