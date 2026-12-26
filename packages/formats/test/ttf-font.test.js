// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Point, Region } from "../src/core/Region.js";
import {
	loadTtfFont,
	TTFFontManager,
	ttfPalette,
} from "../src/plugins/TTFImporter/TTFFontManager.js";

test("TTFFont caches rasterized glyphs and keeps the font's baseline and spacing", async () => {
	const data = Uint8Array.of(1);
	let reads = 0;
	const font = await loadTtfFont(data, 14, (bytes, size) => {
		assert.equal(bytes, data);
		assert.equal(size, 14);
		return {
			baseline: 12,
			lineHeight: 16,
			getGlyph(chr) {
				reads++;
				return chr === 65
					? { width: 2, height: 1, top: 10, coverage: Uint8Array.of(64, 255) }
					: null;
			},
			getKerningOffset: () => 1,
		};
	});
	assert.equal(font.Baseline, 12);
	assert.equal(font.LineHeight, 16);
	assert.equal(font.background, false);
	assert.equal(font.getGlyph(32).size.w, 4);
	assert.equal(font.getGlyph(9).size.w, 16);
	const glyph = font.getGlyph(65);
	assert.equal(glyph.pos.y, 2);
	// the glyph pixels live in the atlas page now, so read the one-row glyph with its stride
	const rows = Array.from({ length: glyph.size.h * glyph.size.w * 4 }, (_, i) => {
		const row = Math.trunc(i / (glyph.size.w * 4));
		const col = i % (glyph.size.w * 4);
		return glyph.pixels[row * glyph.pitch * 4 + col];
	});
	assert.deepEqual(rows, [64, 64, 64, 128, 255, 255, 255, 255]);
	assert.equal(font.getGlyph(65), glyph);
	assert.equal(reads, 1);
	assert.equal(font.getGlyph(999), font.getGlyph(32));
	assert.equal(font.getKerningOffset(65, 66), 1);
	const blits = [];
	const pen = new Point();
	assert.equal(
		font.renderLine("A A", new Region(0, 0, 100, 16), pen, null, {
			blitSpriteRegion: (_sprite, _src, dst) => blits.push(dst.x),
		}),
		3,
	);
	assert.deepEqual(blits, [0, 2, 6], "a space advances the pen by four pixels");
});

test("TTFFontManager: Import/Close/GetFont shape and the white→black alpha palette", async () => {
	const bytes = Uint8Array.of(9, 9);
	const opened = [];
	const face = {
		baseline: 11,
		lineHeight: 15,
		scalable: true,
		getGlyph: () => null,
		getKerningOffset: () => 0,
	};
	const mgr = new TTFFontManager((data, pxSize) => {
		opened.push([data, pxSize]);
		return face;
	});
	// Import (TTFFontManager.cpp:37–76) — no stream, no face
	assert.equal(await mgr.getFont(20), null, "GetFont before Import has no face");
	assert.equal(mgr.import(null), false);
	assert.equal(mgr.import(bytes), true);
	const font = await mgr.getFont(20, 4 /* style and background are ignored, :87 */, true);
	assert.deepEqual(opened, [[bytes, 20]]);
	assert.equal(font.LineHeight, 15, "the manager passes FreeType's metrics (:112–128)");
	assert.equal(font.Baseline, 11);
	assert.equal(font.background, false, "a TTF font is never a background font (:151)");
	// Close (:79–84) — drops the stream, so the next GetFont cannot open a face
	mgr.close();
	assert.equal(mgr.bytes, null);
	assert.equal(await mgr.getFont(20), null);
	assert.equal(opened.length, 1);
});

