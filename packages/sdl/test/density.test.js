// SPDX-License-Identifier: GPL-2.0-or-later
// Pixel density (docs/engine/plans/retina-plan.md): the window and its targets hold more real
// pixels than the engine asked for, and every size the engine sees stays its own.
import assert from "node:assert/strict";
import test from "node:test";
import { createSDL, densePixelsOf, setDensePixels } from "../src/index.js";
import {
	averagePixels,
	COPY_STYLE,
	createWebGLBackend,
	repeatPixels,
} from "../src/render/webgl.js";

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
	const { gl, last, calls } = fakeGL();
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
	return { SDL, canvas, last, calls, r: SDL.SDL_CreateRenderer(win, -1, 0) };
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

test("a black picture may bring its opacity alone (OUTLINERAM-1)", () => {
	const { SDL, r, last, calls } = setup(2);
	const pixels = new Uint8Array(3 * 1 * 4);
	const dense = new Uint8Array(6 * 2).fill(9); // rows of six bytes: not a multiple of four
	setDensePixels(pixels, 2, dense);
	const masks = [0xff, 0xff00, 0xff0000, 0xff000000];
	calls.length = 0;
	SDL.SDL_CreateTextureFromSurface(r, SDL.SDL_CreateRGBSurfaceFrom(pixels, 3, 1, 32, 12, ...masks));
	const sent = last("texImage2D");
	assert.deepEqual([sent[3], sent[4], sent[5], sent[7]], ["ALPHA", 6, 2, "ALPHA"]);
	assert.equal(sent.at(-1), dense);
	const rows = calls.filter(([name]) => name === "pixelStorei").map((call) => call[2]);
	assert.deepEqual(rows, [1, 4], "and the next picture is read as ever");
	assert.equal(SDL.SDL_RefreshDensity(r, 1), 0);
	assert.equal(last("texImage2D")[3], "RGBA8", "the plain picture keeps its four channels");
});

test("averaging a repeated picture gives it back", () => {
	const picture = Uint8Array.from({ length: 3 * 2 * 4 }, (_, i) => i * 7);
	assert.deepEqual(averagePixels(repeatPixels(picture, 3, 2, 2), 3, 2, 2), picture);
	assert.equal(averagePixels(picture, 3, 2, 1), picture);
});

test("a copy style is for loaded pictures, and a soft rim is not blended onto nothing", () => {
	const { SDL, r, last } = setup(1);
	const size = [SDL.SDL_PIXELFORMAT_ABGR8888, SDL.SDL_TEXTUREACCESS_TARGET, 6, 4];
	const scratch = SDL.SDL_CreateTexture(r, ...size);
	const masks = [0xff, 0xff00, 0xff0000, 0xff000000];
	const surface = SDL.SDL_CreateRGBSurfaceFrom(new Uint8Array(16), 2, 2, 32, 8, ...masks);
	const sprite = SDL.SDL_CreateTextureFromSurface(r, surface);
	const area = { x: 1, y: 1, w: 2, h: 2 };
	const clear = () => {
		SDL.SDL_SetRenderDrawColor(r, 0, 0, 0, 0);
		SDL.SDL_SetRenderDrawBlendMode(r, SDL.SDL_BLENDMODE_NONE);
		SDL.SDL_RenderFillRect(r, area);
	};
	const drawn = (texture) => {
		SDL.SDL_RenderCopy(r, texture, null, area);
		SDL.SDL_RenderFlush(r);
		return [last("uniform1i").at(-1), last("blendFuncSeparate")[1]];
	};
	SDL.SDL_SetRenderTarget(r, scratch);
	clear();
	assert.equal(drawn(sprite)[1], "SRC_ALPHA", "without a style SDL's blending stays");
	r.backend.setCopyStyle(COPY_STYLE.RIM);
	clear();
	assert.deepEqual(drawn(sprite), [COPY_STYLE.RIM, "ONE"]);
	assert.deepEqual(drawn(sprite), [COPY_STYLE.RIM, "SRC_ALPHA"], "now something is there");
	SDL.SDL_SetRenderTarget(r, null);
	SDL.SDL_SetTextureBlendMode(scratch, SDL.SDL_BLENDMODE_BLEND);
	assert.deepEqual(drawn(scratch), [COPY_STYLE.PLAIN, "SRC_ALPHA"], "a target is not a picture");
	r.backend.setCopyStyle(COPY_STYLE.SMOOTH);
	assert.deepEqual(drawn(sprite), [COPY_STYLE.SMOOTH, "SRC_ALPHA"]);
});

