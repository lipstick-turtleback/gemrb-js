// Pins for GUI Button (text transform/anchor/flags) + Label (colors/alignment),
// Button.cpp / Label.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import {
	IE_FONT_ALIGN_CENTER,
	IE_FONT_ALIGN_MIDDLE,
	IE_FONT_ALIGN_RIGHT,
	IE_FONT_ALIGN_TOP,
	IE_FONT_NO_CALC,
	IE_FONT_SINGLE_LINE,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { BitOp, GFFlags } from "@gemrb-js/formats/core/globals.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { BlitFlags, Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { PixelFormat } from "@gemrb-js/formats/core/Video/Pixels.js";
import { Button, ButtonFlags, ButtonImage, ButtonState } from "../src/core/GUI/Button.js";
import { ControlType } from "../src/core/GUI/Control.js";
import { Label, LabelFlags } from "../src/core/GUI/Label.js";
import { ViewFlags } from "../src/core/GUI/View.js";

test("Button: type, CAPS text, anchor", () => {
	const b = new Button(new Region(0, 0, 10, 10));
	assert.equal(b.ControlType, ControlType.BUTTON);
	b.setText("Hello");
	b.setFlags(ButtonFlags.CAPS, BitOp.OR);
	assert.equal(b.queryText(), "Hello", "changing flags does not rewrite existing text");
	b.setText("Hello");
	assert.equal(b.queryText(), "HELLO");
	b.setFlags(ButtonFlags.LOWERCASE, BitOp.OR);
	b.setText("Hello");
	assert.equal(b.queryText(), "hello", "lowercase takes precedence");
	b.setAnchor(5, 6);
	assert.deepEqual(b.anchor, { x: 5, y: 6 });
});

test("Button uses its unpressed alpha for hit testing and its state image for drawing", () => {
	const button = new Button(new Region(5, 7, 2, 1));
	const unpressed = new Sprite2D(
		new Region(0, 0, 2, 1),
		Uint8Array.of(10, 20, 30, 0, 10, 20, 30, 255),
		PixelFormat.rgba32Bit(),
	);
	const pressed = new Sprite2D(new Region(0, 0, 2, 1), unpressed.pixels, unpressed.format);
	const selected = new Sprite2D();
	const disabled = new Sprite2D();
	button.setImage(ButtonImage.Unpressed, unpressed);
	button.setImage(ButtonImage.Pressed, pressed);
	button.setImage(ButtonImage.Selected, selected);
	button.setImage(ButtonImage.Disabled, disabled);
	for (const [state, image] of [
		[ButtonState.UNPRESSED, unpressed],
		[ButtonState.PRESSED, pressed],
		[ButtonState.SELECTED, selected],
		[ButtonState.DISABLED, disabled],
		[ButtonState.LOCKED, unpressed],
		[ButtonState.FAKEDISABLED, disabled],
		[ButtonState.FAKEPRESSED, pressed],
		[ButtonState.LOCKED_PRESSED, unpressed],
	]) {
		assert.equal(button.getStateImage(state), image, String(state));
	}
	assert.equal(button.hitTest({ x: 0, y: 0 }), false);
	assert.equal(button.hitTest({ x: 1, y: 0 }), true);
	button.pictureList.push(selected);
	assert.equal(button.hitTest({ x: 0, y: 0 }), true);
	assert.equal(button.hitTest({ x: 2, y: 0 }), false);
	button.setDisabled(true);
	button.setFlags(ButtonFlags.SHADE_BASE);
	// r1018 law: DrawSelf reads the grey-vs-sepia feature through the DI seam
	// (Button.cpp:100 core->HasFeature) and blits the STATE image, not the
	// DISABLED image — SetDisabled only sets the View flag, never the state.
	button.window = {
		manager: { services: { hasFeature: (flag) => flag === GFFlags.GREY_DISABLED_CONTROLS } },
	};
	const calls = [];
	const video = { blitSprite: (...args) => calls.push(args) };
	button.drawImage(video);
	assert.deepEqual(calls, [
		[unpressed, button.frame.origin, null, BlitFlags.HALFTRANS | BlitFlags.GREY],
	]);
	button.setFlags(ButtonFlags.NO_IMAGE);
	button.drawImage(video);
	assert.equal(calls.length, 1);
	button.dirty = false;
	button.setImage(ButtonImage.None, null);
	assert.equal(button.needsDraw(), true);
	assert.equal(button.flags, ButtonFlags.NO_IMAGE);
	assert.ok(button.buttonImages.every((image) => image === null));
});

