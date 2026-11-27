// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Point, Region } from "../src/core/Region.js";
import { loadTtfFont } from "../src/plugins/TTFImporter/TTFFontManager.js";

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
	assert.deepEqual(glyph.pixels, Uint8Array.of(64, 64, 64, 128, 255, 255, 255, 255));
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
