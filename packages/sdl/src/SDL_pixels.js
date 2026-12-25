// SDL_pixels — the SDL2 pixel-format subset GemRB's SDLVideo plugin uses
// (SDL_pixels.h / SDL_pixels.c semantics). Packed formats are native-endian
// (little-endian) integers in memory, exactly like SDL on x86/ARM.
// SPDX-License-Identifier: GPL-2.0-or-later
import { SDL_SetError } from "./SDL_error.js";

// SDL_pixels.h enums
export const SDL_PIXELTYPE_INDEX8 = 3;
export const SDL_PIXELTYPE_PACKED16 = 5;
export const SDL_PIXELTYPE_PACKED32 = 6;
export const SDL_PIXELTYPE_ARRAYU8 = 7;
const PACKEDORDER = { XRGB: 1, RGBX: 2, ARGB: 3, RGBA: 4, XBGR: 5, BGRX: 6, ABGR: 7, BGRA: 8 };
const ARRAYORDER = { RGB: 1, BGR: 4 };
const LAYOUT = { 1555: 3, 8888: 6 };

/** SDL_DEFINE_PIXELFORMAT (SDL_pixels.h). */
const define = (type, order, layout, bits, bytes) =>
	((1 << 28) | (type << 24) | (order << 20) | (layout << 16) | (bits << 8) | bytes) >>> 0;

export const SDL_PIXELFORMAT_UNKNOWN = 0;
export const SDL_PIXELFORMAT_INDEX8 = define(SDL_PIXELTYPE_INDEX8, 0, 0, 8, 1);
export const SDL_PIXELFORMAT_RGB555 = define(
	SDL_PIXELTYPE_PACKED16,
	PACKEDORDER.XRGB,
	LAYOUT[1555],
	15,
	2,
);
export const SDL_PIXELFORMAT_RGB888 = define(
	SDL_PIXELTYPE_PACKED32,
	PACKEDORDER.XRGB,
	LAYOUT[8888],
	24,
	4,
);
export const SDL_PIXELFORMAT_BGR888 = define(
	SDL_PIXELTYPE_PACKED32,
	PACKEDORDER.XBGR,
	LAYOUT[8888],
	24,
	4,
);
export const SDL_PIXELFORMAT_ARGB8888 = define(
	SDL_PIXELTYPE_PACKED32,
	PACKEDORDER.ARGB,
	LAYOUT[8888],
	32,
	4,
);
export const SDL_PIXELFORMAT_RGBA8888 = define(
	SDL_PIXELTYPE_PACKED32,
	PACKEDORDER.RGBA,
	LAYOUT[8888],
	32,
	4,
);
export const SDL_PIXELFORMAT_ABGR8888 = define(
	SDL_PIXELTYPE_PACKED32,
	PACKEDORDER.ABGR,
	LAYOUT[8888],
	32,
	4,
);
export const SDL_PIXELFORMAT_BGRA8888 = define(
	SDL_PIXELTYPE_PACKED32,
	PACKEDORDER.BGRA,
	LAYOUT[8888],
	32,
	4,
);
export const SDL_PIXELFORMAT_RGB24 = define(SDL_PIXELTYPE_ARRAYU8, ARRAYORDER.RGB, 0, 24, 3);
export const SDL_PIXELFORMAT_BGR24 = define(SDL_PIXELTYPE_ARRAYU8, ARRAYORDER.BGR, 0, 24, 3);
/** SDL_DEFINE_PIXELFOURCC('Y','V','1','2'). */
export const SDL_PIXELFORMAT_YV12 = 0x32315659;
/** SDL_PIXELFORMAT_RGBA32 — byte order R,G,B,A on little-endian. */
export const SDL_PIXELFORMAT_RGBA32 = SDL_PIXELFORMAT_ABGR8888;

