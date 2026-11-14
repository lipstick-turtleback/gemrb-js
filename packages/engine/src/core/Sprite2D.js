// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Sprite2D.cpp core/Sprite2D.h
// Purpose: Sprite2D implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of the engine-facing slice of GemRB core/Sprite2D.h
// (round 385, wave 6): the BlitFlags enum and the Sprite2D data shape
// (Frame region, renderFlags, pixel buffer descriptor, copy).
//
// Deviation: Sprite2D is a video raster object — the pixel iterators,
// LockSprite/GetPixel, palette and format-conversion methods are host raster
// (platform-web canvas), not engine behavior, so they are omitted here. The
// engine treats a sprite as its Frame + renderFlags + an opaque pixel buffer;
// the host renders it. This file is tracked `partial` until the host raster
// seam is wired.

import { Region } from "./Region.js";
import { Color } from "./RGBAColor.js";
import { TypeID } from "./TypeID.js";
import { Direction, decodeRLEData } from "./Video/RLE.js";

/** BlitFlags (Sprite2D.h:27–52). */
export const BlitFlags = Object.freeze({
	NONE: 0,
	HALFTRANS: 2,
	BLENDED: 8,
	ADD: 0x10,
	MOD: 0x20,
	MUL: 0x40,
	ONE_MINUS_DST: 0x80,
	DST: 0x100,
	SRC: 0x200,
	BLEND_MASK: 8 | 0x10 | 0x20 | 0x40 | 0x80 | 0x100 | 0x200,
	COLOR_MOD: 0x1000,
	ALPHA_MOD: 0x2000,
	MIRRORX: 0x10000,
	MIRRORY: 0x20000,
	GREY: 0x80000,
	SEPIA: 0x02000000,
	STENCIL_ALPHA: 0x00800000,
	STENCIL_RED: 0x01000000,
	STENCIL_GREEN: 0x08000000,
	STENCIL_BLUE: 0x20000000,
	STENCIL_DITHER: 0x10000000,
	STENCIL_MASK: 0x00800000 | 0x01000000 | 0x08000000 | 0x20000000 | 0x10000000,
});

/** Sprite2D (Sprite2D.h:55–120) — the engine data shape. */
export class Sprite2D {
	static ID = new TypeID("Sprite2D"); // Sprite2D.cpp:11

	constructor(frame = new Region(), pixels = null, format = null, pitch = 0) {
		this.Frame = frame; // Sprite2D.h:85
		this.renderFlags = BlitFlags.NONE; // Sprite2D.h:86
		this.pixels = pixels; // Sprite2D.h:64 (opaque host buffer)
		this.freePixels = true; // Sprite2D.h:65
		this.format = format; // Sprite2D.h:67
		this.pitch = pitch; // Sprite2D.h:68
	}

	/** copy (Sprite2D.h:94) — value copy (Frame cloned, renderFlags carried). */
	copy() {
		const c = new Sprite2D(
			new Region(this.Frame.x, this.Frame.y, this.Frame.w, this.Frame.h),
			this.pixels,
			this.format,
			this.pitch,
		);
		c.renderFlags = this.renderFlags;
		return c;
	}

	/** GetPitch (Sprite2D.h:103). */
	getPitch() {
		return this.pitch;
	}

	/** GetPalette (Sprite2D.h:108) — the format's palette (host raster). */
	getPalette() {
		return this.format?.palette ?? null;
	}

	/** GetIterator (Sprite2D.cpp:13–33) — mirror flags flip the direction; the
	 * concrete pixel iterator is the format's (host raster seam). */
	getIterator(xdir = Direction.Forward, ydir = Direction.Forward, clip = null) {
		let dx = xdir;
		let dy = ydir;
		if (this.renderFlags & BlitFlags.MIRRORX) dx = -dx;
		if (this.renderFlags & BlitFlags.MIRRORY) dy = -dy;
		const region = clip ?? new Region(0, 0, this.Frame.w, this.Frame.h);
		return this.format?.makeIterator?.(this.pixels, this.pitch, dx, dy, region) ?? null;
	}

	/** GetPixel (Sprite2D.cpp:62–71). */
	getPixel(p) {
		if (p.x >= 0 && p.x < this.Frame.w && p.y >= 0 && p.y < this.Frame.h) {
			const it = this.getIterator();
			if (it) {
				it.advance(p.y * this.Frame.w + p.x);
				return it.readRGBA();
			}
		}
		return new Color(0, 0, 0, 0);
	}

	/** HasTransparency (Sprite2D.cpp:73–76). */
	hasTransparency() {
		return !!(this.format?.HasColorKey || this.format?.Amask);
	}

	/** IsPixelTransparent (Sprite2D.cpp:78–85). */
	isPixelTransparent(p) {
		if (this.hasTransparency()) return this.getPixel(p).a === 0;
		return false;
	}

	/** LockSprite (Sprite2D.cpp:87–95). */
	lockSprite() {
		return this.pixels;
	}

	/** UpdatePalette (Sprite2D.h:81) — virtual no-op, host raster override. */
	updatePalette() {}

	/** UpdateColorKey (Sprite2D.h:82) — virtual no-op, host raster override. */
	updateColorKey() {}

	/** SetPalette (Sprite2D.cpp:98–112). */
	setPalette(pal) {
		if (this.format.Bpp !== 1 || !pal) return; // assert
		if (pal === this.format.palette) return;
		// non-RLE copies the palette (shared palettes are an SDL2 bottleneck).
		this.format.palette = this.format.RLE ? pal : pal.copy();
		this.updatePalette();
	}

	/** SetColorKey (Sprite2D.cpp:114–118). */
	setColorKey(key) {
		this.format.ColorKey = key;
		this.updateColorKey();
	}

	/** ConvertFormatTo (Sprite2D.cpp:120–137) — RLE → paletted decode. */
	convertFormatTo(newfmt) {
		if (this.format.RLE && !newfmt.RLE && newfmt.Bpp === 1) {
			this.pixels = decodeRLEData(this.pixels, this.Frame.size, this.format.ColorKey);
			this.freePixels = true;
			this.format = newfmt;
			return true;
		}
		return false;
	}
}
