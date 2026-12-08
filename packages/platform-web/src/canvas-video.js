// Canvas 2D video driver for the engine's Video (GemRB's SDL 2 driver role).
//
// The engine's Video owns everything platform-free: clipping, the buffer stack, the
// stencil buffer and the flag bookkeeping of BlitGameSprite / BlitSpriteClipped
// (SDLVideo.cpp:368–482). This driver supplies only what SDL20VideoDriver does natively:
// buffers (SDLTextureVideoBuffer), the per-sprite texture (SDLTextureSprite2D), the
// shaded copy (RenderCopyShaded, SDL20Video.cpp:460–588, whose GL path is
// Shaders/BlitRGBA.glsl), blend modes (SetTextureBlendMode, :590–611) and the drawing
// primitives (:651–731).
//
// Deviations, all canvas limits:
// - DST and SRC blends have no canvas composite; they draw additively ("lighter").
// - NONE (no blend) draws source-over for sprites. Engine sprites are either opaque or
//   meant to be blended, so a straight copy and source-over agree.
// - Brightness/contrast (u_brightness/u_contrast) stay at 1.0.
// - Dither parity uses top-left screen coordinates (GL's gl_FragCoord is bottom-left).
// SPDX-License-Identifier: GPL-2.0-or-later

import {
	BlitFlags,
	BufferFormat,
	PixelFormat,
	Region,
	Sprite2D,
	Video,
	VideoBuffer,
} from "@grb/engine";
import { canvasMouseCapture, setCanvasFullscreen } from "./video.js";
import { driverSeams } from "./video-driver-seams.js";

const F = BlitFlags;

/**
 * Per-pixel shading of RenderCopyShaded (BlitRGBA.glsl:23–49): colour × tint for
 * COLOR_MOD (SDL_SetTextureColorMod), then GREY (mode 1) or SEPIA (mode 2) on the tinted
 * colour. GREY wins over SEPIA (Sprite2D.h:26). Alpha is left alone (ALPHA_MOD and
 * HALFTRANS are applied at blit time as a global alpha).
 * @param {Uint8ClampedArray|Uint8Array} rgba
 * @param {number} flags
 * @param {{r:number,g:number,b:number}} [tint]
 * @returns {Uint8ClampedArray}
 */
export function shadeRGBA(rgba, flags, tint) {
	const out = new Uint8ClampedArray(rgba);
	const mod = flags & F.COLOR_MOD && tint;
	const grey = flags & F.GREY ? 1 : flags & F.SEPIA ? 2 : 0;
	if (!mod && !grey) return out;
	for (let i = 0; i < out.length; i += 4) {
		let r = out[i];
		let g = out[i + 1];
		let b = out[i + 2];
		if (mod) {
			r = (r * tint.r) / 255;
			g = (g * tint.g) / 255;
			b = (b * tint.b) / 255;
		}
		if (grey) {
			const v = (r + g + b) / 3; // (color.r + color.g + color.b) * 0.333333
			if (grey === 1) {
				r = g = b = v;
			} else {
				r = v + 21; // grey + 21/256
				g = v;
				b = Math.max(0, v - 32); // max(0, grey - 32/256)
			}
		}
		out[i] = Math.round(r);
		out[i + 1] = Math.round(g);
		out[i + 2] = Math.round(b);
	}
	return out;
}

/**
 * A paletted (8-bit) sprite as RGBA: each index looks up the palette colour; the colour
 * key index is fully transparent (PixelFormat::Paletted8Bit with HasColorKey).
 * @param {Uint8Array} indices
 * @param {number} w
 * @param {number} h
 * @param {number} pitch bytes per row
 * @param {{colors: {r:number,g:number,b:number,a:number}[]}} palette
 * @param {number} colorKey index, or -1 for none
 */
export function paletteToRGBA(indices, w, h, pitch, palette, colorKey) {
	const out = new Uint8ClampedArray(w * h * 4);
	const colors = palette.colors;
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const idx = indices[y * pitch + x];
			const o = (y * w + x) * 4;
			if (idx === colorKey) continue; // stays 0,0,0,0
			const c = colors[idx];
			out[o] = c.r;
			out[o + 1] = c.g;
			out[o + 2] = c.b;
			out[o + 3] = c.a ?? 255;
		}
	}
	return out;
}

