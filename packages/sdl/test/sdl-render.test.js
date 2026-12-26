// @gemrb-js/sdl renderer laws (SDL_render.c semantics) on the software backend: blend-mode
// arithmetic incl. composed modes, render-target view switching, clear vs clip,
// Bresenham lines with shared joints, flips/scaling, surface → texture conversion,
// logical-size letterbox and pixel readback formats.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { createSDL } from "../src/index.js";
import * as pixels from "../src/SDL_pixels.js";

function setup(w = 8, h = 8) {
	const errors = [];
	const SDL = createSDL({ log: (m) => errors.push(m), now: () => 0 });
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_VIDEO);
	const win = SDL.SDL_CreateWindow("t", 0, 0, w, h, 0);
	const r = SDL.SDL_CreateRenderer(win, -1, 0);
	const read = (x, y, target = null) => {
		SDL.SDL_SetRenderTarget(r, target);
		const out = new Uint8Array(4);
		SDL.SDL_RenderReadPixels(r, { x, y, w: 1, h: 1 }, SDL.SDL_PIXELFORMAT_ABGR8888, out, 4);
		return [...out]; // R,G,B,A bytes
	};
	return { SDL, r, read, errors };
}

const fill = (SDL, r, c, mode, rect) => {
	SDL.SDL_SetRenderDrawColor(r, ...c);
	SDL.SDL_SetRenderDrawBlendMode(r, mode);
	SDL.SDL_RenderFillRect(r, rect);
};

test("built-in blend modes follow SDL_BLENDMODE_*_FULL", () => {
	const { SDL, r, read } = setup();
	const cell = { x: 0, y: 0, w: 1, h: 1 };
	const at = (mode, src) => {
		fill(SDL, r, [100, 200, 50, 255], SDL.SDL_BLENDMODE_NONE, cell);
		fill(SDL, r, src, mode, cell);
		return read(0, 0);
	};
	// BLEND: rgb = s*sa + d*(1-sa); a = sa + da*(1-sa)
	assert.deepEqual(at(SDL.SDL_BLENDMODE_BLEND, [200, 0, 100, 128]), [150, 100, 75, 255]);
	// ADD: rgb = s*sa + d; a = da
	assert.deepEqual(at(SDL.SDL_BLENDMODE_ADD, [100, 100, 100, 255]), [200, 255, 150, 255]);
	// MOD: rgb = s*d; a = da
	assert.deepEqual(at(SDL.SDL_BLENDMODE_MOD, [128, 255, 0, 10]), [50, 200, 0, 255]);
	// MUL: rgb = s*d + d*(1-sa); a = da*sa + da*(1-sa)
	assert.deepEqual(at(SDL.SDL_BLENDMODE_MUL, [255, 0, 0, 0]), [200, 200, 50, 255]);
	// NONE replaces, alpha included
	assert.deepEqual(at(SDL.SDL_BLENDMODE_NONE, [1, 2, 3, 4]), [1, 2, 3, 4]);
});

test("composed custom modes are exact (SDL_ComposeCustomBlendMode)", () => {
	const { SDL, r, read } = setup();
	const tex = SDL.SDL_CreateTexture(
		r,
		SDL.SDL_PIXELFORMAT_ARGB8888,
		SDL.SDL_TEXTUREACCESS_TARGET,
		1,
		1,
	);
	// GemRB's stencilAlphaBlender: colour kept, dst alpha *= (1 - src alpha)
	const stencil = SDL.SDL_ComposeCustomBlendMode(
		SDL.SDL_BLENDFACTOR_ZERO,
		SDL.SDL_BLENDFACTOR_ONE,
		SDL.SDL_BLENDOPERATION_ADD,
		SDL.SDL_BLENDFACTOR_ZERO,
		SDL.SDL_BLENDFACTOR_ONE_MINUS_SRC_ALPHA,
		SDL.SDL_BLENDOPERATION_ADD,
	);
	SDL.SDL_SetRenderTarget(r, tex);
	fill(SDL, r, [10, 20, 30, 255], SDL.SDL_BLENDMODE_NONE, null);
	fill(SDL, r, [255, 255, 255, 128], stencil, null);
	assert.deepEqual(read(0, 0, tex), [10, 20, 30, 127]);
	// dstBlender: rgb = s*d + d
	const dst = SDL.SDL_ComposeCustomBlendMode(
		SDL.SDL_BLENDFACTOR_DST_COLOR,
		SDL.SDL_BLENDFACTOR_ONE,
		SDL.SDL_BLENDOPERATION_ADD,
		SDL.SDL_BLENDFACTOR_DST_COLOR,
		SDL.SDL_BLENDFACTOR_ONE,
		SDL.SDL_BLENDOPERATION_ADD,
	);
	fill(SDL, r, [100, 100, 100, 255], SDL.SDL_BLENDMODE_NONE, null);
	fill(SDL, r, [255, 51, 0, 255], dst, null);
	assert.deepEqual(read(0, 0, tex), [200, 120, 100, 255]);
});

