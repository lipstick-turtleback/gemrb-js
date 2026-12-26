// A repainting window rebuilds its layer: the drawing target is cleared before the
// background art, so translucent window art (BG2:EE panes are 32-bit MOS/PVRZ art
// with alpha) cannot leave the previous frame behind.
//
// Reported symptom (2026-12-15): scrolling the BG2:EE message pane with the wheel
// left "3-4 previous frames, semi transparent" of the log/dialog text. Root cause:
// upstream erases a repainting window only by re-blitting its background
// (View.cpp:199–235 → BlitSprite, and Video::BlitSprite always ORs
// BlitFlags::BLENDED, Video.cpp:201), while the pane's MOS has alpha 202 in its text
// region — so 1 − a of the old text survived every erase and faded over ~4 frames.
// Window.drawBackground now clears first (Video.h:42–43's own VideoBuffer::Clear);
// the deviation and its proof are recorded in decisions.md.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { View } from "@gemrb-js/engine/core/GUI/View.js";
import { WindowManager } from "@gemrb-js/engine/core/GUI/WindowManager.js";
import { BufferFormat } from "@gemrb-js/engine/core/Video/Video.js";
import { SDL20VideoDriver } from "@gemrb-js/engine/plugins/SDLVideo/SDL20Video.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { BlitFlags, Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { PixelFormat } from "@gemrb-js/formats/core/Video/Pixels.js";
import { createSDL } from "@gemrb-js/sdl";

/** A flat RGBA sprite: one colour for the whole sheet. */
function flat(w, h, rgba) {
	const px = new Uint8Array(w * h * 4);
	for (let i = 0; i < w * h; i++) px.set(rgba, i * 4);
	return new Sprite2D(new Region(0, 0, w, h), px, PixelFormat.rgba32Bit(), w * 4);
}

/** The real driver over @gemrb-js/sdl's software renderer, screen cleared to opaque blue. */
function driver(w, h) {
	const SDL = createSDL({ now: () => 0, log: () => {} });
	const video = new SDL20VideoDriver(SDL);
	assert.equal(video.init(), 0);
	assert.equal(video.createDisplay({ w, h }, 32, false, "erase-test", false), 0);
	const screen = video.createBuffer(new Region(0, 0, w, h), BufferFormat.DISPLAY);
	/** One presented frame: clear the screen target, draw `win`, composite the stack. */
	const frame = (win) => {
		video.pushDrawingBuffer(screen);
		video.drawRect(new Region(0, 0, w, h), new Color(0, 0, 255, 255), true);
		video.setScreenClip(new Region(0, 0, w, h));
		win.draw(video);
		video.swapBuffers(0);
	};
	return {
		video,
		screen,
		frame,
		/** Every pixel of a w×h display readback, [r,g,b] each. */
		pixels(x0, y0, w2, h2) {
			const shot = video.getScreenshot(new Region(0, 0, w, h));
			const out = [];
			for (let y = y0; y < y0 + h2; y++) {
				for (let x = x0; x < x0 + w2; x++) {
					const c = shot.getPixel(new Point(x, y));
					out.push([c.r, c.g, c.b]);
				}
			}
			return out;
		},
		pixel(x, y) {
			const shot = video.getScreenshot(new Region(0, 0, w, h));
			const c = shot.getPixel(new Point(x, y));
			return [c.r, c.g, c.b];
		},
	};
}

/** A window with translucent art (alpha 202) and one opaque white 4×2 "text" view. */
function pane(manager) {
	const win = manager.createWindow(0, new Region(4, 4, 24, 12), null);
	// BG2:EE panes: black art at alpha 202 over whatever is below (the pane MOS).
	win.setBackground(flat(24, 12, [0, 0, 0, 202]));
	const text = new View(new Region(2, 2, 4, 2));
	text.setBackground(flat(4, 2, [255, 255, 255, 255]));
	win.addSubview(text);
	return { win, text };
}

