// Batch 50 Video/Pixels data shapes (round 426, stage 1): PixelFormat (the
// pixel-format descriptor + Paletted8Bit/RLE8Bit/ARGB32Bit factories) and
// Pixel24Bit. The pixel iterators / blenders are later stages (host raster).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Pixel24Bit, PixelFormat, PixelIterator } from "../src/index.js";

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

// ── stage 2: PixelIterator ──────────────────────────────────────────────────

const mkIter = (xdir = 1, ydir = 1) =>
	new PixelIterator(
		Uint8Array.from([10, 20, 30, 40, 50, 60, 70, 80]),
		xdir,
		ydir,
		{ w: 4, h: 2 },
		4,
		1,
	);

test("PixelIterator position init (Pixels.h:329–341)", () => {
	assert.deepEqual(mkIter().position(), { x: 0, y: 0 });
	assert.deepEqual(mkIter(-1, -1).position(), { x: 3, y: 1 });
});

test("PixelIterator advance + channel read (Pixels.h:352–398)", () => {
	const it = mkIter();
	assert.equal(it.channel(0xff, 0), 10, "pixel 0");
	it.advance(1);
	assert.deepEqual(it.position(), { x: 1, y: 0 });
	assert.equal(it.channel(0xff, 0), 20);
	it.advance(3);
	assert.deepEqual(it.position(), { x: 0, y: 1 }, "row wrap");
	assert.equal(it.channel(0xff, 0), 50);
});

test("PixelIterator clone copies state (Pixels.h:357–360)", () => {
	const it = mkIter();
	it.advance(2);
	const c = it.clone();
	assert.deepEqual(c.position(), it.position());
	assert.equal(c.dataPos, it.dataPos);
	assert.equal(c.channel(0xff, 0), it.channel(0xff, 0));
});
