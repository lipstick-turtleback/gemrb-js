// Batch 52 Video base-class laws (verified r1280): buffer management, clipping,
// display/input forwarding, drawing wrappers, pixel summation and frame pacing.
// Native drawing primitives remain the host video-driver seam.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	applyFlagsForColor,
	BlitFlags,
	BufferFormat,
	Color,
	Point,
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

test("Video constructor initializes gamma tables and base state (Video.cpp:17–24, Video.h:70–89)", () => {
	const services = {};
	const video = new Video(services);
	assert.equal(video.services, services);
	assert.equal(video.lastTime, 0);
	assert.equal(video.EvntManager, null);
	assert.deepEqual(video.screenClip, new Region());
	assert.deepEqual(video.screenSize, { w: 0, h: 0 });
	assert.equal(video.bpp, 0);
	assert.equal(video.fullscreen, false);
	assert.deepEqual(video.buffers, []);
	assert.deepEqual(video.drawingBuffers, []);
	assert.equal(video.drawingBuffer, null);
	assert.equal(video.stencilBuffer, null);
	assert.equal(video.Gamma10toGamma22.length, 256);
	assert.equal(video.Gamma22toGamma10.length, 256);
	for (let i = 0; i < 256; i++) {
		assert.equal(video.Gamma22toGamma10[i], Math.floor(0.5 + (i / 255) ** 2.2 * 255));
		assert.equal(video.Gamma10toGamma22[i], Math.floor(0.5 + (i / 255) ** (1 / 2.2) * 255));
	}
});

test("Video buffer creation and destruction preserve host lifetime contracts (Video.cpp:31–97)", () => {
	const calls = [];
	const first = {};
	const second = {};
	const services = {
		newVideoBuffer(region, format) {
			assert.equal(this, services);
			calls.push(["new", region, format]);
			return calls.length === 1 ? first : second;
		},
		destroyVideoBuffer(buffer) {
			assert.equal(this, services);
			calls.push(["destroy", buffer]);
		},
	};
	const video = new Video(services);
	const region = new Region(1, 2, 3, 4);
	assert.equal(video.createBuffer(region), first);
	assert.equal(video.createBuffer(region, BufferFormat.RGBA8888), second);
	assert.deepEqual(calls.slice(0, 2), [
		["new", region, BufferFormat.DISPLAY],
		["new", region, BufferFormat.RGBA8888],
	]);
	video.pushDrawingBuffer(first);
	video.pushDrawingBuffer(first);
	video.destroyBuffer(first);
	assert.deepEqual(video.drawingBuffers, [first], "only the first pushed occurrence is removed");
	assert.deepEqual(video.buffers, [second]);
	assert.deepEqual(calls[2], ["destroy", first]);
	video.dispose();
	assert.deepEqual(calls[3], ["destroy", second]);
	assert.deepEqual(video.buffers, []);

	const disposed = [];
	const disposable = { dispose: () => disposed.push(disposable) };
	const fallback = new Video();
	fallback.buffers.push(disposable);
	fallback.dispose();
	assert.deepEqual(disposed, [disposable]);
	assert.deepEqual(fallback.buffers, []);
	assert.equal(new Video({ newVideoBuffer: () => null }).createBuffer(region), null);
});

test("GetScreenClip returns the live clip and SetEventMgr accepts null (Video.cpp:165–170, Video.h:196)", () => {
	const video = new Video();
	video.screenSize = { w: 100, h: 80 };
	video.setScreenClip(new Region(1, 2, 30, 40));
	assert.equal(video.getScreenClip(), video.screenClip);
	const manager = {};
	video.setEventMgr(manager);
	assert.equal(video.EvntManager, manager);
	video.setEventMgr(null);
	assert.equal(video.EvntManager, null);
});

