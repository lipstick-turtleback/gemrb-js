// SPDX-License-Identifier: GPL-2.0-or-later
// r2286 (SOAK-13): a truecolour <wed>HT heightmap goes through LoadImageAs8bit
// (AREImporter.cpp:148–163) → ConvertFormatTo(Paletted8Bit) → SDL_ConvertSurfaceFormat(INDEX8)
// (SDLSurfaceSprite2D.cpp:115–124). The port's loadImageAs8bit must give what the @gemrb-js/sdl
// proxy (rule 23: SDL's own semantics) gives for the same pixels.
import assert from "node:assert/strict";
import { test } from "node:test";
import { loadImageAs8bit } from "@gemrb-js/engine/core/Video/AreaView.js";
import { decodeBmp } from "@gemrb-js/formats/plugins/BMPImporter/BMPImporter.js";
import {
	SDL_ConvertSurfaceFormat,
	SDL_CreateRGBSurfaceFrom,
	SDL_PIXELFORMAT_INDEX8,
} from "@gemrb-js/sdl";

/** A w×h 24-bit bottom-up BMP whose pixel (x, y) is grey level `grey(x, y)`. */
function bmp24(w, h, grey) {
	const row = (w * 3 + 3) & ~3;
	const size = 54 + row * h;
	const b = new Uint8Array(size);
	const v = new DataView(b.buffer);
	b[0] = 0x42;
	b[1] = 0x4d;
	v.setUint32(2, size, true);
	v.setUint32(10, 54, true);
	v.setUint32(14, 40, true);
	v.setInt32(18, w, true);
	v.setInt32(22, h, true);
	v.setUint16(26, 1, true);
	v.setUint16(28, 24, true);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const o = 54 + (h - 1 - y) * row + x * 3;
			b[o] = b[o + 1] = b[o + 2] = grey(x, y);
		}
	return b;
}

test("a 24-bit heightmap converts like SDL's INDEX8 conversion", () => {
	const w = 5;
	const h = 3;
	const grey = (x, y) => (x * 40 + y * 17) & 0xff;
	const decoded = decodeBmp({ name: "TESTHT", bytes: bmp24(w, h, grey) });
	assert.equal(decoded.palette, undefined, "truecolour BMP has no palette");
	const ported = loadImageAs8bit(decoded);

	// the same pixels through the proxy
	const rgb = new Uint8Array(w * h * 3);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) rgb.set([grey(x, y), grey(x, y), grey(x, y)], (y * w + x) * 3);
	const src = SDL_CreateRGBSurfaceFrom(rgb, w, h, 24, w * 3, 0xff, 0xff00, 0xff0000, 0);
	const dst = SDL_ConvertSurfaceFormat(src, SDL_PIXELFORMAT_INDEX8, 0);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const sdlIndex = dst.pixels[y * dst.pitch + x];
			const i = y * w + x;
			assert.equal(ported.indices[i], sdlIndex, `index at ${x},${y}`);
			assert.equal(
				ported.palette.getColorAt(ported.indices[i]).r,
				dst.format.palette.colors[sdlIndex].r,
				`red at ${x},${y}`,
			);
		}
	assert.equal(ported.palette.getColorAt(ported.indices[0]).r, 255);
});

test("a paletted heightmap passes through unchanged", () => {
	const image = {
		width: 1,
		height: 1,
		indices: new Uint8Array([3]),
		palette: { getColorAt: () => ({ r: 9 }) },
	};
	assert.equal(loadImageAs8bit(image), image);
});
