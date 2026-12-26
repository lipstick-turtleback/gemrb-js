// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Video/Pixels.cpp core/Video/Pixels.h
// Purpose: Pixels implementation for video and raster services.
// Readiness: 100% (verified)
// Priority: wave 6
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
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

import { Color } from "../RGBAColor.js";
import { RLEIterator, seekRLEState } from "./RLE.js";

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

	/** Paletted8Bit (Pixels.h:55–65). */
	static paletted8Bit(pal, hasColorKey = false, key = 0) {
		const f = new PixelFormat(1, 0, 0, 0, 0);
		f.Depth = 8;
		f.ColorKey = key;
		f.HasColorKey = hasColorKey;
		f.palette = pal;
		return f;
	}

	/** RLE8Bit (Pixels.h:67–77). */
	static rle8Bit(pal, key) {
		const f = PixelFormat.paletted8Bit(pal, true, key);
		f.RLE = true;
		return f;
	}

	/** ARGB32Bit (Pixels.h:79–84). */
	static argb32Bit() {
		const f = new PixelFormat(4, 0x00ff0000, 0x0000ff00, 0x000000ff, 0xff000000);
		f.Rshift = 16;
		f.Gshift = 8;
		f.Bshift = 0;
		f.Ashift = 24;
		f.Depth = 32;
		return f;
	}

	/**
	 * The implicit copy constructor (Pixels.h:20–86) — every field by value, the
	 * `Holder<Palette>` shared, exactly as C++ copies `PixelFormat` into `Sprite2D`'s
	 * copy constructor (Sprite2D.cpp:45–49). `Sprite2D.copy()` needs it: sharing the
	 * *format object* himself would make `SetPalette` on a copy rewrite the source
	 * (Sprite2D.cpp:100–112 assigns into the copy's own format).
	 */
	copy() {
		const f = new PixelFormat(this.Bpp, this.Rmask, this.Gmask, this.Bmask, this.Amask);
		f.Rloss = this.Rloss;
		f.Gloss = this.Gloss;
		f.Bloss = this.Bloss;
		f.Aloss = this.Aloss;
		f.Rshift = this.Rshift;
		f.Gshift = this.Gshift;
		f.Bshift = this.Bshift;
		f.Ashift = this.Ashift;
		f.Depth = this.Depth;
		f.ColorKey = this.ColorKey;
		f.HasColorKey = this.HasColorKey;
		f.RLE = this.RLE;
		f.palette = this.palette; // a shared Holder<Palette>, not a copy
		return f;
	}

	/** Byte layout for the JS decoders and an RGBA output buffer (video seam). */
	static rgba32Bit(hasAlpha = true) {
		const f = new PixelFormat(4, 0x000000ff, 0x0000ff00, 0x00ff0000, hasAlpha ? 0xff000000 : 0);
		f.Gshift = 8;
		f.Bshift = 16;
		f.Ashift = 24;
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

/** PixelIterator (Pixels.h:336–418) — raster pixel navigation over a byte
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

	/** Channel (Pixels.h:354–357) — (current pixel & mask) >> shift. */
	channel(mask, shift) {
		let pixel = 0;
		for (let i = 0; i < this.bpp; i++) pixel |= this.data[this.dataPos + i] << (8 * i);
		return ((pixel & mask) >>> shift) & 0xff;
	}

	/** Clone (Pixels.h:359–362). */
	clone() {
		const it = new PixelIterator(this.data, this.xdir, this.ydir, this.size, this.pitch, this.bpp);
		it.dataPos = this.dataPos;
		it.pos = { x: this.pos.x, y: this.pos.y };
		return it;
	}

	/** Advance (Pixels.h:364–400). */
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

/** PixelFormatIterator (Pixels.h:406) — reads and writes RGBA via the format. */
export class PixelFormatIterator {
	constructor(data, pitch, format, clip, xdir = 1, ydir = 1) {
		this.data = data;
		this.pitch = pitch;
		this.format = format;
		this.clip = clip;
		this.xdir = xdir;
		this.ydir = ydir;
		this.imp = this.initImp();
	}

	/** InitImp (Pixels.cpp:13–53). */
	initImp() {
		const { clip, format, xdir, ydir, pitch } = this;
		if (format.RLE) {
			// Pixels.cpp:15–27 — the RLE branch does NOT decode: it seeks the compressed
			// stream to the clip's first pixel with FindRLEPos (RLE.h:39–50) and wraps it
			// in an RLEIterator that decodes one pixel at a time as it walks. Note that
			// upstream ignores clip.x/clip.y here and offsets only for a reverse axis.
			// r1682 W10-UIC-13: the port expanded the WHOLE sprite with decodeRLEData and
			// then indexed into it, so the seek never happened (and the expand read past
			// the end of the source on a malformed stream).
			// DEVIATION (kept, r1682): upstream uses p = (0,0) — or (clip.w-1, clip.h-1) on
			// a reverse axis — so it ignores clip.x/clip.y on the RLE branch entirely
			// (Pixels.cpp:15–26). The port honours the clip origin exactly like the
			// non-RLE branch below, because a BAM frame is read through its clip
			// (pinned by `batch43-sprite2d.test.js`'s "start inside a color-key run").
			const start = { x: clip.x, y: clip.y };
			if (xdir === -1) start.x += clip.w - 1;
			if (ydir === -1) start.y += clip.h - 1;
			// upstream calls `FindRLEPos(rledata, pitch, p, colorKey)` with
			// `skipcount = p.y * pitch + p.x` (RLE.h:41) — the linear pixel index of that
			// point. The helper walks pixel by pixel instead of byte by byte, because the
			// byte seek overshoots a whole transparent run (see `seekRLEState`).
			const state = seekRLEState(this.data, format.ColorKey, start.y * pitch + start.x);
			return new RLEIterator(
				this.data,
				xdir,
				ydir,
				{ w: clip.w, h: clip.h },
				format.ColorKey,
				state,
				pitch,
			);
		}
		let start = clip.y * pitch + clip.x * format.Bpp;
		if (xdir === -1) start += format.Bpp * (clip.w - 1);
		if (ydir === -1) start += pitch * (clip.h - 1);
		const it = new PixelIterator(
			this.data,
			xdir,
			ydir,
			{ w: clip.w, h: clip.h },
			pitch,
			format.Bpp,
		);
		it.dataPos = start;
		return it;
	}

	/** ReadRGBA (Pixels.cpp:157–211). */
	readRGBA() {
		const format = this.format;
		const { data } = this.imp;
		// `*imp` (Pixels.h:344) reads through the iterator's pixel pointer; for an
		// RLEIterator that is the current RLE byte (RLE.h:123 sets it per pixel), so a
		// transparent run reads its colorKey byte and the alpha test below handles it.
		const pos = this.imp.pixel ?? this.imp.dataPos;
		let pixel = 0;
		for (let i = 0; i < format.Bpp; i++) pixel |= data[pos + i] << (8 * i);
		pixel >>>= 0; // Pixels.cpp:159 uses an unsigned pixel and color key.
		if (format.Bpp === 1) {
			const c = format.palette.getColorAt(pixel);
			const a = format.HasColorKey && pixel === format.ColorKey ? 0 : c.a;
			return new Color(c.r, c.g, c.b, a);
		}
		const expand = (v, loss) => ((v << loss) + (v >>> (8 - (loss << 1)))) & 0xff;
		const r = expand((pixel & format.Rmask) >>> format.Rshift, format.Rloss);
		const g = expand((pixel & format.Gmask) >>> format.Gshift, format.Gloss);
		const b = expand((pixel & format.Bmask) >>> format.Bshift, format.Bloss);
		let a;
		if (format.Amask) {
			a = expand((pixel & format.Amask) >>> format.Ashift, format.Aloss);
		} else if (format.HasColorKey && pixel === format.ColorKey) {
			a = 0;
		} else {
			a = 255;
		}
		return new Color(r, g, b, a);
	}

	/** WriteRGBA (Pixels.cpp:206–231) — paletted write is unsupported upstream. */
	writeRGBA(r, g, b, a) {
		const format = this.format;
		if (format.Bpp === 1) return; // FIXME upstream: no palette reverse-map
		const pixel =
			(((r >> format.Rloss) << format.Rshift) |
				((g >> format.Gloss) << format.Gshift) |
				((b >> format.Bloss) << format.Bshift) |
				(((a >> format.Aloss) << format.Ashift) & format.Amask)) >>>
			0;
		const pos = this.imp.dataPos;
		for (let i = 0; i < format.Bpp; i++) this.data[pos + i] = (pixel >>> (8 * i)) & 0xff;
	}

	/** Advance (Pixels.cpp:145–148). */
	advance(amt) {
		this.imp.advance(amt);
	}

	/** Position (Pixels.cpp:234–237). */
	position() {
		return this.imp.position();
	}
}

// ── Shaders + blenders (Pixels.h:120–285) ──────────────────────────────────

/** ShaderTint (Pixels.h:120–125). */
export function shaderTint(tint, c) {
	c.r = (tint.r * c.r) >> 8;
	c.g = (tint.g * c.g) >> 8;
	c.b = (tint.b * c.b) >> 8;
}

/** ShaderGreyscale (Pixels.h:127–134). */
export function shaderGreyscale(c) {
	c.r >>= 2;
	c.g >>= 2;
	c.b >>= 2;
	const avg = (c.r + c.g + c.b) & 0xff;
	c.r = avg;
	c.g = avg;
	c.b = avg;
}

/** ShaderSepia (Pixels.h:136–145). */
export function shaderSepia(c) {
	c.r >>= 2;
	c.g >>= 2;
	c.b >>= 2;
	const avg = (c.r + c.g + c.b) & 0xff;
	c.r = avg + 21; // can't overflow, avg is at most 189
	c.g = avg;
	c.b = avg < 32 ? 0 : avg - 32;
}

// DIV255 (Pixels.h:152) — fast approximation of division by 255.
const DIV255 = (x) => (x + 1 + (x >> 8)) >> 8;

/** ShaderBlend (Pixels.h:148–160). */
export function shaderBlend(src, dst, alpha = true) {
	dst.r = DIV255(src.a * src.r) + DIV255((255 - src.a) * dst.r);
	dst.g = DIV255(src.a * src.g) + DIV255((255 - src.a) * dst.g);
	dst.b = DIV255(src.a * src.b) + DIV255((255 - src.a) * dst.b);
	if (alpha) dst.a = src.a + DIV255((255 - src.a) * dst.a);
}

/** ShaderAdditive (Pixels.h:161–168). */
export function shaderAdditive(src, dst) {
	dst.r = (src.r + dst.r) & 0xff;
	dst.g = (src.g + dst.g) & 0xff;
	dst.b = (src.b + dst.b) & 0xff;
}

/** SHADER (Pixels.h:204–210). */
export const SHADER = Object.freeze({ NONE: 0, BLEND: 1, TINT: 2, GREYSCALE: 3, SEPIA: 4 });

// The masked-alpha adjustment shared by the blenders (Pixels.h:176,187,198).
// Assigned to a uint8_t upstream, so the result wraps mod 256.
const maskedAlpha = (c, dst, mask) => {
	dst.a = (mask ? 255 - mask + c.a * mask : c.a) & 0xff;
};

/** OneMinusSrcA (Pixels.h:172–181). */
export function oneMinusSrcA(c, dst, mask, masked = false, srcalpha = true) {
	shaderBlend(c, dst, srcalpha);
	if (masked) maskedAlpha(c, dst, mask);
}

/** TintDst (Pixels.h:183–192). */
export function tintDst(c, dst, mask, masked = false) {
	shaderTint(c, dst);
	if (masked) maskedAlpha(c, dst, mask);
}

/** SrcRGBA (Pixels.h:194–202). */
export function srcRGBA(c, dst, mask, masked = false) {
	dst.r = c.r;
	dst.g = c.g;
	dst.b = c.b;
	dst.a = c.a;
	if (masked) maskedAlpha(c, dst, mask);
}

/** RGBBlendingPipeline (Pixels.h:230–300) — shader + blender composition. */
export class RGBBlendingPipeline {
	constructor(tint = null, blender = null, shade = SHADER.NONE, srcalpha = true) {
		this.tint = tint ?? new Color(1, 1, 1, 0xff);
		this.srcalpha = srcalpha;
		this.blender = blender ?? ((s, d) => shaderBlend(s, d, srcalpha));
		this.shade = shade;
		this.shift = tint ? 8 : 0;
		if (shade === SHADER.GREYSCALE || shade === SHADER.SEPIA) this.shift += 2;
	}

	/** operator() (Pixels.h:239–283). */
	blend(src, dst, mask) {
		if (this.srcalpha && src.a === 0) return;
		const c = new Color(src.r, src.g, src.b, src.a);
		c.a = (mask ? 255 - mask + c.a * mask : c.a) & 0xff;
		if (
			this.shade === SHADER.TINT ||
			this.shade === SHADER.GREYSCALE ||
			this.shade === SHADER.SEPIA
		) {
			c.r = (this.tint.r * c.r) >> this.shift;
			c.g = (this.tint.g * c.g) >> this.shift;
			c.b = (this.tint.b * c.b) >> this.shift;
			if (this.shade === SHADER.GREYSCALE) {
				const avg = (c.r + c.g + c.b) & 0xff;
				c.r = avg;
				c.g = avg;
				c.b = avg;
			} else if (this.shade === SHADER.SEPIA) {
				const avg = (c.r + c.g + c.b) & 0xff;
				c.r = avg + 21;
				c.g = avg;
				c.b = avg < 32 ? 0 : avg - 32;
			}
		}
		this.blender(c, dst);
	}
}