test("SetRenderTarget drops the clip; RenderClear ignores it", () => {
	const { SDL, r, read } = setup();
	const tex = SDL.SDL_CreateTexture(
		r,
		SDL.SDL_PIXELFORMAT_ARGB8888,
		SDL.SDL_TEXTUREACCESS_TARGET,
		4,
		4,
	);
	SDL.SDL_SetRenderTarget(r, tex);
	SDL.SDL_RenderSetClipRect(r, { x: 0, y: 0, w: 1, h: 1 });
	SDL.SDL_SetRenderDrawColor(r, 9, 9, 9, 255);
	SDL.SDL_RenderClear(r);
	assert.deepEqual(read(3, 3, tex), [9, 9, 9, 255], "clear covers the whole target");
	SDL.SDL_SetRenderTarget(r, tex);
	assert.equal(SDL.SDL_RenderIsClipEnabled(r), 1);
	fill(SDL, r, [1, 1, 1, 255], SDL.SDL_BLENDMODE_NONE, null);
	assert.deepEqual(read(3, 3, tex), [9, 9, 9, 255], "fill respects the clip");
	SDL.SDL_SetRenderTarget(r, null);
	SDL.SDL_SetRenderTarget(r, tex);
	assert.equal(SDL.SDL_RenderIsClipEnabled(r), 0, "re-targeting resets the clip");
});

test("lines are Bresenham points; polyline joints are drawn once", () => {
	const { SDL, r, read } = setup();
	fill(SDL, r, [0, 0, 0, 255], SDL.SDL_BLENDMODE_NONE, null);
	SDL.SDL_SetRenderDrawColor(r, 255, 255, 255, 128);
	SDL.SDL_SetRenderDrawBlendMode(r, SDL.SDL_BLENDMODE_BLEND);
	SDL.SDL_RenderDrawLines(
		r,
		[
			{ x: 0, y: 0 },
			{ x: 3, y: 0 },
			{ x: 3, y: 3 },
		],
		3,
	);
	assert.deepEqual(read(3, 0), [128, 128, 128, 255], "the joint is blended once");
	assert.deepEqual(read(3, 3), [128, 128, 128, 255], "the last point is drawn");
	assert.deepEqual(read(4, 0), [0, 0, 0, 255]);
	SDL.SDL_RenderDrawLine(r, 0, 5, 4, 7);
	assert.deepEqual(read(2, 6), [128, 128, 128, 255]);
});

test("RenderCopyEx flips and scales with nearest sampling and texture mods", () => {
	const { SDL, r, read } = setup();
	const tex = SDL.SDL_CreateTexture(
		r,
		SDL.SDL_PIXELFORMAT_ABGR8888,
		SDL.SDL_TEXTUREACCESS_STATIC,
		2,
		1,
	);
	SDL.SDL_UpdateTexture(tex, null, new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255]), 8);
	SDL.SDL_SetTextureBlendMode(tex, SDL.SDL_BLENDMODE_NONE);
	SDL.SDL_RenderCopyEx(r, tex, null, { x: 0, y: 0, w: 4, h: 2 }, 0, null, SDL.SDL_FLIP_HORIZONTAL);
	assert.deepEqual(read(0, 0), [0, 255, 0, 255]);
	assert.deepEqual(read(1, 1), [0, 255, 0, 255]);
	assert.deepEqual(read(2, 0), [255, 0, 0, 255]);
	SDL.SDL_SetTextureColorMod(tex, 128, 255, 255);
	SDL.SDL_SetTextureAlphaMod(tex, 64);
	SDL.SDL_RenderCopy(r, tex, { x: 0, y: 0, w: 1, h: 1 }, { x: 5, y: 5, w: 1, h: 1 });
	assert.deepEqual(read(5, 5), [128, 0, 0, 64], "NONE stores colour × mod");
});

