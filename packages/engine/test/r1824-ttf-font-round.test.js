// r1824 — TTF round pins (plan §6 row 3): the kerning contract, missing-glyph aliasing and the
// deferred face open (TTFFont.cpp:19–167, TTFFontManager.cpp:37–151).
//
// The face is a synthetic platform seam here: a plain object, no FreeType, so the engine laws run
// headlessly (rule 8). The existing ttf-font.test.js already pins glyph caching, the whitespace
// widths, the palette and the non-scalable strike clamp; this file pins what r1824 read and changed.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Palette } from "../src/core/Palette.js";
import { ColorBlack, ColorWhite } from "../src/core/RGBAColor.js";
import { TTFFont } from "../src/plugins/TTFImporter/TTFFont.js";
import { TTFFontManager } from "../src/plugins/TTFImporter/TTFFontManager.js";

const palette = () => new Palette(ColorWhite, ColorBlack);

/** A face whose glyph seam answers `A` only, plus configurable kerning. */
function face({ kerning = null, raster = { width: 2, height: 1, top: 10 } } = {}) {
	const asked = [];
	const face = {
		baseline: 12,
		lineHeight: 16,
		asked,
		kerningCalls: [],
		getGlyph(chr) {
			asked.push(chr);
			return chr === 65
				? { ...raster, coverage: new Uint8Array(raster.width * raster.height) }
				: null;
		},
	};
	if (kerning !== null) {
		face.getKerningOffset = (prev, cur) => {
			face.kerningCalls.push([prev, cur]);
			return kerning;
		};
	}
	return face;
}

test("GetKerningOffset truncates toward zero like the C++ cast (TTFFont.cpp:152–167)", () => {
	// `(int) (-kerning.x / 64)`: a fractional pixel value truncates, it does not round.
	for (const [seam, expected] of [
		[1.7, 1],
		[-2.5, -2],
		[0.4, 0],
		[3, 3],
	]) {
		const font = new TTFFont(palette(), face({ kerning: seam }));
		assert.equal(font.getKerningOffset(65, 66), expected, `seam ${seam}`);
	}
});

test("GetKerningOffset is per ordered pair, cached, and 0 without a seam", () => {
	const seam = face({ kerning: 2 });
	const font = new TTFFont(palette(), seam);
	assert.equal(font.getKerningOffset(65, 66), 2);
	assert.equal(font.getKerningOffset(65, 66), 2);
	assert.equal(seam.kerningCalls.length, 1, "one seam call per pair");
	assert.equal(font.getKerningOffset(66, 65), 2, "the reverse pair is its own entry");
	assert.equal(seam.kerningCalls.length, 2);
	// upstream's FT_Get_Kerning limb returns 0 on error; a face without the seam is that 0
	const bare = new TTFFont(palette(), face());
	assert.equal(bare.getKerningOffset(65, 66), 0);
	assert.equal(bare.getKerningOffset(65, 66), 0, "the 0 is cached too");
});

test("GetGlyph aliases a missing or empty glyph to the space, once (TTFFont.cpp:19–26,88–97)", () => {
	const seam = face();
	const font = new TTFFont(palette(), seam);
	const space = font.getGlyph(32);
	// a code point the face has no glyph for
	const missing = font.getGlyph(999);
	assert.equal(missing.size.w, space.size.w, "AliasBlank points the character at index 32");
	assert.equal(missing.size.h, space.size.h);
	assert.equal(font.getGlyph(999), missing, "the alias is a real glyph from now on");
	assert.deepEqual(seam.asked, [999], "the face is asked once, then the alias is found");

	// a raster with no pixels is the same fallback (`sprSize.IsInvalid()`)
	const empty = face({ raster: { width: 0, height: 0, top: 0 } });
	const zero = new TTFFont(palette(), empty);
	assert.equal(zero.getGlyph(65).size.w, zero.getGlyph(32).size.w);
});

test("Import keeps the bytes; the face is opened by GetFont at the asked size (TTFFontManager.cpp:37–151)", async () => {
	const opened = [];
	const manager = new TTFFontManager((bytes, pxSize) => {
		opened.push([bytes, pxSize]);
		return pxSize === 14
			? { baseline: 12, lineHeight: 16, scalable: true, getGlyph: () => null }
			: null;
	});
	const bytes = Uint8Array.of(7, 7, 7);
	assert.equal(manager.import(bytes), true);
	assert.equal(opened.length, 0, "Import stores the resource and opens nothing");
	const font = await manager.getFont(14);
	assert.equal(font.Baseline, 12);
	assert.deepEqual(opened, [[bytes, 14]], "the size reaches the seam with the bytes");
	// a face the seam refuses is a null font with the reason logged, not a throw
	manager.import(Uint8Array.of(8));
	assert.equal(await manager.getFont(20), null);
	// no resource at all: nothing to open
	const emptyManager = new TTFFontManager(() => ({ baseline: 1, lineHeight: 1 }));
	assert.equal(emptyManager.import(null), false);
	assert.equal(await emptyManager.getFont(12), null);
	// Close drops both the bytes and the face (Close, :79–84)
	manager.close();
	assert.equal(manager.bytes, null);
	assert.equal(await manager.getFont(14), null);
});
