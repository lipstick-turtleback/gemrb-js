// SDL_surface — the SDL2 surface subset GemRB's SDLSurfaceSprite2D uses
// (SDL_surface.h semantics): surfaces over caller memory (SDL_CreateRGBSurfaceFrom),
// owned surfaces, colour keys, palettes, fills, format conversion and plain blits.
// SPDX-License-Identifier: GPL-2.0-or-later

import { SDL_SetError, setLastError } from "./SDL_error.js";
import {
	decodeToRGBA,
	encodeFromRGBA,
	readPacked,
	SDL_BYTESPERPIXEL,
	SDL_GetRGBA,
	SDL_MapRGBA,
	SDL_MasksToPixelFormatEnum,
	SDL_PIXELFORMAT_UNKNOWN,
	SDL_PixelFormat,
	writePacked,
} from "./SDL_pixels.js";

export const SDL_SWSURFACE = 0;
export const SDL_PREALLOC = 0x00000001;
export const SDL_TRUE = 1;
export const SDL_FALSE = 0;

/** View any typed array / ArrayBuffer as bytes without copying. */
export function asBytes(px) {
	if (px instanceof Uint8Array) return px;
	if (ArrayBuffer.isView(px)) return new Uint8Array(px.buffer, px.byteOffset, px.byteLength);
	if (px instanceof ArrayBuffer) return new Uint8Array(px);
	return null;
}

/** SDL_Surface (SDL_surface.h). `image` carries an opaque host image (no CPU pixels). */
/** Denser twins of caller-owned pixels, by the memory they stand for. */
const densePixels = new WeakMap();

/**
 * Host seam (not SDL API): `pixels`, a caller's RGBA picture, also exists at `density` pixels for
 * each of its own, each way. A texture made or refreshed from `pixels` shows the denser one when
 * the renderer draws densely and `shown` agrees; every size stays the caller's.
 * @param {Uint8Array} pixels
 * @param {number} density
 * @param {Uint8Array | ((gl: WebGL2RenderingContext, texture: WebGLTexture, density: number) => void)} dense RGBA, or what
 *   paints the texture, at `density` or at 1
 * @param {() => boolean} [shown] asked at every upload, and again after SDL_RefreshDensity
 * @param {boolean} [once] for a picture that never changes and is made into one texture: `dense` is let go when
 *   the texture has it, and the texture shows it from then on, whatever the density
 */
export function setDensePixels(pixels, density, dense, shown = () => true, once = false) {
	densePixels.set(pixels.buffer, { density, pixels: dense, shown, once });
}

/** The denser twin of `pixels`, if it has one. */
export const densePixelsOf = (pixels) => densePixels.get(pixels?.buffer) ?? null;

/** SDL_Surface */
export class SDL_Surface {
	constructor(format, w, h, pitch, pixels, flags = 0) {
		this.flags = flags;
		this.format = format; // SDL_PixelFormat
		this.w = w;
		this.h = h;
		this.pitch = pitch;
		this.pixels = pixels; // Uint8Array view (shared with the caller for *From)
		this.image = null;
		this.colorkeyEnabled = false;
		this.colorkey = 0;
		this.locked = 0;
		this.version = 1; // bumped by SDL_UnlockSurface/palette edits (dirty tracking)
		this.refcount = 1;
	}
}

/** SDL_CreateRGBSurfaceWithFormat */
export function SDL_CreateRGBSurfaceWithFormat(_flags, w, h, _depth, format) {
	// SDL2 fails unknown formats with an error (SDL_InvalidParamError("format")); the
	// SDL_SetError also feeds the rule-12 log hook (port addition, SDL_error.js).
	if (format === SDL_PIXELFORMAT_UNKNOWN) {
		SDL_SetError("SDL_CreateRGBSurfaceWithFormat: unknown pixel format");
		return null;
	}
	const fmt = new SDL_PixelFormat(format);
	const pitch = (w * fmt.BytesPerPixel + 3) & ~3; // SDL_CalculatePitch: 4-byte aligned
	return new SDL_Surface(fmt, w, h, pitch, new Uint8Array(pitch * h));
}

/** SDL_CreateRGBSurface */
export function SDL_CreateRGBSurface(flags, w, h, depth, Rmask, Gmask, Bmask, Amask) {
	const format = SDL_MasksToPixelFormatEnum(depth, Rmask, Gmask, Bmask, Amask);
	return SDL_CreateRGBSurfaceWithFormat(flags, w, h, depth, format);
}

/**
 * SDL_CreateRGBSurfaceFrom — wraps the caller's pixels without copying (SDL_PREALLOC).
 * A host image object (no byte view) becomes an `image` surface the renderer uploads.
 */
