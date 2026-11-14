// GemRB port metadata (generated)
// Upstream: core/Palette.cpp core/Palette.h
// Purpose: Palette implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 0
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Palette.h + Palette.cpp (round 311, wave 0).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// 256-color palette with MurmurHash versioning (equality compares versions,
// not colors — Palette.cpp:32–40). The gradient constructor keeps the IE
// transparency quirk: index 0 is transparent green (0,255,0,0), the rest is a
// back→color lerp clamped at 255 with alpha forced opaque (the SDL2 FIXME,
// Palette.cpp:14–29).

import { MurmurHash3_32 } from "./MurmurHash.js";
import { Color } from "./RGBAColor.js";

/** RGBModifier (Palette.h:20–31) — the tint/brighten pulse descriptor. */
export class RGBModifier {
	constructor() {
		this.rgb = new Color();
		this.speed = 0;
		this.phase = 0;
		this.type = RGBModifier.NONE;
		this.locked = false;
	}
}
RGBModifier.NONE = 0;
RGBModifier.ADD = 1;
RGBModifier.TINT = 2;
RGBModifier.BRIGHTEN = 3;

export const PALETTE_SIZE = 256;

/** Palette (Palette.h:33–82). */
export class Palette {
	constructor(colorOrNamed = false, back = null) {
		this.colors = Array.from({ length: PALETTE_SIZE }, () => new Color());
		this.named = false;
		this.version = null;
		if (colorOrNamed instanceof Color) {
			// Palette(const Color&, const Color&) gradient ctor (Palette.cpp:14–29)
			this.colors[0] = new Color(0, 0xff, 0, 0);
			for (let i = 1; i < PALETTE_SIZE; i++) {
				const p = i / 255.0;
				this.colors[i].r = Math.min(Math.trunc(back.r * (1 - p) + colorOrNamed.r * p), 255);
				this.colors[i].g = Math.min(Math.trunc(back.g * (1 - p) + colorOrNamed.g * p), 255);
				this.colors[i].b = Math.min(Math.trunc(back.b * (1 - p) + colorOrNamed.b * p), 255);
				// alpha forced opaque — "historically the alpha is ignored in IE"
				this.colors[i].a = 0xff;
			}
			this.updateVersion();
		} else {
			this.named = Boolean(colorOrNamed);
			this.updateVersion();
		}
	}

	/** copy — the implicit C++ copy ctor: deep-copy colors, carry named/version. */
	copy() {
		const p = new Palette(this.named);
		p.colors = this.colors.map((c) => new Color(c.r, c.g, c.b, c.a));
		p.version = this.version;
		return p;
	}

	/** HasAlpha (Palette.h:44) — always true ("Drop when SDL1 is gone"). */
	hasAlpha() {
		return true;
	}

	/** operator== (Palette.cpp:32–35) — version equality. */
	equals(other) {
		return this.version.equals(other.version);
	}

	notEquals(other) {
		return !this.equals(other);
	}

	/** operator[] / GetColorAt (Palette.cpp:53–56, 76–79). */
	getColorAt(pos) {
		return this.colors[pos];
	}

	/** SetColor (Palette.cpp:58–62). */
	setColor(index, c) {
		this.colors[index] = c;
		this.updateVersion();
	}

	/** CopyColors(Colors) / CopyColors(offset, iterable) (Palette.h:55–62). */
	copyColors(offsetOrColors, items) {
		if (items === undefined) {
			const src = offsetOrColors;
			for (let i = 0; i < PALETTE_SIZE; i++) this.colors[i] = src[i];
		} else {
			let i = offsetOrColors;
			for (const c of items) this.colors[i++] = c;
		}
		this.updateVersion();
	}

	/** ColorData (Palette.cpp:69–72) — the raw array (host raster seam). */
	colorData() {
		return this.colors;
	}

	getVersion() {
		return this.version;
	}

	isNamed() {
		return this.named;
	}

	/** TranslucentShadowColor (Palette.cpp:81–86) — index 1 alpha 128/255. */
	translucentShadowColor(enable) {
		const shadowColor = this.colors[1];
		shadowColor.a = enable ? 128 : 255;
		this.setColor(1, shadowColor);
	}

	/** updateVersion (Palette.cpp:93–104) — Murmur over every Packed() word. */
	updateVersion() {
		const hasher = new MurmurHash3_32();
		for (let i = 0; i < PALETTE_SIZE; i++) {
			hasher.feed(this.colors[i].packed());
		}
		this.version = hasher.getHash();
	}

	[Symbol.iterator]() {
		return this.colors[Symbol.iterator]();
	}
}
