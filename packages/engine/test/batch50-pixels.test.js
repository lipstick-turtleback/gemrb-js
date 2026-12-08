// Batch 50 Video/Pixels data shapes (round 426, stage 1): PixelFormat (the
// pixel-format descriptor + Paletted8Bit/RLE8Bit/ARGB32Bit factories) and
// Pixel24Bit. The pixel iterators / blenders are later stages (host raster).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	Color,
	Pixel24Bit,
	PixelFormat,
	PixelFormatIterator,
	PixelIterator,
	RGBBlendingPipeline,
	SHADER,
	shaderAdditive,
	shaderBlend,
	shaderGreyscale,
	shaderSepia,
	shaderTint,
	srcRGBA,
} from "../src/index.js";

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

test("PixelFormat ARGB32Bit (Pixels.h:79–84)", () => {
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

// ── stage 3: PixelFormatIterator ────────────────────────────────────────────

test("PixelFormatIterator ARGB32 ReadRGBA (Pixels.cpp:157–211)", () => {
	const fmt = PixelFormat.argb32Bit();
	// little-endian: byte0=B, byte1=G, byte2=R, byte3=A
	const data = Uint8Array.from([0x33, 0x22, 0x11, 0xff]);
	const it = new PixelFormatIterator(data, 4, fmt, { x: 0, y: 0, w: 1, h: 1 });
	const c = it.readRGBA();
	assert.equal(c.r, 0x11);
	assert.equal(c.g, 0x22);
	assert.equal(c.b, 0x33);
	assert.equal(c.a, 0xff);
});

test("PixelFormatIterator WriteRGBA round-trip (Pixels.cpp:206–231)", () => {
	const fmt = PixelFormat.argb32Bit();
	const data = new Uint8Array(4);
	const it = new PixelFormatIterator(data, 4, fmt, { x: 0, y: 0, w: 1, h: 1 });
	it.writeRGBA(0x11, 0x22, 0x33, 0xff);
	const c = it.readRGBA();
	assert.equal(c.r, 0x11);
	assert.equal(c.g, 0x22);
	assert.equal(c.b, 0x33);
	assert.equal(c.a, 0xff);
});

test("PixelFormatIterator paletted 8-bit + colorkey (Pixels.cpp:165–180)", () => {
	const palette = { getColorAt: (i) => new Color(i * 10, i * 20, i * 30, 255) };
	const fmt = PixelFormat.paletted8Bit(palette, true, 0);
	const data = Uint8Array.from([1, 0]);
	const it = new PixelFormatIterator(data, 2, fmt, { x: 0, y: 0, w: 2, h: 1 });
	const c0 = it.readRGBA();
	assert.equal(c0.r, 10);
	assert.equal(c0.a, 255);
	it.advance(1);
	const c1 = it.readRGBA();
	assert.equal(c1.a, 0, "colorkey → transparent");
});

// ── stage 4: shaders + blenders ─────────────────────────────────────────────

test("ShaderTint / Greyscale / Sepia (Pixels.h:120–143)", () => {
	const c = new Color(200, 100, 50, 255);
	shaderTint(new Color(128, 128, 128, 255), c);
	assert.equal(c.r, (128 * 200) >> 8);
	const g = new Color(200, 100, 50, 255);
	shaderGreyscale(g);
	assert.equal(g.r, g.g);
	assert.equal(g.g, g.b);
	const s = new Color(200, 100, 50, 255);
	shaderSepia(s);
	assert.equal(s.r, s.g + 21);
});

test("ShaderBlend alpha compositing (Pixels.h:146–158)", () => {
	const src = new Color(255, 0, 0, 255); // opaque red
	const dst = new Color(0, 0, 255, 255);
	shaderBlend(src, dst);
	assert.equal(dst.r, 255, "opaque src replaces");
	assert.equal(dst.b, 0);
	const half = new Color(255, 0, 0, 128);
	const dst2 = new Color(0, 0, 255, 255);
	shaderBlend(half, dst2);
	assert.ok(dst2.r > 100 && dst2.r < 160, "half-alpha blend");
});

test("ShaderAdditive (Pixels.h:161–168)", () => {
	const dst = new Color(100, 100, 100, 255);
	shaderAdditive(new Color(50, 60, 70, 255), dst);
	assert.equal(dst.r, 150);
	assert.equal(dst.g, 160);
	assert.equal(dst.b, 170);
});

test("SrcRGBA blender + masked alpha (Pixels.h:194–202)", () => {
	const dst = new Color(0, 0, 0, 0);
	srcRGBA(new Color(10, 20, 30, 200), dst, 0);
	assert.equal(dst.r, 10);
	assert.equal(dst.a, 200);
	srcRGBA(new Color(10, 20, 30, 200), dst, 128, true);
	// Pixels.h:198 — assigned to uint8_t, so the masked alpha wraps mod 256
	assert.equal(dst.a, (255 - 128 + 200 * 128) & 0xff);
});

test("RGBBlendingPipeline tint + greyscale (Pixels.h:215–285)", () => {
	const pipe = new RGBBlendingPipeline(new Color(255, 255, 255, 255), null, SHADER.GREYSCALE);
	const dst = new Color(0, 0, 0, 255);
	pipe.blend(new Color(200, 100, 50, 255), dst, 0);
	assert.equal(dst.r, dst.g, "greyscale output");
	// fully transparent src is skipped
	const dst2 = new Color(1, 2, 3, 4);
	pipe.blend(new Color(255, 0, 0, 0), dst2, 0);
	assert.equal(dst2.r, 1, "src.a==0 → no-op");
});
