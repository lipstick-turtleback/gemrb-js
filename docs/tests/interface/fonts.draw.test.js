// SPDX-License-Identifier: GPL-2.0-or-later
// The glyph draw shapes of docs/engine/mechanics/interface/fonts.md §"The draw layer", as
// framebuffer pixels through the real video seam (SDL20VideoDriver over createSDL(), the
// harness of control-drawing.btnpic.test.js). fonts.test.js reads the blit *arguments*; this
// file proves what the driver does with them, which is where the page's shape list lives:
// GlyphAtlasPage::Draw Font.cpp:124–167 — the three shapes at :152–166, the bg pass
// `BLENDED|COLOR_MOD` tinted bg (:154), the inverted sheet's `ADD|COLOR_MOD` fg pass behind
// TWO gates, `colors->fg != ColorBlack` and `font->palette` (:156), and the plain white
// `BLENDED` blit when no colors arrive (:165). Kerning is subtracted before the glyph
// (:453–455). The sheet reaches the driver as a real sprite (`createSprite`, :133), so the
// tints are the renderer's own arithmetic.
import assert from "node:assert/strict";
import test from "node:test";
import { createSDL } from "@gemrb-js/sdl";
import { Font, PrintColors } from "../../../packages/engine/src/core/GUI/TextSystem/Font.js";
import { Palette } from "../../../packages/engine/src/core/Palette.js";
import { Point, Region } from "../../../packages/engine/src/core/Region.js";
import { Color, ColorBlack } from "../../../packages/engine/src/core/RGBAColor.js";
import { BufferFormat } from "../../../packages/engine/src/core/Video/Video.js";
import { SDL20VideoDriver } from "../../../packages/engine/src/plugins/SDLVideo/SDL20Video.js";

const SIZE = [40, 20];

/** A software-rendered 40×20 display, cleared to opaque black. */
function composer() {
	const SDL = createSDL({ now: () => 0, log: () => {} });
	const video = new SDL20VideoDriver(SDL);
	assert.equal(video.init(), 0);
	assert.equal(video.createDisplay({ w: SIZE[0], h: SIZE[1] }, 32, false, "fontdraw", false), 0);
	const buffer = video.createBuffer(new Region(0, 0, SIZE[0], SIZE[1]), BufferFormat.DISPLAY);
	video.pushDrawingBuffer(buffer);
	const clear = () =>
		video.drawRect(new Region(0, 0, SIZE[0], SIZE[1]), new Color(0, 0, 0, 255), true);
	clear();
	const at = (x, y) => {
		const shot = video.getScreenshot(new Region(0, 0, SIZE[0], SIZE[1]), buffer);
		const c = shot.getPixel(new Point(x, y));
		return [c.r, c.g, c.b];
	};
	return { video, at, clear };
}

/**
 * Two 5×10 glyphs, 'a' and 'b', with a mid-grey sheet and (for a background font) its
 * pre-inverted 127 sheet. LineHeight 10, Baseline 8: a glyph blits at lineY + Baseline,
 * so a line at y=2 covers rows 10–19 in the display.
 */
function font({ background = false, palette = true, kerning = 0 } = {}) {
	const f = new Font(null, 10, 8, background);
	if (background && palette) f.palette = new Palette();
	const sheet = (value) => {
		const px = new Uint8Array(5 * 10 * 4);
		for (let i = 0; i < 5 * 10; i++) px.set([value, value, value, 255], i * 4);
		return px;
	};
	for (const ch of "ab") {
		f.createGlyphForCharSprite(ch.charCodeAt(0), {
			Frame: { x: 0, y: 0, w: 5, h: 10 },
			pixels: sheet(128),
			invertedPixels: background ? sheet(127) : null,
		});
	}
	if (kerning) f.kerning.set("97,98", kerning);
	return f;
}

const REGION = new Region(2, 2, 30, 10);

test("no colors: one plain BLENDED blit tinted white, and the advance is the sheet width (Font.cpp:165)", () => {
	const { video, at } = composer();
	font().print(REGION, "ab", 0, null, video);
	// 'a' starts at x=2, 'b' at x=7 (advance = the glyph's 5 px), both on rows 10–19.
	assert.deepEqual(at(3, 12), [128, 128, 128], "'a' keeps its sheet value");
	assert.deepEqual(at(8, 12), [128, 128, 128], "'b' is one advance further");
	assert.deepEqual(at(6, 12), [128, 128, 128], "the last column of 'a' is still 'a'");
	assert.deepEqual(at(11, 12), [128, 128, 128], "'b' ends at column 11");
	assert.deepEqual(at(12, 12), [0, 0, 0], "nothing past the second glyph");
});

test("colors without a background: one COLOR_MOD pass in fg (Font.cpp:161–162)", () => {
	const { video, at } = composer();
	const fg = new Color(0, 255, 0, 255);
	font().print(REGION, "ab", 0, new PrintColors(fg, ColorBlack), video);
	// texel × mod: 128/255 of green, round-to-nearest.
	assert.deepEqual(at(3, 12), [0, 128, 0], "the fg tint modulates the sheet");
	assert.deepEqual(at(8, 12), [0, 128, 0]);
});

test("a background font draws bg then the inverted sheet's ADD fg; no palette leaves the bg pass alone (Font.cpp:152–160)", () => {
	const bg = new Color(0, 0, 255, 255);
	const red = new Color(255, 0, 0, 255);
	{
		// bg pass: 128/255 × blue = 128; fg pass: ADD 127/255 × red = 127.
		const { video, at } = composer();
		font({ background: true }).print(REGION, "ab", 0, new PrintColors(red, bg), video);
		assert.deepEqual(at(3, 12), [127, 0, 128], "both passes land, ADD after BLENDED");
	}
	{
		// `colors->fg != ColorBlack` is an optimisation, not a pixel law — ADD of black
		// adds nothing — so this case asserts the equivalence, not a visible gate.
		const { video, at } = composer();
		font({ background: true }).print(REGION, "ab", 0, new PrintColors(ColorBlack, bg), video);
		assert.deepEqual(at(3, 12), [0, 0, 128], "black fg ≡ no fg pass");
	}
	{
		// font->palette is the second gate: no inverted sheet was built (:135).
		const { video, at } = composer();
		font({ background: true, palette: false }).print(
			REGION,
			"ab",
			0,
			new PrintColors(red, bg),
			video,
		);
		assert.deepEqual(at(3, 12), [0, 0, 128], "a non-paletted font gets no fg pass");
	}
});

test("kerning is subtracted before the glyph, so the pair closes up (Font.cpp:453–455)", () => {
	const { video, at } = composer();
	font({ kerning: 1 }).print(REGION, "ab", 0, null, video);
	// 'a' spans 2–6; the 1 px pair kern pulls 'b' from 7 to 6, and its last column to 10.
	assert.deepEqual(at(6, 12), [128, 128, 128], "'b' starts one pixel early");
	assert.deepEqual(at(11, 12), [0, 0, 0], "…and ends one pixel early");
	assert.deepEqual(at(10, 12), [128, 128, 128], "the shifted 'b' reaches column 10");
});
