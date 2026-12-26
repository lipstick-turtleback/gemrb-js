// SPDX-License-Identifier: GPL-2.0-or-later
// Browser video helpers around the SDL display: viewport fitting, fullscreen, mouse
// capture, the refresh-rate probe and the EE's WebM movie player — without a real DOM.

import assert from "node:assert/strict";
import test from "node:test";

import {
	canHoldEscape,
	canvasMouseCapture,
	createWebMovieFactory,
	fitCanvasToStage,
	setCanvasFullscreen,
} from "../src/video.js";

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

test("the full screen keeps Esc for the game where the browser allows it", async () => {
	const calls = [];
	const keyboard = {
		lock: async (keys) => calls.push(["lock", ...keys]),
		unlock: () => calls.push(["unlock"]),
	};
	const enter = async (view, requestFullscreen = async () => calls.push(["enter"])) => {
		const parentElement = { requestFullscreen };
		const ownerDocument = {
			defaultView: view,
			fullscreenElement: null,
			exitFullscreen: async () => calls.push(["exit"]),
		};
		const canvas = { parentElement, ownerDocument };
		setCanvasFullscreen(canvas, true);
		await new Promise(setImmediate);
		ownerDocument.fullscreenElement = parentElement;
		setCanvasFullscreen(canvas, false);
		await new Promise(setImmediate);
		return calls.splice(0);
	};
	const view = { navigator: { keyboard } };
	assert.ok(canHoldEscape(view));
	assert.deepEqual(await enter(view), [["enter"], ["lock", "Escape"], ["exit"], ["unlock"]]);
	// Safari and Firefox have no such call, and a refused full screen must not take the key
	assert.ok(!canHoldEscape({ navigator: {} }));
	assert.deepEqual(await enter({ navigator: {} }), [["enter"], ["exit"]]);
	const refused = await enter(view, () => Promise.reject(new Error("denied")));
	assert.ok(!refused.some(([name]) => name === "lock"));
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

test("a movie is looked up in the language folder, then movies/, then the archives", async () => {
	const elements = [];
	const ownerDocument = new EventTarget();
	ownerDocument.createElement = () =>
		Object.assign(new EventTarget(), {
			style: {},
			focus() {},
			play: async () => {},
			pause() {},
			load() {},
			removeAttribute() {},
			remove() {},
		});
	const canvas = {
		ownerDocument,
		parentElement: { append: (element) => elements.push(element) },
	};
	const files = new Set(["lang/en_US/movies/intro.wbm", "movies/intro.wbm", "movies/logo.wbm"]);
	const asked = [];
	const factory = createWebMovieFactory(
		canvas,
		{ existsSync: (path) => files.has(path), mediaUrl: (path) => `/game/${path}` },
		new AbortController().signal,
		() => 100,
		{
			languagePath: () => "lang/en_US",
			readArchived: (ref) => {
				asked.push(ref);
				return ref === "OPENING" ? new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]) : null;
			},
		},
	);
	const sourceOf = async (ref) => {
		const playback = factory(ref).play();
		const { src } = elements.at(-1);
		const body = src.startsWith("blob:") ? [...(await (await fetch(src)).bytes())] : null;
		elements.at(-1).dispatchEvent(new Event("ended"));
		assert.equal(await playback, true);
		return body ?? src;
	};
	assert.equal(await sourceOf("INTRO"), "/game/lang/en_US/movies/intro.wbm");
	assert.equal(await sourceOf("LOGO"), "/game/movies/logo.wbm");
	assert.deepEqual(await sourceOf("OPENING"), [0x1a, 0x45, 0xdf, 0xa3], "read from a BIF");
	assert.deepEqual(asked, ["OPENING"], "a loose file never reads the archives");
	// A movie nobody has still names its path, so the element reports it (rule 12).
	assert.equal(await sourceOf("NOWHERE"), "/game/movies/nowhere.wbm");
});

test("the canvas fits the video mode into the stage, whatever its own size is yet", () => {
	// boot resizes the canvas only when it creates the display, so it still has the page's 640×480
	const canvas = { width: 640, height: 480, style: {} };
	const frame = { w: 1366, h: 768 };
	fitCanvasToStage(canvas, { clientWidth: 1400, clientHeight: 384 }, frame);
	const { width, height } = canvas.style;
	assert.deepEqual([width, height], ["683px", "384px"]);
	fitCanvasToStage(canvas, { clientWidth: 683, clientHeight: 600 }, frame);
	assert.deepEqual(canvas.style, { width: "683px", height: "384px", imageRendering: "auto" });
	assert.deepEqual([canvas.width, canvas.height], [640, 480], "the backing surface is not touched");
});

test("a canvas with more pixels than the screen is shrunk smoothly (SHARPSHRINK-1)", () => {
	const frame = { w: 1000, h: 500 };
	const rendering = (density, stageWidth, devicePixelRatio) => {
		const ownerDocument = { defaultView: { devicePixelRatio } };
		const canvas = { style: {}, ownerDocument };
		fitCanvasToStage(canvas, { clientWidth: stageWidth, clientHeight: 900 }, frame, density);
		return canvas.style.imageRendering;
	};
	assert.equal(rendering(1, 1000, 1), "pixelated");
	assert.equal(rendering(1, 1500, 1), "pixelated", "enlarged pixels stay hard");
	assert.equal(rendering(2, 1000, 1), "auto", "doubled text on a plain screen");
	assert.equal(rendering(2, 1000, 2), "pixelated", "one to one on a Retina screen");
	assert.equal(rendering(2, 1000, 1.5), "auto");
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
	const { MoviePlayer } = await import("@gemrb-js/engine");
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

test("a movie that may not play with sound yet plays without it, and fails for good only then", async (t) => {
	const warned = t.mock.method(console, "warn", () => {});
	const failed = t.mock.method(console, "error", () => {});
	for (const mutedWorks of [true, false]) {
		const { canvas, elements } = movieCanvas();
		const plays = [];
		const create = canvas.ownerDocument.createElement;
		canvas.ownerDocument.createElement = () => {
			const video = create();
			video.play = async () => {
				plays.push(Boolean(video.muted));
				if (video.muted && mutedWorks) return;
				throw Object.assign(new Error("no gesture"), { name: "NotAllowedError" });
			};
			return video;
		};
		const playback = createWebMovieFactory(
			canvas,
			{ mediaUrl: () => "/game/movies/intro.wbm" },
			new AbortController().signal,
			() => 50,
		)("INTRO").play();
		if (mutedWorks) {
			await new Promise((done) => setImmediate(done));
			assert.equal(elements[0].removed, undefined, "it is on screen");
			elements[0].dispatchEvent(new Event("ended"));
		}
		assert.equal(await playback, mutedWorks);
		assert.deepEqual(plays, [false, true]);
	}
	assert.equal(warned.mock.callCount(), 2);
	assert.equal(failed.mock.callCount(), 1);
});
