// Pins the glyph-atlas *upload* law — the half of Font.cpp the headless harness could
// never see.
//
// Font::AddGlyph writes each new glyph into the page buffer and then, precisely because
// a glyph can join a page that has already been drawn, tells the driver to re-read it:
//
//   Font.cpp:88–91   `const void* pixels = Sheet->LockSprite(); assert(pixels == pageData);`
//   Font.cpp:110–112 `Sheet->UnlockSprite();`
//
// and the sheet itself comes from the driver (`Sheet = VideoDriver->CreateSprite(SheetRegion,
// pageData, fmt)`, Font.cpp:126–149). Both matter only when the sheet outlives the glyph
// set: BAM fonts add every glyph before the first draw, but TTFFont rasterizes lazily
// (TTFFont.cpp:139–151), so its pages keep growing after the driver has already copied
// them into a texture. Without the lock/unlock the driver never re-uploads and every
// later glyph draws as a blank advance — the "missing letters" seen in the web host.
//
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Font, Glyph, GlyphAtlasPage, PrintColors } from "../src/core/GUI/TextSystem/Font.js";
import { Point, Region, Size } from "../src/core/Region.js";
import { Color, ColorWhite } from "../src/core/RGBAColor.js";
import { PixelFormat } from "../src/core/Video/Pixels.js";

const BPP = 4;

/** A `w × h` opaque sprite for CreateGlyphForCharSprite (Frame.y puts pos.y at 0). */
const spriteFor = (w, h) => ({
	Frame: { w, h, y: h },
	pixels: new Uint8Array(w * h * BPP).fill(200),
});

/** The same bitmap as a Glyph, for GlyphAtlasPage::AddGlyph directly. */
const glyphFor = (w, h, pos = new Point(0, 0)) =>
	new Glyph(new Size(w, h), pos, new Uint8Array(w * h * BPP).fill(200), w, BPP);

/**
 * Recording video driver: `createSprite` hands back a sprite that counts its lock and
 * unlock calls, which is exactly the SDL driver's `SDLTextureSprite2D` contract
 * (SDLSurfaceSprite2D.cpp:73–94 — UnlockSprite → Invalidate → re-upload in GetTexture).
 */
const makeVideo = () => {
	const created = [];
	const blits = [];
	return {
		created,
		blits,
		createSprite(rgn, pixels, fmt) {
			const sheet = {
				Frame: rgn,
				pixels,
				format: fmt,
				locks: 0,
				unlocks: 0,
				lockSprite() {
					this.locks++;
					return this.pixels;
				},
				unlockSprite() {
					this.unlocks++;
				},
			};
			created.push(sheet);
			return sheet;
		},
		blitSpriteRegion(spr, src, dst, flags, tint) {
			blits.push({ spr, src, dst, flags, tint });
		},
	};
};

/** A font with one packed glyph, ready for a draw. */
const fontWithGlyph = (chr = 97, w = 5, h = 6, background = false) => {
	const font = new Font(background ? { colors: [] } : null, 13, 11, background);
	font.createGlyphForCharSprite(chr, spriteFor(w, h));
	return font;
};

test("the atlas sheet is built by the driver over the live page buffer (Font.cpp:126)", () => {
	const font = fontWithGlyph();
	const page = font.Atlas[0];
	const video = makeVideo();
	page.draw(97, new Region(0, 0, 5, 6), null, video);

	assert.equal(video.created.length, 1, "one CreateSprite call, not a bare Sprite2D");
	const sheet = video.created[0];
	assert.equal(page.Sheet, sheet, "the page keeps the driver's sprite");
	assert.equal(sheet.pixels, page.pageData, "the sheet wraps the page buffer, not a copy");
	assert.deepEqual(
		[sheet.Frame.w, sheet.Frame.h],
		[page.SheetRegion.w, page.SheetRegion.h],
		"the sheet spans the whole page",
	);
	assert.equal(video.blits.length, 1, "the glyph draws through that sheet");
	assert.equal(video.blits[0].spr, sheet);
});

test("a glyph added after the sheet exists locks and unlocks it (Font.cpp:88–112)", () => {
	const font = fontWithGlyph();
	const page = font.Atlas[0];
	const video = makeVideo();
	page.draw(97, new Region(0, 0, 5, 6), null, video);
	const sheet = page.Sheet;
	assert.equal(sheet.locks, 0, "drawing alone writes nothing back");

	// the lazily rasterized glyph: TTFFont::GetGlyph → CreateGlyphForCharSprite
	font.createGlyphForCharSprite(98, spriteFor(6, 6));

	assert.equal(sheet.locks, 1, "AddGlyph locks the sheet before writing the page");
	assert.equal(sheet.unlocks, 1, "and unlocks it after, which is the re-upload trigger");
	assert.equal(page.Sheet, sheet, "the same sprite is reused — the driver re-reads it");
	assert.equal(video.created.length, 1, "no second atlas sheet is built");
});

