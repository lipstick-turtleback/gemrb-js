// Wave 18 W18-S5-04 — the PLT colour key is the GREEN MASK, not magenta-with-alpha.
//
// `PLTImporter::GetSprite2D` ends with (PLTImporter.cpp:63–66):
//
//	constexpr uint32_t red_mask = 0x00ff0000;
//	constexpr uint32_t green_mask = 0x0000ff00;
//	constexpr uint32_t blue_mask = 0x000000ff;
//	PixelFormat fmt(4, red_mask, green_mask, blue_mask, 0);
//	fmt.HasColorKey = true;
//	fmt.ColorKey = green_mask;
//
// The port had the pair but wrote `0x00ff00ff` and called it "green, alpha 0xff". Under the
// port's own `PixelFormat.rgba32Bit()` (Rmask 0xff, Gmask 0xff00, Bmask 0xff0000, Amask
// 0xff000000; Pixels.js:101–107) that word decodes to r=255 g=0 b=255 **a=0** — magenta and
// transparent. `rgba32Bit` swaps R and B for r,g,b,a byte order and leaves G alone, so
// upstream's `green_mask` is the right word unchanged; r2195's pin asserted the wrong
// constant (same file family, corrected in the same round).
//
// The key is metadata in both engines — `ReadRGBA` tests `format.Amask` first
// (Video/Pixels.cpp:193–201 ↔ Pixels.js:283) and PLT's format always carries an alpha mask —
// so this pin holds the WORD, which is what a later reader (Sprite2D.setColorKey, an
// ImageWriter or a host key pass) would consume.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";

import { PixelFormat } from "../src/core/Video/Pixels.js";
import { parsePlt } from "../src/plugins/PLTImporter/PLTImporter.js";

/** Decode a 32-bit word through a format's masks, the way ReadRGBA does. */
function decodeWord(format, word) {
	const part = (mask, shift) => (word & mask) >>> shift;
	return {
		r: part(format.Rmask, format.Rshift),
		g: part(format.Gmask, format.Gshift),
		b: part(format.Bmask, format.Bshift),
		a: format.Amask ? part(format.Amask, format.Ashift) : word === format.ColorKey ? 0 : 255,
	};
}

function buildPlt(pairs) {
	const bytes = new Uint8Array(24 + pairs.length * 2);
	bytes.set(new TextEncoder().encode("PLT V1  "));
	const view = new DataView(bytes.buffer);
	view.setUint32(16, pairs.length, true); // width
	view.setUint32(20, 1, true); // height
	for (let i = 0; i < pairs.length; i++) {
		bytes[24 + i * 2] = pairs[i][0];
		bytes[24 + i * 2 + 1] = pairs[i][1];
	}
	return bytes;
}

const paletteAt = (index) => ({
	colors: Array.from({ length: 256 }, (_, i) => ({ r: i, g: 128, b: 200, a: 255 })),
	index,
});

function pltSprite() {
	const plt = parsePlt({ name: "key.plt", bytes: buildPlt([[5, 0]]) });
	return plt.getSprite2D(0, new Array(8).fill(5), (idx) => paletteAt(idx));
}

test("the PLT colour key is the format's own green mask (PLTImporter.cpp:63–66)", () => {
	const { format } = pltSprite();
	assert.equal(format.HasColorKey, true, "HasColorKey = true");
	assert.equal(format.ColorKey, format.Gmask, "ColorKey = green_mask, verbatim");
	assert.equal(format.ColorKey, 0x0000ff00, "green_mask = 0x0000ff00 in this layout too");
});

test("the key word is green, not the magenta the r2195 constant named", () => {
	const { format } = pltSprite();
	assert.deepEqual(decodeWord(format, format.ColorKey), { r: 0, g: 255, b: 0, a: 0 });
	// the old constant, for the record: it is neither green nor opaque
	assert.deepEqual(decodeWord(format, 0x00ff00ff), { r: 255, g: 0, b: 255, a: 0 });
});

test("rgba32Bit swaps R and B only — the green mask is upstream's word", () => {
	const format = PixelFormat.rgba32Bit();
	assert.equal(format.Gmask, 0x0000ff00, "green_mask (PLTImporter.cpp:64)");
	assert.equal(format.Rmask, 0x000000ff, "the port's r,g,b,a byte order");
	assert.equal(format.Bmask, 0x00ff0000);
});

test("the PLT key cannot fire while the format carries an alpha mask (Pixels.cpp:193–201)", () => {
	// Same arithmetic on both sides: the alpha arm is tested first, so a keyed sprite whose
	// format has Amask reads its alpha byte instead of the key. The decoder's own skip of the
	// 0xff intensity and a green palette entry is what enforces transparency — the pin in
	// wave17-s5-plt.test.js holds that half.
	const { format } = pltSprite();
	assert.notEqual(format.Amask, 0, "PLT sprites carry an alpha mask");
	assert.equal(decodeWord(format, 0xff00ff00).a, 255, "a keyed colour with alpha is opaque");
});
