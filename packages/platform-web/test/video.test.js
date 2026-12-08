// Browser VideoService (platform-interface raster seam) against a recording
// canvas mock — verifies the contract calls without a real DOM.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	canvasMouseCapture,
	createVideoService,
	createWebMovieFactory,
	fitCanvasToStage,
	setCanvasFullscreen,
} from "../src/video.js";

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

test("fullscreen requests use the canvas parent and its document", async () => {
	const calls = [];
	const parent = { requestFullscreen: async () => calls.push("enter") };
	const ownerDocument = { fullscreenElement: null, exitFullscreen: async () => calls.push("exit") };
	const canvas = { parentElement: parent, ownerDocument };
	assert.equal(setCanvasFullscreen(canvas, true), true);
	ownerDocument.fullscreenElement = parent;
	assert.equal(setCanvasFullscreen(canvas, false), true);
	assert.deepEqual(calls, ["enter", "exit"]);
});

test("WebM playback streams the source and releases the video on end or teardown", async () => {
	const controller = new AbortController();
	const paths = [];
	const elements = [];
	const ownerDocument = new EventTarget();
	ownerDocument.createElement = () =>
		Object.assign(new EventTarget(), {
			style: {},
			focus() {},
			play: async () => {},
			pause() {},
			load() {},
			removeAttribute() {
				this.src = "";
			},
			remove() {
				this.removed = true;
			},
		});
	const canvas = {
		ownerDocument,
		parentElement: { append: (element) => elements.push(element) },
	};
	const factory = createWebMovieFactory(
		canvas,
		{
			mediaUrl: (path) => {
				paths.push(path);
				return `/game/${path}`;
			},
		},
		controller.signal,
		() => 50,
	);
	assert.ok(factory("../outside") === null);
	const playback = factory("INTRO").play();
	assert.equal(elements[0].src, "/game/movies/intro.wbm");
	assert.equal(elements[0].volume, 0.5);
	elements[0].dispatchEvent(new Event("ended"));
	assert.equal(await playback, true);
	assert.equal(elements[0].src, "");
	assert.equal(elements[0].removed, true);
	const second = factory("LOGO").play();
	controller.abort();
	assert.equal(await second, false);
	assert.equal(elements[1].removed, true);
	assert.deepEqual(paths, ["movies/intro.wbm", "movies/logo.wbm"]);
});

test("fitting the viewport letterboxes without resetting the fixed framebuffer", () => {
	const canvas = Object.freeze({ width: 1024, height: 768, style: {} });
	fitCanvasToStage(canvas, { clientWidth: 1400, clientHeight: 600 });
	assert.deepEqual(canvas.style, { width: "800px", height: "600px" });
	fitCanvasToStage(canvas, { clientWidth: 512, clientHeight: 600 });
	assert.deepEqual(canvas.style, { width: "512px", height: "384px" });
});

test("SDL_CaptureMouse maps to pointer capture of the latest press (SDL20Video.cpp:1112, EventMgr.cpp:259-274)", () => {
	const calls = [];
	const canvas = Object.assign(new EventTarget(), {
		captured: null,
		setPointerCapture(id) {
			calls.push(["set", id]);
			this.captured = id;
		},
		hasPointerCapture(id) {
			return this.captured === id;
		},
		releasePointerCapture(id) {
			calls.push(["release", id]);
			this.captured = null;
		},
	});
	const press = (type, pointerId) =>
		canvas.dispatchEvent(Object.assign(new Event(type), { pointerId }));
	const capture = canvasMouseCapture(canvas);
	assert.equal(canvasMouseCapture(canvas), capture, "one tracker per canvas, no stacked listeners");
	const warn = console.warn;
	const warnings = [];
	console.warn = (...a) => warnings.push(a.join(" "));
	try {
		assert.equal(capture(true), false, "no press yet: refused and logged");
		assert.match(warnings[0], /before any press/);
		assert.equal(capture(false), true);
		press("pointerdown", 7);
		assert.equal(capture(true), true);
		press("pointerup", 7);
		assert.equal(capture(false), true);
		// press+release inside one frame: the engine's capture arrives after the lift
		press("pointerdown", 9);
		press("pointerup", 9);
		assert.equal(capture(true), true);
		assert.equal(capture(false), true);
		canvas.setPointerCapture = () => {
			throw new Error("NotFoundError");
		};
		press("pointerdown", 11);
		assert.equal(capture(true), false, "a browser refusal is a logged failure");
		assert.match(warnings[1], /capture change failed true 11 NotFoundError/);
	} finally {
		console.warn = warn;
	}
	assert.deepEqual(calls, [
		["set", 7],
		["release", 7],
	]);
});