/** Masks per format: [bpp, Rmask, Gmask, Bmask, Amask] in the little-endian reading. */
const MASKS = new Map([
	[SDL_PIXELFORMAT_INDEX8, [8, 0, 0, 0, 0]],
	[SDL_PIXELFORMAT_RGB555, [15, 0x7c00, 0x03e0, 0x001f, 0]],
	[SDL_PIXELFORMAT_RGB888, [24, 0xff0000, 0xff00, 0xff, 0]],
	[SDL_PIXELFORMAT_BGR888, [24, 0xff, 0xff00, 0xff0000, 0]],
	[SDL_PIXELFORMAT_ARGB8888, [32, 0xff0000, 0xff00, 0xff, 0xff000000]],
	[SDL_PIXELFORMAT_RGBA8888, [32, 0xff000000, 0xff0000, 0xff00, 0xff]],
	[SDL_PIXELFORMAT_ABGR8888, [32, 0xff, 0xff00, 0xff0000, 0xff000000]],
	[SDL_PIXELFORMAT_BGRA8888, [32, 0xff00, 0xff0000, 0xff000000, 0xff]],
	[SDL_PIXELFORMAT_RGB24, [24, 0xff, 0xff00, 0xff0000, 0]],
	[SDL_PIXELFORMAT_BGR24, [24, 0xff0000, 0xff00, 0xff, 0]],
]);

const NAMES = new Map([
	[SDL_PIXELFORMAT_UNKNOWN, "SDL_PIXELFORMAT_UNKNOWN"],
	[SDL_PIXELFORMAT_INDEX8, "SDL_PIXELFORMAT_INDEX8"],
	[SDL_PIXELFORMAT_RGB555, "SDL_PIXELFORMAT_RGB555"],
	[SDL_PIXELFORMAT_RGB888, "SDL_PIXELFORMAT_RGB888"],
	[SDL_PIXELFORMAT_BGR888, "SDL_PIXELFORMAT_BGR888"],
	[SDL_PIXELFORMAT_ARGB8888, "SDL_PIXELFORMAT_ARGB8888"],
	[SDL_PIXELFORMAT_RGBA8888, "SDL_PIXELFORMAT_RGBA8888"],
	[SDL_PIXELFORMAT_ABGR8888, "SDL_PIXELFORMAT_ABGR8888"],
	[SDL_PIXELFORMAT_BGRA8888, "SDL_PIXELFORMAT_BGRA8888"],
	[SDL_PIXELFORMAT_RGB24, "SDL_PIXELFORMAT_RGB24"],
	[SDL_PIXELFORMAT_BGR24, "SDL_PIXELFORMAT_BGR24"],
	[SDL_PIXELFORMAT_YV12, "SDL_PIXELFORMAT_YV12"],
]);

/** SDL_ISPIXELFORMAT_FOURCC */
export const SDL_ISPIXELFORMAT_FOURCC = (f) => f !== 0 && ((f >>> 28) & 0x0f) !== 1;
/** SDL_BITSPERPIXEL */
export const SDL_BITSPERPIXEL = (f) => (f >>> 8) & 0xff;
/** SDL_BYTESPERPIXEL */
export const SDL_BYTESPERPIXEL = (f) =>
	SDL_ISPIXELFORMAT_FOURCC(f) ? (f === SDL_PIXELFORMAT_YV12 ? 1 : 2) : f & 0xff;
/** SDL_ISPIXELFORMAT_INDEXED */
export const SDL_ISPIXELFORMAT_INDEXED = (f) =>
	!SDL_ISPIXELFORMAT_FOURCC(f) && ((f >>> 24) & 0x0f) === SDL_PIXELTYPE_INDEX8;
/** SDL_ISPIXELFORMAT_ALPHA — packed orders ARGB/RGBA/ABGR/BGRA carry alpha. */
export const SDL_ISPIXELFORMAT_ALPHA = (f) => {
	if (SDL_ISPIXELFORMAT_FOURCC(f)) return false;
	const type = (f >>> 24) & 0x0f;
	if (type !== SDL_PIXELTYPE_PACKED16 && type !== SDL_PIXELTYPE_PACKED32) return false;
	const order = (f >>> 20) & 0x0f;
	return (
		order === PACKEDORDER.ARGB ||
		order === PACKEDORDER.RGBA ||
		order === PACKEDORDER.ABGR ||
		order === PACKEDORDER.BGRA
	);
};

/** SDL_GetPixelFormatName */
export function SDL_GetPixelFormatName(format) {
	return NAMES.get(format >>> 0) ?? "SDL_PIXELFORMAT_UNKNOWN";
}