export function SDL_CreateRGBSurfaceFrom(pixels, w, h, depth, pitch, Rmask, Gmask, Bmask, Amask) {
	const format = SDL_MasksToPixelFormatEnum(depth, Rmask, Gmask, Bmask, Amask);
	if (format === SDL_PIXELFORMAT_UNKNOWN) {
		SDL_SetError("SDL_CreateRGBSurfaceFrom: unknown pixel format");
		return null;
	}
	const bytes = asBytes(pixels);
	const s = new SDL_Surface(new SDL_PixelFormat(format), w, h, pitch, bytes, SDL_PREALLOC);
	if (!bytes && pixels && typeof pixels === "object") s.image = pixels;
	return s;
}

/** SDL_FreeSurface — garbage-collected; drops references. */
export function SDL_FreeSurface(surface) {
	if (surface) surface.refcount = 0;
}

/** SDL_LockSurface */
export function SDL_LockSurface(surface) {
	surface.locked++;
	return 0;
}

/** SDL_UnlockSurface — the pixels may have changed. */
export function SDL_UnlockSurface(surface) {
	if (surface.locked > 0) surface.locked--;
	surface.version++;
}

/** SDL_SetColorKey */
export function SDL_SetColorKey(surface, flag, key) {
	if (!surface) return SDL_SetError("SDL_SetColorKey: invalid surface"); // SDL_InvalidParamError("surface")
	surface.colorkeyEnabled = Boolean(flag);
	surface.colorkey = key >>> 0;
	surface.version++;
	return 0;
}

/** SDL_GetColorKey — returns { ret, key } (out-pointer convention). */
export function SDL_GetColorKey(surface) {
	if (!surface) {
		SDL_SetError("SDL_GetColorKey: invalid surface");
		return { ret: -1, key: 0 };
	}
	if (!surface.colorkeyEnabled) {
		// SDL2: "Surface doesn't have a colorkey" (SDL_video.c). Error string is set
		// (SDL semantics) but NOT log-hooked: this is a routine query that the
		// engine calls per sprite blit (SDLPixelIterator.h:30) and ignores.
		setLastError("SDL_GetColorKey: surface has no color key");
		return { ret: -1, key: 0 };
	}
	return { ret: 0, key: surface.colorkey };
}

/** SDL_HasColorKey */
export const SDL_HasColorKey = (surface) => (surface?.colorkeyEnabled ? SDL_TRUE : SDL_FALSE);

/** SDL_SetPaletteColors — copies `ncolors` colours from `colors` into the palette. */
export function SDL_SetPaletteColors(palette, colors, firstcolor, ncolors) {
	if (!palette) return SDL_SetError("SDL_SetPaletteColors: invalid palette");
	let status = 0;
	let n = ncolors;
	if (firstcolor + n > palette.ncolors) {
		n = palette.ncolors - firstcolor;
		status = SDL_SetError("SDL_SetPaletteColors: ncolors out of palette range"); // SDL2 returns -1 here
	}
	// SDL_memcpy into the palette's own SDL_Color array: values copied into the existing
	// slots, no new objects per call (ALC-3, audit-render-perf-2026-12-19). Every reader
	// copies the values out of a slot, so in-place writes alias nothing.
	if (ArrayBuffer.isView(colors)) {
		// `const SDL_Color*` over contiguous r g b a bytes — what GemRB passes from
		// Palette::ColorData() (SDLSurfaceSprite2D.cpp:247; ALC-6). Bytes copy as-is.
		for (let i = 0; i < n; i++) {
			const o = i * 4;
			const slot = palette.colors[firstcolor + i];
			if (slot) {
				slot.r = colors[o];
				slot.g = colors[o + 1];
				slot.b = colors[o + 2];
				slot.a = colors[o + 3];
			} else {
				palette.colors[firstcolor + i] = {
					r: colors[o],
					g: colors[o + 1],
					b: colors[o + 2],
					a: colors[o + 3],
				};
			}
		}
		palette.version++;
		return status;
	}
	for (let i = 0; i < n; i++) {
		const c = colors[i];
		const slot = palette.colors[firstcolor + i];
		if (slot) {
			slot.r = c ? c.r : 0;
			slot.g = c ? c.g : 0;
			slot.b = c ? c.b : 0;
			slot.a = c ? (c.a ?? 255) : 255;
		} else {
			palette.colors[firstcolor + i] = c
				? { r: c.r, g: c.g, b: c.b, a: c.a ?? 255 }
				: { r: 0, g: 0, b: 0, a: 255 };
		}
	}
	palette.version++;
	return status;
}

/** SDL_SetSurfacePalette */
export function SDL_SetSurfacePalette(surface, palette) {
	surface.format.palette = palette;
	surface.version++;
	return 0;
}