test("CreateTextureFromSurface: indexed palette, colour key → transparent", () => {
	const { SDL, r, read } = setup();
	const px = new Uint8Array([0, 1, 2, 1]);
	const s = SDL.SDL_CreateRGBSurfaceFrom(px, 4, 1, 8, 4, 0, 0, 0, 0);
	SDL.SDL_SetPaletteColors(
		s.format.palette,
		[
			{ r: 1, g: 1, b: 1, a: 255 },
			{ r: 200, g: 0, b: 0, a: 255 },
			{ r: 0, g: 0, b: 200, a: 255 },
		],
		0,
		3,
	);
	SDL.SDL_SetColorKey(s, 1, 0);
	const tex = SDL.SDL_CreateTextureFromSurface(r, s);
	assert.equal(SDL.SDL_QueryTexture(tex).format, SDL.SDL_PIXELFORMAT_ARGB8888);
	fill(SDL, r, [0, 50, 0, 255], SDL.SDL_BLENDMODE_NONE, null);
	SDL.SDL_RenderCopy(r, tex, null, { x: 0, y: 0, w: 4, h: 1 });
	assert.deepEqual(read(0, 0), [0, 50, 0, 255], "keyed pixel stays background (BLEND)");
	assert.deepEqual(read(1, 0), [200, 0, 0, 255]);
	assert.deepEqual(read(2, 0), [0, 0, 200, 255]);
});

test("logical size letterboxes the default target; readback formats encode", () => {
	const { SDL, r } = setup(8, 4);
	SDL.SDL_RenderSetLogicalSize(r, 4, 4);
	assert.deepEqual(SDL.SDL_RenderGetScale(r), { scaleX: 1, scaleY: 1 });
	assert.deepEqual(r.view.viewport, { x: 2, y: 0, w: 4, h: 4 });
	fill(SDL, r, [10, 20, 30, 255], SDL.SDL_BLENDMODE_NONE, { x: 0, y: 0, w: 1, h: 1 });
	const out = new Uint8Array(3);
	SDL.SDL_RenderReadPixels(r, { x: 2, y: 0, w: 1, h: 1 }, SDL.SDL_PIXELFORMAT_BGR24, out, 3);
	assert.deepEqual([...out], [30, 20, 10]);
});

test("pixel-format enums and mask lookup (little-endian SDL)", () => {
	const { SDL } = setup();
	assert.equal(
		SDL.SDL_MasksToPixelFormatEnum(32, 0xff, 0xff00, 0xff0000, 0xff000000),
		SDL.SDL_PIXELFORMAT_ABGR8888,
	);
	assert.equal(
		SDL.SDL_MasksToPixelFormatEnum(32, 0xff0000, 0xff00, 0xff, 0xff000000),
		SDL.SDL_PIXELFORMAT_ARGB8888,
	);
	assert.equal(
		SDL.SDL_MasksToPixelFormatEnum(24, 0xff0000, 0xff00, 0xff, 0),
		SDL.SDL_PIXELFORMAT_BGR24,
	);
	assert.equal(SDL.SDL_MasksToPixelFormatEnum(8, 0, 0, 0, 0), SDL.SDL_PIXELFORMAT_INDEX8);
	assert.equal(SDL.SDL_BYTESPERPIXEL(SDL.SDL_PIXELFORMAT_RGB888), 4);
	assert.equal(SDL.SDL_ISPIXELFORMAT_ALPHA(SDL.SDL_PIXELFORMAT_RGB888), false);
	assert.equal(SDL.SDL_ISPIXELFORMAT_ALPHA(SDL.SDL_PIXELFORMAT_ARGB8888), true);
	assert.equal(SDL.SDL_PIXELFORMAT_YV12, 0x32315659);
});

