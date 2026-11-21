// Batch 43 Sprite2D.cpp methods (round 419): GetIterator (mirror flags),
// GetPixel, HasTransparency, IsPixelTransparent, LockSprite. GetIterator builds
// the real PixelFormatIterator over the sprite's pixel buffer (Sprite2D.cpp:13–37).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	BlitFlags,
	Color,
	Direction,
	Palette,
	PixelFormat,
	Region,
	Sprite2D,
} from "../src/index.js";

/** A 2×2 paletted sprite: index 0 is the colour key, index 1 opaque red (Pixels.h:52–62). */
function palettedSprite(colorKey = true) {
	const pal = new Palette();
	pal.setColor(1, new Color(255, 0, 0, 255));
	const pixels = Uint8Array.from([0, 1, 1, 1]);
	return new Sprite2D(new Region(0, 0, 2, 2), pixels, PixelFormat.paletted8Bit(pal, colorKey, 0));
}

const mkFormat = (opts = {}) => ({
	HasColorKey: opts.colorKey ?? false,
	Amask: opts.amask ?? 0,
	makeIterator: (_pixels, _pitch, xdir, ydir, region) => ({
		xdir,
		ydir,
		region,
		pos: 0,
		advance(n) {
			this.pos = n;
		},
		readRGBA() {
			return new Color(0, 0, 0, this.pos === 0 ? 0 : 255);
		},
	}),
});

test("HasTransparency (Sprite2D.cpp:73–76)", () => {
	assert.equal(
		new Sprite2D(new Region(0, 0, 2, 2), null, mkFormat({ colorKey: true })).hasTransparency(),
		true,
	);
	assert.equal(
		new Sprite2D(new Region(0, 0, 2, 2), null, mkFormat({ amask: 0xff })).hasTransparency(),
		true,
	);
	assert.equal(new Sprite2D(new Region(0, 0, 2, 2), null, mkFormat()).hasTransparency(), false);
});

test("GetPixel bounds + iterator advance (Sprite2D.cpp:67–75)", () => {
	const s = palettedSprite();
	assert.equal(s.getPixel({ x: 0, y: 0 }).a, 0, "index 0 is the colour key");
	assert.equal(s.getPixel({ x: 1, y: 0 }).r, 255, "advance 1 → index 1");
	assert.equal(s.getPixel({ x: 1, y: 0 }).a, 255);
	assert.equal(s.getPixel({ x: 5, y: 5 }).a, 0, "out of bounds → empty Color");
});

test("IsPixelTransparent (Sprite2D.cpp:82–88)", () => {
	const s = palettedSprite();
	assert.equal(s.isPixelTransparent({ x: 0, y: 0 }), true);
	assert.equal(s.isPixelTransparent({ x: 1, y: 0 }), false);
	assert.equal(palettedSprite(false).isPixelTransparent({ x: 0, y: 0 }), false, "no key");
});

test("GetIterator mirror flags flip direction (Sprite2D.cpp:13–37)", () => {
	const s = palettedSprite();
	s.renderFlags = BlitFlags.MIRRORX | BlitFlags.MIRRORY;
	const it = s.getIterator(Direction.Forward, Direction.Forward);
	assert.equal(it.xdir, Direction.Reverse);
	assert.equal(it.ydir, Direction.Reverse);
	// a mirrored iterator starts at the last pixel
	assert.equal(it.readRGBA().r, 255);
	assert.equal(new Sprite2D(new Region(0, 0, 2, 2), null, null).getIterator(), null, "no buffer");
});

test("GetPixel follows the RGBA format, padded pitch, and both mirror flags", () => {
	const pixels = Uint8Array.of(
		20,
		40,
		60,
		0,
		21,
		41,
		61,
		255,
		0,
		0,
		0,
		0,
		22,
		42,
		62,
		128,
		23,
		43,
		63,
		255,
		0,
		0,
		0,
		0,
	);
	const sprite = new Sprite2D(new Region(5, 7, 2, 2), pixels, PixelFormat.rgba32Bit(), 12);
	assert.deepEqual(sprite.getPixel({ x: 0, y: 1 }), new Color(22, 42, 62, 128));
	assert.equal(sprite.isPixelTransparent({ x: 0, y: 0 }), true);
	assert.equal(sprite.isPixelTransparent({ x: 0, y: 1 }), false);
	sprite.renderFlags = BlitFlags.MIRRORX | BlitFlags.MIRRORY;
	assert.deepEqual(sprite.getPixel({ x: 0, y: 0 }), new Color(23, 43, 63, 255));
	assert.deepEqual(sprite.getPixel({ x: 1, y: 1 }), new Color(20, 40, 60, 0));
});

