// r1434 — PixelFormatForSurface (SDLPixelIterator.h:14–37) is the only live piece of
// SDLPixelIterator.h in the SDL2 compat layer (the iterator wrapper / ColorFill / Blit /
// BlitBlendedRect helpers are SDL12Video.cpp-only and intentionally not ported).
// Pins: format field copy, palette build from an 8-bit surface, explicit-palette
// passthrough, color-key propagation, RLE=false, and the upstream
// assert(ncolors <= 256) (SDLPixelIterator.h:18) as a logged rule-12 WARNING.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { setSDL } from "@gemrb-js/engine/plugins/SDLVideo/SDL.js";
import { PixelFormatForSurface } from "@gemrb-js/engine/plugins/SDLVideo/SDLPixelIterator.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Palette } from "@gemrb-js/formats/core/Palette.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { createSDL } from "@gemrb-js/sdl";

const SDL = createSDL({ now: () => 0, log: () => {} });
setSDL(SDL);

function capture(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			const levelName = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(`${levelName} [${m.owner ?? ""}] ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

test("r1434 PixelFormatForSurface copies the 32-bit format fields and color key", () => {
	const s = SDL.SDL_CreateRGBSurfaceWithFormat(0, 4, 4, 32, SDL.SDL_PIXELFORMAT_RGB888);
	assert.ok(s, "surface created");
	assert.equal(s.format.palette, null);
	SDL.SDL_SetColorKey(s, 1, 0x123456);

	const fmt = PixelFormatForSurface(s);
	assert.equal(fmt.Bpp, 4);
	assert.equal(fmt.Depth, 24, "Depth comes from BitsPerPixel (SDLPixelIterator.h:28)");
	assert.equal(fmt.Rmask, s.format.Rmask);
	assert.equal(fmt.Gmask, s.format.Gmask);
	assert.equal(fmt.Bmask, s.format.Bmask);
	assert.equal(fmt.Amask, s.format.Amask);
	assert.equal(fmt.Rshift, s.format.Rshift);
	assert.equal(fmt.Gshift, s.format.Gshift);
	assert.equal(fmt.Bshift, s.format.Bshift);
	assert.equal(fmt.Ashift, s.format.Ashift);
	assert.equal(fmt.Rloss, s.format.Rloss);
	assert.equal(fmt.ColorKey, 0x123456);
	assert.equal(fmt.HasColorKey, true);
	assert.equal(fmt.RLE, false);
	assert.equal(fmt.palette, null, "no palette for a non-indexed format");
});

test("r1434 PixelFormatForSurface builds a Palette from an 8-bit surface (SDLPixelIterator.h:18–25)", () => {
	const s = SDL.SDL_CreateRGBSurfaceWithFormat(0, 4, 4, 8, SDL.SDL_PIXELFORMAT_INDEX8);
	assert.ok(s.format.palette, "8-bit surface has a palette");
	SDL.SDL_SetPaletteColors(
		s.format.palette,
		[
			{ r: 10, g: 20, b: 30, a: 255 },
			{ r: 1, g: 2, b: 3, a: 128 },
		],
		0,
		2,
	);

	const fmt = PixelFormatForSurface(s);
	assert.equal(fmt.Bpp, 1);
	assert.equal(fmt.Depth, 8);
	assert.ok(fmt.palette instanceof Palette);
	assert.deepEqual(
		{
			r: fmt.palette.colors[0].r,
			g: fmt.palette.colors[0].g,
			b: fmt.palette.colors[0].b,
			a: fmt.palette.colors[0].a,
		},
		{ r: 10, g: 20, b: 30, a: 255 },
	);
	assert.deepEqual(
		{
			r: fmt.palette.colors[1].r,
			g: fmt.palette.colors[1].g,
			b: fmt.palette.colors[1].b,
			a: fmt.palette.colors[1].a,
		},
		{ r: 1, g: 2, b: 3, a: 128 },
	);
});

test("r1434 PixelFormatForSurface keeps an explicitly passed palette (SDLPixelIterator.h:16)", () => {
	const s = SDL.SDL_CreateRGBSurfaceWithFormat(0, 4, 4, 8, SDL.SDL_PIXELFORMAT_INDEX8);
	const pal = new Palette();
	pal.setColor(0, new Color(9, 9, 9, 255));
	const fmt = PixelFormatForSurface(s, pal);
	assert.equal(fmt.palette, pal, "caller's palette used verbatim");
	assert.equal(fmt.palette.colors[0].r, 9);
});

test("r1434 upstream assert(ncolors <= 256) is logged as a rule-12 warning (SDLPixelIterator.h:18)", () => {
	const s = SDL.SDL_CreateRGBSurfaceWithFormat(0, 4, 4, 8, SDL.SDL_PIXELFORMAT_INDEX8);
	s.format.palette.ncolors = 300; // impossible in real SDL; the assert guards it
	const { lines, result } = capture(() => PixelFormatForSurface(s));
	assert.ok(result.palette instanceof Palette, "still builds the palette");
	assert.deepEqual(lines, [
		"WARNING [SDLVideo] PixelFormatForSurface: palette has 300 colors (> 256)",
	]);
});
