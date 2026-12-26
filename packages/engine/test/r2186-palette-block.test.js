// SPDX-License-Identifier: GPL-2.0-or-later
// ALC-6 (r2186, audit-render-perf-2026-12-19): Palette keeps upstream's storage, one
// contiguous 256-entry r g b a block (`std::array<Color, 256>`, Palette.h:34, 73), so a copy
// is one typed-array copy and ColorData() is the raw bytes SDL_SetPaletteColors reads
// (SDLSurfaceSprite2D.cpp:247). `colors` stays an array of Colors whose fields live in the
// block.

import assert from "node:assert/strict";
import test from "node:test";
import { createSDL } from "@gemrb-js/sdl";
import { SDL_AllocPalette } from "../../sdl/src/SDL_pixels.js";
import { SDL_SetPaletteColors } from "../../sdl/src/SDL_surface.js";
import { MurmurHash3_32 } from "../src/core/MurmurHash.js";
import { Palette } from "../src/core/Palette.js";
import { Region } from "../src/core/Region.js";
import { Color } from "../src/core/RGBAColor.js";
import { BlitFlags as F } from "../src/core/Sprite2D.js";
import { PixelFormat } from "../src/core/Video/Pixels.js";
import { SDL20VideoDriver } from "../src/plugins/SDLVideo/SDL20Video.js";
import { SDLTextureSprite2D } from "../src/plugins/SDLVideo/SDLSurfaceSprite2D.js";

function sample() {
	const p = new Palette();
	p.copyColors(
		Array.from({ length: 256 }, (_, i) => new Color(i, 255 - i, (i * 7) & 0xff, i & 1 ? 128 : 255)),
	);
	return p;
}

test("ALC-6: copy() is one block copy — no entry views built, values and version carried", () => {
	const src = sample();
	const getter = Object.getOwnPropertyDescriptor(Palette.prototype, "colors").get;
	let reads = 0;
	Object.defineProperty(Palette.prototype, "colors", {
		configurable: true,
		get() {
			reads++;
			return getter.call(this);
		},
	});
	let copy;
	try {
		copy = src.copy();
	} finally {
		Object.defineProperty(Palette.prototype, "colors", { configurable: true, get: getter });
	}
	assert.equal(reads, 0, "copy() never touches the Color entries");
	assert.ok(copy.rgba instanceof Uint8Array && copy.rgba.length === 1024);
	assert.notEqual(copy.rgba, src.rgba, "the copy owns its block");
	assert.deepEqual(copy.rgba, src.rgba);
	assert.equal(copy.version, src.version);
	copy.setColor(3, new Color(1, 2, 3, 4));
	assert.deepEqual([...src.rgba.subarray(12, 16)], [3, 252, 21, 128], "source untouched");
});

test("ALC-6: entries are Colors that read and write the block, wrapping like unsigned char", () => {
	const p = sample();
	const e = p.colors[5];
	assert.ok(e instanceof Color);
	assert.equal(p.colors[5], e, "the entry views are cached");
	assert.deepEqual({ ...e }, { r: 5, g: 250, b: 35, a: 128 }, "spread sees plain r g b a");
	assert.ok(e.equals(new Color(5, 250, 35, 128)));
	assert.equal(e.packed(), new Color(5, 250, 35, 128).packed());
	e.r = 300; // unsigned char store
	assert.equal(p.rgba[20], 44);
	assert.equal(e.r, 44);
	p.rgba[21] = 9;
	assert.equal(p.colors[5].g, 9, "a block write shows through the entry");
	assert.equal(p.getColorAt(5), e);
	assert.deepEqual(p.get(5), [44, 9, 35, 128]);
});

test("ALC-6: replacing a whole entry throws instead of detaching it from the block", () => {
	const p = new Palette();
	assert.throws(() => {
		p.colors[0] = new Color(1, 2, 3, 4);
	}, TypeError);
	assert.deepEqual([...p.rgba.subarray(0, 4)], [0, 0, 0, 0], "nothing was written");
});

