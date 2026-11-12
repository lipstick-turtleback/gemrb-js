// Browser VideoService (platform-interface raster seam) against a recording
// canvas mock — verifies the contract calls without a real DOM.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { createVideoService } from "../src/video.js";

function fakeCanvas(w = 64, h = 48) {
	const calls = [];
	const ctx = {
		fillStyle: "",
		strokeStyle: "",
		font: "",
		putImageData: (...a) => calls.push(["putImageData", ...a]),
		drawImage: (...a) => calls.push(["drawImage", ...a]),
		fillRect: (...a) => calls.push(["fillRect", ...a]),
		beginPath: () => calls.push(["beginPath"]),
		moveTo: (...a) => calls.push(["moveTo", ...a]),
		lineTo: (...a) => calls.push(["lineTo", ...a]),
		stroke: () => calls.push(["stroke"]),
		fillText: (...a) => calls.push(["fillText", ...a]),
		save: () => calls.push(["save"]),
		restore: () => calls.push(["restore"]),
		rect: (...a) => calls.push(["rect", ...a]),
		clip: () => calls.push(["clip"]),
	};
	return { width: w, height: h, getContext: () => ctx, calls };
}

// Minimal ImageData/document stand-ins (Node has no DOM).
class FakeImageData {
	constructor(data, width, height) {
		this.data = data;
		this.width = width;
		this.height = height;
	}
}

test("VideoService: createCanvas returns an RGBA surface", () => {
	const v = createVideoService(fakeCanvas());
	const s = v.createCanvas(8, 4);
	assert.equal(s.width, 8);
	assert.equal(s.height, 4);
	assert.equal(s.data.length, 8 * 4 * 4);
});

test("VideoService: blit uploads the surface via putImageData", () => {
	globalThis.ImageData = FakeImageData;
	const canvas = fakeCanvas();
	const v = createVideoService(canvas);
	const s = v.createCanvas(2, 2);
	v.blit(s, 5, 7);
	assert.equal(canvas.calls[0][0], "putImageData");
	assert.equal(canvas.calls[0][2], 5);
	assert.equal(canvas.calls[0][3], 7);
	delete globalThis.ImageData;
});

test("VideoService: fillRect/drawLine/drawText issue canvas calls", () => {
	const canvas = fakeCanvas();
	const v = createVideoService(canvas);
	v.fillRect(1, 2, 3, 4, 0xff0000ff);
	v.drawLine(0, 0, 10, 10, 0x00ff00ff);
	v.drawText("hi", 4, 5, { color: 0xffffffff });
	const kinds = canvas.calls.map((c) => c[0]);
	assert.ok(kinds.includes("fillRect"));
	assert.ok(kinds.includes("moveTo") && kinds.includes("lineTo") && kinds.includes("stroke"));
	assert.ok(kinds.includes("fillText"));
});

test("VideoService: screenSize reflects the canvas", () => {
	const v = createVideoService(fakeCanvas(320, 200));
	assert.deepEqual(v.screenSize(), { w: 320, h: 200 });
});

test("VideoService: setClip wraps save/rect/clip and restore", () => {
	const canvas = fakeCanvas();
	const v = createVideoService(canvas);
	v.setClip({ x: 0, y: 0, w: 10, h: 10 });
	v.setClip(null);
	const kinds = canvas.calls.map((c) => c[0]);
	assert.ok(kinds.includes("save") && kinds.includes("clip") && kinds.includes("restore"));
});
