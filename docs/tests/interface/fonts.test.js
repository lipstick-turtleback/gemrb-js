// SPDX-License-Identifier: GPL-2.0-or-later
// Executable checks for docs/engine/mechanics/interface/fonts.md.
//
// The page's draw layer (Print → RenderText → RenderLine → GlyphAtlasPage::Draw)
// is checkable headlessly: the engine owns the layout arithmetic and hands the
// driver one blit per glyph. The tests build a synthetic Font (glyphs are plain
// pixel arrays, no BAM needed) and read the blit calls back — a glyph advance is
// the sheet segment's width, so "which glyph at which x" is the whole layout.

import assert from "node:assert/strict";
import test from "node:test";
import {
	Font,
	IE_FONT_ALIGN_BOTTOM,
	IE_FONT_ALIGN_CENTER,
	IE_FONT_ALIGN_MIDDLE,
	IE_FONT_ALIGN_RIGHT,
	IE_FONT_NO_CALC,
	IE_FONT_SINGLE_LINE,
	PrintColors,
} from "../../../packages/engine/src/core/GUI/TextSystem/Font.js";
import { Palette } from "../../../packages/engine/src/core/Palette.js";
import { Point, Region } from "../../../packages/engine/src/core/Region.js";
import { Color, ColorBlack, ColorWhite } from "../../../packages/engine/src/core/RGBAColor.js";
import { BlitFlags } from "../../../packages/engine/src/core/Sprite2D.js";
import { loadBamFontFromFactory } from "../../../packages/engine/src/plugins/BAMImporter/BAMFontManager.js";

/** Video stand-in: every glyph arrives as one blitSpriteRegion on the atlas sheet. */
function recordingVideo(clip = new Region(0, 0, 1000, 1000)) {
	const video = {
		screenClip: clip,
		glyphs: [],
		createSprite(rgn) {
			return { Frame: { x: 0, y: 0, w: rgn.w, h: rgn.h }, sheet: true };
		},
		blitSpriteRegion(sheet, segment, dest, flags, tint) {
			video.glyphs.push({ sheet, x: dest.x, y: dest.y, w: segment.w, h: segment.h, flags, tint });
		},
		getScreenClip() {
			return video.screenClip;
		},
	};
	return video;
}

/** A font with one solid glyph per character in `chars`, `glyphW` wide. */
function syntheticFont(
	chars,
	glyphW = 5,
	{ lineHeight = 10, baseline = 8, background = false } = {},
) {
	const font = new Font(null, lineHeight, baseline, background);
	if (background) font.palette = { colors: [] };
	for (const ch of chars) {
		const pixels = new Uint8Array(glyphW * lineHeight * 4).fill(1);
		font.createGlyphForCharSprite(ch.charCodeAt(0), {
			Frame: { x: 0, y: 0, w: glyphW, h: lineHeight },
			pixels,
			// BAMFontManager supplies the pre-inverted sheet (255 − rgb); without it
			// GlyphAtlasPage has no invertedSheet and skips the foreground blit.
			invertedPixels: background ? new Uint8Array(glyphW * lineHeight * 4).fill(2) : null,
		});
	}
	return font;
}

test("Print: MIDDLE/BOTTOM offset y by the measured text height, and NO_CALC substitutes the region height", () => {
	const font = syntheticFont("ab");
	const video = recordingVideo();
	// Two lines of LineHeight 10 → measured height 20 in a 40-tall region: MIDDLE
	// adds trunc((40 − 20)/2) = 10, BOTTOM adds 40 − 20 = 20 (Font.cpp:501–547).
	// A glyph blits at lineY + glyph.pos.y, and pos.y = Baseline − sprite.Frame.y
	// (Font.cpp:193–216), so the line origins are the blit y minus the baseline.
	const lineOrigins = (glyphs) =>
		glyphs.filter((g, i) => i % 2 === 0).map((g) => g.y - font.Baseline);
	font.print(new Region(0, 0, 100, 40), "ab\nab", IE_FONT_ALIGN_MIDDLE, null, video);
	assert.deepEqual(lineOrigins(video.glyphs), [10, 20]);
	video.glyphs.length = 0;
	font.print(new Region(0, 0, 100, 40), "ab\nab", IE_FONT_ALIGN_BOTTOM, null, video);
	assert.deepEqual(lineOrigins(video.glyphs), [20, 30]);
	// The BG2 GUIINV quirk: with NO_CALC and a string StringSize could not fit, the
	// height is taken as rgn.h — so a two-line string in a 12-tall box is pushed up
	// by (12 − 12)/2 = 0 and starts at the very top, scrolling out of the box.
	video.glyphs.length = 0;
	font.print(
		new Region(0, 0, 6, 12),
		"ab ab ab",
		IE_FONT_ALIGN_MIDDLE | IE_FONT_NO_CALC,
		null,
		video,
	);
	assert.equal(video.glyphs[0].y - font.Baseline, 0);
	// Without NO_CALC the same call measures the text (here clipped to one line by
	// the tiny width) and the offset differs — the flag is what changes the law:
	// (12 − 10)/2 = 1, against the 0 above (Font.cpp:493–524).
	video.glyphs.length = 0;
	font.print(new Region(0, 0, 6, 12), "ab ab ab", IE_FONT_ALIGN_MIDDLE, null, video);
	assert.equal(video.glyphs.length, 2, "the 6 px box clips the run to its first two glyphs");
	assert.equal(video.glyphs[0].y - font.Baseline, 1, "mid-aligned on the measured 10 px line");
	// An invalid region prints nothing at all (Font.cpp:493).
	video.glyphs.length = 0;
	assert.equal(font.print(new Region(0, 0, 0, 0), "ab", 0, null, video), 0);
	assert.deepEqual(video.glyphs, []);
});