test("TTFFontManager: non-scalable faces clamp the index and set the strike's pixel size", async () => {
	const sizes = [];
	const face = {
		baseline: 0,
		lineHeight: 16,
		scalable: false,
		numFixedSizes: 2,
		availableSizes: [
			{ height: 10, width: 8 },
			{ height: 13, width: 11 },
		],
		// FT_Set_Pixel_Sizes(face, available_sizes[i].height, available_sizes[i].width)
		async setPixelSizes(height, width) {
			sizes.push([height, width]);
			return 0;
		},
		getGlyph: () => null,
		getKerningOffset: () => 0,
	};
	const mgr = new TTFFontManager(() => face);
	mgr.import(Uint8Array.of(1));
	const font = await mgr.getFont(9); // TTFFontManager.cpp:132–133 clamps to num_fixed_sizes - 1
	assert.deepEqual(sizes, [[13, 11]], "the strike's height/width, not the index (:135–137)");
	assert.equal(font.LineHeight, 13, "lineHeight = available_sizes[i].height (:148)");
});

test("TTFFontManager: ttfPalette is the Palette(white, black) ramp with the alpha law", () => {
	const pal = ttfPalette();
	// Palette.cpp:14–29 — colours[0] is the transparent green key, then a white→black ramp
	assert.deepEqual(
		[pal.getColorAt(0).r, pal.getColorAt(0).g, pal.getColorAt(0).b, pal.getColorAt(0).a],
		[0, 255, 0, 0],
	);
	assert.deepEqual(
		[pal.getColorAt(255).r, pal.getColorAt(255).g, pal.getColorAt(255).b],
		[255, 255, 255],
	);
	// TTFFontManager.cpp:99–107 — alpha = min(2 * luminance, 255), 0 for luminance <= 2
	assert.equal(pal.getColorAt(1).a, 0);
	assert.equal(pal.getColorAt(2).a, 0);
	assert.equal(pal.getColorAt(3).a, 6);
	assert.equal(pal.getColorAt(64).a, 128);
	assert.equal(pal.getColorAt(200).a, 255);
});

test("a TrueType letter sits at its own offset and moves the pen by its own advance (LETTERSPACE-1)", async () => {
	const font = await loadTtfFont(Uint8Array.of(1), 14, () => ({
		baseline: 12,
		lineHeight: 16,
		getGlyph: () => ({
			width: 2,
			height: 1,
			top: 10,
			left: 1,
			advance: 5,
			coverage: Uint8Array.of(255, 255),
		}),
	}));
	const blits = [];
	const video = { blitSpriteRegion: (_sprite, _src, dst) => blits.push(dst.x) };
	font.renderLine("III", new Region(0, 0, 100, 16), new Point(), null, video);
	assert.deepEqual(blits, [1, 6, 11], "the ink never touches: 2 wide, 5 apart");
	assert.equal(font.stringSize("III").w, 15, "the measured width is the drawn width");
	assert.equal(font.stringSizeWidth("III"), 15);
});

test("a line fits the width measured for it when a pair is spread apart (LASTWORD-1)", async () => {
	const font = await loadTtfFont(Uint8Array.of(1), 14, () => ({
		baseline: 12,
		lineHeight: 16,
		getGlyph: () => ({ width: 5, height: 1, top: 10, coverage: new Uint8Array(5).fill(255) }),
		getKerningOffset: () => -1, // like "na" in BG2:EE's parchment font
	}));
	const { w } = font.stringSize("aa bbbb");
	assert.equal(w, 11 + 4 + 23, "every pair inside a word counts, the first word's too");
	const blits = [];
	const video = {
		getScreenClip: () => new Region(0, 0, 200, 200),
		blitSpriteRegion: (_sprite, _src, dst) => blits.push(dst.x),
	};
	font.renderText("aa bbbb", new Region(0, 0, w, 16), 0, null, video);
	assert.equal(blits.at(-1) + 5, w, "the last word is drawn and ends at the measured width");
});

test("a word gap is the face's own space, never less than upstream's quarter line (WORDGAP-1)", async () => {
	const gap = async (spaceWidth, zeroSpace) => {
		const face = { baseline: 12, lineHeight: 16, spaceWidth, getGlyph: () => null };
		const font = await loadTtfFont(Uint8Array.of(1), 14, () => face, zeroSpace);
		return font.getGlyph(32).size.w;
	};
	assert.equal(await gap(6), 6);
	assert.equal(await gap(2), 4);
	assert.equal(await gap(undefined), 4);
	assert.equal(await gap(6, true), 1, "gemrb.ini NoSpaces still wins");
});