/**
 * The texture alpha of RenderCopyShaded (SDL20Video.cpp:565–573): the tint alpha with
 * ALPHA_MOD, otherwise opaque; HALFTRANS halves it. Returns 0..1.
 */
export function blitAlpha(flags, tint) {
	let alpha = 255;
	if (flags & F.ALPHA_MOD) alpha = tint?.a ?? 255;
	if (flags & F.HALFTRANS) alpha = Math.floor(alpha / 2);
	return alpha / 255;
}

/**
 * SetTextureBlendMode (SDL20Video.cpp:590–611) as a canvas composite operation, in the
 * same precedence order. ONE_MINUS_DST (src × (1 − dst) + dst) is exactly "screen".
 */
export function compositeOp(flags) {
	if (flags & F.ADD) return "lighter";
	if (flags & F.MOD) return "multiply";
	if (flags & F.MUL) return "multiply";
	if (flags & F.SRC) return "lighter"; // deviation: no canvas src-colour blend
	if (flags & F.ONE_MINUS_DST) return "screen";
	if (flags & F.DST) return "lighter"; // deviation: no canvas dst-colour blend
	return "source-over"; // BLENDED, HALFTRANS, and NONE (see header)
}

/** The stencil channel a blit reads (RenderCopyShaded u_channel, SDL20Video.cpp:490–497). */
export function stencilChannel(flags) {
	if (flags & F.STENCIL_RED) return 0;
	if (flags & F.STENCIL_GREEN) return 1;
	if (flags & F.STENCIL_BLUE) return 2;
	return 3;
}

/**
 * The part of a sprite a stencil removes (BlitRGBA.glsl:51–60), as an RGBA mask to draw
 * with "destination-out": alpha × (1 − s) keeps the sprite where the channel value s is
 * 0. With DITHER, any covered pixel (s > 0) is either kept or removed whole on a
 * checkerboard (kept where x + y is odd).
 * @param {Uint8ClampedArray|Uint8Array} stencilRGBA the stencil buffer's pixels
 * @param {number} w
 * @param {number} h
 * @param {number} channel 0..3
 * @param {boolean} dither
 * @param {number} [ox] screen x of the buffer's left edge (dither parity)
 * @param {number} [oy] screen y of the buffer's top edge
 */
export function stencilMaskRGBA(stencilRGBA, w, h, channel, dither, ox = 0, oy = 0) {
	const out = new Uint8ClampedArray(w * h * 4);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const i = (y * w + x) * 4;
			const s = stencilRGBA[i + channel];
			let cut = s;
			if (dither) cut = s > 0 && (x + ox + y + oy) % 2 === 0 ? 255 : 0;
			out[i + 3] = cut;
		}
	}
	return out;
}

const css = (c) => `rgba(${c.r},${c.g},${c.b},${(c.a ?? 255) / 255})`;
let nextFontFace = 0;

/** Raster service for TTFFont (TTFFont.cpp:71–158). The web driver uses the
 * platform face and glyph metrics in place of the FreeType face. Exported for
 * reuse by the Pixi driver (pixi-video.js) — font rastering is CPU-side in both. */
