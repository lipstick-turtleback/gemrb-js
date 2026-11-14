// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Sprite2D.cpp core/Sprite2D.h
// Purpose: Sprite2D implementation for core engine behavior.
// Readiness: 0% (not-started) / partial, unmeasured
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
import { TypeID } from "./TypeID.js";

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
}