test("ALC-6: the version hash is Murmur over each entry's Packed(), as before (Palette.cpp:93–104)", () => {
	const p = sample();
	const h = new MurmurHash3_32();
	for (let i = 0; i < 256; i++) {
		const c = new Color(i, 255 - i, (i * 7) & 0xff, i & 1 ? 128 : 255);
		h.feed(c.packed());
	}
	assert.ok(p.version.equals(h.getHash()));
	const viaBytes = new Palette();
	viaBytes.copyColors(p.colorData());
	assert.ok(viaBytes.equals(p), "copyColors(ColorData()) gives the same palette");
	const gradient = new Palette(new Color(200, 100, 50, 0), new Color(0, 0, 0, 0));
	assert.deepEqual([...gradient.rgba.subarray(0, 4)], [0, 255, 0, 0], "gradient index 0");
	assert.deepEqual(
		[...gradient.rgba.subarray(1020)],
		[200, 100, 50, 255],
		"gradient end, alpha forced",
	);
});

test("ALC-6: SDL_SetPaletteColors takes ColorData()'s bytes as const SDL_Color*, alpha copied as-is", () => {
	const p = new Palette();
	p.copyColors(0, [new Color(10, 20, 30, 0), new Color(40, 50, 60, 70)]);
	const sdl = SDL_AllocPalette(256);
	const slot0 = sdl.colors[0];
	const v0 = sdl.version;
	assert.equal(SDL_SetPaletteColors(sdl, p.colorData(), 0, 256), 0);
	assert.equal(sdl.colors[0], slot0, "copied into the existing slot");
	assert.deepEqual(
		{ ...sdl.colors[0] },
		{ r: 10, g: 20, b: 30, a: 0 },
		"a zero alpha byte stays zero",
	);
	assert.deepEqual({ ...sdl.colors[1] }, { r: 40, g: 50, b: 60, a: 70 });
	assert.deepEqual({ ...sdl.colors[255] }, { r: 0, g: 0, b: 0, a: 0 });
	assert.equal(sdl.version, v0 + 1);
	assert.equal(SDL_SetPaletteColors(sdl, p.colorData(), 250, 10), -1, "past the range: SDL2's -1");
	assert.deepEqual(
		{ ...sdl.colors[255] },
		{ r: 0, g: 0, b: 0, a: 0 },
		"the in-range part was copied",
	);
});

test("ALC-6: ShadePalette shades the source block into the shaded palette without building entries (SDLSurfaceSprite2D.cpp:163–188)", () => {
	new SDL20VideoDriver(createSDL({ now: () => 0, log: () => {} })); // binds the SDL proxy
	const src = new Palette();
	src.copyColors(0, [
		new Color(200, 100, 40, 255),
		new Color(200, 100, 40, 255),
		new Color(8, 16, 24, 9),
	]);
	const before = src.rgba.slice();
	const tint = new Color(128, 64, 255, 77);
	const shade = (colorKey) => {
		const spr = new SDLTextureSprite2D(
			new Region(0, 0, 1, 1),
			new Uint8Array(1),
			PixelFormat.paletted8Bit(src, colorKey, 0),
		);
		spr.ensureShadedPalette();
		const getter = Object.getOwnPropertyDescriptor(Palette.prototype, "colors").get;
		let reads = 0;
		Object.defineProperty(Palette.prototype, "colors", {
			configurable: true,
			get() {
				reads++;
				return getter.call(this);
			},
		});
		try {
			spr.shadePalette(F.COLOR_MOD | F.ALPHA_MOD | F.SEPIA, tint);
		} finally {
			Object.defineProperty(Palette.prototype, "colors", { configurable: true, get: getter });
		}
		assert.equal(reads, 0, "no Color entries built for the shade");
		return spr.shadedPalette.rgba;
	};
	// entry 1: tint (Pixels.h:118–123) r=200*128>>8=100 g=100*64>>8=25 b=40*255>>8=39, alpha 77,
	// then sepia (:136–145): >>2 → 25,6,9; avg 40 → r 61, g 40, b 8.
	const keyed = shade(true);
	assert.deepEqual(
		[...keyed.subarray(0, 4)],
		[200, 100, 40, 255],
		"colour key entry 0 copied unshaded",
	);
	assert.deepEqual([...keyed.subarray(4, 8)], [61, 40, 8, 77]);
	// entry 2: tint 4,4,23 → >>2 1,1,5 → avg 7 → 28,7,0; TINTALPHA-1: its own alpha 9 stays, 9*77/255 = 2.
	assert.deepEqual([...keyed.subarray(8, 12)], [28, 7, 0, 2]);
	const unkeyed = shade(false);
	assert.deepEqual(
		[...unkeyed.subarray(0, 4)],
		[61, 40, 8, 77],
		"without a colour key entry 0 is shaded too",
	);
	assert.deepEqual(src.rgba, before, "the source palette is untouched");
});
