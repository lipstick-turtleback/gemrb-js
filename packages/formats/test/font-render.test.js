// Law pins for the Font text-draw layer (r1016): GlyphAtlasPage::Draw color blits
// (Font.cpp:124–167), RenderLine (Font.cpp:404–491), RenderText (Font.cpp:248–402)
// and Print (Font.cpp:503–549). Synthetic glyphs + a recording Video fake; no real
// game data needed.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import {
	Font,
	IE_FONT_ALIGN_BOTTOM,
	IE_FONT_ALIGN_CENTER,
	IE_FONT_ALIGN_LEFT,
	IE_FONT_ALIGN_MIDDLE,
	IE_FONT_ALIGN_RIGHT,
	IE_FONT_SINGLE_LINE,
	PrintColors,
} from "../src/core/GUI/TextSystem/Font.js";
import { Region, Size } from "../src/core/Region.js";
import { Color, ColorBlack, ColorWhite } from "../src/core/RGBAColor.js";
import { BlitFlags } from "../src/core/Sprite2D.js";

/** Glyphs a=8w, b=10w, space=4w; Frame.h 14, Frame.y 7 → pos (0,0); LineHeight 14. */
const makeFont = (widths = { a: 8, b: 10, " ": 4 }, background = false) => {
	const font = new Font(background ? { colors: [] } : null, 14, 7, background);
	for (const [ch, w] of Object.entries(widths)) {
		font.createGlyphForCharSprite(ch.charCodeAt(0), {
			Frame: { w, h: 14, y: 7 },
			pixels: new Uint8Array(w * 14 * 4).fill(255),
			invertedPixels: new Uint8Array(w * 14 * 4).fill(127),
		});
	}
	return font;
};

/** Recording Video fake: the only member Font.drawGlyph/renderText touch. */
const makeVideo = (clip = new Region(0, 0, 1000, 1000)) => ({
	screenClip: clip,
	blits: [],
	blitSpriteRegion(spr, src, dst, flags, tint) {
		this.blits.push({ spr, src, dst, flags, tint });
	},
});

const RGN = new Region(0, 0, 100, 100);

test("Font.print: horizontal alignment places the line inside rgn", () => {
	const font = makeFont();
	// "ab" is 18 wide
	let video = makeVideo();
	assert.equal(font.print(RGN, "ab", IE_FONT_ALIGN_LEFT, null, video), 2);
	assert.deepEqual(
		video.blits.map((b) => [b.dst.x, b.dst.y]),
		[
			[0, 0],
			[8, 0],
		],
	);

	video = makeVideo();
	font.print(RGN, "ab", IE_FONT_ALIGN_RIGHT, null, video);
	assert.deepEqual(
		video.blits.map((b) => b.dst.x),
		[100 - 18, 100 - 18 + 8],
	);

	video = makeVideo();
	font.print(RGN, "ab", IE_FONT_ALIGN_CENTER, null, video);
	assert.deepEqual(
		video.blits.map((b) => b.dst.x),
		[Math.trunc((100 - 18) / 2), Math.trunc((100 - 18) / 2) + 8],
	);
});

test("Font.print: MIDDLE/BOTTOM adjust y even when it goes negative (BG2 GUIINV)", () => {
	const font = makeFont();
	let video = makeVideo();
	font.print(RGN, "ab", IE_FONT_ALIGN_MIDDLE, null, video);
	// StringSize("ab").h = LineHeight → y = (100-14)/2
	assert.equal(video.blits[0].dst.y, 43);

	video = makeVideo();
	font.print(RGN, "ab", IE_FONT_ALIGN_BOTTOM, null, video);
	assert.equal(video.blits[0].dst.y, 100 - 14);

	// rgn shorter than the text → negative offset is still applied upstream
	video = makeVideo();
	font.print(
		new Region(0, 0, 100, 4),
		"ab",
		IE_FONT_ALIGN_MIDDLE | IE_FONT_SINGLE_LINE,
		null,
		video,
	);
	assert.equal(video.blits[0].dst.y, Math.trunc((4 - 14) / 2));
});