test("true-color key compares an unsigned packed pixel", () => {
	const format = PixelFormat.rgba32Bit(false);
	format.HasColorKey = true;
	format.ColorKey = 0xff00ff00;
	const pixels = Uint8Array.of(0, 255, 0, 255, 0, 254, 0, 255);
	const sprite = new Sprite2D(new Region(0, 0, 2, 1), pixels, format);
	assert.equal(sprite.isPixelTransparent({ x: 0, y: 0 }), true);
	assert.equal(sprite.isPixelTransparent({ x: 1, y: 0 }), false);
});

test("clipping and mirroring can start inside an RLE color-key run", () => {
	const palette = new Palette();
	palette.setColor(2, new Color(40, 50, 60, 255));
	palette.setColor(3, new Color(70, 80, 90, 255));
	// Decoded rows are [1,0,0,0] and [0,2,3,1].
	const sprite = new Sprite2D(
		new Region(0, 0, 4, 2),
		Uint8Array.of(1, 0, 3, 2, 3, 1),
		PixelFormat.rle8Bit(palette, 0),
	);
	const clip = new Region(1, 0, 2, 2);
	const forward = sprite.getIterator(Direction.Forward, Direction.Forward, clip);
	assert.equal(forward.readRGBA().a, 0);
	forward.advance(2);
	assert.deepEqual(forward.readRGBA(), new Color(40, 50, 60, 255));
	sprite.renderFlags = BlitFlags.MIRRORX | BlitFlags.MIRRORY;
	const reverse = sprite.getIterator(Direction.Forward, Direction.Forward, clip);
	assert.deepEqual(reverse.readRGBA(), new Color(70, 80, 90, 255));
	reverse.advance(2);
	assert.equal(reverse.readRGBA().a, 0);
});

test("LockSprite returns the pixel buffer (Sprite2D.cpp:87–95)", () => {
	const buf = new Uint8Array(4);
	const s = new Sprite2D(new Region(0, 0, 1, 1), buf, mkFormat());
	assert.equal(s.lockSprite(), buf);
});

// ── SetPalette / SetColorKey / ConvertFormatTo ──────────────────────────────

const mkPal = (id) => ({
	id,
	copy() {
		return { id, copied: true };
	},
});

test("SetPalette copies for non-RLE, references for RLE (Sprite2D.cpp:98–112)", () => {
	const pal = mkPal("p");
	const s = new Sprite2D(new Region(0, 0, 1, 1), null, PixelFormat.paletted8Bit(null));
	s.setPalette(pal);
	assert.equal(s.format.palette.copied, true, "non-RLE copies");
	const rle = new Sprite2D(new Region(0, 0, 1, 1), null, PixelFormat.rle8Bit(null, 0));
	rle.setPalette(pal);
	assert.equal(rle.format.palette, pal, "RLE references");
});

test("SetColorKey (Sprite2D.cpp:114–118)", () => {
	const s = new Sprite2D(new Region(0, 0, 1, 1), null, PixelFormat.paletted8Bit(null));
	s.setColorKey(7);
	assert.equal(s.format.ColorKey, 7);
});

test("ConvertFormatTo RLE → paletted (Sprite2D.cpp:120–137)", () => {
	const rleData = Uint8Array.from([1, 2, 3]);
	const s = new Sprite2D(new Region(0, 0, 3, 1), rleData, PixelFormat.rle8Bit(mkPal("p"), 0));
	const ok = s.convertFormatTo(PixelFormat.paletted8Bit(mkPal("p")));
	assert.equal(ok, true);
	assert.deepEqual([...s.pixels], [1, 2, 3]);
	assert.equal(s.format.RLE, false);
	// non-RLE source → no conversion
	const s2 = new Sprite2D(new Region(0, 0, 1, 1), null, PixelFormat.paletted8Bit(null));
	assert.equal(s2.convertFormatTo(PixelFormat.paletted8Bit(null)), false);
});