/** SDL_MasksToPixelFormatEnum (SDL_pixels.c), the little-endian branches. */
export function SDL_MasksToPixelFormatEnum(bpp, Rmask, Gmask, Bmask, Amask) {
	const m = [Rmask >>> 0, Gmask >>> 0, Bmask >>> 0, Amask >>> 0];
	if (bpp === 8 && !m[0] && !m[1] && !m[2] && !m[3]) return SDL_PIXELFORMAT_INDEX8;
	for (const [fmt, [bits, r, g, b, a]] of MASKS) {
		if (fmt === SDL_PIXELFORMAT_INDEX8) continue;
		const bytesBits = SDL_BYTESPERPIXEL(fmt) * 8;
		const bppOk = bpp === bits || bpp === bytesBits;
		if (bppOk && m[0] === r >>> 0 && m[1] === g >>> 0 && m[2] === b >>> 0 && m[3] === a >>> 0) {
			// 24-bit masks with 4 bytes are RGB888, with 3 bytes the arrays
			if (bpp === 24 && SDL_BYTESPERPIXEL(fmt) === 4) continue;
			if (bpp === 32 && SDL_BYTESPERPIXEL(fmt) !== 4) continue;
			return fmt;
		}
	}
	// SDL treats 32-bit with no masks as RGB888
	if (bpp === 32 && !m[0] && !m[1] && !m[2] && !m[3]) return SDL_PIXELFORMAT_RGB888;
	if (bpp === 24 && !m[0] && !m[1] && !m[2] && !m[3]) return SDL_PIXELFORMAT_BGR24;
	return SDL_PIXELFORMAT_UNKNOWN;
}

const maskInfo = (mask) => {
	if (!mask) return { shift: 0, loss: 8 };
	let shift = 0;
	let m = mask >>> 0;
	while (!(m & 1)) {
		m >>>= 1;
		shift++;
	}
	let bits = 0;
	while (m & 1) {
		m >>>= 1;
		bits++;
	}
	return { shift, loss: 8 - bits };
};

/** SDL_Palette */
export class SDL_Palette {
	constructor(ncolors = 256) {
		this.ncolors = ncolors;
		this.colors = Array.from({ length: ncolors }, () => ({ r: 255, g: 255, b: 255, a: 255 }));
		this.version = 1;
		this.refcount = 1;
	}
}

/** SDL_AllocPalette */
export const SDL_AllocPalette = (n) => new SDL_Palette(n);

/** SDL_PixelFormat (SDL_pixels.h). */
export class SDL_PixelFormat {
	constructor(format) {
		this.format = format >>> 0;
		const masks = MASKS.get(this.format) ?? [0, 0, 0, 0, 0];
		this.BitsPerPixel = SDL_BITSPERPIXEL(this.format);
		this.BytesPerPixel = SDL_BYTESPERPIXEL(this.format);
		[, this.Rmask, this.Gmask, this.Bmask, this.Amask] = masks.map((v) => v >>> 0);
		for (const [c, mask] of [
			["R", this.Rmask],
			["G", this.Gmask],
			["B", this.Bmask],
			["A", this.Amask],
		]) {
			const { shift, loss } = maskInfo(mask);
			this[`${c}shift`] = shift;
			this[`${c}loss`] = loss;
		}
		this.palette = SDL_ISPIXELFORMAT_INDEXED(this.format) ? new SDL_Palette(256) : null;
	}
}

/** SDL_AllocFormat */
export const SDL_AllocFormat = (format) => new SDL_PixelFormat(format);
/** SDL_FreeFormat — garbage-collected. */
export const SDL_FreeFormat = (_fmt) => {};

/** Read the packed integer of one pixel (little-endian). */
export function readPacked(bytes, off, bpp) {
	switch (bpp) {
		case 1:
			return bytes[off];
		case 2:
			return bytes[off] | (bytes[off + 1] << 8);
		case 3:
			return bytes[off] | (bytes[off + 1] << 8) | (bytes[off + 2] << 16);
		default:
			return (
				(bytes[off] | (bytes[off + 1] << 8) | (bytes[off + 2] << 16) | (bytes[off + 3] << 24)) >>> 0
			);
	}
}

/** Write a packed integer (little-endian). */
export function writePacked(bytes, off, bpp, v) {
	bytes[off] = v & 0xff;
	if (bpp > 1) bytes[off + 1] = (v >>> 8) & 0xff;
	if (bpp > 2) bytes[off + 2] = (v >>> 16) & 0xff;
	if (bpp > 3) bytes[off + 3] = (v >>> 24) & 0xff;
}

/** SDL_GetRGBA: expand a channel with loss the way SDL does (SDL_expand_byte). */
const expand = (v, loss) => {
	if (loss === 0) return v;
	if (loss >= 8) return 0;
	const bits = 8 - loss;
	// SDL_expand_byte tables replicate the high bits into the low bits
	let out = v << loss;
	out |= out >>> bits;
	return out & 0xff;
};