test("Font.drawGlyph: the three color blit laws (Font.cpp:124–167)", () => {
	const fg = new Color(200, 10, 10, 255);
	const bg = new Color(10, 10, 200, 255);

	// normal (non-background) font: single fg blit, BLENDED|COLOR_MOD
	const plain = makeFont();
	let video = makeVideo();
	plain.print(RGN, "a", IE_FONT_ALIGN_LEFT, new PrintColors(fg, bg), video);
	assert.equal(video.blits.length, 1);
	assert.equal(video.blits[0].flags, BlitFlags.BLENDED | BlitFlags.COLOR_MOD);
	assert.ok(video.blits[0].tint.equals(fg), "the fg copy (Font.h:83–89)");

	// background font + palette: bg blit then inverted sheet ADD|COLOR_MOD fg
	const bgt = makeFont({ a: 8 }, true);
	video = makeVideo();
	bgt.print(RGN, "a", IE_FONT_ALIGN_LEFT, new PrintColors(fg, bg), video);
	assert.equal(video.blits.length, 2);
	assert.equal(video.blits[0].flags, BlitFlags.BLENDED | BlitFlags.COLOR_MOD);
	assert.ok(video.blits[0].tint.equals(bg));
	assert.equal(video.blits[1].flags, BlitFlags.ADD | BlitFlags.COLOR_MOD);
	assert.ok(video.blits[1].tint.equals(fg));
	assert.notEqual(video.blits[1].spr, video.blits[0].spr); // inverted sheet

	// fg black: the ADD pass would add nothing → only the bg blit (Font.cpp:155)
	video = makeVideo();
	bgt.print(RGN, "a", IE_FONT_ALIGN_LEFT, new PrintColors(ColorBlack, bg), video);
	assert.equal(video.blits.length, 1);
	assert.ok(video.blits[0].tint.equals(bg));

	// no colors: plain BLENDED with white
	video = makeVideo();
	plain.print(RGN, "a", IE_FONT_ALIGN_LEFT, null, video);
	assert.equal(video.blits.length, 1);
	assert.equal(video.blits[0].flags, BlitFlags.BLENDED);
	assert.ok(video.blits[0].tint.equals(ColorWhite));
});

test("Font.renderLine: kerning subtracts the table value before the glyph (Font.cpp:456)", () => {
	const font = makeFont();
	// upstream law: dp.x -= GetKerningOffset(left, right) — table value is subtracted
	font.kerning.set("97,98", -3);
	const video = makeVideo();
	font.print(RGN, "ab", IE_FONT_ALIGN_LEFT, null, video);
	assert.equal(video.blits[1].dst.x, 8 + 3);
});

test("Font.renderLine: unsupported chars fall back, out-of-range chars skip (Font.cpp:450)", () => {
	const font = makeFont(); // a=97 b=98 space=32 → atlasIndexSize 99
	assert.equal(font.atlasIndexSize, 99);
	const video = makeVideo();
	// 'c' (99) is within the AtlasIndex growth → first-usable-glyph fallback;
	// 'd' (100) is > atlasIndexSize (upstream off-by-one kept) → silently skipped.
	assert.equal(font.print(RGN, "cd", IE_FONT_ALIGN_LEFT, null, video), 2);
	assert.equal(video.blits.length, 1);
	assert.equal(video.blits[0].dst.x, 0);
});

test("Font.renderText: wraps onto the next LineHeight band", () => {
	const font = makeFont({ a: 8, " ": 4 });
	const video = makeVideo();
	// "aa aa" into a 16-wide box: line 1 = "aa", the wrapping space is consumed
	assert.equal(font.print(new Region(0, 0, 16, 40), "aa aa", IE_FONT_ALIGN_LEFT, null, video), 5);
	assert.deepEqual(
		video.blits.map((b) => [b.dst.x, b.dst.y]),
		[
			[0, 0],
			[8, 0],
			[0, 14],
			[8, 14],
		],
	);
});