test("Video input display and refresh methods preserve host receivers arguments and results (Video.h:118–198)", () => {
	const calls = [];
	const services = {
		setWindowTitle(title) {
			assert.equal(this, services);
			calls.push(["setWindowTitle", title]);
		},
		toggleGrabInput() {
			assert.equal(this, services);
			calls.push(["toggleGrabInput"]);
			return true;
		},
		captureMouse(enabled) {
			assert.equal(this, services);
			calls.push(["captureMouse", enabled]);
		},
		startTextInput() {
			assert.equal(this, services);
			calls.push(["startTextInput"]);
		},
		stopTextInput() {
			assert.equal(this, services);
			calls.push(["stopTextInput"]);
		},
		inTextInput() {
			assert.equal(this, services);
			calls.push(["inTextInput"]);
			return true;
		},
		touchInputEnabled() {
			assert.equal(this, services);
			calls.push(["touchInputEnabled"]);
			return false;
		},
		configurePointer(speed, accel, left, right) {
			assert.equal(this, services);
			calls.push(["configurePointer", speed, accel, left, right]);
		},
		setGamma(brightness, contrast) {
			assert.equal(this, services);
			calls.push(["setGamma", brightness, contrast]);
		},
		getDisplayRefreshRate() {
			assert.equal(this, services);
			calls.push(["getDisplayRefreshRate"]);
			return 75;
		},
		getVirtualRefreshCap() {
			assert.equal(this, services);
			calls.push(["getVirtualRefreshCap"]);
			return 144;
		},
	};
	const video = new Video(services);
	assert.equal(video.setWindowTitle("GemRB"), undefined);
	assert.equal(video.toggleGrabInput(), true);
	assert.equal(video.captureMouse(true), undefined);
	assert.equal(video.startTextInput(), undefined);
	assert.equal(video.stopTextInput(), undefined);
	assert.equal(video.inTextInput(), true);
	assert.equal(video.touchInputEnabled(), false);
	assert.equal(video.configurePointer(5, 6, -7, 8), undefined);
	assert.equal(video.setGamma(9, 10), undefined);
	assert.equal(video.getDisplayRefreshRate(), 75);
	assert.equal(video.getVirtualRefreshCap(), 144);
	assert.deepEqual(calls, [
		["setWindowTitle", "GemRB"],
		["toggleGrabInput"],
		["captureMouse", true],
		["startTextInput"],
		["stopTextInput"],
		["inTextInput"],
		["touchInputEnabled"],
		["configurePointer", 5, 6, -7, 8],
		["setGamma", 9, 10],
		["getDisplayRefreshRate"],
		["getVirtualRefreshCap"],
	]);
	const missing = new Video();
	assert.equal(missing.toggleGrabInput(), false);
	assert.equal(missing.inTextInput(), false);
	assert.equal(missing.touchInputEnabled(), false);
	assert.equal(missing.getDisplayRefreshRate(), 0);
	assert.equal(missing.getVirtualRefreshCap(), 0);
});

test("CreateSprite and buffer blits forward exact host arguments (Video.h:148,162–165)", () => {
	const calls = [];
	const sprite = {};
	const buffer = {};
	const point = new Point(3, 4);
	const tint = new Color(1, 2, 3, 4);
	const services = {
		createSprite(region, pixels, format) {
			assert.equal(this, services);
			calls.push(["createSprite", region, pixels, format]);
			return sprite;
		},
		blitVideoBuffer(buf, pos, flags, color) {
			assert.equal(this, services);
			calls.push(["blitVideoBuffer", buf, pos, flags, color]);
		},
		blitVideoBufferFully(buf, flags, color) {
			assert.equal(this, services);
			calls.push(["blitVideoBufferFully", buf, flags, color]);
		},
	};
	const video = new Video(services);
	const region = new Region(0, 0, 8, 9);
	const pixels = new Uint8Array(8 * 9 * 4);
	const format = {};
	assert.equal(video.createSprite(region, pixels, format), sprite);
	video.blitVideoBuffer(buffer, point, BlitFlags.BLENDED, tint);
	video.blitVideoBufferFully(buffer, BlitFlags.ADD);
	assert.deepEqual(calls[0], ["createSprite", region, pixels, format]);
	assert.deepEqual(calls[1], ["blitVideoBuffer", buffer, point, BlitFlags.BLENDED, tint]);
	assert.equal(calls[2][0], "blitVideoBufferFully");
	assert.equal(calls[2][1], buffer);
	assert.equal(calls[2][2], BlitFlags.ADD);
	assert.deepEqual(calls[2][3], new Color());
});