test("RenderText: a wrapped line resumes at the next word and charCount counts the skipped space", () => {
	const font = syntheticFont("ab "); // advance 5 each, LineHeight 10
	const video = recordingVideo();
	const point = new Point();
	// "ab ab" = 5+5+5+5+5 = 25 px in a 12-wide region: the first line is "ab", the
	// rest wraps; the space is skipped, so 4 glyph blits and 5 consumed characters.
	const consumed = font.print(new Region(0, 0, 12, 60), "ab ab", 0, null, video, point);
	assert.equal(video.glyphs.length, 4, "no blit for the whitespace");
	assert.deepEqual(
		video.glyphs.map((g) => [g.x, g.y - font.Baseline]),
		[
			[0, 0],
			[5, 0],
			[0, 10],
			[5, 10],
		],
	);
	assert.equal(consumed, 5, "linePos advanced past the skipped space (Font.cpp:373–386)");
	assert.equal(point.y, 10, "the returned point is the top of the last rendered line");
});

test("RenderText: the offscreen fast path skips renderLine but keeps the same layout", () => {
	const font = syntheticFont("ab");
	const onscreen = recordingVideo();
	const offscreen = recordingVideo(new Region(500, 500, 10, 10)); // no overlap with rgn
	const a = new Point();
	const b = new Point();
	const text = "ab\nab";
	const consumedOn = font.print(new Region(0, 0, 100, 40), text, 0, null, onscreen, a);
	const consumedOff = font.print(new Region(0, 0, 100, 40), text, 0, null, offscreen, b);
	assert.equal(offscreen.glyphs.length, 0, "nothing is blitted outside the screen clip");
	assert.equal(consumedOff, consumedOn);
	assert.deepEqual([b.y, a.y], [10, 10], "the second (last rendered) line starts at y=10");
	// A trailing newline bumps the returned point by one more LineHeight
	// (Font.cpp:388–394): the point names the top of the last *rendered* line.
	const trailing = new Point();
	// Without the trailing newline the point would name line 0; the extra LineHeight
	// pushes it to line 1 (Font.cpp:388–394).
	font.print(new Region(0, 0, 100, 40), "ab\n", 0, null, onscreen, trailing);
	assert.equal(trailing.y, 10);
});

test("RenderLine: kerning is subtracted before the glyph, and the atlas-index skip is upstream's off-by-one", () => {
	const font = syntheticFont("AB"); // chars 65, 66 → AtlasIndex.length 67
	font.kerning.set("65,66", 2);
	const video = recordingVideo();
	font.print(new Region(0, 0, 100, 10), "AB", 0, null, video);
	// dp.x -= getKerningOffset(prev, cur) happens *before* the blit (Font.cpp:454),
	// so B lands at 5 − 2 = 3.
	assert.deepEqual(
		video.glyphs.map((g) => g.x),
		[0, 3],
	);
	// `currChar > AtlasIndex.size()` (Font.cpp:448) is an off-by-one: after A(65) and
	// B(66) the dense index is 67 long, so C(67) is NOT skipped — it renders through
	// GetGlyph's fallback — while D(68) is dropped and consumes no advance.
	video.glyphs.length = 0;
	font.print(new Region(0, 0, 100, 10), "ABCD", 0, null, video);
	assert.equal(video.glyphs.length, 3, "D is dropped, not drawn and not advanced");
	assert.deepEqual(
		video.glyphs.map((g) => g.x),
		[0, 3, 8],
	);
	// \r and \n are line breaks, never glyphs.
	video.glyphs.length = 0;
	font.print(new Region(0, 0, 100, 40), "A\rB", 0, null, video);
	assert.equal(video.glyphs.length, 2);
});