test("Font.renderLine: a word wider than the line truncates at the edge (Font.cpp:427–432)", () => {
	const font = makeFont({ a: 8 });
	const video = makeVideo();
	// "aaa" into a 10-wide box: StringSize forces a break after 1 char
	const ret = font.print(
		new Region(0, 0, 10, 14),
		"aaa",
		IE_FONT_ALIGN_LEFT | IE_FONT_SINGLE_LINE,
		null,
		video,
	);
	assert.equal(ret, 1);
	assert.equal(video.blits.length, 1);
	assert.equal(video.blits[0].dst.x, 0);
});

test("Font.renderText: offscreen region fast-paths renderLine (Font.cpp:305–314)", () => {
	const font = makeFont();
	const video = makeVideo(new Region(900, 900, 100, 100)); // no intersection with rgn
	assert.equal(font.print(RGN, "ab", IE_FONT_ALIGN_LEFT, null, video), 2);
	assert.equal(video.blits.length, 0);
});

test("Font.renderText: trailing newline bumps the returned point (Font.cpp:390–396)", () => {
	const font = makeFont();
	const video = makeVideo();
	const point = { x: 0, y: 0 };
	assert.equal(font.print(RGN, "aa\n", IE_FONT_ALIGN_LEFT, null, video, point), 3);
	assert.equal(video.blits.length, 2);
	// one full line drawn, then the trailing-\n bump; point keeps the line top
	assert.deepEqual([point.x, point.y], [16, 14]);
});

test("Font.print: invalid region draws nothing (Font.cpp:495)", () => {
	const font = makeFont();
	assert.equal(font.print(new Region(0, 0, 0, 40), "ab", IE_FONT_ALIGN_LEFT, null, makeVideo()), 0);
});

test("StringSize kerns every pair inside a word, as RenderLine draws it (port deviation, LASTWORD-1)", () => {
	// TTF-style kerning between a and b (positive offset = glyphs pulled together)
	const font = makeFont();
	font.kerning.set("97,98", 1);
	assert.equal(font.stringSize("ab").w, 8 + 10 - 1, "the first word too (Font.cpp:593 skips it)");
	assert.equal(font.stringSize("a ab").w, 8 + 4 + 17);
	// RenderLine draws the space as a word of its own, so it never kerns with the next letter
	font.kerning.set("32,97", 5);
	assert.equal(font.stringSize("a ab").w, 8 + 4 + 17);
	// chrW is an ieWord: a kerning offset larger than the glyph wraps mod 2^16
	const wide = makeFont();
	wide.kerning.set("97,97", 9);
	assert.equal(wide.stringSize("aa").w, (8 + ((8 - 9) & 0xffff)) & 0xffff);
});

test("WRAPBREAK-1: a line break right behind a wrapped word counts", () => {
	const font = new Font(null, 10, 8);
	for (const code of [32, 97, 98])
		font.createGlyphForCharSprite(code, { Frame: { w: 4, h: 8, y: 8 } });
	const lines = (text, w) =>
		font.stringSize(text, { size: new Size(w, 0), numLines: 0, forceBreak: true }).h / 10;
	assert.equal(lines("aaaa bb", 28), 1);
	for (const [text, count] of [
		["aaaa bbbb", 2],
		["aaaa bbbb\n", 3],
		["aaaa bbbb\na", 3],
		["aaaa bbbb\n\na", 4],
		["aaaa bbbb \na", 3],
	])
		assert.equal(lines(text, 28), count, JSON.stringify(text));
	const first = { size: new Size(28, 0), numLines: 1, forceBreak: true };
	font.stringSize("aaaa bbbb\na", first);
	assert.equal(first.numChars, 5, "the first line alone ends before the word");
});