export async function loadFontFace(bytes, pxSize, makeCanvas) {
	const face = await new FontFace(`grb-font-${++nextFontFace}`, bytes).load();
	document.fonts.add(face);
	const font = `${pxSize}px "${face.family}"`;
	const scratch = makeCanvas(1, 1);
	const ctx = scratch.getContext("2d", { willReadFrequently: true });
	const configure = () => {
		ctx.font = font;
		ctx.fontKerning = "normal";
		ctx.textAlign = "left";
		ctx.textBaseline = "alphabetic";
	};
	configure();
	const metrics = ctx.measureText("M");
	const baseline = Math.ceil(metrics.fontBoundingBoxAscent);
	const lineHeight = baseline + Math.floor(metrics.fontBoundingBoxDescent);
	return {
		baseline,
		lineHeight,
		getGlyph(chr) {
			const text = String.fromCharCode(chr);
			const m = ctx.measureText(text);
			const left = Math.ceil(m.actualBoundingBoxLeft);
			const top = Math.ceil(m.actualBoundingBoxAscent);
			const width = left + Math.ceil(m.actualBoundingBoxRight);
			const height = top + Math.ceil(m.actualBoundingBoxDescent);
			if (width <= 0 || height <= 0) return null;
			if (scratch.width < width || scratch.height < height) {
				scratch.width = Math.max(scratch.width, width);
				scratch.height = Math.max(scratch.height, height);
				configure();
			}
			ctx.clearRect(0, 0, width, height);
			ctx.fillText(text, left, top);
			const pixels = ctx.getImageData(0, 0, width, height).data;
			const coverage = new Uint8Array(width * height);
			for (let i = 0; i < coverage.length; i++) coverage[i] = pixels[i * 4 + 3];
			return { width, height, top, coverage };
		},
		getKerningOffset(prev, cur) {
			const a = String.fromCharCode(prev);
			const b = String.fromCharCode(cur);
			return Math.round(
				ctx.measureText(a).width + ctx.measureText(b).width - ctx.measureText(a + b).width,
			);
		},
	};
}

/**
 * Create the engine Video with a canvas 2D driver drawing to `canvas`. The returned
 * video's `display` is the screen buffer; push it with `pushDrawingBuffer` at the start
 * of a frame and call `swapBuffers` at the end, as GemRB's window manager does.
 * @param {HTMLCanvasElement|OffscreenCanvas} canvas
 * @param {{ getMilliseconds?: () => number,
 *   createCanvas?: (w:number, h:number) => HTMLCanvasElement|OffscreenCanvas }} [opts]
 */
