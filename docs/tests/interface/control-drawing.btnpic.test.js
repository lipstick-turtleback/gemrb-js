// SPDX-License-Identifier: GPL-2.0-or-later
// Button::DrawSelf through the real video seam — the pin ledger row BTNPIC-1 was archived
// without, for docs/engine/mechanics/interface/control-drawing.md §"Button::DrawSelf".
//
// The engine composes into @gemrb-js/sdl's software renderer (SDL20VideoDriver over createSDL(),
// the headless path of packages/engine/test/sdl20-video.test.js), so every assertion is a
// framebuffer pixel, not a recorded call. That differs from the clipping test, which pins the
// blit *arguments* (`both blits at the same point`) — true even when the pixels land apart,
// because Video::BlitSprite subtracts the sprite's own Frame.origin (Video.cpp:178–181).
// Spans: Button::DrawSelf 107–241; disabled 109–118, image 120–150 (pushOffset 147–150),
// picture 152–182, picture list 199–222, label 224, borders 226–236.
import assert from "node:assert/strict";
import test from "node:test";
import { createSDL } from "@gemrb-js/sdl";
import {
	Button,
	ButtonFlags,
	ButtonImage,
	ButtonState,
} from "../../../packages/engine/src/core/GUI/Button.js";
import { BitOp } from "../../../packages/engine/src/core/globals.js";
import { Palette } from "../../../packages/engine/src/core/Palette.js";
import { Point, Region } from "../../../packages/engine/src/core/Region.js";
import { Color } from "../../../packages/engine/src/core/RGBAColor.js";
import { Sprite2D } from "../../../packages/engine/src/core/Sprite2D.js";
import { PixelFormat } from "../../../packages/engine/src/core/Video/Pixels.js";
import { BufferFormat } from "../../../packages/engine/src/core/Video/Video.js";
import { parseBamSync } from "../../../packages/engine/src/plugins/BAMImporter/BAMImporter.js";
import { SDL20VideoDriver } from "../../../packages/engine/src/plugins/SDLVideo/SDL20Video.js";

const SIZE = 40;
const BLACK = [0, 0, 0];

/** Absolute-position writer for the synthetic BAM V1 (same layout as the bitmap-resources test). */
class Bytes {
	constructor(size) {
		this.data = new Uint8Array(size);
		this.dv = new DataView(this.data.buffer);
	}
	u8(at, v) {
		this.dv.setUint8(at, v);
		return this;
	}
	u16(at, v) {
		this.dv.setUint16(at, v, true);
		return this;
	}
	s16(at, v) {
		this.dv.setInt16(at, v, true);
		return this;
	}
	u32(at, v) {
		this.dv.setUint32(at, v, true);
		return this;
	}
	str(at, text) {
		for (let i = 0; i < text.length; i++) this.data[at + i] = text.charCodeAt(i);
		return this;
	}
}

/** Palette index → colour, indexed 1..5; 0 is the transparent key. */
const PALETTE = new Palette();
for (const [index, rgba] of [
	[0, [0, 0, 0, 0]],
	[1, [220, 20, 20, 255]], // red
	[2, [20, 20, 220, 255]], // blue
	[3, [128, 128, 128, 255]], // grey, the SEPIA/GREY probe
	[4, [0, 200, 0, 255]], // green
	[5, [220, 220, 20, 255]], // yellow
	[6, [240, 240, 240, 255]], // white
])
	PALETTE.setColor(index, new Color(...rgba));

/**
 * A synthetic BAM V1: header 24 B, 12-byte frame entries, one cycle of every frame, then the
 * raw index bytes. Each frame is `{ w, h, x, y, index }` — `x`/`y` are the authored
 * `Frame.origin`, which is what the hotspot law below turns on.
 */
function bam(frames) {
	const table = 24 + frames.length * 12;
	const cycleAt = table;
	const dataAt = cycleAt + 4 + frames.length * 2;
	const size = dataAt + frames.reduce((n, f) => n + f.w * f.h, 0);
	const w = new Bytes(size);
	w.str(0, "BAM V1  ").u16(8, frames.length).u8(10, 1).u8(11, 0).u32(12, 24).u32(16, 0).u32(20, 0);
	let pixelAt = dataAt;
	for (const [i, f] of frames.entries()) {
		w.u16(24 + i * 12, f.w)
			.u16(26 + i * 12, f.h)
			.s16(28 + i * 12, f.x)
			.s16(30 + i * 12, f.y)
			.u32(32 + i * 12, pixelAt);
		for (let p = 0; p < f.w * f.h; p++) w.u8(pixelAt + p, f.index);
		pixelAt += f.w * f.h;
	}
	w.u16(cycleAt, frames.length).u16(cycleAt + 2, 0);
	for (let i = 0; i < frames.length; i++) w.u16(cycleAt + 4 + i * 2, i);
	return parseBamSync({ name: "synthetic.bam", bytes: w.data });
}

