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

test("TTFFontManager: non-scalable faces clamp the size to the fixed-size table", async () => {
	const sizes = [];
	const face = {
		baseline: 0,
		lineHeight: 16,
		scalable: false,
		numFixedSizes: 2,
		async setPixelSize(px) {
			sizes.push(px);
		},
		getGlyph: () => null,
		getKerningOffset: () => 0,
	};
	const mgr = new TTFFontManager(() => face);
	mgr.import(Uint8Array.of(1));
	const font = await mgr.getFont(9); // TTFFontManager.cpp:132–146 clamps to num_fixed_sizes - 1
	assert.deepEqual(sizes, [1]);
	assert.equal(font.LineHeight, 16);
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