test("Drawing wrappers apply colour flags and preserve geometry arguments (Video.cpp:298–344)", () => {
	const calls = [];
	const services = {};
	for (const name of [
		"drawCircleImp",
		"drawEllipseImp",
		"drawLineImp",
		"drawLinesImp",
		"drawPointImp",
		"drawPointsImp",
		"drawPolygonImp",
	]) {
		services[name] = function (...args) {
			assert.equal(this, services);
			calls.push([name, args]);
		};
	}
	const video = new Video(services);
	const input = new Color(10, 20, 30, 40);
	const flags = BlitFlags.HALFTRANS | BlitFlags.COLOR_MOD | BlitFlags.BLENDED;
	const expectedFlags = BlitFlags.MOD | BlitFlags.BLENDED;
	const origin = new Point(1, 2);
	const end = new Point(3, 4);
	const rect = new Region(5, 6, 7, 8);
	const points = [origin, end];
	const polygon = {};
	video.drawCircle(origin, 9, input, flags);
	video.drawEllipse(rect, input, flags);
	video.drawLine(origin, end, input, flags);
	video.drawLines(points, input, flags);
	video.drawPoint(origin, input, flags);
	video.drawPoints(points, input, flags);
	video.drawPolygon(polygon, origin, input, true, flags);
	assert.equal(calls.length, 7);
	for (const [name, args] of calls.slice(0, 6)) {
		assert.equal(args.at(-1), expectedFlags, name);
		const color = args.at(-2);
		assert.deepEqual(color, new Color(10, 20, 30, 128), name);
		assert.notEqual(color, input, name);
	}
	assert.equal(calls[6][1].at(-1), expectedFlags);
	assert.deepEqual(calls[6][1].at(-3), new Color(10, 20, 30, 128));
	assert.notEqual(calls[6][1].at(-3), input);
	assert.deepEqual(calls[0], [
		"drawCircleImp",
		[origin, 9, new Color(10, 20, 30, 128), expectedFlags],
	]);
	assert.deepEqual(calls[1], ["drawEllipseImp", [rect, new Color(10, 20, 30, 128), expectedFlags]]);
	assert.deepEqual(calls[2], [
		"drawLineImp",
		[origin, end, new Color(10, 20, 30, 128), expectedFlags],
	]);
	assert.deepEqual(calls[3], ["drawLinesImp", [points, new Color(10, 20, 30, 128), expectedFlags]]);
	assert.deepEqual(calls[4], ["drawPointImp", [origin, new Color(10, 20, 30, 128), expectedFlags]]);
	assert.deepEqual(calls[5], [
		"drawPointsImp",
		[points, new Color(10, 20, 30, 128), expectedFlags],
	]);
	assert.deepEqual(calls[6], [
		"drawPolygonImp",
		[polygon, origin, new Color(10, 20, 30, 128), true, expectedFlags],
	]);
	assert.deepEqual(input, new Color(10, 20, 30, 40));
	video.drawPolygon(polygon, origin, input);
	assert.equal(calls[7][1][3], false, "polygon fill defaults to false");
	assert.equal(calls[7][1][4], BlitFlags.NONE);
});

test("DrawRawGeometry uses the optional driver override (Video.h:185–189)", () => {
	const calls = [];
	const services = {
		drawRawGeometry(vertices, colors, flags) {
			assert.equal(this, services);
			calls.push([vertices, colors, flags]);
		},
	};
	const video = new Video(services);
	const vertices = new Float32Array([0, 0, 1, 1]);
	const colors = [new Color(1, 2, 3, 4)];
	video.drawRawGeometry(vertices, colors, BlitFlags.BLENDED);
	assert.deepEqual(calls, [[vertices, colors, BlitFlags.BLENDED]]);
	assert.doesNotThrow(() => new Video().drawRawGeometry(vertices, colors, BlitFlags.NONE));
});

