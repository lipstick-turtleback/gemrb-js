// Batch 52 Video buffer management (round 428, partial): BufferFormat, the
// drawing-buffer stack (Push/Pop/Create/Destroy), stencil buffer, and
// ClippedDrawingRect. The drawing primitives / SwapBuffers are the host seam.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	applyFlagsForColor,
	BlitFlags,
	BufferFormat,
	Color,
	Region,
	Size,
	Video,
} from "../src/index.js";

const mkBuf = (w, h) => ({ size: () => new Size(w, h) });

test("BufferFormat enum (Video.h:61–68)", () => {
	assert.equal(BufferFormat.DISPLAY, 0);
	assert.equal(BufferFormat.RGBPAL8, 2);
	assert.equal(BufferFormat.RGBA8888, 4);
	assert.equal(BufferFormat.YV12, 5);
});

test("Push/PopDrawingBuffer stack (Video.cpp:99–114)", () => {
	const v = new Video();
	const a = mkBuf(10, 10);
	const b = mkBuf(20, 20);
	v.pushDrawingBuffer(a);
	v.pushDrawingBuffer(b);
	assert.equal(v.drawingBuffer, b);
	v.popDrawingBuffer();
	assert.equal(v.drawingBuffer, a);
	v.popDrawingBuffer();
	assert.equal(v.drawingBuffer, a, "can't pop the last buffer");
});

test("CreateBuffer / DestroyBuffer (Video.cpp:71–97)", () => {
	const buf = mkBuf(8, 8);
	const v = new Video({ newVideoBuffer: () => buf });
	assert.equal(v.createBuffer(new Region(0, 0, 8, 8), BufferFormat.RGBPAL8), buf);
	assert.equal(v.buffers.length, 1);
	v.pushDrawingBuffer(buf);
	v.destroyBuffer(buf);
	assert.equal(v.buffers.length, 0);
	assert.equal(v.drawingBuffers.length, 0);
});

test("ClippedDrawingRect intersects screen + buffer (Video.cpp:54–69)", () => {
	const v = new Video();
	v.screenClip = new Region(0, 0, 100, 100);
	v.drawingBuffer = mkBuf(80, 80);
	const r = v.clippedDrawingRect(new Region(10, 10, 50, 50));
	assert.equal(r.size.w, 50);
	assert.equal(r.size.h, 50);
	// a target outside the buffer → zero-size (safe clip)
	const out = v.clippedDrawingRect(new Region(200, 200, 10, 10));
	assert.equal(out.size.w, 0);
	assert.equal(out.size.h, 0);
});

test("SetStencilBuffer (Video.cpp:116–119)", () => {
	const v = new Video();
	const s = mkBuf(4, 4);
	v.setStencilBuffer(s);
	assert.equal(v.stencilBuffer, s);
});

// ── display / screen clip / fullscreen ──────────────────────────────────────

test("CreateDisplay sets bpp/screenSize + fullscreen (Video.cpp:39–52)", () => {
	const v = new Video({ createDriverDisplay: () => 0, setFullscreenMode: () => true });
	const ret = v.createDisplay({ w: 640, h: 480 }, 32, true, "title", false);
	assert.equal(ret, 0);
	assert.equal(v.bpp, 32);
	assert.equal(v.screenSize.w, 640);
	assert.equal(v.getFullscreenMode(), true);
});

test("CreateDisplay copies the size and reports a missing or failing driver", () => {
	const calls = [];
	const size = { w: 640, h: 480 };
	const v = new Video({
		createDriverDisplay: (title, vsync) => {
			calls.push([title, vsync]);
			return 0;
		},
	});
	assert.equal(v.createDisplay(size, 32, false, "Game", true), 0);
	size.w = 1;
	assert.equal(v.screenSize.w, 640);
	assert.deepEqual(calls, [["Game", true]]);
	const missing = new Video();
	assert.equal(missing.createDisplay({ w: 100, h: 100 }, 32, false, "", false), -1);
	assert.equal(missing.screenClip.w, 0, "a failed creation does not establish the screen clip");
	assert.equal(
		new Video({ createDriverDisplay: () => -1 }).createDisplay(
			{ w: 1, h: 1 },
			32,
			false,
			"",
			false,
		),
		-1,
	);
	assert.equal(new Video().init(), -1);
	assert.equal(new Video({ init: () => 0 }).init(), 0);
	assert.equal(new Video({ init: () => undefined }).init(), -1);
});

