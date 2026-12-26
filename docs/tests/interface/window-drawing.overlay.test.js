// SPDX-License-Identifier: GPL-2.0-or-later
// `Window::DrawAfterSubviews` (Window.cpp:158–168) through the real video seam — the overlay
// law of docs/engine/mechanics/interface/window-drawing.md §"Window / WindowManager
// composition", as framebuffer pixels. The page's sentence has three parts a wrong build
// could get wrong independently: the rect is the window's own `(0,0,w,h)` in buffer space,
// the fill is `ColorBlack` with `HALFTRANS|BLENDED` (a 50 % veil, not an opaque cover), and
// when `scaleBuffer` exists the rect takes the *scale buffer's* size (`:162–164`) because
// WillDraw pushed that buffer last and it is the one being darkened.
import assert from "node:assert/strict";
import test from "node:test";
import { createSDL } from "@gemrb-js/sdl";
import { Window } from "../../../packages/engine/src/core/GUI/Window.js";
import { Point, Region } from "../../../packages/engine/src/core/Region.js";
import { Color } from "../../../packages/engine/src/core/RGBAColor.js";
import { BufferFormat } from "../../../packages/engine/src/core/Video/Video.js";
import { SDL20VideoDriver } from "../../../packages/engine/src/plugins/SDLVideo/SDL20Video.js";

const SIZE = [40, 30];

/** A software-rendered display filled with white "window content". */
function composer() {
	const SDL = createSDL({ now: () => 0, log: () => {} });
	const video = new SDL20VideoDriver(SDL);
	assert.equal(video.init(), 0);
	assert.equal(
		video.createDisplay({ w: SIZE[0], h: SIZE[1] }, 32, false, "windowoverlay", false),
		0,
	);
	const buffer = video.createBuffer(new Region(0, 0, SIZE[0], SIZE[1]), BufferFormat.DISPLAY);
	video.pushDrawingBuffer(buffer);
	video.drawRect(new Region(0, 0, SIZE[0], SIZE[1]), new Color(255, 255, 255, 255), true);
	const at = (x, y) => {
		const shot = video.getScreenshot(new Region(0, 0, SIZE[0], SIZE[1]), buffer);
		const c = shot.getPixel(new Point(x, y));
		return [c.r, c.g, c.b];
	};
	return { video, at };
}

test("a disabled window lays a 50 % black veil over its own rect (Window.cpp:158–168)", () => {
	const { video, at } = composer();
	const win = new Window(new Region(5, 4, 20, 10));
	win.setDisabled(true);
	win.drawAfterSubviews(video);
	// 128/255 black over white: the software renderer's round-to-nearest gives 127.
	// Buffer-local: the rect is (0,0,w,h), not the window's frame origin (5,4) — the
	// window's own origin was consumed by backBuffer->SetOrigin in WillDraw.
	assert.deepEqual(at(0, 0), [127, 127, 127], "the veil starts at the buffer origin");
	assert.deepEqual(at(5, 4), [127, 127, 127], "the frame origin adds nothing");
	assert.deepEqual(at(19, 9), [127, 127, 127], "the last covered pixel of 20×10");
	assert.deepEqual(at(20, 10), [255, 255, 255], "one past the rect is untouched");
});

test("an enabled window draws no veil (Window.cpp:160)", () => {
	const { video, at } = composer();
	const win = new Window(new Region(5, 4, 20, 10));
	win.drawAfterSubviews(video);
	assert.deepEqual(at(6, 5), [255, 255, 255], "isDisabled() is the whole condition");
});

test("with a scale buffer the veil takes the scale buffer's size (Window.cpp:162–164)", () => {
	const { video, at } = composer();
	const win = new Window(new Region(5, 4, 20, 10));
	// The game window's zoom buffer is the last one WillDraw pushed, so it is what the
	// disabled rect must cover; a smaller rect is the observable difference.
	win.scaleBuffer = { rect: new Region(0, 0, 8, 6) };
	win.setDisabled(true);
	win.drawAfterSubviews(video);
	assert.deepEqual(at(7, 5), [127, 127, 127], "inside the scale-buffer rect");
	assert.deepEqual(at(8, 6), [255, 255, 255], "the window's own 20×10 no longer decides");
});
