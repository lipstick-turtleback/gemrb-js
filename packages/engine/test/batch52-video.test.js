// Batch 52 Video buffer management (round 428, partial): BufferFormat, the
// drawing-buffer stack (Push/Pop/Create/Destroy), stencil buffer, and
// ClippedDrawingRect. The drawing primitives / SwapBuffers are the host seam.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { BufferFormat, Region, Size, Video } from "../src/index.js";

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
	const v = new Video({ createDriverDisplay: () => 0 });
	const ret = v.createDisplay({ w: 640, h: 480 }, 32, true, "title", false);
	assert.equal(ret, 0);
	assert.equal(v.bpp, 32);
	assert.equal(v.screenSize.w, 640);
	assert.equal(v.getFullscreenMode(), true);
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

test("ToggleFullscreenMode / SetEventMgr / DestroyBuffers (Video.cpp:31–170)", () => {
	const v = new Video();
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
