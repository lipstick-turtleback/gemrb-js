// Pins for GUI Button (text transform/anchor/flags) + Label (colors/alignment),
// Button.cpp / Label.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Button, ButtonFlags, ButtonImage, ButtonState } from "../src/core/GUI/Button.js";
import { ControlType } from "../src/core/GUI/Control.js";
import { Label, LabelFlags } from "../src/core/GUI/Label.js";
import { IE_FONT_ALIGN_RIGHT, IE_FONT_ALIGN_TOP } from "../src/core/GUI/TextSystem/Font.js";
import { BitOp, GFFlags } from "../src/core/globals.js";
import { Region } from "../src/core/Region.js";
import { BlitFlags, Sprite2D } from "../src/core/Sprite2D.js";
import { PixelFormat } from "../src/core/Video/Pixels.js";

test("Button: type, CAPS text, anchor", () => {
	const b = new Button(new Region(0, 0, 10, 10));
	assert.equal(b.ControlType, ControlType.BUTTON);
	b.setText("Hello");
	b.setFlags(ButtonFlags.CAPS, BitOp.OR);
	assert.equal(b.buttonText(), "HELLO");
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
	l.setColors({ r: 1 }, { r: 2 });
	assert.deepEqual(l.textColor, { r: 1 });
	l.setAlignment(IE_FONT_ALIGN_RIGHT | IE_FONT_ALIGN_TOP);
	assert.equal(l.alignment, IE_FONT_ALIGN_RIGHT | IE_FONT_ALIGN_TOP);
	l.setFlags(LabelFlags.UseColor, BitOp.OR);
	assert.ok(l.flags & LabelFlags.UseColor);
});