test("refusals set SDL_GetError and reach the log hook", () => {
	const { SDL, r, errors } = setup();
	const tex = SDL.SDL_CreateTexture(
		r,
		SDL.SDL_PIXELFORMAT_ARGB8888,
		SDL.SDL_TEXTUREACCESS_STATIC,
		1,
		1,
	);
	assert.equal(SDL.SDL_SetRenderTarget(r, tex), -1);
	assert.match(SDL.SDL_GetError(), /TEXTUREACCESS_TARGET/);
	assert.equal(errors.length, 1);
});

test("raw geometry follows the GPU top-left fill rule on shared edges", () => {
	const { SDL, r, read } = setup();
	fill(SDL, r, [0, 0, 0, 255], SDL.SDL_BLENDMODE_NONE, null);
	SDL.SDL_SetRenderDrawBlendMode(r, SDL.SDL_BLENDMODE_BLEND);
	const white = { r: 255, g: 255, b: 255, a: 128 };
	// two triangles sharing the diagonal of a 4×4 square: every pixel blended exactly once
	SDL.SDL_RenderGeometryRaw(
		r,
		null,
		[0, 0, 4, 0, 0, 4, 4, 0, 4, 4, 0, 4],
		8,
		Array(6).fill(white),
		4,
		null,
		0,
		6,
		null,
		0,
		0,
	);
	for (let y = 0; y < 4; y++)
		for (let x = 0; x < 4; x++) assert.deepEqual(read(x, y), [128, 128, 128, 255], `${x},${y}`);
});

test("axis-aligned lines are one fill rect each (RenderDrawLinesWithRectsF)", () => {
	const { SDL, r, read } = setup(16, 16);
	const calls = [];
	const orig = r.backend.fillRects;
	r.backend.fillRects = (rects, ...rest) => {
		calls.push(rects.length / 4);
		return orig.call(r.backend, rects, ...rest);
	};
	fill(SDL, r, [0, 0, 0, 255], SDL.SDL_BLENDMODE_NONE, null);
	calls.length = 0;
	SDL.SDL_SetRenderDrawColor(r, 255, 255, 255, 128);
	SDL.SDL_SetRenderDrawBlendMode(r, SDL.SDL_BLENDMODE_BLEND);
	// a scanline span (SDL20Video DrawPolygonImp fill): both ends drawn, one rect
	SDL.SDL_RenderDrawLine(r, 9, 2, 2, 2);
	assert.deepEqual(calls, [1]);
	for (let x = 2; x <= 9; x++) assert.deepEqual(read(x, 2), [128, 128, 128, 255], `x=${x}`);
	assert.deepEqual(read(1, 2), [0, 0, 0, 255]);
	assert.deepEqual(read(10, 2), [0, 0, 0, 255]);
	// a closed rect outline: 4 rects, every edge pixel blended exactly once
	calls.length = 0;
	SDL.SDL_RenderDrawRect(r, { x: 4, y: 6, w: 5, h: 4 });
	assert.deepEqual(calls, [4]);
	for (const [x, y] of [
		[4, 6],
		[8, 6],
		[8, 9],
		[4, 9],
		[6, 6],
		[8, 7],
		[6, 9],
		[4, 8],
	])
		assert.deepEqual(read(x, y), [128, 128, 128, 255], `(${x},${y})`);
	assert.deepEqual(read(6, 7), [0, 0, 0, 255], "inside untouched");
	// a single-point line draws its point
	SDL.SDL_RenderDrawLine(r, 12, 12, 12, 12);
	assert.deepEqual(read(12, 12), [128, 128, 128, 255]);
});

test("SDL_SendMouseWheel accumulates fractional deltas into whole steps", () => {
	const SDL = createSDL({ log: () => {}, now: () => 0 });
	const got = [];
	const drain = () => {
		const ev = {};
		while (SDL.SDL_PollEvent(ev)) got.push({ ...ev.wheel });
	};
	// four trackpad-size deltas of 0.3: the 4th crosses 1.0 → one step, remainder kept
	for (let i = 0; i < 4; i++) SDL.sendMouseWheel(0, 0.3);
	drain();
	assert.deepEqual(
		got.map((w) => w.y),
		[0, 0, 0, 1],
	);
	assert.equal(got[3].preciseY, Math.fround(0.3)); // SDL_MouseWheelEvent.preciseY is a C float
	// a direction flip drops the opposite-sign remainder (SDL_mouse.c)
	got.length = 0;
	SDL.sendMouseWheel(0, -0.5);
	SDL.sendMouseWheel(0, -0.6);
	drain();
	assert.deepEqual(
		got.map((w) => w.y),
		[0, -1],
	);
	// zero deltas post nothing
	got.length = 0;
	SDL.sendMouseWheel(0, 0);
	drain();
	assert.equal(got.length, 0);
});