test("SetScreenClip default + intersect (Video.cpp:148–158)", () => {
	const v = new Video();
	v.screenSize = { w: 100, h: 100 };
	v.setScreenClip(null);
	assert.equal(v.screenClip.size.w, 100);
	v.setScreenClip(new Region(10, 10, 50, 50), true);
	assert.equal(v.screenClip.size.w, 50, "intersect with screen");
	v.setScreenClip(new Region(0, 0, 200, 200), false);
	assert.equal(v.screenClip.size.w, 200, "toScreen=false replaces");
});

test("SetScreenClip copies its input and reset restores the screen extent", () => {
	const v = new Video();
	v.screenSize = { w: 100, h: 80 };
	const clip = new Region(-10, 5, 140, 90);
	v.setScreenClip(clip, false);
	clip.x = 55;
	clip.w = 1;
	assert.deepEqual(
		[v.screenClip.x, v.screenClip.y, v.screenClip.w, v.screenClip.h],
		[-10, 5, 140, 90],
	);
	v.setScreenClip(new Region(-10, 5, 140, 90), true);
	assert.deepEqual(
		[v.screenClip.x, v.screenClip.y, v.screenClip.w, v.screenClip.h],
		[0, 5, 100, 75],
	);
	v.setScreenClip(null);
	assert.deepEqual(
		[v.screenClip.x, v.screenClip.y, v.screenClip.w, v.screenClip.h],
		[0, 0, 100, 80],
	);
});

test("ToggleFullscreenMode / SetEventMgr / DestroyBuffers (Video.cpp:31–170)", () => {
	const v = new Video({ setFullscreenMode: () => true });
	assert.equal(v.getFullscreenMode(), false);
	v.toggleFullscreenMode();
	assert.equal(v.getFullscreenMode(), true);
	const ev = {};
	v.setEventMgr(ev);
	assert.equal(v.EvntManager, ev);
	v.buffers.push(mkBuf(1, 1));
	v.destroyBuffers();
	assert.equal(v.buffers.length, 0);
});

test("fullscreen state changes only after the video driver accepts the transition", () => {
	const calls = [];
	let accept = false;
	const v = new Video({
		setFullscreenMode: (enabled) => {
			calls.push(enabled);
			return accept;
		},
	});
	assert.equal(v.toggleFullscreenMode(), false);
	assert.equal(v.getFullscreenMode(), false);
	accept = true;
	assert.equal(v.toggleFullscreenMode(), true);
	assert.equal(v.getFullscreenMode(), true);
	accept = false;
	assert.equal(v.toggleFullscreenMode(), false);
	assert.equal(v.getFullscreenMode(), true);
	assert.deepEqual(calls, [true, true, false]);
	assert.equal(new Video().toggleFullscreenMode(), false);
});

// ── color flags / pixel sum ─────────────────────────────────────────────────

test("ApplyFlagsForColor halftrans + color-mod (Video.cpp:267–291)", () => {
	const { color, flags } = applyFlagsForColor(
		new Color(10, 20, 30, 255),
		BlitFlags.HALFTRANS | BlitFlags.COLOR_MOD,
	);
	assert.equal(color.a, 128, "halftrans → 128");
	assert.ok(flags & BlitFlags.MOD, "color-mod → MOD");
	assert.equal(flags & BlitFlags.HALFTRANS, 0, "handled flags cleared");
	assert.equal(flags & BlitFlags.COLOR_MOD, 0);
});

test("SpriteGetPixelSum averages a ratio block (Video.cpp:243–265)", () => {
	const v = new Video();
	// 2x2 sprite: pixels 10,20,30,40 → average 25
	const pixels = new Map([
		["0,0", 10],
		["1,0", 20],
		["0,1", 30],
		["1,1", 40],
	]);
	const sprite = { getPixel: (p) => new Color(pixels.get(`${p.x},${p.y}`), 0, 0, 255) };
	const sum = v.spriteGetPixelSum(sprite, 0, 0, 2);
	// Gamma-correct averaging (Video.cpp:243–265): Gamma22toGamma10 → mean →
	// Gamma10toGamma22; the naive mean (25) is not the upstream law.
	assert.equal(sum.r, 21);
	assert.equal(sum.a, 255);
});
