// SPDX-License-Identifier: GPL-2.0-or-later
// AREAFILM-1: the browser's side of the area films

import assert from "node:assert/strict";
import { test } from "node:test";
import { createWebFilms } from "../src/area-film.js";

/** A page with one video that hands out pictures when told to. */
function makePage(t) {
	const video = {
		paused: true,
		plays: 0,
		addEventListener() {},
		removeAttribute() {},
		load() {},
		play() {
			this.plays++;
			this.paused = false;
			return Promise.resolve();
		},
		pause() {
			this.paused = true;
		},
		requestVideoFrameCallback(callback) {
			this.next = callback;
		},
	};
	let made = 0;
	const saved = [globalThis.VideoFrame, globalThis.HTMLVideoElement];
	globalThis.HTMLVideoElement = class {
		requestVideoFrameCallback() {}
	};
	globalThis.VideoFrame = class {
		visibleRect = { width: 2, height: 1 };
		async copyTo(pixels) {
			pixels.fill(++made);
		}
		close() {}
	};
	t.after(() => {
		[globalThis.VideoFrame, globalThis.HTMLVideoElement] = saved;
	});
	const shutdown = new AbortController();
	const open = createWebFilms(
		(ref) => (ref === "RIVER" ? new Uint8Array(4) : null),
		{ createElement: () => video },
		shutdown.signal,
	);
	const step = async () => {
		video.next();
		await new Promise((done) => setImmediate(done));
	};
	return { video, open, step, shutdown };
}

test("each picture is given once, and the next is written to other memory", async (t) => {
	const { open, step } = makePage(t);
	const film = open("RIVER");
	assert.equal(film.read(true), null);
	await step();
	const first = film.read(true);
	assert.deepEqual([first.width, first.height, first.pixels[0]], [2, 1, 1]);
	assert.equal(film.read(true), null);
	await step();
	assert.equal(first.pixels[0], 1);
	assert.equal(film.read(true).pixels[0], 2);
	assert.equal(open("NONE"), null);
});

test("the pause holds the film, but its first picture still comes", async (t) => {
	const { video, open, step } = makePage(t);
	const film = open("RIVER");
	film.read(false);
	assert.equal(video.paused, false);
	await step();
	film.read(false);
	assert.equal(video.paused, true);
	film.read(true);
	assert.equal(video.paused, false);
});

test("a film out of view rests, and all end with the game", async (t) => {
	const { video, open, step, shutdown } = makePage(t);
	const film = open("RIVER");
	await step();
	film.read_at -= 5000;
	await step();
	assert.equal(video.paused, true);
	film.read(true);
	assert.equal(video.paused, false);
	shutdown.abort();
	assert.equal(film.closed, true);
	assert.equal(video.paused, true);
});
