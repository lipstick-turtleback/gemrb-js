// GemRB port metadata (generated)
// Upstream: core/Palette.cpp core/Palette.h
// Purpose: Palette implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 0
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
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

// --- storage (ALC-6) -----------------------------------------------------------------
// Upstream's `Colors colors` is a `std::array<Color, 256>` (Palette.h:34, 73): one contiguous
// block of 1024 bytes, r g b a per entry (includes/RGBAColor.h:14–15). The port keeps exactly
// that block (`rgba`), so a copy is one typed-array copy and ColorData() is the raw bytes
// (Palette.cpp:68–71). `colors` stays an array of Color for its readers, but each entry is a
// view whose r/g/b/a read and write the block — a write through an entry lands in the
// palette, as a write to `colors[i].r` does upstream, and stores as an unsigned char (wraps).
// The views are built on first read of `colors` and cached; the array is frozen, so
// replacing a whole entry (which would detach it from the block) throws instead of being
// lost silently (rule 12). Write entries in place, or through setColor/copyColors.
const AT = Symbol("palette entry offset");
const BYTES = Symbol("palette bytes");
const entryField = (k) => ({
	enumerable: true,
	get() {
		return this[BYTES][this[AT] + k];
	},
	set(v) {
		this[BYTES][this[AT] + k] = v;
	},
});
const ENTRY_FIELDS = {
	r: entryField(0),
	g: entryField(1),
	b: entryField(2),
	a: entryField(3),
};
/** A Color whose fields live in a palette's byte block (instanceof Color). */
function paletteEntry(bytes, at) {
	const e = Object.create(Color.prototype);
	Object.defineProperty(e, BYTES, { value: bytes });
	Object.defineProperty(e, AT, { value: at });
	Object.defineProperties(e, ENTRY_FIELDS);
	return e;
}

/** Palette (Palette.h:41–83). */
export class Palette {
	/** @type {Readonly<Color[]>|null} entry views, built on first read of `colors` */
	#entries = null;

	constructor(colorOrNamed = false, back = null) {
		this.named = false;
		this.version = null;
		if (colorOrNamed === COPY_INIT) {
			this.rgba = null; // filled by copy()
			return;
		}
		/** @type {Uint8Array} the 256 entries, r g b a each (Palette.h:73) */
		this.rgba = new Uint8Array(PALETTE_SIZE * 4); // Color() is 0,0,0,0
		if (colorOrNamed instanceof Color) {
			// Palette(const Color&, const Color&) gradient ctor (Palette.cpp:14–29)
			const d = this.rgba;
			d[1] = 0xff; // colors[0] = Color(0, 0xff, 0, 0)
			for (let i = 1; i < PALETTE_SIZE; i++) {
				const p = i / 255.0;
				d[i * 4] = Math.min(Math.trunc(back.r * (1 - p) + colorOrNamed.r * p), 255);
				d[i * 4 + 1] = Math.min(Math.trunc(back.g * (1 - p) + colorOrNamed.g * p), 255);
				d[i * 4 + 2] = Math.min(Math.trunc(back.b * (1 - p) + colorOrNamed.b * p), 255);
				// alpha forced opaque — "historically the alpha is ignored in IE"
				d[i * 4 + 3] = 0xff;
			}
			this.updateVersion();
		} else {
			this.named = Boolean(colorOrNamed);
			this.updateVersion();
		}
	}

	/** The 256 entries as Colors backed by `rgba` (see the storage note above). */
	get colors() {
		if (!this.#entries) {
			const entries = new Array(PALETTE_SIZE);
			for (let i = 0; i < PALETTE_SIZE; i++) entries[i] = paletteEntry(this.rgba, i * 4);
			this.#entries = Object.freeze(entries);
		}
		return this.#entries;
	}

