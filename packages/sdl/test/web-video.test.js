// SDL's video on a canvas, without a real page.
// SPDX-License-Identifier: Zlib
import assert from "node:assert/strict";
import test from "node:test";
import { createCanvasSDL, measureRefreshRate } from "@gemrb-js/sdl/web";

test("measureRefreshRate: median rAF interval, 0 when rAF is missing or stalls", async () => {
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

test("a canvas becomes SDL's window, and a second start leaves one listener on it", async (t) => {
	t.mock.method(console, "error", () => {}); // no refresh rate here
	const listeners = new Set();
	const canvas = {
		style: {},
		ownerDocument: { title: "" },
		addEventListener: (type, fn) => type === "webglcontextlost" && listeners.add(fn),
		removeEventListener: (_, fn) => listeners.delete(fn),
	};
	const SDL = await createCanvasSDL(canvas, { renderer: "software" });
	assert.equal(
		await createCanvasSDL(canvas, { renderer: "software", SDL }),
		SDL,
		"the page's one SDL",
	);
	assert.equal(listeners.size, 1);
	assert.equal(SDL.SDL_Init(SDL.SDL_INIT_VIDEO), 0);
	const window = SDL.SDL_CreateWindow("Hello", 0, 0, 32, 16, 0);
	const renderer = SDL.SDL_CreateRenderer(window, -1, 0);
	assert.ok(renderer);
	assert.equal(canvas.ownerDocument.title, "Hello");
	const mode = {};
	SDL.SDL_GetCurrentDisplayMode(0, mode);
	assert.equal(mode.refresh_rate, 60, "a likely rate where none can be measured, never 0");
	SDL.SDL_ShowCursor(SDL.SDL_DISABLE);
	assert.equal(canvas.style.cursor, "none");
});

test("a lost graphics card is said, and may come back", async () => {
	const said = [];
	let lost;
	const canvas = {
		style: {},
		addEventListener: (type, fn) => (lost = type === "webglcontextlost" ? fn : lost),
	};
	await createCanvasSDL(canvas, { renderer: "software", log: (why) => said.push(why) });
	let isKept = false;
	lost({ preventDefault: () => (isKept = true) });
	assert.ok(isKept, "the browser gives it back only when asked to");
	assert.equal(said.at(-1), "WebGL context lost");
});