test("SpriteGetPixelSum refuses invalid ratios instead of dividing by zero (Video.cpp:246 assert)", () => {
	const video = new Video();
	const sprite = {
		getPixel() {
			throw new Error("invalid ratios must not read pixels");
		},
	};
	assert.equal(video.spriteGetPixelSum(sprite, 0, 0, 0), null);
	assert.equal(video.spriteGetPixelSum(sprite, 0, 0, -1), null);
	assert.equal(video.spriteGetPixelSum(sprite, 0, 0, 1.5), null);
});

function pacingVideo({ times, deviceCap = 0, pollResult = 0 }) {
	const calls = [];
	const services = {
		swapBuffersImp(buffers) {
			assert.equal(this, services);
			calls.push(["swap", [...buffers]]);
		},
		getVirtualRefreshCap() {
			assert.equal(this, services);
			calls.push(["cap"]);
			return deviceCap;
		},
		getMilliseconds() {
			assert.equal(this, services);
			const time = times.shift();
			calls.push(["time", time]);
			return time;
		},
		wait(ms) {
			assert.equal(this, services);
			calls.push(["wait", ms]);
		},
		pollEvents() {
			assert.equal(this, services);
			calls.push(["poll"]);
			return pollResult;
		},
	};
	return { video: new Video(services), calls };
}

test("SwapBuffers presents buffers resets drawing state and paces at 30 fps (Video.cpp:121–146)", () => {
	const { video, calls } = pacingVideo({ times: [100.9, 125.8], pollResult: 7 });
	video.screenSize = { w: 320, h: 240 };
	video.setScreenClip(new Region(1, 2, 3, 4));
	const first = {};
	const second = {};
	video.pushDrawingBuffer(first);
	video.pushDrawingBuffer(second);
	video.lastTime = 100;
	assert.equal(video.swapBuffers(), 7);
	assert.deepEqual(calls, [
		["swap", [first, second]],
		["cap"],
		["time", 100.9],
		["wait", 33],
		["time", 125.8],
		["poll"],
	]);
	assert.deepEqual(video.drawingBuffers, []);
	assert.equal(video.drawingBuffer, null);
	assert.deepEqual(video.screenClip, new Region(0, 0, 320, 240));
	assert.equal(video.lastTime, 125, "steady-clock milliseconds truncate to tick_t");
});

test("SwapBuffers clamps positive caps to the device and skips wait after a late frame (Video.cpp:128–143)", () => {
	const clamped = pacingVideo({ times: [210.9, 216.9], deviceCap: 60 });
	clamped.video.lastTime = 200;
	assert.equal(clamped.video.swapBuffers(120), 0);
	assert.deepEqual(clamped.calls, [
		["swap", []],
		["cap"],
		["time", 210.9],
		["wait", 6],
		["time", 216.9],
		["poll"],
	]);
	assert.equal(clamped.video.lastTime, 216);

	const late = pacingVideo({ times: [500.9] });
	late.video.lastTime = 400;
	assert.equal(late.video.swapBuffers(30), 0);
	assert.deepEqual(late.calls, [["swap", []], ["cap"], ["time", 500.9], ["poll"]]);
	assert.equal(late.video.lastTime, 500);
});

test("SwapBuffers adopts a device cap for nonpositive requests and never waits without a cap (Video.cpp:128–143)", () => {
	const adopted = pacingVideo({ times: [10.9, 26.9], deviceCap: 60 });
	adopted.video.swapBuffers(0);
	assert.deepEqual(adopted.calls, [
		["swap", []],
		["cap"],
		["time", 10.9],
		["wait", 6],
		["time", 26.9],
		["poll"],
	]);
	assert.equal(adopted.video.lastTime, 26);

	const uncapped = pacingVideo({ times: [50.9] });
	uncapped.video.swapBuffers(0);
	assert.deepEqual(uncapped.calls, [["swap", []], ["cap"], ["time", 50.9], ["poll"]]);
	assert.equal(uncapped.video.lastTime, 50);
});
