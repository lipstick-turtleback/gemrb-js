// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Video/Pixels.cpp core/Video/Pixels.h
// Purpose: Pixels implementation for video and raster services.
// Readiness: 0% (not-started) / 40% (partial)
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

/** PixelIterator (Pixels.h:322–404) — raster pixel navigation over a byte
 * buffer. The template <PIXEL> collapses to a bytes-per-pixel argument; the
 * void* pixel becomes a byte index (dataPos). */
export class PixelIterator {
	constructor(data, xdir, ydir, size, pitch, bpp = 1) {
		this.data = data;
		this.xdir = xdir;
		this.ydir = ydir;
		this.size = size;
		this.pitch = pitch;
		this.bpp = bpp;
		this.dataPos = 0;
		this.pos = {
			x: xdir === -1 /* Reverse */ ? size.w - 1 : 0,
			y: ydir === -1 /* Reverse */ ? size.h - 1 : 0,
		};
	}

	/** Channel (Pixels.h:352–355) — (current pixel & mask) >> shift. */
	channel(mask, shift) {
		let pixel = 0;
		for (let i = 0; i < this.bpp; i++) pixel |= this.data[this.dataPos + i] << (8 * i);
		return ((pixel & mask) >>> shift) & 0xff;
	}

	/** Clone (Pixels.h:357–360). */
	clone() {
		const it = new PixelIterator(this.data, this.xdir, this.ydir, this.size, this.pitch, this.bpp);
		it.dataPos = this.dataPos;
		it.pos = { x: this.pos.x, y: this.pos.y };
		return it;
	}

	/** Advance (Pixels.h:362–398). */
	advance(dx) {
		if (dx === 0 || this.size.w <= 0 || this.size.h <= 0) return;
		const pixelsToAdvance = this.xdir * dx;
		let rowsToAdvance = Math.abs(Math.trunc(pixelsToAdvance / this.size.w));
		let xToAdvance = pixelsToAdvance % this.size.w;
		let tmpx = this.pos.x + xToAdvance;
		if (tmpx < 0) {
			++rowsToAdvance;
			tmpx = this.size.w + tmpx;
			xToAdvance = tmpx - this.pos.x;
		} else if (tmpx >= this.size.w) {
			++rowsToAdvance;
			tmpx = tmpx - this.size.w;
			xToAdvance = tmpx - this.pos.x;
		}
		if (dx < 0) {
			this.dataPos -= this.pitch * rowsToAdvance * this.ydir;
			this.pos.y -= rowsToAdvance;
		} else {
			this.dataPos += this.pitch * rowsToAdvance * this.ydir;
			this.pos.y += rowsToAdvance;
		}
		this.dataPos += xToAdvance * this.bpp;
		this.pos.x = tmpx;
	}

	/** Position (Pixels.h:400–403). */
	position() {
		return this.pos;
	}
}
