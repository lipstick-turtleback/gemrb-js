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
// The key is **live** — wave 19 (W19-S5-08) gave the format upstream's own `Amask 0`, so
// `ReadRGBA` falls through to `else if (format.HasColorKey && pixel == format.ColorKey) a = 0;`
// (Video/Pixels.cpp:196–201 ↔ Pixels.js:283) exactly as upstream does. Wave 18's
// `rgba32Bit()` default (Amask 0xff000000) is what made the arm dead and pushed the key into a
// decoder-side skip; that skip is gone (see wave19-s5-08-plt-colorkey.test.js). This pin holds
// the WORD, which is what a later reader (Sprite2D.setColorKey, an ImageWriter or a host key
// pass) consumes.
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
	// the old constant, for the record: it is neither green nor the key (Amask 0, so the
	// key arm answers and only the exact word 0x0000ff00 is transparent)
	assert.deepEqual(decodeWord(format, 0x00ff00ff), { r: 255, g: 0, b: 255, a: 255 });
});

test("rgba32Bit swaps R and B only — the green mask is upstream's word", () => {
	const format = PixelFormat.rgba32Bit();
	assert.equal(format.Gmask, 0x0000ff00, "green_mask (PLTImporter.cpp:64)");
	assert.equal(format.Rmask, 0x000000ff, "the port's r,g,b,a byte order");
	assert.equal(format.Bmask, 0x00ff0000);
});

test("the format carries upstream's zero alpha mask, so the key arm is live (PLTImporter.cpp:67)", () => {
	// `PixelFormat fmt(4, red_mask, green_mask, blue_mask, 0)` — the fifth argument is the
	// **amask**, and it is 0. `ReadRGBA` therefore skips the alpha arm and answers the key
	// (Video/Pixels.cpp:193–201). W19-S5-08: the port used `rgba32Bit()`, whose Amask
	// 0xff000000 won that test and left the key unreachable.
	const { format } = pltSprite();
	assert.equal(format.Amask, 0, "upstream's PixelFormat fmt(…, 0)");
	assert.equal(decodeWord(format, 0x0000ff00).a, 0, "the key word is transparent");
	assert.equal(
		decodeWord(format, 0xff00ff00).a,
		255,
		"a keyed colour with a set alpha byte is not",
	);
});
