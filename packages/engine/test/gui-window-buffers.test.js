// Window back-buffer lifetime: upstream's VideoBufferPtr deleter is Video::DestroyBuffer
// (Video.cpp:71–97), so a window frees its buffer when RecreateBuffer reassigns it and
// when DestroyClosedWindows deletes the window (WindowManager.cpp:111–124).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Video } from "../src/core/Video/Video.js";
import { Region, WindowFlags, WindowManager } from "../src/index.js";

test("window buffers are destroyed on recreate and when a closed window is deleted", () => {
	const destroyed = [];
	const video = new Video({
		newVideoBuffer: (r, fmt) => ({ r, fmt, setOrigin() {} }),
		destroyVideoBuffer: (b) => destroyed.push(b),
	});
	const windows = new WindowManager({});
	const win = windows.createWindow(0, new Region(0, 0, 40, 30));
	win.video = video;
	win.recreateBuffer();
	const first = win.backBuffer;
	assert.equal(video.buffers.length, 1);
	// a size change recreates: the old buffer goes (shared_ptr reassignment)
	win.setFrame(new Region(0, 0, 50, 30));
	assert.deepEqual(destroyed, [first]);
	assert.equal(video.buffers.length, 1);
	// close + DestroyClosedWindows: ~Window frees the remaining buffer
	win.setFlags(WindowFlags.DestroyOnClose, 1);
	win.close();
	assert.equal(video.buffers.length, 1, "queued, not deleted yet (a callback may run)");
	windows.destroyClosedWindows();
	assert.equal(video.buffers.length, 0);
	assert.equal(destroyed.length, 2);
});

test("offscreen window draws preserve the presentation targets", () => {
	const video = new Video({
		newVideoBuffer: (rect) => ({ rect, setOrigin() {}, clear() {} }),
	});
	video.screenSize = { w: 100, h: 100 };
	video.setScreenClip(new Region(0, 0, 100, 100));
	const manager = new WindowManager();
	const win = manager.createWindow(0, new Region(0, 0, 30, 30));

	assert.ok(win.drawWithoutComposition(video) === win.backBuffer);
	assert.ok(win.backBuffer);
	assert.equal(video.drawingBuffers.length, 0, "an isolated screenshot target is not presented");
	assert.ok(video.drawingBuffer === null);

	const lower = video.createBuffer(new Region(0, 0, 100, 100));
	const top = video.createBuffer(new Region(0, 0, 100, 100));
	video.pushDrawingBuffer(lower);
	video.pushDrawingBuffer(top);
	win.setVisible(false);
	win.drawWithoutComposition(video);
	assert.equal(video.drawingBuffers.length, 2, "an invisible window did not push a target");
	assert.ok(video.drawingBuffer === top);

	win.setVisible(true);
	win.drawWithoutComposition(video);
	assert.equal(video.drawingBuffers.length, 2, "the visible window popped its own target");
	assert.ok(video.drawingBuffer === top);
	manager.dispose();
	video.dispose();
});

test("a failed CHU back-buffer allocation leaves the underlying layer untouched", () => {
	const video = new Video({ newVideoBuffer: () => null });
	video.screenSize = { w: 100, h: 100 };
	video.setScreenClip(new Region(0, 0, 100, 100));
	const manager = new WindowManager();
	const win = manager.createWindow(0, new Region(0, 0, 30, 30));
	let draws = 0;
	win.drawSelf = () => {
		draws++;
	};
	const previous = {};
	video.pushDrawingBuffer(previous);
	assert.ok(win.drawWithoutComposition(video) === null);
	assert.equal(draws, 0);
	assert.ok(video.drawingBuffer === previous);
	assert.equal(video.screenClip.w, 100);
	manager.dispose();
});