test("the density changes while running: targets keep their picture, twins appear and go", () => {
	const { SDL, canvas, r, last, calls } = setup(1);
	const { SDL_PIXELFORMAT_ABGR8888: ABGR, SDL_TEXTUREACCESS_TARGET: TARGET } = SDL;
	const target = SDL.SDL_CreateTexture(r, ABGR, TARGET, 6, 4);
	const masks = [0xff, 0xff00, 0xff0000, 0xff000000];
	const picture = (shown) => {
		const pixels = new Uint8Array(2 * 1 * 4).fill(5);
		const dense = new Uint8Array(4 * 2 * 4).fill(9);
		setDensePixels(pixels, 2, dense, shown);
		const surface = SDL.SDL_CreateRGBSurfaceFrom(pixels, 2, 1, 32, 8, ...masks);
		return { dense, texture: SDL.SDL_CreateTextureFromSurface(r, surface) };
	};
	let letters = false;
	const always = picture(undefined);
	const letter = picture(() => letters);
	const uploads = (density) => {
		calls.length = 0;
		assert.equal(SDL.setPixelDensity(density), true);
		return calls.filter(([name]) => name === "texImage2D").map((c) => c.at(-1));
	};
	assert.deepEqual([...last("texImage2D").at(-1)], Array(8).fill(5), "at first as it is");

	let sent = uploads(2);
	assert.equal(SDL.pixelDensity, 2);
	assert.deepEqual([canvas.width, canvas.height], [40, 20]);
	assert.deepEqual([target.w, target.h, target.handle.density], [6, 4, 2]);
	assert.deepEqual(last("blitFramebuffer").slice(1, 9), [0, 0, 6, 4, 0, 0, 12, 8]);
	assert.ok(sent.includes(always.dense) && !sent.includes(letter.dense));

	letters = true;
	sent = uploads(2);
	assert.ok(sent.includes(letter.dense), "asked again although the density stays");
	assert.equal(last("blitFramebuffer"), undefined);

	sent = uploads(1);
	assert.ok(!sent.includes(always.dense) && !sent.includes(letter.dense));
	assert.deepEqual(
		[canvas.width, target.handle.density, letter.texture.handle.density],
		[20, 1, 1],
	);
	assert.deepEqual(last("blitFramebuffer").slice(1, 9), [0, 0, 12, 8, 0, 0, 6, 4]);

	SDL.SDL_DestroyTexture(target);
	uploads(2);
	assert.equal(last("blitFramebuffer"), undefined, "a target that is gone is not made again");
});

test("TWINCOPY-1: a picture made for one texture is let go when the texture has it", () => {
	const { SDL, r, calls } = setup(2);
	const pixels = new Uint8Array(2 * 1 * 4).fill(5);
	const dense = new Uint8Array(4 * 2 * 4).fill(9);
	setDensePixels(pixels, 2, dense, () => true, true);
	const masks = [0xff, 0xff00, 0xff0000, 0xff000000];
	const surface = SDL.SDL_CreateRGBSurfaceFrom(pixels, 2, 1, 32, 8, ...masks);
	assert.equal(densePixelsOf(pixels).pixels, dense, "kept until it is drawn");
	const sent = () => calls.filter(([name]) => name === "texImage2D").map((c) => c.at(-1));
	calls.length = 0;
	const texture = SDL.SDL_CreateTextureFromSurface(r, surface);
	assert.ok(sent().includes(dense));
	assert.equal(densePixelsOf(pixels).pixels, null);
	calls.length = 0;
	for (const density of [1, 2]) assert.equal(SDL.setPixelDensity(density), true);
	assert.equal(SDL.SDL_UpdateTexture(texture, null, pixels, 8), 0);
	assert.deepEqual([sent(), texture.handle.density], [[], 2], "the texture keeps it");
	assert.equal(SDL.SDL_CreateTextureFromSurface(r, surface).handle.density, 1);
});

// DENSEBLUR-1: GemRB asks for smooth scaling of every texture (ScaleQuality "best"), and with four
// real pixels for one that took a part of the neighbours into each.
test("art at its own size is copied exactly on a dense window, and smoothed when it is scaled", () => {
	const filters = (calls) => calls.filter((c) => c[2] === "TEXTURE_MAG_FILTER").map((c) => c[3]);
	for (const density of [1, 2]) {
		const { SDL, r, calls } = setup(density);
		SDL.SDL_SetHint(SDL.SDL_HINT_RENDER_SCALE_QUALITY, "best");
		const surface = SDL.SDL_CreateRGBSurfaceWithFormat(0, 4, 4, 32, SDL.SDL_PIXELFORMAT_ABGR8888);
		const art = SDL.SDL_CreateTextureFromSurface(r, surface);
		SDL.SDL_SetTextureScaleMode(art, SDL.SDL_ScaleModeLinear);
		calls.length = 0;
		const draw = (w) => {
			SDL.SDL_RenderCopy(r, art, null, { x: 0, y: 0, w, h: w });
			SDL.SDL_RenderPresent(r);
		};
		draw(4);
		draw(4);
		draw(8);
		assert.deepEqual(filters(calls), density === 1 ? [] : ["NEAREST", "LINEAR"]);
	}
});

test("a renderer of one density says so", () => {
	const SDL = createSDL({ log() {}, now: () => 0, backend: "software" });
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_VIDEO);
	SDL.SDL_CreateRenderer(SDL.SDL_CreateWindow("t", 0, 0, 20, 10, 0), -1, 0);
	assert.equal(SDL.setPixelDensity(2), false);
	assert.equal(SDL.pixelDensity, 1);
});
