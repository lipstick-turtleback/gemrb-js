// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Video/Pixels.cpp core/Video/Pixels.h
// Purpose: Pixels implementation for video and raster services.
// Readiness: 0% (not-started) / 20% (partial)
// Priority: wave 6
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of the data shapes in GemRB core/Video/Pixels.h
// (round 426, wave 6 — stage 1). PixelFormat (the pixel-format descriptor with
// the Paletted8Bit/RLE8Bit/ARGB32Bit factories) and Pixel24Bit.
//
// Stage 1: the format descriptors. The pixel iterators (IPixelIterator/
// PixelIterator), RGBBlender functors and RGBBlendingPipeline are later stages
// (they are the host raster seam).
//
// Deviations: Holder<Palette> → a palette reference; the C++ multi-constructor
// overloads collapse to a bpp+masks constructor plus the static factories.

/** PixelFormat (Pixels.h:20–86). */
export class PixelFormat {
	constructor(bpp = 0, rmask = 0, gmask = 0, bmask = 0, amask = 0) {
		this.Rloss = 0;
		this.Gloss = 0;
		this.Bloss = 0;
		this.Aloss = 0;
		this.Rshift = 0;
		this.Gshift = 0;
		this.Bshift = 0;
		this.Ashift = 0;
		this.Rmask = rmask;
		this.Gmask = gmask;
		this.Bmask = bmask;
		this.Amask = amask;
		this.Bpp = bpp; // bytes per pixel
		this.Depth = bpp * 8;
		this.ColorKey = 0;
		this.HasColorKey = false;
		this.RLE = false;
		this.palette = null;
	}

	/** Paletted8Bit (Pixels.h:52–62). */
	static paletted8Bit(pal, hasColorKey = false, key = 0) {
		const f = new PixelFormat(1, 0, 0, 0, 0);
		f.Depth = 8;
		f.ColorKey = key;
		f.HasColorKey = hasColorKey;
		f.palette = pal;
		return f;
	}

	/** RLE8Bit (Pixels.h:64–74). */
	static rle8Bit(pal, key) {
		const f = PixelFormat.paletted8Bit(pal, true, key);
		f.RLE = true;
		return f;
	}

	/** ARGB32Bit (Pixels.h:76–81). */
	static argb32Bit() {
		const f = new PixelFormat(4, 0x00ff0000, 0x0000ff00, 0x000000ff, 0xff000000);
		f.Rshift = 16;
		f.Gshift = 8;
		f.Bshift = 0;
		f.Ashift = 24;
		f.Depth = 32;
		return f;
	}
}

/** Pixel24Bit (Pixels.h:88–112) — little-endian 3-byte pixel. */
export class Pixel24Bit {
	constructor(r = 0, g = 0, b = 0) {
		this.r = r;
		this.g = g;
		this.b = b;
	}

	/** operator=(uint32_t) (Pixels.h:99–105). */
	static fromUint32(pixel) {
		return new Pixel24Bit(
			(pixel & 0xff000000) >>> 24,
			(pixel & 0x00ff0000) >>> 16,
			(pixel & 0x0000ff00) >>> 8,
		);
	}

	/** operator uint32_t (Pixels.h:107–110). */
	toUint32() {
		return this.r + (this.g << 8) + (this.b << 16);
	}
}
