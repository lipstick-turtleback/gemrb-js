// Window scale-buffer law pins — Window.cpp:130–148, 158–168, 170–178, 191–213, 712–736.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { DebugMode, setDebugMode } from "@gemrb-js/formats/core/Debug.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Window } from "../src/core/GUI/Window.js";

function videoStub() {
	const buffers = [];
	const pushed = [];
	const blits = [];
	return {
		buffers,
		pushed,
		blits,
		createBuffer(r, fmt) {
			const buf = { rect: new Region(r.x, r.y, r.w, r.h), format: fmt, origin: null };
			buf.setOrigin = (p) => {
				buf.origin = p;
			};
			buffers.push(buf);
			return buf;
		},
		pushDrawingBuffer: (b) => pushed.push(b),
		popDrawingBuffer: () => pushed.pop(),
		destroyBuffer() {}, // Video.cpp:84–97 — the stub owns no real buffers
		blitVideoBufferFully: (b, flags) => blits.push([b, flags]),
		drawRect: (rgn, color, fill, flags) => blits.push(["rect", rgn, flags]),
	};
}

function windowStub(video) {
	const win = new Window(new Region(100, 200, 400, 300));
	win.video = video;
	win.recreateBuffer();
	return win;
}

test("RecreateBuffer recreates the scale buffer with force (:144, :718–736)", () => {
	const video = videoStub();
	const win = windowStub(video);
	assert.equal(win.backBuffer.rect.w, 400);
	assert.equal(win.scaleBuffer, null, "100% keeps no scale buffer (:726–728)");

	win.scale = 50;
	win.recreateBuffer();
	assert.equal(win.scaleBuffer.rect.w, 200, ":730 rect.Scale(50)");
	assert.equal(win.scaleBuffer.rect.h, 150);
	assert.equal(win.scaleBuffer.rect.x, 200, "Scale re-centres the origin (Region.cpp:249–252)");
});

test("UseScaleBuffer only rebuilds on a real percent change (:720–722)", () => {
	const video = videoStub();
	const win = windowStub(video);
	win.useScaleBuffer(100, false);
	assert.equal(win.scaleBuffer, null);
	win.useScaleBuffer(75, false);
	const first = win.scaleBuffer;
	win.useScaleBuffer(75, false);
	assert.equal(win.scaleBuffer, first, "same percent: no recreate");
	win.useScaleBuffer(75, true);
	assert.notEqual(win.scaleBuffer, first, "force rebuilds (:720)");
	win.dropScaleBuffer();
	assert.equal(win.scale, 100);
	assert.equal(win.scaleBuffer, null);
});

test("WillDraw pushes both buffers; DidDraw composes the scale buffer (:170–178, :206–209)", () => {
	const video = videoStub();
	const win = windowStub(video);
	win.useScaleBuffer(50, true);
	win.willDraw(video);
	assert.deepEqual(video.pushed.length, 2, "back buffer then scale buffer");
	assert.equal(video.pushed[1], win.scaleBuffer);
	assert.equal(win.scaleBuffer.origin.x, 100, ":176 SetOrigin(frame.origin)");
	win.didDraw(video, win.frame, win.frame);
	assert.equal(video.blits.length, 1, "scale blit onto the back buffer");
	assert.equal(video.blits[0][0], win.scaleBuffer);
});

test("DebugMode::WINDOWS outlines focus/hover/tracking on the HUD (:192–205)", () => {
	const video = videoStub();
	video.setScreenClip = () => {};
	const win = windowStub(video);
	win.manager = { drawHUD: () => ({ pushed: true, [Symbol.dispose]: () => {} }) };
	const view = {
		frame: { x: 0, y: 0, w: 50, h: 20 },
		convertRegionToScreen: (r) => new Region(100 + r.x, 200 + r.y, r.w, r.h),
	};
	win.focused = view;
	win.hoverView = view;
	win.trackingView = view;
	setDebugMode(DebugMode.WINDOWS);
	try {
		win.didDraw(video, win.frame, win.frame);
		assert.equal(video.blits.length, 3);
		assert.equal(video.blits[0][1].w, 50, "focus outline full size");
		assert.equal(video.blits[1][1].w, 40, "hover shrinks by 5 per side (:202–204)");
		assert.equal(video.blits[2][1].w, 30, "tracking shrinks by 10 per side");
	} finally {
		setDebugMode(DebugMode.NONE);
	}
});

test("Disabled draw darkens the scaled size (:162–164)", () => {
	const video = videoStub();
	const win = windowStub(video);
	win.setDisabled(true);
	win.useScaleBuffer(50, true);
	win.drawAfterSubviews(video);
	const [, rgn] = video.blits[0];
	assert.equal(rgn.w, 200, "dark rect covers the scale buffer size");
});