export function createCanvasVideo(canvas, opts = {}) {
	const getMilliseconds = opts.getMilliseconds ?? (() => performance.now());
	const mkCanvas =
		opts.createCanvas ??
		((w, h) => {
			if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
			const c = document.createElement("canvas");
			c.width = w;
			c.height = h;
			return c;
		});

	/** SDLTextureVideoBuffer (SDL20Video.h:53) over a canvas. */
	class CanvasVideoBuffer extends VideoBuffer {
		constructor(r, fmt, cv = null) {
			super(r);
			this.format = fmt;
			this.canvas = cv ?? mkCanvas(Math.max(1, r.w), Math.max(1, r.h));
			this.ctx = this.canvas.getContext("2d", { willReadFrequently: true });
			this.ctx.imageSmoothingEnabled = false;
			this.version = 0; // bumped on every change so stencil masks rebuild
		}

		clearRegion(rgn) {
			this.ctx.clearRect(rgn.x, rgn.y, rgn.w, rgn.h);
			this.version++;
		}

		copyPixels(bufDest, pixelBuf) {
			const data = new Uint8ClampedArray(pixelBuf.buffer ?? pixelBuf, pixelBuf.byteOffset ?? 0);
			this.ctx.putImageData(
				new ImageData(data.subarray(0, bufDest.w * bufDest.h * 4), bufDest.w, bufDest.h),
				bufDest.x,
				bufDest.y,
			);
			this.version++;
		}

		renderOnDisplay(display) {
			display.ctx.drawImage(this.canvas, this.rect.x, this.rect.y);
			return true;
		}
	}

	// SDLTextureSprite2D: one canvas per sprite pixel buffer (per palette version for a
	// paletted sprite: SDL re-uploads the surface palette when it changes), plus shaded copies.
	const textures = new WeakMap(); // Sprite2D -> { pixels, bases: Map, shaded: Map }
	const warnedShort = new WeakSet(); // sprites already reported with a short pixel buffer
	const toCanvas = (rgba, w, h) => {
		const c = mkCanvas(Math.max(1, w), Math.max(1, h));
		const ctx = c.getContext("2d", { willReadFrequently: true });
		if (w > 0 && h > 0) ctx.putImageData(new ImageData(rgba, w, h), 0, 0);
		return c;
	};
	const textureFor = (spr) => {
		let t = textures.get(spr);
		if (!t || t.pixels !== spr.pixels) {
			t = { pixels: spr.pixels, bases: new Map(), shaded: new Map() };
			textures.set(spr, t);
		}
		const fmt = spr.format;
		const pal = fmt?.Bpp === 1 ? fmt.palette : null;
		const palKey = pal ? (pal.version?.value ?? 0) : -1;
		let base = t.bases.get(palKey);
		if (base) return { base, palKey, t };
		const { w, h } = spr.Frame;
		const px = spr.pixels;
		if (px && typeof px === "object" && "width" in px && !ArrayBuffer.isView(px)) {
			// a canvas is used as is; an ImageBitmap is copied once into a canvas so the
			// shaded variants (COLOR_MOD/GREY/SEPIA) can read its pixels
			if (typeof px.getContext === "function") {
				base = px;
			} else {
				base = mkCanvas(Math.max(1, px.width), Math.max(1, px.height));
				base.getContext("2d", { willReadFrequently: true }).drawImage(px, 0, 0);
			}
		} else if (pal) {
			base = toCanvas(
				paletteToRGBA(px, w, h, spr.pitch || w, pal, fmt.HasColorKey ? fmt.ColorKey : -1),
				w,
				h,
			);
		} else {
			let rgba = new Uint8ClampedArray(w * h * 4);
			if (px && w > 0 && h > 0) {
				const pitch = spr.pitch || w * 4;
				const src = new Uint8ClampedArray(px.buffer, px.byteOffset, Math.min(px.length, pitch * h));
				if (pitch === w * 4 && src.length === w * h * 4) rgba = src;
				else {
					// a buffer shorter than the frame (a producer bug) used to throw IndexSizeError from
					// ImageData; copy the rows that exist and leave the rest transparent
					if (src.length < pitch * h && !warnedShort.has(spr)) {
						warnedShort.add(spr);
						console.warn(
							`canvas-video: sprite ${w}x${h} (pitch ${pitch}) has ${src.length} of ${pitch * h} bytes`,
						);
					}
					for (let y = 0; y < h && y * pitch < src.length; y++)
						rgba.set(src.subarray(y * pitch, y * pitch + w * 4), y * w * 4);
				}
			}
			base = toCanvas(rgba, w, h);
		}
		// a pile icon flips palette colour 1 every blit (Container.cpp:45–62): keep a few versions
		if (t.bases.size >= 4) t.bases.clear();
		t.bases.set(palKey, base);
		return { base, palKey, t };
	};
	const imageFor = (spr, flags, tint) => {
		const { base, palKey, t } = textureFor(spr);
		const mod = flags & F.COLOR_MOD && tint;
		const grey = flags & F.GREY ? 1 : flags & F.SEPIA ? 2 : 0;
		if (!mod && !grey) return base;
		const key = `${palKey}|${grey}|${mod ? `${tint.r},${tint.g},${tint.b}` : ""}`;
		let img = t.shaded.get(key);
		if (img) return img;
		const { width: w, height: h } = base;
		const src = base.getContext("2d").getImageData(0, 0, w, h).data;
		img = mkCanvas(w, h);
		img.getContext("2d").putImageData(new ImageData(shadeRGBA(src, flags, tint), w, h), 0, 0);
		if (t.shaded.size >= 16) t.shaded.clear(); // bounded: tints follow lighting
		t.shaded.set(key, img);
		return img;
	};

	const drawMirrored = (ctx, img, src, dst, flags) => {
		const mx = flags & F.MIRRORX;
		const my = flags & F.MIRRORY;
		if (!mx && !my) {
			ctx.drawImage(img, src.x, src.y, src.w, src.h, dst.x, dst.y, dst.w, dst.h);
			return;
		}
		ctx.save();
		ctx.translate(dst.x + (mx ? dst.w : 0), dst.y + (my ? dst.h : 0));
		ctx.scale(mx ? -1 : 1, my ? -1 : 1);
		ctx.drawImage(img, src.x, src.y, src.w, src.h, 0, 0, dst.w, dst.h);
		ctx.restore();
	};

	// Stencil masks per (buffer version, channel, dither), in stencil-buffer coordinates.
	const maskFor = (sb, channel, dither) => {
		const key = `${sb.version}|${channel}|${dither ? 1 : 0}`;
		sb.masks ??= new Map();
		let m = sb.masks.get(key);
		if (m) return m;
		if (sb.masks.size > 8) sb.masks.clear();
		const { w, h } = sb.rect;
		const data = sb.ctx.getImageData(0, 0, Math.max(1, w), Math.max(1, h)).data;
		const o = sb.origin();
		m = mkCanvas(Math.max(1, w), Math.max(1, h));
		m.getContext("2d").putImageData(
			new ImageData(
				stencilMaskRGBA(data, Math.max(1, w), Math.max(1, h), channel, dither, o.x, o.y),
				Math.max(1, w),
				Math.max(1, h),
			),
			0,
			0,
		);
		sb.masks.set(key, m);
		return m;
	};
	let scratch = null;

	const target = () => video.drawingBuffer ?? video.display;
	const withClip = (ctx, fn) => {
		const c = video.screenClip;
		const s = video.screenSize;
		const full = c.x <= 0 && c.y <= 0 && c.w >= s.w && c.h >= s.h;
		ctx.save();
		if (!full) {
			ctx.beginPath();
			ctx.rect(c.x, c.y, c.w, c.h);
			ctx.clip();
		}
		fn();
		ctx.restore();
	};

	/** UpdateRenderTarget (SDL20Video.cpp:344–378): BLENDED blends, MOD multiplies, else
	 * the colour replaces what is there. */
	const primitive = (color, flags, draw) => {
		const buf = target();
		const ctx = buf.ctx;
		withClip(ctx, () => {
			ctx.fillStyle = css(color);
			ctx.strokeStyle = css(color);
			ctx.lineWidth = 1;
			const replace = !(flags & (F.BLENDED | F.MOD));
			ctx.globalCompositeOperation = flags & F.MOD ? "multiply" : "source-over";
			draw(ctx, replace);
		});
		buf.version++;
	};
	const fillPx = (ctx, replace, x, y, w, h) => {
		if (replace) ctx.clearRect(x, y, w, h);
		ctx.fillRect(x, y, w, h);
	};

	// SDL reads the display mode's refresh rate (SDLVideo.h:59, SDL20Video.cpp:252).
	// Browsers expose none, so take the median of 31 animation-frame intervals.
	let refreshRate = 0;
	if (typeof requestAnimationFrame === "function") {
		const intervals = [];
		let last = 0;
		const sample = (time) => {
			if (last) intervals.push(time - last);
			last = time;
			if (intervals.length < 31) {
				requestAnimationFrame(sample);
				return;
			}
			intervals.sort((a, b) => a - b);
			const median = intervals[15];
			if (median > 0) refreshRate = Math.round(1000 / median);
		};
		requestAnimationFrame(sample);
	}

	const services = {
		setFullscreenMode: (on) => setCanvasFullscreen(canvas, on),
		captureMouse: canvasMouseCapture(canvas), // Video.h:135 → pointer capture
		newVideoBuffer: (r, fmt) => new CanvasVideoBuffer(r, fmt),
		/** CreateDriverDisplay (SDLVideo.cpp:33–39; SDL20Video.cpp:140 `SDL_CreateWindow`)
		 * builds the window at the screen size — and its title is the third thing SDL takes
		 * from us. The browser's window title is the document title, so it goes through
		 * SetWindowTitle (Video.h:121; Emscripten_SetWindowTitle). An empty title leaves the
		 * stage alone: this driver builds its surface at construction, before
		 * Interface::CreateDisplay knows LoadGemRBINI's `WindowTitle`. */
		createDriverDisplay: (title) => {
			video.display = new CanvasVideoBuffer(
				new Region(0, 0, video.screenSize.w, video.screenSize.h),
				BufferFormat.DISPLAY,
				canvas,
			);
			if (title) video.setWindowTitle(String(title));
			return 0;
		},
		// CreateSprite (SDLVideo.cpp:340–366): the surface pitch follows the format's
		// bytes per pixel — a paletted light is w bytes a row, not w * 4
		createSprite: (rgn, pixels, fmt) => new Sprite2D(rgn, pixels, fmt, rgn.w * (fmt?.Bpp ?? 4)),
		/** GetScreenshot (SDL20Video.cpp:732–754): read the renderer target — the
		 * given buffer's canvas, else the display — into an RGBA sprite. The engine
		 * scales previews itself (WindowManager.cpp:750–754). */
		getScreenshot: (rgn, buffer = null) => {
			const w = rgn.w || video.screenSize.w;
			const h = rgn.h || video.screenSize.h;
			const ctx =
				buffer?.ctx ?? video.display?.ctx ?? canvas.getContext("2d", { willReadFrequently: true });
			if (!ctx) return null;
			const data = ctx.getImageData(rgn.x, rgn.y, w, h).data;
			const fmt = PixelFormat.rgba32Bit();
			return new Sprite2D(new Region(0, 0, w, h), new Uint8Array(data.buffer), fmt, w * 4);
		},
		getMilliseconds,
		getVirtualRefreshCap: () => 0,
		getDisplayRefreshRate: () => refreshRate,
		/** PollEvents (SDLVideo.cpp:502–528): SDL pumps its event queue. Browser
		 * events arrive through the host's DOM listeners — nothing to pump.
		 * Platform-boundary deviation (decisions.md r1193). */
		pollEvents: () => 0,
		/** Wait (Video.cpp:194–203): SDL_Delay for frame pacing. The host drives
		 * frames from requestAnimationFrame at 60 Hz, so an engine-side sleep
		 * would only block the UI thread. Deviation recorded with r1193. */
		wait: (_ms) => {},

		/** Init (Video.h:118; SDL20VideoDriver::Init) — allocate/finalize the driver. The
		 * canvas driver is built around a live stage canvas and creates its display
		 * eagerly, so Init only guarantees the display exists for the canvas' current size
		 * and answers 0 (success), the value CreateDisplay checks. */
		init() {
			if (!video.display) {
				video.createDisplay({ w: canvas.width, h: canvas.height }, 32, false, "", false);
			}
			return 0;
		},

		/** BlitVideoBufferFully (SDL20Video.cpp:454–458) — blit the whole buffer (its own
		 * Rect) onto the drawing buffer's Rect. Window.cpp:208 calls this for every window
		 * that owns a scaleBuffer, so without it scaled windows never composite. */
		blitVideoBufferFully(buf, flags = 0, tint = null) {
			if (!buf || !buf.canvas) return;
			const t = target();
			if (buf === t) return;
			const src = buf.rect ?? new Region(0, 0, buf.canvas.width, buf.canvas.height);
			const dst = t.rect ?? new Region(0, 0, t.canvas.width, t.canvas.height);
			withClip(t.ctx, () => {
				t.ctx.globalAlpha = blitAlpha(flags, tint);
				t.ctx.globalCompositeOperation = compositeOp(flags);
				drawMirrored(t.ctx, buf.canvas, src, dst, flags);
			});
			t.version++;
		},

		// The adapter-level Video.h seams (title/grab/text/touch/pointer/gamma/raw).
		...driverSeams({ canvas }),

		/** BlitSpriteNativeClipped (SDL20Video.cpp:380–441). */
		blitSpriteNativeClipped(spr, src, dst, flags, tint) {
			const alpha = blitAlpha(flags, tint);
			if (alpha <= 0 || dst.w <= 0 || dst.h <= 0) return;
			const img = imageFor(spr, flags, tint);
			const buf = target();
			const ctx = buf.ctx;
			const sb = flags & F.STENCIL_MASK ? video.stencilBuffer : null;
			if (!sb) {
				withClip(ctx, () => {
					ctx.globalAlpha = alpha;
					ctx.globalCompositeOperation = compositeOp(flags);
					drawMirrored(ctx, img, src, dst, flags);
				});
				buf.version++;
				return;
			}
			// 1. clear the scratch segment, 2. draw the sprite there, 3. cut it with the
			// stencil channel, 4. copy to the target with the alpha mod and blend.
			if (!scratch || scratch.width < dst.w || scratch.height < dst.h) {
				scratch = mkCanvas(
					Math.max(dst.w, scratch?.width ?? 0),
					Math.max(dst.h, scratch?.height ?? 0),
				);
			}
			const sctx = scratch.getContext("2d");
			sctx.imageSmoothingEnabled = false;
			sctx.globalCompositeOperation = "source-over";
			sctx.globalAlpha = 1;
			sctx.clearRect(0, 0, dst.w, dst.h);
			drawMirrored(sctx, img, src, new Region(0, 0, dst.w, dst.h), flags);
			const o = sb.origin();
			const mask = maskFor(sb, stencilChannel(flags), Boolean(flags & F.STENCIL_DITHER));
			sctx.globalCompositeOperation = "destination-out";
			sctx.drawImage(mask, dst.x - o.x, dst.y - o.y, dst.w, dst.h, 0, 0, dst.w, dst.h);
			withClip(ctx, () => {
				ctx.globalAlpha = alpha;
				ctx.globalCompositeOperation = compositeOp(flags);
				ctx.drawImage(scratch, 0, 0, dst.w, dst.h, dst.x, dst.y, dst.w, dst.h);
			});
			buf.version++;
		},

		/** BlitVideoBuffer (SDL20Video.cpp:443–452). */
		blitVideoBuffer(buf, p, flags, tint) {
			const t = target();
			withClip(t.ctx, () => {
				t.ctx.globalAlpha = blitAlpha(flags, tint);
				t.ctx.globalCompositeOperation = compositeOp(flags);
				// SDL20Video.cpp:446–447 — the buffer's own origin plus the offset.
				const origin = buf.rect?.origin ?? { x: 0, y: 0 };
				t.ctx.drawImage(buf.canvas, origin.x + p.x, origin.y + p.y);
			});
			t.version++;
		},

		/** BlitVideoBufferScaled — the scaled form: upstream's SDL_RenderCopy draws the
		 * source rect onto a destination rect (SDL20Video.cpp:443–452). The host's
		 * camera zoom composes the world raster with it (decisions.md r1102). */
		blitVideoBufferScaled(buf, src, dst, flags, tint) {
			const t = target();
			withClip(t.ctx, () => {
				t.ctx.globalAlpha = blitAlpha(flags, tint);
				t.ctx.globalCompositeOperation = compositeOp(flags);
				drawMirrored(t.ctx, buf.canvas, src, dst, flags);
			});
			t.version++;
		},

		/** DrawRectImp (SDL20Video.cpp:691–699). */
		drawRectImp(rgn, color, fill, flags) {
			primitive(color, flags, (ctx, replace) => {
				if (fill) fillPx(ctx, replace, rgn.x, rgn.y, rgn.w, rgn.h);
				else ctx.strokeRect(rgn.x + 0.5, rgn.y + 0.5, rgn.w - 1, rgn.h - 1);
			});
		},

		/** DrawLineImp (SDL20Video.cpp:685–689). */
		drawLineImp(p1, p2, color, flags) {
			primitive(color, flags, (ctx) => {
				ctx.beginPath();
				ctx.moveTo(p1.x + 0.5, p1.y + 0.5);
				ctx.lineTo(p2.x + 0.5, p2.y + 0.5);
				ctx.stroke();
			});
		},

		/** DrawLinesImp (SDL20Video.cpp DrawSDLLines). */
		drawLinesImp(points, color, flags) {
			if (!points.length) return;
			primitive(color, flags, (ctx) => {
				ctx.beginPath();
				ctx.moveTo(points[0].x + 0.5, points[0].y + 0.5);
				for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x + 0.5, points[i].y + 0.5);
				ctx.stroke();
			});
		},

		/** DrawPointImp (SDL20Video.cpp:665–669). */
		drawPointImp(p, color, flags) {
			primitive(color, flags, (ctx, replace) => fillPx(ctx, replace, p.x, p.y, 1, 1));
		},

		/** DrawPointsImp (SDL20Video.cpp:651–663). SDL blits the contiguous point
		 * vector; a per-pixel canvas fillRect is 300k+ calls for the map-page fog,
		 * so contiguous runs (row-major, as MapControl::DrawFog emits) collapse into
		 * one fill span per run — same pixels, same order. Accepts packed x,y pairs
		 * (typed array) or {x,y} objects. */
		drawPointsImp(points, color, flags) {
			if (!points.length) return;
			primitive(color, flags, (ctx, replace) => {
				const flat = typeof points[0] === "number";
				let runY = -1;
				let runStart = 0;
				let runLen = 0;
				const flush = () => {
					if (runLen) fillPx(ctx, replace, runStart, runY, runLen, 1);
				};
				for (let i = 0; i < points.length; i += flat ? 2 : 1) {
					const x = flat ? points[i] : points[i].x;
					const y = flat ? points[i + 1] : points[i].y;
					if (y === runY && x === runStart + runLen) {
						runLen++;
						continue;
					}
					flush();
					runY = y;
					runStart = x;
					runLen = 1;
				}
				flush();
			});
		},

		/** DrawPolygonImp (SDL20Video.cpp:701–730): fill walks the rasterized spans
		 * (relative to the bounding box), the outline joins the vertices. */
		drawPolygonImp(poly, origin, color, fill, flags) {
			primitive(color, flags, (ctx, replace) => {
				if (fill) {
					const rows = poly.rasterData ?? [];
					for (let r = 0; r < rows.length; r++) {
						for (const seg of rows[r]) {
							fillPx(ctx, replace, origin.x + seg.start, origin.y + r, seg.end - seg.start + 1, 1);
						}
					}
					return;
				}
				const v = poly.vertices ?? [];
				if (!v.length) return;
				const bx = poly.BBox.x;
				const by = poly.BBox.y;
				ctx.beginPath();
				ctx.moveTo(v[0].x - bx + origin.x + 0.5, v[0].y - by + origin.y + 0.5);
				for (let i = 1; i < v.length; i++)
					ctx.lineTo(v[i].x - bx + origin.x + 0.5, v[i].y - by + origin.y + 0.5);
				ctx.closePath();
				ctx.stroke();
			});
		},

		/** DrawEllipseImp (SDLVideo.cpp:391–395) — a 1px ellipse outline in the rect. */
		drawEllipseImp(rect, color, flags) {
			primitive(color, flags, (ctx) => {
				ctx.beginPath();
				ctx.ellipse(
					rect.x + rect.w / 2,
					rect.y + rect.h / 2,
					rect.w / 2,
					rect.h / 2,
					0,
					0,
					Math.PI * 2,
				);
				ctx.stroke();
			});
		},

		/** DrawCircleImp (SDLVideo.cpp:397–401). */
		drawCircleImp(origin, r, color, flags) {
			primitive(color, flags, (ctx) => {
				ctx.beginPath();
				ctx.arc(origin.x, origin.y, r, 0, Math.PI * 2);
				ctx.stroke();
			});
		},

		/** SwapBuffersImp: compose the pushed buffers onto the display, in order. */
		swapBuffersImp(buffers) {
			for (const b of buffers) if (b !== video.display) b.renderOnDisplay(video.display);
		},
	};

	const video = new Video(services);
	video.loadFontFace = (bytes, pxSize) => loadFontFace(bytes, pxSize, mkCanvas);
	video.display = null;
	video.createDisplay({ w: canvas.width, h: canvas.height }, 32, false, "", false);
	/** Follow a resized canvas (the stage is fluid): new screen size, full clip. */
	video.resize = (w, h) => {
		if (canvas.width !== w) canvas.width = w;
		if (canvas.height !== h) canvas.height = h;
		video.screenSize = { w, h };
		video.display.rect = new Region(0, 0, w, h);
		video.display.ctx.imageSmoothingEnabled = false;
		video.setScreenClip(null);
	};
	return video;
}
