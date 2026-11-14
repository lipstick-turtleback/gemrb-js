// Batch 50 Video/Pixels data shapes (round 426, stage 1): PixelFormat (the
// pixel-format descriptor + Paletted8Bit/RLE8Bit/ARGB32Bit factories) and
// Pixel24Bit. The pixel iterators / blenders are later stages (host raster).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Pixel24Bit, PixelFormat } from "../src/index.js";

test("PixelFormat constructor (Pixels.h:20–48)", () => {
	const f = new PixelFormat(4, 0xff0000, 0x00ff00, 0x0000ff, 0xff000000);
	assert.equal(f.Bpp, 4);
	assert.equal(f.Depth, 32);
	assert.equal(f.Rmask, 0xff0000);
	assert.equal(f.Amask, 0xff000000);
	assert.equal(f.HasColorKey, false);
	assert.equal(f.RLE, false);
});

test("PixelFormat Paletted8Bit / RLE8Bit (Pixels.h:52–74)", () => {
	const pal = { id: "pal" };
	const p = PixelFormat.paletted8Bit(pal, true, 5);
	assert.equal(p.Bpp, 1);
	assert.equal(p.Depth, 8);
	assert.equal(p.HasColorKey, true);
	assert.equal(p.ColorKey, 5);
	assert.equal(p.palette, pal);
	assert.equal(p.RLE, false);
	const r = PixelFormat.rle8Bit(pal, 3);
	assert.equal(r.RLE, true);
	assert.equal(r.HasColorKey, true);
	assert.equal(r.ColorKey, 3);
});

test("PixelFormat ARGB32Bit (Pixels.h:76–81)", () => {
	const f = PixelFormat.argb32Bit();
	assert.equal(f.Bpp, 4);
	assert.equal(f.Depth, 32);
	assert.equal(f.Rshift, 16);
	assert.equal(f.Gshift, 8);
	assert.equal(f.Bshift, 0);
	assert.equal(f.Ashift, 24);
	assert.equal(f.Rmask, 0x00ff0000);
	assert.equal(f.Amask, 0xff000000);
});

test("Pixel24Bit round-trip (Pixels.h:88–112)", () => {
	const p = Pixel24Bit.fromUint32(0x11223300);
	assert.equal(p.r, 0x11);
	assert.equal(p.g, 0x22);
	assert.equal(p.b, 0x33);
	assert.equal(p.toUint32(), 0x332211);
	const q = new Pixel24Bit(1, 2, 3);
	assert.equal(q.toUint32(), 1 + (2 << 8) + (3 << 16));
});