test("measureRefreshRate: median rAF interval, 0 when rAF is missing or stalls", async () => {
	const { measureRefreshRate } = await import("../src/sdl-video.js");
	let t = 0;
	const raf = (cb) =>
		setImmediate(() => {
			t += 1000 / 60;
			cb(t);
		});
	assert.equal(await measureRefreshRate(raf, 1000), 60);
	assert.equal(await measureRefreshRate(undefined), 0);
	const warn = console.warn;
	console.warn = () => {};
	try {
		assert.equal(await measureRefreshRate(() => {}, 5), 0, "stalled rAF resolves at the bound");
	} finally {
		console.warn = warn;
	}
});

/** A canvas whose document makes <video> elements a recording EventTarget (as above). */
function movieCanvas() {
	const elements = [];
	const ownerDocument = new EventTarget();
	ownerDocument.createElement = () =>
		Object.assign(new EventTarget(), {
			style: {},
			focus() {},
			play: async () => {},
			pause() {},
			load() {},
			removeAttribute() {
				this.src = "";
			},
			remove() {
				this.removed = true;
			},
		});
	const canvas = { ownerDocument, parentElement: { append: (el) => elements.push(el) } };
	return { canvas, elements };
}

test("the browser movie player is a MoviePlayer: IsPlaying tracks playback (MoviePlayer.cpp:36–39,56)", async () => {
	const { canvas, elements } = movieCanvas();
	const player = createWebMovieFactory(
		canvas,
		{ mediaUrl: () => "/game/movies/intro.wbm" },
		new AbortController().signal,
		() => 50,
	)("INTRO");
	const { MoviePlayer } = await import("@grb/engine");
	assert.ok(player instanceof MoviePlayer, "the codec seam is the ported class, not a bare object");
	assert.equal(player.isPlayingNow(), false); // MoviePlayer.h:68
	const playback = player.play();
	assert.equal(player.isPlayingNow(), true); // :56 — Interface::PlayingMovie (:4278) answers true
	elements[0].dispatchEvent(new Event("ended"));
	assert.equal(await playback, true);
	assert.equal(player.isPlayingNow(), false); // the loop exited
});

test("Stop aborts the element and counts as a played movie (MoviePlayer.cpp:96–101, Interface.cpp:1994)", async () => {
	const { canvas, elements } = movieCanvas();
	const player = createWebMovieFactory(
		canvas,
		{ mediaUrl: () => "/game/movies/intro.wbm" },
		new AbortController().signal,
		() => 50,
	)("INTRO");
	const playback = player.play();
	player.stop(); // Interface::StopMovie (:1994)
	assert.equal(await playback, true, "a skipped movie is not a failed one (:2244)");
	assert.equal(player.isPlayingNow(), false);
	assert.equal(elements[0].removed, true);
});

test("movie controls: 's' toggles subtitles, any other key or a press stops (MoviePlayer.cpp:128–141)", async () => {
	const { canvas, elements } = movieCanvas();
	const player = createWebMovieFactory(
		canvas,
		{ mediaUrl: () => "/game/movies/intro.wbm" },
		new AbortController().signal,
		() => 50,
	)("INTRO");
	player.setSubtitles({ renderInBuffer() {} });
	const playback = player.play();
	const video = elements[0];
	const doc = canvas.ownerDocument;
	const press = (k) =>
		doc.dispatchEvent(Object.assign(new Event("keydown", { cancelable: true }), { key: k }));
	press("s"); // subtitles on
	assert.equal(player.subtitlesEnabled(), true);
	press("s"); // and off
	assert.equal(player.subtitlesEnabled(), false);
	press("x"); // any other key stops the movie
	assert.equal(await playback, true);
	assert.equal(player.isPlayingNow(), false);
	assert.equal(video.removed, true);
});

test("a press on the picture stops the movie (MoviePlayer.h:116–120)", async () => {
	const { canvas, elements } = movieCanvas();
	const player = createWebMovieFactory(
		canvas,
		{ mediaUrl: () => "/game/movies/intro.wbm" },
		new AbortController().signal,
		() => 50,
	)("INTRO");
	const playback = player.play();
	elements[0].dispatchEvent(new Event("pointerdown", { cancelable: true }));
	assert.equal(await playback, true);
	assert.equal(player.isPlayingNow(), false);
});