const spriteOf = (b, index) => {
	const frame = b.decodeFrame(index, PALETTE);
	return new Sprite2D(
		new Region(frame.x, frame.y, frame.w, frame.h),
		frame.rgba,
		PixelFormat.rgba32Bit(),
		frame.w * 4,
	);
};

/** The real seam: a software-rendered display, cleared to opaque black. */
function composer() {
	const SDL = createSDL({ now: () => 0, log: () => {} });
	const video = new SDL20VideoDriver(SDL);
	assert.equal(video.init(), 0);
	assert.equal(video.createDisplay({ w: SIZE, h: SIZE }, 32, false, "btnpic", false), 0);
	const buffer = video.createBuffer(new Region(0, 0, SIZE, SIZE), BufferFormat.DISPLAY);
	video.pushDrawingBuffer(buffer);
	video.drawRect(new Region(0, 0, SIZE, SIZE), new Color(0, 0, 0, 255), true);
	const at = (x, y) => {
		const shot = video.getScreenshot(new Region(0, 0, SIZE, SIZE), buffer);
		const c = shot.getPixel(new Point(x, y));
		return [c.r, c.g, c.b];
	};
	return { video, at };
}

/** A 20×20 button at (5,5) whose `hasFeature` answers the GREY_DISABLED_CONTROLS question. */
function buttonAt(greyDisabled) {
	const b = new Button(new Region(5, 5, 20, 20));
	b.window = { manager: { services: { hasFeature: () => greyDisabled } } };
	return b;
}

const draw = (b, video) =>
	b.drawSelf(video, new Region(b.frame.x, b.frame.y, b.frame.w, b.frame.h), null);

test("the state picks the image: Unpressed, Pressed (and FAKEPRESSED), Selected, Disabled (Button.cpp:120–145)", () => {
	const images = bam([
		{ w: 4, h: 4, x: 0, y: 0, index: 4 }, // green — Unpressed
		{ w: 4, h: 4, x: 0, y: 0, index: 1 }, // red — Pressed
		{ w: 4, h: 4, x: 0, y: 0, index: 5 }, // yellow — Selected
		{ w: 4, h: 4, x: 0, y: 0, index: 2 }, // blue — Disabled
	]);
	const expected = [
		[ButtonState.UNPRESSED, ButtonImage.Unpressed, [0, 200, 0]],
		[ButtonState.PRESSED, ButtonImage.Pressed, [220, 20, 20]],
		[ButtonState.FAKEPRESSED, ButtonImage.Pressed, [220, 20, 20]],
		[ButtonState.SELECTED, ButtonImage.Selected, [220, 220, 20]],
		[ButtonState.DISABLED, ButtonImage.Disabled, [20, 20, 220]],
	];
	for (const [state, image, colour] of expected) {
		const b = buttonAt(false); // no GREY feature: the disabled image keeps its colour
		b.setImage(image, spriteOf(images, image));
		b.setState(state);
		const { video, at } = composer();
		draw(b, video);
		// Frame.origin is (0,0), so the hotspot and the top-left are both the draw frame's origin.
		assert.deepEqual(at(6, 6), colour, `state ${state} draws the ${image} image`);
		assert.deepEqual(at(5, 5), colour, "the image starts at the frame origin");
		assert.deepEqual(at(9, 9), BLACK, "a 4×4 image does not cover the 20×20 button");
	}
});

test("the pressed pushOffset sinks the picture, not the image (Button.cpp:147–164)", () => {
	const grey = bam([{ w: 4, h: 4, x: 0, y: 0, index: 3 }]);
	const b = buttonAt(false);
	b.setState(ButtonState.PRESSED);
	b.setPushOffset(2, 3);
	const picture = spriteOf(grey, 0);
	b.setPicture(picture);
	const { video, at } = composer();
	draw(b, video);
	// drawFrame = (5+2, 5+3); picPos = (20/2 − 4/2 + 7, … + 8) = (15, 16).
	assert.deepEqual(at(15, 16), [128, 128, 128], "the picture's top-left is the shifted picPos");
	assert.deepEqual(at(18, 18), [128, 128, 128], "…and it is 4×4 from there");
	// The unpressed position stays empty: the shift came from pushOffset, not from the picture.
	assert.deepEqual(at(13, 14), BLACK, "no picture at the unpressed picPos");
});