test("the event queue is bounded at SDL_MAX_QUEUED_EVENTS; the refusal is reported once", () => {
	const errors = [];
	const SDL = createSDL({ log: (m) => errors.push(m), now: () => 0 });
	for (let i = 0; i < SDL.SDL_MAX_QUEUED_EVENTS; i++)
		assert.equal(SDL.SDL_PushEvent({ type: SDL.SDL_MOUSEMOTION }), 1);
	assert.equal(SDL.SDL_PushEvent({ type: SDL.SDL_MOUSEMOTION }), -1);
	assert.equal(SDL.SDL_PushEvent({ type: SDL.SDL_MOUSEMOTION }), -1);
	assert.equal(errors.filter((m) => m.includes("Event queue is full")).length, 1);
	assert.ok(SDL.SDL_PollEvent({}));
	assert.equal(SDL.SDL_PushEvent({ type: SDL.SDL_MOUSEMOTION }), 1);
});

test("SDL_HINT_RENDER_SCALE_QUALITY picks the texture scale mode at creation (SDL_GetScaleMode)", () => {
	const { SDL, r, read } = setup(4, 1);
	const black_white = new Uint8Array([0, 0, 0, 255, 255, 255, 255, 255]); // ABGR8888 bytes R,G,B,A
	const make = () => {
		const t = SDL.SDL_CreateTexture(r, SDL.SDL_PIXELFORMAT_ABGR8888, 0, 2, 1);
		SDL.SDL_UpdateTexture(t, null, black_white, 8);
		SDL.SDL_SetTextureBlendMode(t, SDL.SDL_BLENDMODE_NONE);
		return t;
	};
	const nearest = make();
	assert.equal(nearest.scaleMode, SDL.SDL_ScaleModeNearest, "unset hint = nearest");
	SDL.SDL_RenderCopy(r, nearest, null, { x: 0, y: 0, w: 4, h: 1 });
	assert.deepEqual(
		[0, 1, 2, 3].map((x) => read(x, 0)[0]),
		[0, 0, 255, 255],
	);
	SDL.SDL_SetHint(SDL.SDL_HINT_RENDER_SCALE_QUALITY, "linear");
	const linear = make();
	assert.equal(linear.scaleMode, SDL.SDL_ScaleModeLinear);
	SDL.SDL_RenderCopy(r, linear, null, { x: 0, y: 0, w: 4, h: 1 });
	const row = [0, 1, 2, 3].map((x) => read(x, 0)[0]);
	assert.equal(row[0], 0);
	assert.equal(row[3], 255);
	assert.ok(row[1] > 0 && row[1] < 255 && row[2] > row[1], `blended inner texels ${row}`);
	assert.equal(SDL.SDL_SetTextureScaleMode(linear, SDL.SDL_ScaleModeNearest), 0);
	assert.equal(SDL.SDL_GetTextureScaleMode(linear).scaleMode, SDL.SDL_ScaleModeNearest);
	assert.equal(SDL.SDL_SetTextureScaleMode(linear, 7), -1);
});

test("SDL_RenderGeometryRaw honours byte strides of interleaved arrays", () => {
	const { SDL, r, read } = setup(4, 4);
	// x, y, pad per vertex (12-byte stride) and RGBA + 4 pad bytes (8-byte stride)
	const xy = new Float32Array([0, 0, 9, 4, 0, 9, 0, 4, 9]);
	const color = new Uint8Array(24);
	for (let i = 0; i < 3; i++) color.set([255, 0, 0, 255], i * 8);
	assert.equal(SDL.SDL_RenderGeometryRaw(r, null, xy, 12, color, 8, null, 0, 3, null, 0, 0), 0);
	assert.deepEqual(read(0, 0), [255, 0, 0, 255]);
	assert.equal(SDL.SDL_RenderGeometryRaw(r, null, xy, 6, color, 8, null, 0, 3, null, 0, 0), -1);
});

