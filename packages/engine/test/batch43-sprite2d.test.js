// Batch 43 Sprite2D.cpp methods (round 419): GetIterator (mirror flags),
// GetPixel, HasTransparency, IsPixelTransparent, LockSprite. The concrete
// pixel iterator is the format's (host raster seam), injected via makeIterator.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { BlitFlags, Color, Direction, Region, Sprite2D } from "../src/index.js";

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

test("GetPixel bounds + iterator advance (Sprite2D.cpp:62–71)", () => {
	const s = new Sprite2D(new Region(0, 0, 2, 2), null, mkFormat({ colorKey: true }));
	assert.equal(s.getPixel({ x: 0, y: 0 }).a, 0, "advance 0");
	assert.equal(s.getPixel({ x: 1, y: 0 }).a, 255, "advance 1");
	assert.equal(s.getPixel({ x: 5, y: 5 }).a, 0, "out of bounds → empty Color");
});

test("IsPixelTransparent (Sprite2D.cpp:78–85)", () => {
	const s = new Sprite2D(new Region(0, 0, 2, 2), null, mkFormat({ colorKey: true }));
	assert.equal(s.isPixelTransparent({ x: 0, y: 0 }), true);
	assert.equal(s.isPixelTransparent({ x: 1, y: 0 }), false);
	const opaque = new Sprite2D(new Region(0, 0, 2, 2), null, mkFormat());
	assert.equal(opaque.isPixelTransparent({ x: 0, y: 0 }), false, "no transparency");
});

test("GetIterator mirror flags flip direction (Sprite2D.cpp:13–33)", () => {
	const s = new Sprite2D(new Region(0, 0, 2, 2), null, mkFormat());
	s.renderFlags = BlitFlags.MIRRORX | BlitFlags.MIRRORY;
	const it = s.getIterator(Direction.Forward, Direction.Forward);
	assert.equal(it.xdir, Direction.Reverse);
	assert.equal(it.ydir, Direction.Reverse);
});

test("LockSprite returns the pixel buffer (Sprite2D.cpp:87–95)", () => {
	const buf = new Uint8Array(4);
	const s = new Sprite2D(new Region(0, 0, 1, 1), buf, mkFormat());
	assert.equal(s.lockSprite(), buf);
});