test("disabled: GREY greys the image, and no feature lets the picture carry SEPIA (Button.cpp:109–118, 178–180)", () => {
	const grey = bam([{ w: 4, h: 4, x: 0, y: 0, index: 3 }]);
	// The 4×4 grey picture on a 20×20 button at (5,5): picPos = (10−2+5, 10−2+5) = (13,13).
	for (const [greyDisabled, pixel] of [
		[true, [96, 96, 96]], // ShaderGreyscale on 128: (32+32+32) = 96 in all three
		[false, [117, 96, 64]], // ShaderSepia: avg+21, avg, avg−32
	]) {
		const b = buttonAt(greyDisabled);
		b.setImage(ButtonImage.Disabled, spriteOf(bam([{ w: 4, h: 4, x: 0, y: 0, index: 2 }]), 0));
		b.setState(ButtonState.DISABLED);
		b.setPicture(spriteOf(grey, 0));
		const { video, at } = composer();
		draw(b, video);
		assert.deepEqual(at(13, 13), pixel, `picture under GREY_DISABLED_CONTROLS=${greyDisabled}`);
		// The image sits at (5,5) and is only greyed when the feature is on.
		assert.deepEqual(
			at(6, 6),
			greyDisabled ? [65, 65, 65] : [20, 20, 220],
			// blue 20,20,220 → (5 + 5 + 55) = 65 in all three (ShaderGreyscale)
			"the disabled image follows the same feature bit",
		);
	}
});

test("picture list: one shared hotspot, the first picture's origin moves the group (Button.cpp:199–222)", () => {
	// A is red 4×4 authored at (2,1); B is blue 2×2 authored at (0,0).
	const sprites = bam([
		{ w: 4, h: 4, x: 2, y: 1, index: 1 },
		{ w: 2, h: 2, x: 0, y: 0, index: 2 },
		{ w: 2, h: 2, x: 3, y: 3, index: 2 },
	]);
	const drawList = (second) => {
		const b = buttonAt(false);
		b.stackPicture(spriteOf(sprites, 0));
		b.stackPicture(spriteOf(sprites, second));
		b.setFlags(ButtonFlags.PICTURE, BitOp.OR);
		const { video, at } = composer();
		draw(b, video);
		return at;
	};
	// offset = (20/2 − 4/2 + 2, 20/2 − 4/2 + 1) = (10,9); hotspot = (15,14).
	const at = drawList(1);
	assert.deepEqual(at(13, 13), [220, 20, 20], "A's top-left is hotspot − its own origin");
	assert.deepEqual(at(15, 14), [20, 20, 220], "B's origin is (0,0), so it starts at the hotspot");
	assert.deepEqual(at(16, 8), BLACK, "the list is not drawn at the frame origin");
	// The archived row said a later picture's origin "shifts the whole list". It does not:
	// it displaces that picture only (Video.cpp:178–181 subtracts per sprite).
	const shifted = drawList(2); // B authored at (3,3) → top-left = (15−3, 14−3) = (12,11)
	assert.deepEqual(shifted(12, 11), [20, 20, 220], "B moves by its own origin");
	assert.deepEqual(shifted(13, 13), [220, 20, 20], "…and A does not move with it");
});

test("CENTER_PICTURES and BG1_PAPERDOLL replace the first-picture offset (Button.cpp:201–215)", () => {
	const sprites = bam([{ w: 4, h: 4, x: 2, y: 1, index: 1 }]);
	for (const [flag, expected] of [
		[ButtonFlags.CENTER_PICTURES, [13, 14]], // offset (10,10) → hotspot (15,15) − origin (2,1)
		[ButtonFlags.BG1_PAPERDOLL, [3, 4]], // offset (0,0) → hotspot (5,5) − origin (2,1)
	]) {
		const b = buttonAt(false);
		b.stackPicture(spriteOf(sprites, 0));
		b.setFlags(flag, BitOp.OR);
		const { video, at } = composer();
		draw(b, video);
		assert.deepEqual(
			at(expected[0], expected[1]),
			[220, 20, 20],
			`flag ${flag} places the picture`,
		);
	}
});
