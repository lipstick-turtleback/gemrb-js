// Wave 19 W19-S5-08 — one law in two halves: the decoder writes, the blitter keys.
//
// `PLTImporter::GetSprite2D` writes **every** pixel (PLTImporter.cpp:50–56):
//
//	*dest++ = Palettes[palindex][intensity].b; … .g; … .r;
//	if (intensity == 0xff) *dest++ = 0x00; else *dest++ = 0xff;
//
// and then publishes the transparency rule on the format (:63–67):
//
//	PixelFormat fmt(4, red_mask 0x00ff0000, green_mask 0x0000ff00, blue_mask 0x000000ff, /*amask*/ 0);
//	fmt.HasColorKey = true; fmt.ColorKey = green_mask;
//
// The `Amask 0` is what keeps the key reachable: `PixelFormatIterator::ReadRGBA` tests the alpha
// mask first and only then `else if (format.HasColorKey && pixel == format.ColorKey) a = 0;`
// (Video/Pixels.cpp:196–201 ↔ Pixels.js:283). At 272443ae the port had invented the key in the
// decoder instead (`PLTImporter.js:59,72`: skip a palette entry whose RGB was pure green), threw
// the colour away with it, and left the format on `rgba32Bit()`'s Amask 0xff000000 — which made
// the blit's key arm dead and the honest sentence "metadata only in both engines" false.
//
// Cases 1–2 pin the decoder (no skip, colour kept, alpha from the intensity alone), 3–4 pin the
// format and the blit's key arm.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";

import { parsePlt } from "../src/plugins/PLTImporter/PLTImporter.js";

const GREEN = { r: 0, g: 255, b: 0, a: 255 };
const ORDINARY = { r: 10, g: 20, b: 30, a: 255 };

/**
 * A 4×1 PLT V1: header (24 B) + bottom-up intensity/palette-index byte pairs. Band 0 maps
 * colour 1 to pure green and 0xff to pure green; band 1 maps 0xff to an ordinary colour — so
 * the four pixels below cover both "is the colour written" and "is the word the key".
 */
const PIXELS = [
	[1, 0], // green at intensity 1   → 0xff00ff00
	[2, 0], // ordinary, opaque       → 0xff1e140a
	[0xff, 0], // green at intensity 0xff → 0x0000ff00 (the key)
	[0xff, 1], // ordinary at 0xff       → 0x001e140a
];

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

/** The importer asks for the eight band palettes in order; band 0 is the green-0xff one. */
function paletteProvider() {
	const colors255 = (entry) =>
		Array.from({ length: 256 }, (_, i) => (i === 0xff ? entry : { r: i, g: 128, b: 200, a: 255 }));
	const green = colors255(GREEN);
	green[1] = GREEN;
	green[2] = ORDINARY;
	const ordinary = colors255(ORDINARY);
	ordinary[1] = GREEN;
	ordinary[2] = ORDINARY;
	let call = 0;
	return () => ({ colors: call++ === 0 ? green : ordinary });
}

function pltSprite() {
	const plt = parsePlt({ name: "key.plt", bytes: buildPlt(PIXELS) });
	return plt.getSprite2D(0, new Array(8).fill(5), paletteProvider());
}

const pixelAt = (sprite, i) => [...sprite.pixels.subarray(i * 4, i * 4 + 4)];

test("the decoder writes a pure-green palette entry instead of skipping it (PLTImporter.cpp:50–56)", () => {
	const sprite = pltSprite();
	assert.deepEqual(pixelAt(sprite, 0), [0, 255, 0, 255], "green, opaque: no decoder-side key");
	assert.deepEqual(pixelAt(sprite, 1), [10, 20, 30, 255], "an ordinary entry is untouched");
});

test("transparency is the intensity byte alone and keeps the colour (PLTImporter.cpp:54–56)", () => {
	const sprite = pltSprite();
	assert.deepEqual(
		pixelAt(sprite, 2),
		[0, 255, 0, 0],
		"intensity 0xff → alpha 0, and the palette colour is still written",
	);
	assert.deepEqual(pixelAt(sprite, 3), [10, 20, 30, 0], "same rule for any palette colour");
});

test("the format carries upstream's zero alpha mask (PLTImporter.cpp:63–67)", () => {
	const { format } = pltSprite();
	assert.equal(format.HasColorKey, true);
	assert.equal(format.ColorKey, format.Gmask, "ColorKey = green_mask");
	assert.equal(format.Amask, 0, "PixelFormat fmt(4, red, green, blue, 0) — the amask is 0");
	assert.equal(format.Bpp, 4);
});

test("the key test is the blit's, and it answers the whole pixel word (Pixels.cpp:196)", () => {
	// `ReadRGBA` with Amask 0 answers `pixel == ColorKey ? 0 : 255`; the stored alpha byte is
	// part of the word, so only the exact 0x0000ff00 is keyed. The green at intensity 1 keeps
	// its set alpha byte and is therefore opaque, and an intensity-0xff pixel of another
	// colour is opaque too — upstream's own arithmetic, not a decoder shortcut.
	const sprite = pltSprite();
	assert.equal(sprite.getPixel({ x: 2, y: 0 }).a, 0, "green at intensity 0xff → the key word");
	assert.equal(sprite.getPixel({ x: 0, y: 0 }).a, 255, "green at intensity 1 → 0xff00ff00, opaque");
	assert.equal(sprite.getPixel({ x: 3, y: 0 }).a, 255, "ordinary at 0xff → 0x001e140a, opaque");
	assert.equal(sprite.isPixelTransparent({ x: 2, y: 0 }), true);
	assert.equal(sprite.isPixelTransparent({ x: 0, y: 0 }), false);
});
