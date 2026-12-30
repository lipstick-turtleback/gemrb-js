// SPDX-License-Identifier: GPL-2.0-or-later
// The WebM movies of the Enhanced Editions, without a real page.

import assert from "node:assert/strict";
import test from "node:test";

import { BufferFormat } from "@gemrb-js/engine";
import { createWebMovieFactory } from "../src/movies.js";
import { movieBuffer } from "../src/mve-movie.js";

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
	// A movie the game does not ship (IWD:EE has no death.wbm) names what is missing in
	// one line, and no element is made for a file the page would 404 on (rule 12).
	const said = [];
	const made = elements.length;
	const warn = console.warn;
	console.warn = (line) => said.push(line);
	try {
		assert.equal(await factory("NOWHERE").play(), false);
	} finally {
		console.warn = warn;
	}
	assert.deepEqual(said, ["Movie NOWHERE: the game has no movies/nowhere.wbm"]);
	assert.equal(elements.length, made, "no video element for it");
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

test("Stop aborts the element and counts as a played movie (MoviePlayer.cpp:96–101, Interface.cpp:1999)", async () => {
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

test("a film that is only in an MVE file is decoded by the engine's own player (MVEMOVIE-1)", async () => {
	const elements = [];
	const ownerDocument = new EventTarget();
	ownerDocument.createElement = (kind) =>
		Object.assign(new EventTarget(), {
			kind,
			style: {},
			focus() {},
			remove() {
				this.removed = true;
			},
		});
	const canvas = { ownerDocument, parentElement: { append: (element) => elements.push(element) } };
	const asked = [];
	const factory = createWebMovieFactory(
		canvas,
		{ existsSync: () => false },
		new AbortController().signal,
		() => 100,
		{
			readArchived: () => null,
			readMVE: (ref) => {
				asked.push(ref);
				return new Uint8Array(64); // no film: refused by the player, not by the browser
			},
		},
	);
	assert.equal(await factory("WOTC").play(), false);
	assert.deepEqual(asked, ["WOTC"]);
	assert.deepEqual(
		elements.map(({ kind, removed }) => [kind, removed]),
		[["canvas", true]],
	);
});

test("the pictures of an MVE film: RGB555, a palette, and YV12", () => {
	const drawn = [];
	const context = {
		createImageData: (width, height) => ({
			width,
			height,
			data: new Uint8ClampedArray(width * height * 4),
		}),
		putImageData: ({ data }) => drawn.push([...data]),
	};
	const size = { width: 2, height: 1 };
	movieBuffer(context, { ...size, format: BufferFormat.RGB555 }).copyPixels(
		null,
		Uint16Array.of(0x7fff, 0x7c00),
		4,
	);
	assert.deepEqual(drawn.pop(), [255, 255, 255, 255, 255, 0, 0, 255]);

	const palette = { getColorAt: (i) => ({ r: i, g: 2 * i, b: 3 * i }) };
	movieBuffer(context, { ...size, format: BufferFormat.RGBPAL8 }).copyPixels(
		null,
		Uint8Array.of(0, 10),
		2,
		palette,
	);
	assert.deepEqual(drawn.pop(), [0, 0, 0, 255, 10, 20, 30, 255]);

	const gray = Uint8Array.of(128);
	const yuv = movieBuffer(context, { ...size, format: BufferFormat.YV12 });
	yuv.copyPixels(null, Uint8Array.of(16, 235), 2, gray, 1, gray, 1);
	assert.deepEqual(drawn.pop(), [0, 0, 0, 255, 255, 255, 255, 255]);
	yuv.copyPixels(null, Uint8Array.of(81, 81), 2, Uint8Array.of(240), 1, Uint8Array.of(90), 1);
	const [r, g, b] = drawn.pop();
	assert.ok(r > 250 && g < 5 && b < 5, `red stays red, not blue: ${[r, g, b]}`);
});