test("GlyphAtlasPage::Draw: two blits for a background font, one otherwise, plain white with no colors", () => {
	const bg = new PrintColors(new Color(10, 20, 30, 255), new Color(40, 50, 60, 255));
	const plain = syntheticFont("a");
	const plainVideo = recordingVideo();
	plain.print(new Region(0, 0, 100, 10), "a", 0, bg, plainVideo);
	// Font without background: a single BLENDED|COLOR_MOD blit tinted fg.
	assert.deepEqual(
		plainVideo.glyphs.map((g) => [g.flags, g.tint]),
		[[BlitFlags.BLENDED | BlitFlags.COLOR_MOD, bg.fg]],
	);
	const noColors = recordingVideo();
	plain.print(new Region(0, 0, 100, 10), "a", 0, null, noColors);
	assert.deepEqual(
		noColors.glyphs.map((g) => [g.flags, g.tint]),
		[[BlitFlags.BLENDED, ColorWhite]],
	);
	// Font with background: the sheet tinted bg, then the inverted sheet ADD-tinted fg
	// (Font.cpp:152–163). A black foreground adds nothing and skips the second blit.
	const bgFont = syntheticFont("a", 5, { background: true });
	const twoWay = recordingVideo();
	bgFont.print(new Region(0, 0, 100, 10), "a", 0, bg, twoWay);
	assert.deepEqual(
		twoWay.glyphs.map((g) => [g.flags, g.tint]),
		[
			[BlitFlags.BLENDED | BlitFlags.COLOR_MOD, bg.bg],
			[BlitFlags.ADD | BlitFlags.COLOR_MOD, bg.fg],
		],
	);
	const blackFg = recordingVideo();
	bgFont.print(new Region(0, 0, 100, 10), "a", 0, new PrintColors(ColorBlack, bg.bg), blackFg);
	assert.equal(blackFg.glyphs.length, 1);
});

test("BAMFontManager: the inverted sheet is 255−rgb with alpha kept, and palette index 0 is transparent on both", () => {
	// One 2×1 glyph whose source pixels are palette indices 1 and 0.
	const palette = new Palette();
	palette.copyColors(0, [
		new Color(200, 100, 50, 255), // index 0 — the transparent key
		new Color(10, 20, 30, 128),
		new Color(40, 50, 60, 200),
	]);
	const sprite = {
		Frame: { x: 0, y: 2, w: 2, h: 2 },
		pixels: new Uint8Array([1, 0]),
		getPalette: () => palette,
		cursor: {
			Frame: { x: 0, y: 0, w: 2, h: 2 },
			pixels: new Uint8Array([1]),
			getPalette: () => palette,
		},
	};
	const factory = {
		getFrame: (frame, cycle = 0) => (cycle === 0 && frame === 0 ? sprite : sprite.cursor),
		getCycleCount: () => 2,
		getCycleSize: () => 1,
		getFrameWithoutCycle: () => sprite,
	};
	const font = loadBamFontFromFactory(factory, "TESTSML", true);
	assert.equal(font.background, true);
	// Non-numeric font: baseline = frame(0,0).h, line height = frame(0,1).h
	// (BAMFontManager.cpp:65–73).
	assert.deepEqual([font.Baseline, font.LineHeight], [2, 2]);
	const page = font.Atlas[0];
	// The first two RGBA pixels of the glyph row: index 1 as-is, index 0 keeps its
	// RGB but gets alpha 0 — the transparency key is `applyPalette`'s third argument,
	// the pixel format's transparent index 0 (Font.cpp:129–131, Palette.js colorKey).
	assert.deepEqual([...page.pageData.slice(0, 8)], [10, 20, 30, 128, 200, 100, 50, 0]);
	// The inverted sheet keeps alpha and flips only the colour channels.
	assert.deepEqual([...page.invertedPageData.slice(0, 8)], [245, 235, 225, 128, 55, 155, 205, 0]);
});

test("the glyph atlas packs to the right of the previous glyph and starts a new 1024-wide page when full", () => {
	const font = new Font(null, 8, 8, false);
	const wide = { Frame: { x: 0, y: 0, w: 1000, h: 8 }, pixels: new Uint8Array(1000 * 8 * 4) };
	font.createGlyphForCharSprite(65, wide);
	assert.equal(font.Atlas.length, 1);
	assert.deepEqual(
		[font.Atlas[0].SheetRegion.w, font.Atlas[0].segments.get(65).x],
		[1024, 0],
		"a page is 1024 wide and the glyph lands at its start (Font.cpp:193–216)",
	);
	// The next 1000-wide glyph cannot fit beside it → a second page, index 0 again.
	const second = { Frame: { x: 0, y: 0, w: 1000, h: 8 }, pixels: new Uint8Array(1000 * 8 * 4) };
	font.createGlyphForCharSprite(66, second);
	assert.equal(font.Atlas.length, 2);
	assert.deepEqual([font.Atlas[1].segments.get(66).x, font.AtlasIndex[66].pageIdx], [0, 1]);
	// A glyph that grows the page height instead of starting a page (Font.cpp:80–98).
	const tall = { Frame: { x: 0, y: 0, w: 4, h: 20 }, pixels: new Uint8Array(4 * 20 * 4) };
	font.createGlyphForCharSprite(67, tall);
	assert.equal(font.Atlas.length, 2);
	// AddGlyph grows the page to h + |pos.y| (Font.cpp:80–98); pos.y is the baseline
	// placement, 8 here.
	assert.equal(font.Atlas[1].SheetRegion.h, 20 + 8);
});
