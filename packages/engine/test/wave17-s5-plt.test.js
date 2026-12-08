// r2195 — W17-S5-05: the PLT decoder's transparency is upstream's colour-key pair.
// `PLTImporter::GetSprite2D` builds `PixelFormat fmt(4, red, green, blue, 0)` and then sets
// `fmt.HasColorKey = true; fmt.ColorKey = green_mask` (`PLTImporter.cpp:63–66`): the sprite is
// keyed on pure green, not described by per-pixel alpha. The port folded the key into the decoder
// (a green palette entry was skipped) and left the format unmarked, so the pair was lost. It is
// now carried on the format as well. Wave 18 (W18-S5-04) corrected the WORD: it was `0x00ff00ff`,
// which under `rgba32Bit` (Rmask 0xff, Gmask 0xff00, Bmask 0xff0000, Amask 0xff000000) decodes to
// r=255 g=0 b=255 **a=0** — magenta and transparent — not the "green, alpha 0xff" its comment
// claimed. Upstream's `green_mask` is 0x0000ff00 and the port's green mask is the same value
// (rgba32Bit swaps R and B, not G), so the key is `format.Gmask`. `Pixels::ReadRGBA` still cannot
// apply it numerically (`format.Amask` wins, `Pixels.cpp:193–201`), exactly as upstream — so the
// decoder's skip is what enforces transparency, and this pin holds both halves in place.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";

import { parsePlt } from "../src/plugins/PLTImporter/PLTImporter.js";

/** A 2×1 PLT V1: header (24 B) + bottom-up intensity/palette-index byte pairs. */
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

/** One 256-colour palette per band; the band index is the PLT's second byte. */
function paletteAt(index) {
	const colors = Array.from({ length: 256 }, (_, i) => ({ r: i, g: 128, b: 200, a: 255 }));
	// entry 1 is the pure-green key colour, entry 2 an ordinary colour
	colors[1] = { r: 0, g: 255, b: 0, a: 255 };
	colors[2] = { r: 10, g: 20, b: 30, a: 255 };
	return { colors, index };
}

test("W17-S5-05: the sprite carries upstream's colour-key pair (PLTImporter.cpp:63–66)", () => {
	const plt = parsePlt({
		name: "test.plt",
		bytes: buildPlt([
			[2, 0],
			[1, 0],
			[0xff, 0],
		]),
	});
	const sprite = plt.getSprite2D(0, new Array(8).fill(5), (idx) => paletteAt(idx));
	assert.equal(sprite.format.HasColorKey, true, "HasColorKey = true");
	assert.equal(
		sprite.format.ColorKey,
		0x0000ff00,
		"upstream's green_mask, byte for byte (PLTImporter.cpp:64–66)",
	);
	assert.equal(sprite.format.ColorKey, sprite.format.Gmask, "the key IS the format's green mask");
	// pixel order: the file is bottom-up, a 1-row sprite reads left to right
	const pixels = sprite.pixels ?? sprite.data;
	const at = (i) => [...pixels.subarray(i * 4, i * 4 + 4)];
	assert.deepEqual(at(0), [10, 20, 30, 255], "an ordinary palette entry is opaque");
	assert.deepEqual(at(1), [0, 0, 0, 0], "a green entry is transparent (what the key means)");
	assert.deepEqual(
		at(2),
		[0, 0, 0, 0],
		"the 0xff intensity is transparent (PLTImporter.cpp:60–62)",
	);
});