test("PIXELWORDS-1: whole pictures convert as SDL_GetRGBA and SDL_MapRGBA do each pixel, in every format", () => {
	let seed = 3;
	const next = (n) => {
		seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
		return (seed >>> 8) % n;
	};
	const names = ["INDEX8", "RGB555", "RGB888", "BGR888", "ARGB8888", "RGBA8888", "ABGR8888"];
	for (const name of [...names, "BGRA8888", "RGB24", "BGR24"]) {
		const fmt = new pixels.SDL_PixelFormat(pixels[`SDL_PIXELFORMAT_${name}`]);
		if (fmt.palette)
			fmt.palette.colors = Array.from({ length: 200 }, (_, i) => ({
				r: next(256),
				g: next(256),
				b: next(256),
				...(i % 3 && { a: next(256) }),
			}));
		const bpp = fmt.BytesPerPixel;
		for (const [w, h, gap, start] of [
			[31, 17, 0, 0],
			[20, 20, 4, 0],
			[20, 20, 3, 1], // off the word borders
			[3, 2, 0, 0],
		]) {
			const pitch = w * bpp + gap;
			const bytes = Uint8Array.from({ length: start + pitch * h }, () => next(256)).subarray(start);
			for (const key of [-1, pixels.readPacked(bytes, 0, bpp)]) {
				const rgba = pixels.decodeToRGBA(bytes, pitch, fmt, w, h, key);
				const back = new Uint8Array(pitch * h);
				if (!fmt.palette) pixels.encodeFromRGBA(rgba, w, h, fmt, back, pitch);
				for (let y = 0; y < h; y++)
					for (let x = 0; x < w; x++) {
						const px = pixels.readPacked(bytes, y * pitch + x * bpp, bpp);
						const c = px === key ? { r: 0, g: 0, b: 0, a: 0 } : pixels.SDL_GetRGBA(px, fmt);
						const at = (y * w + x) * 4;
						assert.deepEqual([...rgba.subarray(at, at + 4)], [c.r, c.g, c.b, c.a], name);
						if (!fmt.palette)
							assert.equal(
								pixels.readPacked(back, y * pitch + x * bpp, bpp),
								pixels.SDL_MapRGBA(fmt, c.r, c.g, c.b, c.a),
								name,
							);
					}
			}
		}
	}
});

test("TEXFORMAT-1: a texture keeps the byte order of its surface, and new pixels in that order keep their colors", () => {
	const { SDL, r, read } = setup();
	const pictures = {
		ABGR8888: [
			[200, 100, 50, 255],
			[1, 2, 3, 255],
		],
		ARGB8888: [
			[50, 100, 200, 255],
			[3, 2, 1, 255],
		],
	};
	for (const [name, [first, then]] of Object.entries(pictures)) {
		const format = SDL[`SDL_PIXELFORMAT_${name}`];
		const surface = SDL.SDL_CreateRGBSurfaceWithFormat(0, 1, 1, 32, format);
		surface.pixels.set(first);
		const texture = SDL.SDL_CreateTextureFromSurface(r, surface);
		assert.equal(SDL.SDL_QueryTexture(texture).format, format);
		const shows = (color) => {
			SDL.SDL_RenderCopy(r, texture, null, { x: 0, y: 0, w: 1, h: 1 });
			assert.deepEqual(read(0, 0), color, name);
		};
		shows([200, 100, 50, 255]);
		surface.pixels.set(then);
		SDL.SDL_UpdateTexture(texture, null, surface.pixels, surface.pitch);
		shows([1, 2, 3, 255]);
	}
	const plain = SDL.SDL_CreateRGBSurfaceWithFormat(0, 1, 1, 32, SDL.SDL_PIXELFORMAT_BGR888);
	const texture = SDL.SDL_CreateTextureFromSurface(r, plain);
	assert.equal(SDL.SDL_QueryTexture(texture).format, SDL.SDL_PIXELFORMAT_RGB888, "no such texture");
});