/** SDL_GetRGBA — one packed pixel into {r,g,b,a}. Indexed formats read the palette. */
export function SDL_GetRGBA(pixel, fmt, out = { r: 0, g: 0, b: 0, a: 0 }) {
	if (fmt.palette) {
		const c = fmt.palette.colors[pixel] ?? { r: 0, g: 0, b: 0, a: 255 };
		out.r = c.r;
		out.g = c.g;
		out.b = c.b;
		out.a = c.a ?? 255;
		return out;
	}
	out.r = expand((pixel & fmt.Rmask) >>> fmt.Rshift, fmt.Rloss);
	out.g = expand((pixel & fmt.Gmask) >>> fmt.Gshift, fmt.Gloss);
	out.b = expand((pixel & fmt.Bmask) >>> fmt.Bshift, fmt.Bloss);
	out.a = fmt.Amask ? expand((pixel & fmt.Amask) >>> fmt.Ashift, fmt.Aloss) : 255;
	return out;
}

/** SDL_MapRGBA — {r,g,b,a} into a packed pixel (indexed: nearest palette entry). */
export function SDL_MapRGBA(fmt, r, g, b, a = 255) {
	if (fmt.palette) {
		let best = 0;
		let bestD = Number.POSITIVE_INFINITY;
		fmt.palette.colors.forEach((c, i) => {
			const d = (c.r - r) ** 2 + (c.g - g) ** 2 + (c.b - b) ** 2 + (c.a - a) ** 2;
			if (d < bestD) {
				bestD = d;
				best = i;
			}
		});
		return best;
	}
	return (
		(((r >>> fmt.Rloss) << fmt.Rshift) |
			((g >>> fmt.Gloss) << fmt.Gshift) |
			((b >>> fmt.Bloss) << fmt.Bshift) |
			(fmt.Amask ? (a >>> fmt.Aloss) << fmt.Ashift : 0)) >>>
		0
	);
}
/** SDL_MapRGB */
export const SDL_MapRGB = (fmt, r, g, b) => SDL_MapRGBA(fmt, r, g, b, 255);

const LITTLE_ENDIAN = new Uint8Array(Uint32Array.of(1).buffer)[0] === 1;

/** Four whole bytes per pixel, in any order: such pixels can be moved as words. */
const wholeBytes = (fmt) =>
	LITTLE_ENDIAN &&
	fmt.BytesPerPixel === 4 &&
	fmt.Rloss === 0 &&
	fmt.Gloss === 0 &&
	fmt.Bloss === 0 &&
	(!fmt.Amask || fmt.Aloss === 0);

/** The rectangle's memory as words, or null when it does not lie on word borders or is too short. */
function wordsOf(bytes, pitch, w, h) {
	const length = h > 0 ? (h - 1) * pitch + w * 4 : 0;
	if (!(bytes instanceof Uint8Array || bytes instanceof Uint8ClampedArray)) return null;
	if (pitch < 0 || pitch % 4 !== 0 || bytes.byteOffset % 4 !== 0 || length > bytes.length)
		return null;
	return new Uint32Array(bytes.buffer, bytes.byteOffset, length / 4);
}

/** Each palette index as one RGBA8 word; the colour key is transparent. */
function paletteWords(palette, colorKey) {
	const table = new Uint32Array(256);
	for (let i = 0; i < 256; i++) {
		const c = palette.colors[i];
		table[i] = c
			? (c.r & 0xff) | ((c.g & 0xff) << 8) | ((c.b & 0xff) << 16) | ((c.a ?? 255) << 24)
			: 0xff000000;
	}
	if (colorKey >= 0 && colorKey < 256) table[colorKey] = 0;
	return table;
}

/**
 * Decode a pixel rectangle into tightly packed non-premultiplied RGBA8 — the form every
 * renderer backend stores. `colorKey` (packed value or -1) becomes alpha 0, as SDL's
 * SDL_ConvertColorkeyToAlpha does when converting to an alpha format.
 */
