// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * rendering.md §"Grey and sepia" — the entry-0 law of `ShadePalette`, which the page states
 * and no test pinned: is palette entry 0 shaded, or copied verbatim?
 *
 * Oracle: plugins/SDLVideo/SDLSurfaceSprite2D.cpp:163–188 — `buffer[0] =
 * format.palette->GetColorAt(0)` (:166), then `startIndex = format.HasColorKey ? 1 : 0`
 * (:168) and the shading loop from `startIndex` (:169). So a palette WITH a colour key keeps
 * entry 0 verbatim (that is what keeps the key transparent), and a palette WITHOUT one
 * re-reads and shades entry 0 like any other entry. The port reproduces both
 * (`packages/engine/src/plugins/SDLVideo/SDLSurfaceSprite2D.js:208–234`).
 *
 * Fixture: an 8×4 paletted sprite whose entry 0 is opaque (200,100,40) and whose pixel index 0
 * occurs, blitted twice — once with `hasColorKey: false` (entry 0 is drawn, so its shading is
 * observable) and once with `hasColorKey: true` (index 0 is the key, so nothing is drawn
 * there). Both halves go through the real seam: SDL20VideoDriver over `createSDL()`.
 *
 * Independent arithmetic: ShaderGreyscale (core/Video/Pixels.h:127–134) is
 * `(r>>2)+(g>>2)+(b>>2)` = 50 + 25 + 10 = 85, computed here from the palette literal, not
 * from any engine formula.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { createSDL } from "@grb/sdl";
import { Palette } from "../../../packages/engine/src/core/Palette.js";
import { Point, Region } from "../../../packages/engine/src/core/Region.js";
import { Color } from "../../../packages/engine/src/core/RGBAColor.js";
import { BlitFlags, Sprite2D } from "../../../packages/engine/src/core/Sprite2D.js";
import { PixelFormat } from "../../../packages/engine/src/core/Video/Pixels.js";
import { BufferFormat } from "../../../packages/engine/src/core/Video/Video.js";
import { SDL20VideoDriver } from "../../../packages/engine/src/plugins/SDLVideo/SDL20Video.js";

const W = 8;
const H = 4;
const BLACK = [0, 0, 0, 255];
const ENTRY0 = [200, 100, 40, 255];
const GREY0 = [85, 85, 85, 255]; // (200>>2) + (100>>2) + (40>>2) = 50 + 25 + 10

/** An 8×4 display with a drawing buffer, cleared to opaque black before each blit. */
function composer() {
	const SDL = createSDL({ now: () => 0, log: () => {} });
	const video = new SDL20VideoDriver(SDL);
	assert.equal(video.init(), 0);
	assert.equal(video.createDisplay({ w: W, h: H }, 32, false, "palette", false), 0);
	const buffer = video.createBuffer(new Region(0, 0, W, H), BufferFormat.DISPLAY);
	video.pushDrawingBuffer(buffer);
	const at = (x, y) => {
		const c = video.getScreenshot(new Region(0, 0, W, H), buffer).getPixel(new Point(x, y));
		return [c.r, c.g, c.b, c.a];
	};
	video.drawRect(new Region(0, 0, W, H), new Color(0, 0, 0, 255), true);
	return { video, at };
}

/** A 4×4 indexed sprite: index 0 in the third column, entries 0 and 1 both (200,100,40). */
function sprite(hasColorKey) {
	const palette = new Palette();
	palette.setColor(0, new Color(...ENTRY0));
	palette.setColor(1, new Color(...ENTRY0));
	const pixels = new Uint8Array(4 * 4);
	for (let i = 0; i < pixels.length; i++) pixels[i] = [1, 0, 1, 1][i % 4];
	return new Sprite2D(
		new Region(0, 0, 4, 4),
		pixels,
		PixelFormat.paletted8Bit(palette, hasColorKey, 0),
		4,
	);
}

test("without a colour key, palette entry 0 is shaded like any other entry", () => {
	const { video, at } = composer();
	const spr = sprite(false);
	video.blitGameSprite(spr, new Point(0, 0), BlitFlags.NONE);
	assert.deepEqual(at(0, 0), ENTRY0, "index 1 unshaded");
	assert.deepEqual(at(1, 0), ENTRY0, "index 0 is drawn: no key holds it back");

	video.drawRect(new Region(0, 0, W, H), new Color(0, 0, 0, 255), true);
	video.blitGameSprite(spr, new Point(0, 0), BlitFlags.GREY);
	assert.deepEqual(at(0, 0), GREY0, "index 1 greyed");
	assert.deepEqual(
		at(1, 0),
		GREY0,
		"index 0 is greyed too (SDLSurfaceSprite2D.cpp:168 takes startIndex 0)",
	);
});

test("with a colour key, index 0 is the key and nothing is drawn there", () => {
	const { video, at } = composer();
	const spr = sprite(true);
	video.blitGameSprite(spr, new Point(0, 0), BlitFlags.NONE);
	assert.deepEqual(at(0, 0), ENTRY0, "index 1 unshaded");
	assert.deepEqual(at(1, 0), BLACK, "index 0 is the key: the background shows");

	video.drawRect(new Region(0, 0, W, H), new Color(0, 0, 0, 255), true);
	video.blitGameSprite(spr, new Point(0, 0), BlitFlags.GREY);
	assert.deepEqual(at(0, 0), GREY0, "index 1 greyed");
	assert.deepEqual(at(1, 0), BLACK, "the key stays the key under GREY");
});