test("a page with no sheet yet writes without a lock (Font.cpp:89 `if (Sheet)`)", () => {
	const font = fontWithGlyph();
	const page = font.Atlas[0];
	font.createGlyphForCharSprite(98, spriteFor(6, 6));
	assert.equal(page.Sheet, null, "nothing has drawn yet");
	const video = makeVideo();
	page.draw(97, new Region(0, 0, 5, 6), null, video);
	assert.equal(video.created.length, 1, "the sheet is built on the first draw");
	assert.equal(video.created[0].locks, 0, "the load-time glyphs never locked");
});

test("the inverted sheet is invalidated too (background fonts, Font.cpp:139–149)", () => {
	// A background font's page keeps a second, inverted buffer; both are written by
	// AddGlyph, so both sheets must be told.
	const font = new Font({ colors: [] }, 13, 11, true);
	const glyphSprite = spriteFor(5, 6);
	glyphSprite.invertedPixels = new Uint8Array(5 * 6 * BPP).fill(127);
	font.createGlyphForCharSprite(97, glyphSprite);
	const page = font.Atlas[0];
	const video = makeVideo();
	const colors = new PrintColors(ColorWhite, new Color(0, 0, 0, 255));
	page.draw(97, new Region(0, 0, 5, 6), colors, video);
	assert.equal(video.created.length, 2, "normal sheet + inverted sheet");
	const [, inverted] = video.created;
	assert.equal(page.invertedSheet, inverted);

	const second = spriteFor(6, 6);
	second.invertedPixels = new Uint8Array(6 * 6 * BPP).fill(127);
	font.createGlyphForCharSprite(98, second);
	assert.equal(video.created[0].unlocks, 1, "the normal sheet is unlocked");
	assert.equal(inverted.unlocks, 1, "the inverted sheet is unlocked");
});

test("a full page hands the driver a new sheet over the grown buffer", () => {
	const page = new GlyphAtlasPage(new Size(12, 4), null);
	const video = makeVideo();
	assert.equal(page.addGlyph(97, glyphFor(4, 4, new Point(0, 0))), true);
	page.draw(97, new Region(0, 0, 4, 4), null, video);
	const first = page.Sheet;
	assert.deepEqual([first.Frame.w, first.Frame.h], [12, 4], "page starts at LineHeight");

	// a taller glyph grows the page: #grow swaps the buffer and drops the sheets
	assert.equal(page.addGlyph(98, glyphFor(4, 9, new Point(0, 0))), true);
	assert.equal(page.Sheet, null, "growth invalidates the old sheet");
	assert.equal(page.SheetRegion.h, 9);
	page.draw(98, new Region(0, 0, 4, 9), null, video);
	assert.equal(video.created.length, 2, "the next draw builds a sheet over the new buffer");
	assert.equal(page.Sheet.pixels, page.pageData, "over the grown buffer, not the old one");
	assert.notEqual(page.Sheet, first);
});

test("a driver that refuses the sheet is named and the page still draws (rule 12)", () => {
	const font = fontWithGlyph();
	const page = font.Atlas[0];
	const blits = [];
	const refused = {
		createSprite: () => null,
		blitSpriteRegion(spr, src, dst, flags, tint) {
			blits.push({ spr, src, dst, flags, tint });
		},
	};
	page.draw(97, new Region(0, 0, 5, 6), null, refused);
	assert.ok(page.Sheet, "a plain sprite stands in");
	assert.equal(page.Sheet.format.Bpp, PixelFormat.rgba32Bit().Bpp, "it keeps the RGBA page format");
	assert.equal(page.Sheet.pixels, page.pageData);
	assert.equal(blits.length, 1, "the glyph still draws");
});

test("letters with a denser picture fill a denser page, offered once to the driver", () => {
	const font = new Font(null, 13, 11, false);
	const add = (chr, value) =>
		font.createGlyphForCharSprite(chr, {
			...spriteFor(2, 3),
			dense: { density: 2, pixels: new Uint8Array(4 * 6 * BPP).fill(value) },
		});
	add(97, 50);
	add(98, 60);
	const offers = [];
	const video = { ...makeVideo(), setDensePixels: (...args) => offers.push(args) };
	const page = font.Atlas[0];
	page.ensureSheets(video);
	page.ensureSheets(video);
	assert.equal(offers.length, 1);
	const [pixels, density, dense] = offers[0];
	assert.equal(pixels, page.pageData, "known by the memory of the normal page");
	assert.equal(density, 2);
	assert.equal(dense.length, page.pageData.length * 4);
	const { x, y } = page.segments?.get(98) ?? font.findGlyph(98);
	assert.equal(dense[(y * 2 * page.SheetRegion.w * 2 + x * 2) * BPP], 60, "at twice the place");
});
