// SPDX-License-Identifier: GPL-2.0-or-later
// The 8-bit half of docs/engine/mechanics/presentation/rendering.md §"Grey and sepia":
// "8-bit sprites are shaded through their palette (SDLSurfaceSprite2D::ShadePalette,
// .cpp:163–188). The colour key stays transparent." rendering.test.js pins the shader
// formulas themselves; r2334-ee-water-grey.test.js pins the 32-bit twin texture. Nothing
// pinned the palette path — that the shader runs over palette entries, in which order the
// tint/alpha/grey modifiers apply, and that a later plain blit gets the colours back.
//
// Oracle order inside ShadePalette (SDLSurfaceSprite2D.cpp:169–185): COLOR_MOD, then
// ALPHA_MOD, then GREY else SEPIA. The (7,0,0) probe below is the case where the order is
// visible: tint-then-grey gives (200*7)>>8 = 5, 5>>2 = 1; grey-then-tint gives 7>>2 = 1,
// (200*1)>>8 = 0.
//
// Pixels come from the real seam (SDL20VideoDriver over createSDL(), as in
// interface/fonts.draw.test.js); the sprite is a real paletted `Sprite2D`
// (`PixelFormat.paletted8Bit`, a real `Palette`).

import assert from "node:assert/strict";
import test from "node:test";
import { createSDL } from "@gemrb-js/sdl";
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
	const clear = () => video.drawRect(new Region(0, 0, W, H), new Color(0, 0, 0, 255), true);
	clear();
	return { video, at, clear };
}

/** A 4×4 indexed sprite: index 0 (the colour key) on the third column, entries 1 and 2. */
function keyedSprite(entries) {
	const palette = new Palette();
	palette.setColor(0, new Color(0, 0, 0, 0)); // the transparent key entry
	for (const [i, rgba] of entries.entries()) palette.setColor(i + 1, new Color(...rgba));
	const pixels = new Uint8Array(4 * 4);
	for (let i = 0; i < pixels.length; i++) pixels[i] = [1, 2, 0, 1][i % 4];
	return new Sprite2D(
		new Region(0, 0, 4, 4),
		pixels,
		PixelFormat.paletted8Bit(palette, true, 0),
		4,
	);
}

test("an 8-bit palette is shaded entry by entry (ShaderGreyscale/ShaderSepia) and the colour key stays transparent", () => {
	const { video, at, clear } = composer();
	const sprite = keyedSprite([
		[200, 100, 40, 255],
		[40, 80, 160, 255],
	]);

	video.blitGameSprite(sprite, new Point(0, 0), BlitFlags.NONE);
	assert.deepEqual(at(0, 0), [200, 100, 40, 255], "entry 1 unshaded");
	assert.deepEqual(at(1, 0), [40, 80, 160, 255], "entry 2 unshaded");
	assert.deepEqual(at(2, 0), BLACK, "index 0 is the key: nothing is drawn there");

	// ShaderGreyscale (Pixels.h:127–134): avg = (r>>2)+(g>>2)+(b>>2), written to all three.
	// 50+25+10 = 85 and 10+20+40 = 70, per palette entry, not per pixel.
	clear();
	video.blitGameSprite(sprite, new Point(0, 0), BlitFlags.GREY);
	assert.deepEqual(at(0, 0), [85, 85, 85, 255], "entry 1 greyed");
	assert.deepEqual(at(1, 0), [70, 70, 70, 255], "entry 2 greyed");
	assert.deepEqual(at(2, 0), BLACK, "the key stays the key under GREY");

	// ShaderSepia (Pixels.h:136–145): r = avg+21, g = avg, b = max(avg−32, 0).
	clear();
	video.blitGameSprite(sprite, new Point(0, 0), BlitFlags.SEPIA);
	assert.deepEqual(at(0, 0), [106, 85, 53, 255], "85+21, 85, 85−32");
	assert.deepEqual(at(1, 0), [91, 70, 38, 255], "70+21, 70, 70−32");
	assert.deepEqual(at(2, 0), BLACK, "the key stays the key under SEPIA");

	// The shaded palette is a twin; the sprite's own palette is untouched, so the next
	// plain blit is in colour again (NeedToReshade, SDLSurfaceSprite2D.cpp:195–198).
	clear();
	video.blitGameSprite(sprite, new Point(0, 0), BlitFlags.NONE);
	assert.deepEqual(at(0, 0), [200, 100, 40, 255], "colours return after the effect ends");
});

test("the modifiers run in the oracle's order: COLOR_MOD, then ALPHA_MOD, then GREY/SEPIA", () => {
	const { video, at, clear } = composer();
	clear();
	// Entry (7,0,0) with a 200 tint: tint first is (200*7)>>8 = 5, grey is 5>>2 = 1.
	// Grey first would be 7>>2 = 1, then (200*1)>>8 = 0 — the two orders differ here.
	const dim = keyedSprite([
		[7, 0, 0, 255],
		[7, 0, 0, 255],
	]);
	video.blitGameSprite(
		dim,
		new Point(0, 0),
		BlitFlags.GREY | BlitFlags.COLOR_MOD,
		new Color(200, 200, 200, 255),
	);
	assert.deepEqual(at(0, 0), [1, 1, 1, 255], "tint applied before the grey");

	// ALPHA_MOD writes the tint's alpha onto every shaded entry (ShadePalette :176–178),
	// so a BLENDED blit is the palette colour at that alpha: 200·128/255 = 100, 100·128/255
	// = 50, 40·128/255 = 20 over the black background.
	clear();
	const sprite = keyedSprite([
		[200, 100, 40, 255],
		[200, 100, 40, 255],
	]);
	video.blitGameSprite(
		sprite,
		new Point(0, 0),
		BlitFlags.BLENDED | BlitFlags.ALPHA_MOD,
		new Color(0, 0, 0, 128),
	);
	assert.deepEqual(at(0, 0), [100, 50, 20, 255], "alpha-modded palette over black");
});
