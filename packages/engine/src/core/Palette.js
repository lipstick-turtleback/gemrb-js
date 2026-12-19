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

import { LogLevel } from "./Logging/Logger.js";
import { log as Log } from "./Logging/Logging.js";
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

// copy()'s constructor argument: skip building default colours and hashing them, because the
// copy overwrites both at once (ALC-3, audit-render-perf-2026-12-19). Module-private.
const COPY_INIT = Symbol("Palette copy");

/** Palette (Palette.h:41–83). */
export class Palette {
	constructor(colorOrNamed = false, back = null) {
		if (colorOrNamed === COPY_INIT) {
			this.colors = null; // filled by copy()
			this.named = false;
			this.version = null;
			return;
		}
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

	/**
	 * copy — the implicit C++ copy ctor: deep-copy colors, carry named/version. Builds the
	 * 256 entries once; the old path also built and hashed a default set first, so every
	 * copy (two per paletted blit, Video.cpp:207–211) made 512 colours and a hash (ALC-3).
	 */
	copy() {
		const p = new Palette(COPY_INIT);
		const colors = new Array(PALETTE_SIZE);
		const src = this.colors;
		for (let i = 0; i < PALETTE_SIZE; i++) {
			const c = src[i];
			colors[i] = new Color(c.r, c.g, c.b, c.a);
		}
		p.colors = colors;
		p.named = this.named;
		p.version = this.version;
		return p;
	}

	/** HasAlpha (Palette.h:47) — always true ("Drop when SDL1 is gone"). */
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

	/** Raster convenience: entry as [r,g,b,a] (GetColorAt spread for pixel loops). */
	get(pos) {
		const c = this.colors[pos];
		return [c.r, c.g, c.b, c.a];
	}

	/** SetColor (Palette.cpp:58–62). */
	/**
	 * SetColor (Palette.cpp:58–62). Upstream's `colors[index] = c` copies the
	 * Color *struct*: the palette owns its entries, so a caller that mutates the
	 * Color it passed can never change an entry behind the version's back. The
	 * port stores the values into the existing slot for the same reason (r1504 —
	 * a stored reference let such a mutation bypass the version cache key).
	 */
	setColor(index, c) {
		if (!this.#store(index, c)) return;
		this.updateVersion();
	}

	/** CopyColors(Colors) / CopyColors(offset, iterable) (Palette.h:55–62). */
	copyColors(offsetOrColors, items) {
		if (items === undefined) {
			const src = offsetOrColors;
			for (let i = 0; i < PALETTE_SIZE; i++) this.#store(i, src[i]);
		} else {
			let i = offsetOrColors;
			for (const c of items) {
				// std::copy into colors.begin()+offset would run past the array;
				// refuse loudly instead (rule 12).
				if (!this.#store(i++, c)) break;
			}
		}
		this.updateVersion();
	}

	/** Value-copy `c` into `colors[index]` (Palette.cpp:58–62 struct assignment). */
	#store(index, c) {
		const slot = this.colors[index];
		if (!slot || !c) {
			Log(LogLevel.WARNING, "Palette", `colour write out of range at index ${index}`);
			return false;
		}
		slot.r = c.r ?? 0;
		slot.g = c.g ?? 0;
		slot.b = c.b ?? 0;
		slot.a = c.a ?? 0;
		return true;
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

	/** TranslucentShadowColor (Palette.cpp:78–84) — index 1 alpha 128/255. */
	translucentShadowColor(enable) {
		// Palette.cpp:81–86 copies the entry to a local before SetColor.
		const shadowColor = this.colors[1];
		this.setColor(1, new Color(shadowColor.r, shadowColor.g, shadowColor.b, enable ? 128 : 255));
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

	// --- byte loaders (GemRB reads palette bytes into Colors then CopyColors,
	// e.g. BAMImporter.cpp:107–121). IE palettes store BGR(A) on disk. ---

	/** BGRA table (BAM V1 / MOS block palettes). Alpha 0 stays opaque (BAMImporter.cpp:118). */
	static fromBGRA(bytes) {
		const p = new Palette();
		for (let i = 0; i < PALETTE_SIZE; i++) {
			const a = bytes[i * 4 + 3];
			p.colors[i] = new Color(bytes[i * 4 + 2], bytes[i * 4 + 1], bytes[i * 4], a === 0 ? 255 : a);
		}
		p.updateVersion();
		return p;
	}

	/** 3-byte BGR table (IE .pal files, BMP color tables). */
	static fromBGR(bytes) {
		const p = new Palette();
		for (let i = 0; i < PALETTE_SIZE; i++) {
			p.colors[i] = new Color(bytes[i * 3 + 2], bytes[i * 3 + 1], bytes[i * 3], 255);
		}
		p.updateVersion();
		return p;
	}

	/** BGR0 table (TIS tile palettes; fourth byte unused). TISImporter::GetTilePaletted. */
	static fromBGRX(bytes) {
		const p = new Palette();
		for (let i = 0; i < PALETTE_SIZE; i++) {
			const a = bytes[i * 4 + 3];
			p.colors[i] = new Color(bytes[i * 4 + 2], bytes[i * 4 + 1], bytes[i * 4], a === 0 ? 255 : a);
		}
		p.updateVersion();
		return p;
	}

	/** Build from a flat 1024-byte RGBA table (paperdoll/MPALETTE row palettes). */
	static fromRGBA(rgba) {
		const p = new Palette();
		for (let i = 0; i < PALETTE_SIZE; i++) {
			p.colors[i] = new Color(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2], rgba[i * 4 + 3]);
		}
		p.updateVersion();
		return p;
	}

	/** Flat RGBA table (1024 bytes) for the host raster seam (ColorData equivalent). */
	rgbaBytes() {
		const out = new Uint8Array(PALETTE_SIZE * 4);
		for (let i = 0; i < PALETTE_SIZE; i++) {
			const c = this.colors[i];
			out[i * 4] = c.r;
			out[i * 4 + 1] = c.g;
			out[i * 4 + 2] = c.b;
			out[i * 4 + 3] = c.a;
		}
		return out;
	}
}

/**
 * Expand palette indices into an RGBA pixel buffer — the Video-driver blit step
 * (SDLVideo applies the palette at draw time; here it produces the RGBA surface
 * the platform Video proxy uploads). `colorKey` index renders fully transparent.
 * @param {Uint8Array} indices one palette index per pixel
 * @param {Palette} palette
 * @param {number} [colorKey] index rendered transparent; default 0
 * @returns {Uint8Array} RGBA, 4 bytes per index
 */
export function applyPalette(indices, palette, colorKey = 0) {
	const out = new Uint8Array(indices.length * 4);
	const colors = palette.colors;
	for (let i = 0; i < indices.length; i++) {
		const idx = indices[i];
		const c = colors[idx];
		const o = i * 4;
		out[o] = c.r;
		out[o + 1] = c.g;
		out[o + 2] = c.b;
		out[o + 3] = idx === colorKey ? 0 : c.a;
	}
	return out;
}