test("a repaint erases through translucent art — no trail of the previous frame", () => {
	const { video, frame, pixel } = driver(40, 24);
	const manager = new WindowManager({ getScreenSize: () => ({ w: 40, h: 24 }) });
	const { win, text } = pane(manager);

	// frame 1: the "text" sits at window (2,2) → screen (6,6)
	frame(win);
	assert.deepEqual(pixel(6, 6), [255, 255, 255], "the moving view is drawn");
	const plain = pixel(20, 10); // a pane pixel that never carried the view

	// frame 2: the view moves to window (12,2) → screen (16,6), the old spot repaints
	text.setFrameOrigin(new Point(12, 2));
	frame(win);
	assert.deepEqual(pixel(16, 6), [255, 255, 255], "the view moved");
	assert.deepEqual(
		pixel(6, 6),
		plain,
		"vacated pixels equal the plain pane — upstream's 1 − alpha ghost is gone",
	);
});

test("a repaint equals a cold build of the same window, pixel for pixel", () => {
	// The warm window: two frames, the second one after the content moved.
	const warm = driver(40, 24);
	const warmMgr = new WindowManager({ getScreenSize: () => ({ w: 40, h: 24 }) });
	const warmPane = pane(warmMgr);
	warm.frame(warmPane.win); // first frame at the old spot
	warmPane.text.setFrameOrigin(new Point(12, 2));
	warm.frame(warmPane.win); // repaint after the move
	const warmPixels = warm.pixels(4, 4, 24, 12);

	// The cold window: the same state, drawn once onto a fresh screen.
	const cold = driver(40, 24);
	const coldMgr = new WindowManager({ getScreenSize: () => ({ w: 40, h: 24 }) });
	const coldPane = pane(coldMgr);
	coldPane.text.setFrameOrigin(new Point(12, 2));
	cold.frame(coldPane.win);
	const coldPixels = cold.pixels(4, 4, 24, 12);

	assert.equal(warmPixels.length, 24 * 12, "the compared strips cover the whole pane");
	assert.deepEqual(warmPixels, coldPixels, "a repaint rebuilds the layer exactly");
});

test("the clear runs on a repaint only — a clean window keeps its buffer", () => {
	const clears = [];
	const buffer = {
		rect: new Region(0, 0, 16, 8),
		origin: () => new Point(0, 0),
		setOrigin() {},
		clear: () => clears.push(1),
	};
	const video = {
		screenSize: { w: 40, h: 24 },
		screenClip: new Region(0, 0, 40, 24),
		setScreenClip() {},
		blitSprite() {},
		drawRect() {},
		createBuffer: () => buffer,
		destroyBuffer() {},
		pushDrawingBuffer() {},
		popDrawingBuffer() {},
	};
	const manager = new WindowManager({ getScreenSize: () => ({ w: 40, h: 24 }) });
	const win = manager.createWindow(0, new Region(0, 0, 16, 8), null);
	win.draw(video);
	assert.equal(clears.length, 1, "the first paint clears the blank layer");
	win.draw(video);
	assert.equal(clears.length, 1, "nothing changed → no repaint → no clear");
	// SetBackground dirties the view (View.cpp:49–55), so the next draw clears again.
	win.setBackground(flat(16, 8, [0, 0, 0, 128]));
	win.draw(video);
	assert.equal(clears.length, 2, "a repaint clears again");
});

test("BLENDED is the blend law the erase fights: 1 − a of the old pixels survive", () => {
	// Guards the deviation's premise: Video::BlitSprite ORs BLENDED (Video.cpp:201),
	// so a translucent background sprite over the previous frame leaves a ghost.
	const { video, screen } = driver(20, 12);
	video.pushDrawingBuffer(screen);
	video.drawRect(new Region(0, 0, 20, 12), new Color(0, 0, 255, 255), true);
	video.blitGameSprite(flat(8, 8, [0, 0, 0, 202]), new Point(2, 2), BlitFlags.BLENDED);
	// 202/255 of black over blue: ~21% of the old blue survives — the ghost's maths.
	const shot = video.getScreenshot(new Region(0, 0, 20, 12), screen);
	const c = shot.getPixel(new Point(3, 3));
	assert.deepEqual([c.r, c.g, c.b], [0, 0, 53]);
});