/** SDL_FillRect — `color` is a pixel value in the surface format; null rect = all. */
export function SDL_FillRect(surface, rect, color) {
	if (!surface?.pixels) return SDL_SetError("SDL_FillRect: invalid surface");
	const r = clipRect(rect ?? { x: 0, y: 0, w: surface.w, h: surface.h }, surface);
	const bpp = surface.format.BytesPerPixel;
	for (let y = r.y; y < r.y + r.h; y++) {
		for (let x = r.x; x < r.x + r.w; x++)
			writePacked(surface.pixels, y * surface.pitch + x * bpp, bpp, color);
	}
	surface.version++;
	return 0;
}

function clipRect(r, s) {
	const x = Math.max(0, r.x);
	const y = Math.max(0, r.y);
	const x2 = Math.min(s.w, r.x + r.w);
	const y2 = Math.min(s.h, r.y + r.h);
	return { x, y, w: Math.max(0, x2 - x), h: Math.max(0, y2 - y) };
}

/** The surface as tightly packed RGBA8, colour key → transparent (renderer upload form). */
export function surfaceToRGBA(surface) {
	return decodeToRGBA(
		surface.pixels,
		surface.pitch,
		surface.format,
		surface.w,
		surface.h,
		surface.colorkeyEnabled ? surface.colorkey : -1,
	);
}

/**
 * SDL_ConvertSurfaceFormat — a new surface in `format`. Like SDL, a colour key becomes
 * alpha 0 when the target has alpha, else the key is remapped into the new format.
 */
export function SDL_ConvertSurfaceFormat(src, format, _flags) {
	if (!src?.pixels) {
		SDL_SetError("SDL_ConvertSurfaceFormat: invalid surface");
		return null;
	}
	const dst = SDL_CreateRGBSurfaceWithFormat(0, src.w, src.h, 0, format);
	if (!dst) return null; // CreateRGBSurfaceWithFormat already set the error
	const rgba = surfaceToRGBA(src);
	if (src.colorkeyEnabled && !dst.format.Amask) {
		const c = SDL_GetRGBA(src.colorkey, src.format);
		dst.colorkeyEnabled = true;
		dst.colorkey = SDL_MapRGBA(dst.format, c.r, c.g, c.b, c.a);
		// keyed pixels decoded to 0,0,0,0 — restore the key colour so the key matches
		for (let i = 0; i < rgba.length; i += 4) {
			if (rgba[i + 3] === 0) {
				rgba[i] = c.r;
				rgba[i + 1] = c.g;
				rgba[i + 2] = c.b;
				rgba[i + 3] = 255;
			}
		}
	}
	encodeFromRGBA(rgba, src.w, src.h, dst.format, dst.pixels, dst.pitch);
	const twin = densePixelsOf(src.pixels);
	if (twin) densePixels.set(dst.pixels.buffer, twin); // still the same picture
	return dst;
}

/**
 * SDL_BlitSurface (SDL_UpperBlit) — copy with the source colour key. Same-format
 * copies are byte copies (SDL's "copy" blitter); others convert per pixel.
 */
export function SDL_BlitSurface(src, srcrect, dst, dstrect) {
	if (!src?.pixels || !dst?.pixels) return SDL_SetError("SDL_BlitSurface: invalid surface"); // SDL_InvalidParamError
	const sr = clipRect(srcrect ?? { x: 0, y: 0, w: src.w, h: src.h }, src);
	const dx = dstrect?.x ?? 0;
	const dy = dstrect?.y ?? 0;
	const sbpp = src.format.BytesPerPixel;
	const dbpp = dst.format.BytesPerPixel;
	const same = src.format.format === dst.format.format;
	const c = { r: 0, g: 0, b: 0, a: 0 };
	for (let y = 0; y < sr.h; y++) {
		const ty = dy + y;
		if (ty < 0 || ty >= dst.h) continue;
		for (let x = 0; x < sr.w; x++) {
			const tx = dx + x;
			if (tx < 0 || tx >= dst.w) continue;
			const px = readPacked(src.pixels, (sr.y + y) * src.pitch + (sr.x + x) * sbpp, sbpp);
			if (src.colorkeyEnabled && px === src.colorkey) continue;
			const off = ty * dst.pitch + tx * dbpp;
			if (same) writePacked(dst.pixels, off, dbpp, px);
			else {
				SDL_GetRGBA(px, src.format, c);
				writePacked(dst.pixels, off, dbpp, SDL_MapRGBA(dst.format, c.r, c.g, c.b, c.a));
			}
		}
	}
	dst.version++;
	return 0;
}

export { SDL_BYTESPERPIXEL };