export function decodeToRGBA(bytes, pitch, fmt, w, h, colorKey = -1) {
	const bpp = fmt.BytesPerPixel;
	const length = w * h * 4;
	// already what is asked for: a copy will do (TEXFORMAT-1)
	if (fmt.format === SDL_PIXELFORMAT_RGBA32 && colorKey === -1 && pitch === w * 4)
		if (LITTLE_ENDIAN && bytes instanceof Uint8Array && bytes.length >= length)
			return Uint8Array.prototype.slice.call(bytes, 0, length);
	const out = new Uint8Array(length);
	// The two layouts nearly every picture has, a word at a time (PIXELWORDS-1); a table pays off
	// once there are more pixels than entries.
	if (
		LITTLE_ENDIAN &&
		bpp === 1 &&
		fmt.palette &&
		w * h > 256 &&
		(h - 1) * pitch + w <= bytes.length
	) {
		const table = paletteWords(fmt.palette, colorKey);
		const to = new Uint32Array(out.buffer);
		for (let y = 0, o = 0; y < h; y++)
			for (let src = y * pitch, end = src + w; src < end; src++) to[o++] = table[bytes[src]];
		return out;
	}
	const words = wholeBytes(fmt) ? wordsOf(bytes, pitch, w, h) : null;
	if (words) {
		const { Rshift, Gshift, Bshift, Ashift } = fmt;
		const opaque = fmt.Amask ? 0 : 0xff000000;
		const to = new Uint32Array(out.buffer);
		for (let y = 0, o = 0; y < h; y++) {
			for (let src = (y * pitch) / 4, end = src + w; src < end; src++, o++) {
				const px = words[src];
				if (px === colorKey) continue; // stays 0,0,0,0
				to[o] =
					((px >>> Rshift) & 0xff) |
					(((px >>> Gshift) & 0xff) << 8) |
					(((px >>> Bshift) & 0xff) << 16) |
					(opaque || (px >>> Ashift) << 24);
			}
		}
		return out;
	}
	const c = { r: 0, g: 0, b: 0, a: 0 };
	for (let y = 0; y < h; y++) {
		let src = y * pitch;
		let o = y * w * 4;
		for (let x = 0; x < w; x++, src += bpp, o += 4) {
			const px = readPacked(bytes, src, bpp);
			if (px === colorKey) continue; // stays 0,0,0,0
			SDL_GetRGBA(px, fmt, c);
			out[o] = c.r;
			out[o + 1] = c.g;
			out[o + 2] = c.b;
			out[o + 3] = c.a;
		}
	}
	return out;
}

/** Encode tightly packed RGBA8 into a pixel rectangle of `fmt`. */
export function encodeFromRGBA(rgba, w, h, fmt, bytes, pitch) {
	const bpp = fmt.BytesPerPixel;
	const from = wholeBytes(fmt) ? wordsOf(rgba, w * 4, w, h) : null;
	const to = from && wordsOf(bytes, pitch, w, h);
	if (to) {
		const { Rshift, Gshift, Bshift, Ashift } = fmt;
		const alpha = fmt.Amask ? 0xff : 0;
		for (let y = 0, i = 0; y < h; y++) {
			for (let dst = (y * pitch) / 4, end = dst + w; dst < end; dst++) {
				const px = from[i++];
				to[dst] =
					((px & 0xff) << Rshift) |
					(((px >>> 8) & 0xff) << Gshift) |
					(((px >>> 16) & 0xff) << Bshift) |
					(((px >>> 24) & alpha) << Ashift);
			}
		}
		return;
	}
	for (let y = 0; y < h; y++) {
		let dst = y * pitch;
		let i = y * w * 4;
		for (let x = 0; x < w; x++, dst += bpp, i += 4) {
			writePacked(
				bytes,
				dst,
				bpp,
				SDL_MapRGBA(fmt, rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3]),
			);
		}
	}
}

/** SDL_ConvertPixels — packed formats only (YUV is refused like an unsupported pair). */
export function SDL_ConvertPixels(w, h, srcFormat, src, srcPitch, dstFormat, dst, dstPitch) {
	if (!MASKS.has(srcFormat >>> 0) || !MASKS.has(dstFormat >>> 0))
		return SDL_SetError("SDL_ConvertPixels: unsupported pixel format pair");
	const sf = new SDL_PixelFormat(srcFormat);
	// SDL: indexed conversion needs a palette — "not supported" (SDL_SetError + -1)
	if (sf.palette) return SDL_SetError("SDL_ConvertPixels: indexed formats not supported");
	const rgba = decodeToRGBA(src, srcPitch, sf, w, h);
	encodeFromRGBA(rgba, w, h, new SDL_PixelFormat(dstFormat), dst, dstPitch);
	return 0;
}
