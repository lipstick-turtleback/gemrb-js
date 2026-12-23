// SPDX-License-Identifier: GPL-2.0-or-later
// Pixel density (docs/engine/plans/retina-plan.md): the window and its targets hold more real
// pixels than the engine asked for, and every size the engine sees stays its own.
import assert from "node:assert/strict";
import test from "node:test";
import { createSDL, densePixelsOf, setDensePixels } from "../src/index.js";
import { averagePixels, createWebGLBackend, repeatPixels } from "../src/render/webgl.js";

/** A WebGL2 context that records its calls; every constant is its own name. */
function fakeGL() {
	const calls = [];
	const answers = { getParameter: 4096, checkFramebufferStatus: "FRAMEBUFFER_COMPLETE" };
	const gl = new Proxy(
		{},
		{
			get(_t, name) {
				if (typeof name !== "string") return undefined;
				if (/^[A-Z0-9_]+$/.test(name)) return name;
				return (...args) => {
					calls.push([name, ...args]);
					if (name === "readPixels") args[6].fill(8);
					if (name.startsWith("get") || name.startsWith("check")) return answers[name] ?? 1;
					return { name };
				};
			},
		},
	);
	return { gl, calls, last: (name) => calls.findLast((c) => c[0] === name) };
}

function setup(density) {
	const { gl, last } = fakeGL();
	const canvas = { width: 0, height: 0, getContext: () => gl };
	const SDL = createSDL({
		log() {},
		now: () => 0,
		canvas,
		density,
		createWebGLBackend,
		backend: "webgl",
	});
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_VIDEO);
	const win = SDL.SDL_CreateWindow("t", 0, 0, 20, 10, 0);
	return { SDL, canvas, last, r: SDL.SDL_CreateRenderer(win, -1, 0) };
}

test("a dense window has more pixels, and the renderer still reports the engine's size", () => {
	const { SDL, canvas, r, last } = setup(2);
	assert.deepEqual([canvas.width, canvas.height], [40, 20]);
	assert.equal(SDL.pixelDensity, 2);
	const target = SDL.SDL_CreateTexture(
		r,
		SDL.SDL_PIXELFORMAT_ABGR8888,
		SDL.SDL_TEXTUREACCESS_TARGET,
		6,
		4,
	);
	assert.deepEqual(last("texImage2D").slice(4, 6), [12, 8], "a target is dense");
	assert.deepEqual([target.w, target.h], [6, 4]);
	const out = new Uint8Array(3 * 2 * 4);
	SDL.SDL_SetRenderTarget(r, target);
	const area = { x: 1, y: 1, w: 3, h: 2 };
	SDL.SDL_RenderReadPixels(r, area, SDL.SDL_PIXELFORMAT_ABGR8888, out, 12);
	assert.deepEqual(last("readPixels").slice(1, 5), [2, 2, 6, 4]);
	assert.equal(out[0], 8, "read back at the engine's size");
});

test("without a density nothing is multiplied", () => {
	const { SDL, canvas, r, last } = setup(undefined);
	assert.deepEqual([canvas.width, canvas.height], [20, 10]);
	SDL.SDL_CreateTexture(r, SDL.SDL_PIXELFORMAT_ABGR8888, SDL.SDL_TEXTUREACCESS_TARGET, 6, 4);
	assert.deepEqual(last("texImage2D").slice(4, 6), [6, 4]);
});

test("a texture shows the denser twin of its pixels, also after a refresh through a conversion", () => {
	const { SDL, r, last } = setup(2);
	const pixels = new Uint8Array(2 * 1 * 4);
	const dense = new Uint8Array(4 * 2 * 4).fill(9);
	setDensePixels(pixels, 2, dense);
	const masks = [0xff, 0xff00, 0xff0000, 0xff000000];
	const surface = SDL.SDL_CreateRGBSurfaceFrom(pixels, 2, 1, 32, 8, ...masks);
	const texture = SDL.SDL_CreateTextureFromSurface(r, surface);
	assert.deepEqual(last("texImage2D").slice(4, 6), [4, 2]);
	assert.equal(last("texImage2D").at(-1), dense);
	assert.deepEqual([texture.w, texture.h], [2, 1], "the size stays the caller's");
	const copy = SDL.SDL_ConvertSurfaceFormat(surface, SDL.SDL_PIXELFORMAT_ARGB8888, 0);
	assert.equal(densePixelsOf(copy.pixels).pixels, dense);
	assert.equal(SDL.SDL_UpdateTexture(texture, null, copy.pixels, copy.pitch), 0);
	assert.equal(last("texImage2D").at(-1), dense);
});

test("averaging a repeated picture gives it back", () => {
	const picture = Uint8Array.from({ length: 3 * 2 * 4 }, (_, i) => i * 7);
	assert.deepEqual(averagePixels(repeatPixels(picture, 3, 2, 2), 3, 2, 2), picture);
	assert.equal(averagePixels(picture, 3, 2, 1), picture);
});