test("Label: type, colors, alignment, UseColor", () => {
	const l = new Label(new Region(0, 0, 10, 10), null, "Hi");
	assert.equal(l.ControlType, ControlType.LABEL);
	assert.equal(l.text, "Hi");
	assert.equal(l.queryText(), "Hi");
	l.setColors({ r: 1 }, { r: 2 });
	assert.deepEqual(l.textColor, { r: 1 });
	l.setAlignment(IE_FONT_ALIGN_RIGHT | IE_FONT_ALIGN_TOP);
	// No font means "single line" (Label.cpp:52–54), so the bit rides along.
	assert.equal(l.alignment, IE_FONT_ALIGN_RIGHT | IE_FONT_ALIGN_TOP | IE_FONT_SINGLE_LINE);
	l.setFlags(LabelFlags.UseColor, BitOp.OR);
	assert.ok(l.flags & LabelFlags.UseColor);
});

test("Label: UseColor prints the value-initialised colours (Label.h:56, Font.h:82–85)", () => {
	// A script label recoloured with only a foreground keeps Color() as its background.
	const printed = [];
	const font = { LineHeight: 9, print: (_r, _t, _a, colors) => printed.push(colors) };
	const l = new Label(new Region(0, 0, 40, 10), font, "12/30");
	assert.deepEqual([l.bgColor.r, l.bgColor.g, l.bgColor.b, l.bgColor.a], [0, 0, 0, 0]);
	l.setColors({ r: 255, g: 255, b: 0, a: 255 }, l.bgColor);
	l.setFlags(LabelFlags.UseColor, BitOp.OR);
	l.drawSelf(null, l.frame, null);
	assert.equal(printed.length, 1);
	assert.equal(printed[0].bg.a, 0, "transparent background, not a missing one");
	assert.equal(printed[0].fg.g, 255);
});

test("Label ctor: ignores events, empty-then-SetText order", () => {
	const l = new Label(new Region(0, 0, 10, 10), null, "Hi");
	assert.ok(l.flags & ViewFlags.IgnoreEvents);
	assert.equal(l.isReceivingEvents(), false);
	assert.equal(l.text, "Hi");
	l.setFont({ LineHeight: 9 });
	assert.equal(l.font.LineHeight, 9);
});

test("Label: setAlignment derives SINGLE_LINE / NO_CALC from the frame height", () => {
	const font = { LineHeight: 10 };
	const short = new Label(new Region(0, 0, 40, 10), font, "A");
	short.setAlignment(IE_FONT_ALIGN_CENTER);
	assert.equal(short.alignment, IE_FONT_ALIGN_CENTER | IE_FONT_SINGLE_LINE);

	const tall = new Label(new Region(0, 0, 40, 19), font, "A");
	tall.setAlignment(IE_FONT_ALIGN_CENTER);
	assert.equal(tall.alignment, IE_FONT_ALIGN_CENTER | IE_FONT_NO_CALC);

	const multi = new Label(new Region(0, 0, 40, 20), font, "A");
	multi.setAlignment(IE_FONT_ALIGN_CENTER);
	assert.equal(multi.alignment, IE_FONT_ALIGN_CENTER);
});

test("Label: LOWER_LABEL_TEXT lowercases only the exact CENTER alignment", () => {
	const l = new Label(new Region(0, 0, 40, 40), { LineHeight: 10 }, "MixedCase");
	l.addedToWindow({ manager: { services: { hasFeature: (f) => f === GFFlags.LOWER_LABEL_TEXT } } });
	l.setAlignment(IE_FONT_ALIGN_CENTER);
	assert.equal(l.text, "mixedcase");
	// CENTER|MIDDLE is not the literal CENTER value upstream (Label.cpp:61).
	l.setAlignment(IE_FONT_ALIGN_CENTER | IE_FONT_ALIGN_MIDDLE);
	l.setText("AnotherCase");
	l.setAlignment(IE_FONT_ALIGN_CENTER | IE_FONT_ALIGN_MIDDLE);
	assert.equal(l.text, "AnotherCase");
	// Feature off (BG2 gemrb.ini LowerLabelText=0): no pass at all.
	l.window.manager.services.hasFeature = () => false;
	l.setAlignment(IE_FONT_ALIGN_CENTER);
	assert.equal(l.text, "AnotherCase");
});