	/**
	 * copy — the implicit C++ copy ctor: copy the colour block, carry named/version. One
	 * typed-array copy (ALC-6); every paletted blit makes two (Video.cpp:207–211).
	 */
	copy() {
		const p = new Palette(COPY_INIT);
		p.rgba = this.rgba.slice();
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
		// one entry does not need the views of all 256: every paletted blit asks a fresh copy for its first
		if (!this.#entries && pos >= 0 && pos < PALETTE_SIZE) return paletteEntry(this.rgba, pos * 4);
		return this.colors[pos];
	}

	/** Raster convenience: entry as [r,g,b,a] (GetColorAt spread for pixel loops). */
	get(pos) {
		const d = this.rgba;
		const o = pos * 4;
		return [d[o], d[o + 1], d[o + 2], d[o + 3]];
	}

	/**
	 * SetColor (Palette.cpp:58–62). Upstream's `colors[index] = c` copies the
	 * Color *struct*: the palette owns its entries, so a caller that mutates the
	 * Color it passed can never change an entry behind the version's back. The
	 * port stores the values into the block for the same reason (r1504 —
	 * a stored reference let such a mutation bypass the version cache key).
	 */
	setColor(index, c) {
		if (!this.#store(index, c)) return;
		this.updateVersion();
	}

	/**
	 * CopyColors(Colors) / CopyColors(offset, iterable) (Palette.h:55–62, Palette.cpp:62–66).
	 * The whole-palette form also takes another palette's ColorData() bytes.
	 */
	copyColors(offsetOrColors, items) {
		if (items === undefined) {
			const src = offsetOrColors;
			if (ArrayBuffer.isView(src) && src.length >= PALETTE_SIZE * 4) {
				this.rgba.set(src.subarray(0, PALETTE_SIZE * 4)); // std::copy_n of the block
			} else {
				for (let i = 0; i < PALETTE_SIZE; i++) this.#store(i, src[i]);
			}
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

	/** Value-copy `c` into entry `index` (Palette.cpp:58–62 struct assignment). */
	#store(index, c) {
		if (!c || !Number.isInteger(index) || index < 0 || index >= PALETTE_SIZE) {
			Log(LogLevel.WARNING, "Palette", `colour write out of range at index ${index}`);
			return false;
		}
		const d = this.rgba;
		const o = index * 4;
		d[o] = c.r ?? 0;
		d[o + 1] = c.g ?? 0;
		d[o + 2] = c.b ?? 0;
		d[o + 3] = c.a ?? 0;
		return true;
	}

	/**
	 * ColorData (Palette.cpp:68–71) — `colors.data()`, the raw block: 1024 bytes, r g b a per
	 * entry, live (the shape SDL_SetPaletteColors reads as `const SDL_Color*`).
	 */
	colorData() {
		return this.rgba;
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
		const d = this.rgba;
		this.setColor(1, new Color(d[4], d[5], d[6], enable ? 128 : 255));
	}

	/** updateVersion (Palette.cpp:93–104) — Murmur over every Packed() word. */
	updateVersion() {
		const hasher = new MurmurHash3_32();
		const d = this.rgba;
		for (let o = 0; o < PALETTE_SIZE * 4; o += 4) {
			// Color::Packed (RGBAColor.h:68–71)
			hasher.feed(((d[o] << 24) | (d[o + 1] << 16) | (d[o + 2] << 8) | d[o + 3]) >>> 0);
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
		const d = p.rgba;
		for (let i = 0; i < PALETTE_SIZE; i++) {
			const a = bytes[i * 4 + 3];
			d[i * 4] = bytes[i * 4 + 2];
			d[i * 4 + 1] = bytes[i * 4 + 1];
			d[i * 4 + 2] = bytes[i * 4];
			d[i * 4 + 3] = a === 0 ? 255 : a;
		}
		p.updateVersion();
		return p;
	}

	/** 3-byte BGR table (IE .pal files, BMP color tables). */
	static fromBGR(bytes) {
		const p = new Palette();
		const d = p.rgba;
		for (let i = 0; i < PALETTE_SIZE; i++) {
			d[i * 4] = bytes[i * 3 + 2];
			d[i * 4 + 1] = bytes[i * 3 + 1];
			d[i * 4 + 2] = bytes[i * 3];
			d[i * 4 + 3] = 255;
		}
		p.updateVersion();
		return p;
	}

	/** BGR0 table (TIS tile palettes; fourth byte unused). TISImporter::GetTilePaletted. */
	static fromBGRX(bytes) {
		return Palette.fromBGRA(bytes); // the same layout and alpha rule
	}

	/** Build from a flat 1024-byte RGBA table (paperdoll/MPALETTE row palettes). */
	static fromRGBA(rgba) {
		const p = new Palette();
		for (let i = 0; i < PALETTE_SIZE * 4; i++) p.rgba[i] = rgba[i] ?? 0;
		p.updateVersion();
		return p;
	}

	/** Flat RGBA table (1024 bytes) for the host raster seam: a copy of the block. */
	rgbaBytes() {
		return this.rgba.slice();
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
	const d = palette.rgba;
	for (let i = 0; i < indices.length; i++) {
		const idx = indices[i];
		const s = idx * 4;
		const o = i * 4;
		out[o] = d[s];
		out[o + 1] = d[s + 1];
		out[o + 2] = d[s + 2];
		out[o + 3] = idx === colorKey ? 0 : d[s + 3];
	}
	return out;
}
