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
