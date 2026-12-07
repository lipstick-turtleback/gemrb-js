// PixiJS v8 (WebGL2) video driver for the engine's Video — the SDL substitute role
// that SDL20VideoDriver fills upstream (and canvas-video.js fills today).
//
// The engine's Video owns everything platform-free: clipping, the buffer stack, the
// stencil buffer and the flag bookkeeping of BlitGameSprite / BlitSpriteClipped
// (SDLVideo.cpp:368–482). This driver supplies only what SDL20VideoDriver does
// natively: buffers (SDLTextureVideoBuffer), the per-sprite texture
// (SDLTextureSprite2D), the shaded copy (RenderCopyShaded, SDL20Video.cpp:460–588,
// whose GL path is Shaders/BlitRGBA.glsl), blend modes (SetTextureBlendMode,
// :590–611) and the drawing primitives (:651–731). See
// docs/engine/pixi-renderer-plan.md (verified plan) for the migration contract.
//
// Rendering model (plan §4 — "the engine already owns its loop", no second ticker):
// the engine draws in immediate mode, Pixi is retained mode, so each blit/primitive
// appends a Pixi display object to the drawing buffer's frame container in draw
// order; the GPU render happens once per flush — at SwapBuffers (swapBuffersImp)
// or when a readback (stencil mask, screenshot) needs finished pixels. That mirrors
// how SDL defers draws until SDL_RenderPresent and keeps the engine's draw order
// (children render in insertion order) as the depth law.
//
// Deviations from upstream SDL, all recorded (decisions.md 2026-11-28):
// - Clear-before-render with black: upstream GL clears the back buffer each frame;
//   the canvas driver instead relies on the game covering the screen. Black clear
//   matches the GL behavior and costs nothing.
// - SRC and DST blends have no Pixi equivalent; they draw additively ("add") — the
//   same deviation canvas-video.js records for canvas compositing.
// - GREY/SEPIA shading stays CPU-side (shadeRGBA, BlitRGBA.glsl:23–49 semantics)
//   cached per (palette version, mode, tint); COLOR_MOD becomes the Pixi sprite tint
//   (colour × tint in the GPU path — no CPU copy).
// - Stencil cuts are Pixi alpha masks holding the KEEP mask (255 − the canvas
//   driver's cut alpha); soft mask alpha reproduces partial stencil values.
// - Screenshots read back premultiplied RT bytes (GPU framebuffers store
//   premultiplied alpha); the canvas driver's getImageData unpremultiplies. Exact
//   for opaque regions (the save-preview case), soft-alpha edges may differ.
// - The pinned PixiJS 8.23.0 spells the GL version option `preferWebGLVersion`
//   (GlContextSystem.d.ts:22, default 2); the plan's `preferredWebGLVersion` does
//   not exist. WebGL2 is requested explicitly.
//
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
import { blitAlpha, loadFontFace, paletteToRGBA, shadeRGBA } from "./canvas-video.js";
import { canvasMouseCapture, setCanvasFullscreen } from "./video.js";
import { driverSeams } from "./video-driver-seams.js";

const F = BlitFlags;

/**
 * SetTextureBlendMode (SDL20Video.cpp:590–611) as a Pixi blend-mode name, in the same
 * precedence order. Pixi 8.23.0 ships normal/add/multiply/screen/erase (State.js:4–11);
 * ONE_MINUS_DST (src × (1 − dst) + dst) is exactly "screen". SRC and DST fall back to
 * "add" — the same deviation as the canvas driver's "lighter".
 * @param {number} flags BlitFlags of the blit
 * @returns {"normal"|"add"|"multiply"|"screen"}
 */
export function pixiBlendMode(flags) {
	if (flags & F.ADD) return "add";
	if (flags & F.MOD) return "multiply";
	if (flags & F.MUL) return "multiply";
	if (flags & F.SRC) return "add"; // deviation: no pixi src-colour blend
	if (flags & F.ONE_MINUS_DST) return "screen";
	if (flags & F.DST) return "add"; // deviation: no pixi dst-colour blend
	return "normal"; // BLENDED, HALFTRANS, and NONE (see canvas-video header)
}

/**
 * A Color as a Pixi fill/stroke colour int: 0xRRGGBB only. Pixi v8's Color
 * rejects numbers above 0xFFFFFF (Color.js:136 range check — 8-digit RRGGBBAA
 * ints throw or misparse), so alpha never rides the colour int; pass it
 * separately (see pixiAlpha) via `fill({ color, alpha })`.
 * @param {{r:number,g:number,b:number,a?:number}} c
 * @returns {number} 0xRRGGBB
 */
export function pixiColorInt(c) {
	return (((c.r & 255) << 16) | ((c.g & 255) << 8) | (c.b & 255)) >>> 0;
}

/** A Color's alpha as a Pixi fill/stroke alpha (0–1). */
export function pixiAlpha(c) {
	return ((c.a ?? 255) & 255) / 255;
}

/** A tint as a Pixi sprite tint (RGB only; alpha rides sprite.alpha). */
export function pixiTintInt(tint) {
	return (
		(((tint?.r ?? 255) & 255) << 16) | (((tint?.g ?? 255) & 255) << 8) | ((tint?.b ?? 255) & 255)
	);
}

/**
 * Where a sprite subrect lands under the MIRRORX/MIRRORY render flags, expressed as
 * Pixi placement: anchor (0,0), scale.x/y (−1 mirrors) and the top-left position.
 * With scale −1 and anchor 0 the texture occupies [x − w, x], so the mirrored left
 * edge is dst.x + dst.w — the same algebra as the canvas driver's
 * translate(dst.x + dst.w) + scale(−1) (canvas-video.js drawMirrored). The dst/src
 * ratio carries any scaling the caller asked for (upstream drawImage semantics).
 * @param {Region} src source subrect within the sprite image
 * @param {Region} dst destination rect in target coordinates
 * @param {number} flags
 */
export function pixiMirrorPlacement(src, dst, flags) {
	const mx = flags & F.MIRRORX;
	const my = flags & F.MIRRORY;
	return {
		x: mx ? dst.x + dst.w : dst.x,
		y: my ? dst.y + dst.h : dst.y,
		scaleX: (mx ? -1 : 1) * (dst.w / Math.max(1, src.w)),
		scaleY: (my ? -1 : 1) * (dst.h / Math.max(1, src.h)),
	};
}

/**
 * The KEEP mask of a stencil readback: the inverse of the canvas driver's
 * stencilMaskRGBA cut (canvas-video.js) — Pixi alpha masks keep content where the
 * mask is opaque, so cut=255 becomes keep=0. With STENCIL_DITHER any covered pixel
 * (s > 0) is kept or removed whole on a checkerboard (kept where x + y is odd,
 * canvas-video.js semantics — top-left screen coordinates).
 * @param {Uint8ClampedArray|Uint8Array} stencilRGBA the stencil buffer's pixels
 * @param {number} w
 * @param {number} h
 * @param {number} channel 0..3 (stencilChannel)
 * @param {boolean} dither
 * @param {number} [ox] screen x of the buffer's left edge (dither parity)
 * @param {number} [oy] screen y of the buffer's top edge
 */
export function stencilKeepMaskRGBA(stencilRGBA, w, h, channel, dither, ox = 0, oy = 0) {
	const out = new Uint8ClampedArray(w * h * 4);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const i = (y * w + x) * 4;
			const s = stencilRGBA[i + channel];
			let cut = s;
			if (dither) cut = s > 0 && (x + ox + y + oy) % 2 === 0 ? 255 : 0;
			out[i + 3] = 255 - cut;
		}
	}
	return out;
}

/** The stencil channel a blit reads (RenderCopyShaded u_channel, SDL20Video.cpp:490–497). */
export function stencilChannel(flags) {
	if (flags & F.STENCIL_RED) return 0;
	if (flags & F.STENCIL_GREEN) return 1;
	if (flags & F.STENCIL_BLUE) return 2;
	return 3;
}

const newStats = () => ({
	frames: 0, // swapBuffersImp calls
	blits: 0, // blitSpriteNativeClipped appends
	primitives: 0, // draw*Imp appends
	buffersFlushed: 0, // container→RenderTexture renders
	textureUploads: 0, // new base/shaded textures created
	maskBuilds: 0, // stencil keep-mask rebuilds
	screenshots: 0,
});

/**
 * Create the engine Video with a PixiJS WebGL2 driver drawing to `canvas`. Async
 * (Pixi detects and creates the GL context); await it before any draw and use the
 * result exactly like the canvas driver's. The returned video's `display` is the
 * screen buffer; the engine pushes buffers and calls swapBuffers, as GemRB's
 * window manager does.
 * @param {HTMLCanvasElement} canvas
 * @param {{ getMilliseconds?: () => number,
 *   createCanvas?: (w:number, h:number) => HTMLCanvasElement|OffscreenCanvas }} [opts]
 */
export async function createPixiVideo(canvas, opts = {}) {
	// Lazy import keeps `pixi.js` out of every non-rendering path (node tests import
	// this module's pure helpers; the GL renderer only exists in the browser host).
	const pixi = await import("pixi.js");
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

	let renderer;
	try {
		renderer = await pixi.autoDetectRenderer({
			canvas,
			width: Math.max(1, canvas.width),
			height: Math.max(1, canvas.height),
			preference: "webgl",
			resolution: 1, // the engine works in logical pixels; the host scales the canvas element
			autoDensity: false,
			antialias: false,
			background: 0x000000,
			backgroundAlpha: 1,
			clearBeforeRender: true,
			preferWebGLVersion: 2, // GlContextSystem.d.ts:22 (default 2) — see header deviation
		});
	} catch (error) {
		// rule 12: a failed GL context creation is never silent — the caller falls
		// back to the canvas driver.
		console.error("pixi-video: renderer creation failed", error);
		throw error;
	}
	const backend = renderer.type === pixi.RendererType.WEBGPU ? "webgpu" : "webgl";
	console.info(`pixi-video: ${backend} renderer ready (type ${renderer.type})`);

	// Infinity Engine pixels are nearest-neighbour at any zoom (plan §6/§8).
	pixi.TextureSource.defaultOptions.scaleMode = "nearest";

	const stage = new pixi.Container();
	stage.eventMode = "none";
	stage.interactiveChildren = false;
	// The display frame: other buffers' composites plus direct display draws, in the
	// engine's swap order. Rendered to the canvas by the display buffer's flush.
	const displayContent = new pixi.Container();
	stage.addChild(displayContent);

	// The rAF median of 31 intervals, exactly like the canvas driver — SDL reads the
	// display mode's refresh rate (SDLVideo.h:59), browsers expose none.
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

	// --- sprite textures (SDLTextureSprite2D) ---------------------------------
	// One canvas per sprite pixel buffer (per palette version for a paletted sprite,
	// SDL re-uploads the surface palette when it changes), uploaded once as a Pixi
	// texture; shaded variants (GREY/SEPIA) are CPU-composited canvases. The same
	// decode laws as canvas-video.js — paletteToRGBA/shadeRGBA are shared.
	const textures = new WeakMap(); // Sprite2D -> { pixels, bases: Map, shaded: Map }
	const textureCanvases = new WeakMap(); // canvas -> Texture (uploaded once per canvas)
	const warnedShort = new WeakSet();
	const toTexture = (cnv) => {
		let t = textureCanvases.get(cnv);
		if (!t) {
			t = pixi.Texture.from(cnv);
			t.source.scaleMode = "nearest";
			textureCanvases.set(cnv, t);
			video.stats.textureUploads++;
		}
		return t;
	};
	const toCanvas = (rgba, w, h) => {
		const c = mkCanvas(Math.max(1, w), Math.max(1, h));
		const ctx = c.getContext("2d", { willReadFrequently: true });
		if (w > 0 && h > 0) ctx.putImageData(new ImageData(rgba, w, h), 0, 0);
		return c;
	};
	const baseCanvasFor = (spr, palKey) => {
		const fmt = spr.format;
		const pal = fmt?.Bpp === 1 ? fmt.palette : null;
		const { w, h } = spr.Frame;
		const px = spr.pixels;
		if (px && typeof px === "object" && "width" in px && !ArrayBuffer.isView(px)) {
			// a canvas is used as is; an ImageBitmap is copied once into a canvas so the
			// shaded variants (COLOR_MOD/GREY/SEPIA) can read its pixels
			if (typeof px.getContext === "function") return px;
			const c = mkCanvas(Math.max(1, px.width), Math.max(1, px.height));
			c.getContext("2d", { willReadFrequently: true }).drawImage(px, 0, 0);
			return c;
		}
		if (pal) {
			return toCanvas(
				paletteToRGBA(px, w, h, spr.pitch || w, pal, fmt.HasColorKey ? fmt.ColorKey : -1),
				w,
				h,
			);
		}
		let rgba = new Uint8ClampedArray(w * h * 4);
		if (px && w > 0 && h > 0) {
			const pitch = spr.pitch || w * 4;
			const src = new Uint8ClampedArray(px.buffer, px.byteOffset, Math.min(px.length, pitch * h));
			if (pitch === w * 4 && src.length === w * h * 4) rgba = src;
			else {
				// a buffer shorter than the frame (a producer bug) used to throw IndexSizeError
				// from ImageData; copy the rows that exist and leave the rest transparent
				if (src.length < pitch * h && !warnedShort.has(spr)) {
					warnedShort.add(spr);
					console.warn(
						`pixi-video: sprite ${w}x${h} (pitch ${pitch}) has ${src.length} of ${pitch * h} bytes`,
					);
				}
				for (let y = 0; y < h && y * pitch < src.length; y++)
					rgba.set(src.subarray(y * pitch, y * pitch + w * 4), y * w * 4);
			}
		}
		return toCanvas(rgba, w, h);
	};
	const textureFor = (spr, flags, tint) => {
		let t = textures.get(spr);
		if (!t || t.pixels !== spr.pixels) {
			t = { pixels: spr.pixels, bases: new Map(), shaded: new Map() };
			textures.set(spr, t);
		}
		const fmt = spr.format;
		const pal = fmt?.Bpp === 1 ? fmt.palette : null;
		const palKey = pal ? (pal.version?.value ?? 0) : -1;
		const mod = flags & F.COLOR_MOD && tint;
		const grey = flags & F.GREY ? 1 : flags & F.SEPIA ? 2 : 0;
		const key = `${palKey}|${grey}|${mod ? `${tint.r},${tint.g},${tint.b}` : ""}`;
		// COLOR_MOD alone is the GPU tint on the base texture — no CPU copy.
		if (!grey) {
			let base = t.bases.get(palKey);
			if (!base) {
				base = toTexture(baseCanvasFor(spr, palKey));
				// a pile icon flips palette colour 1 every blit (Container.cpp:45–62): keep a few versions
				if (t.bases.size >= 4) t.bases.clear();
				t.bases.set(palKey, base);
			}
			return { texture: base, tint: mod ? pixiTintInt(tint) : 0xffffff };
		}
		let shaded = t.shaded.get(key);
		if (!shaded) {
			const baseCnv = baseCanvasFor(spr, palKey);
			const w = baseCnv.width;
			const h = baseCnv.height;
			const src = baseCnv.getContext("2d").getImageData(0, 0, w, h).data;
			shaded = toTexture(toCanvas(shadeRGBA(src, flags, mod ? tint : undefined), w, h));
			if (t.shaded.size >= 16) t.shaded.clear(); // bounded: tints follow lighting
			t.shaded.set(key, shaded);
		}
		return { texture: shaded, tint: 0xffffff };
	};

	// A blit's source subrect as a frame view of the shared texture source, cached
	// per (texture, rect) with a small bound — animation reuses the full frame.
	const subrectView = (texture, src) => {
		texture.subviews ??= new Map();
		const key = `${src.x},${src.y},${src.w},${src.h}`;
		let v = texture.subviews.get(key);
		if (!v) {
			if (texture.subviews.size >= 32) texture.subviews.clear();
			v = new pixi.Texture({
				source: texture.source,
				frame: new pixi.Rectangle(src.x, src.y, src.w, src.h),
			});
			texture.subviews.set(key, v);
		}
		return v;
	};

	// --- buffers (SDLTextureVideoBuffer over Pixi RenderTextures) -------------

	class PixiVideoBuffer extends VideoBuffer {
		constructor(r, fmt, isDisplay = false) {
			super(r);
			this.format = fmt;
			this.isDisplay = isDisplay;
			// this buffer's draws for the current frame, in draw order (Pixi renders
			// children in insertion order — the engine's depth law)
			this.content = isDisplay ? displayContent : new pixi.Container();
			this.version = 0; // bumped on every change so stencil masks rebuild
			this.dirty = false;
			this.rt = null; // RenderTexture, created at first flush
			this.run = null; // current screen-clip run {key, group}
			this.frameNodes = []; // this frame's display objects (composites excluded)
			this.masks = new Map(); // stencil keep-mask cache, canvas-video.js semantics
			this.composite = null; // the display sprite showing this buffer's rt
		}

		/** The container subsequent draws go into: content directly when the screen
		 * clip is full, else a masked run-group (canvas driver withClip semantics —
		 * the clip value at draw time decides). Consecutive same-clip draws share a
		 * group; a new group per clip change keeps Pixi insertion order == draw order. */
		#runFor() {
			const c = video.screenClip;
			const s = video.screenSize;
			if (c.x <= 0 && c.y <= 0 && c.w >= s.w && c.h >= s.h) {
				this.run = null;
				return this.content;
			}
			const key = `${c.x},${c.y},${c.w},${c.h}`;
			if (this.run?.key === key) return this.run.group;
			const group = new pixi.Container();
			const maskG = new pixi.Graphics().rect(c.x, c.y, c.w, c.h).fill(0xffffff);
			group.addChild(maskG);
			group.mask = maskG;
			this.content.addChild(group);
			this.frameNodes.push(group);
			this.run = { key, group };
			return group;
		}

		#append(obj) {
			this.#runFor().addChild(obj);
			this.frameNodes.push(obj);
			this.dirty = true;
		}

		/** Clear(const Region&) (Video.h:42) — an erase-blend rect, applied in draw
		 * order like the canvas driver's clearRect. */
		clearRegion(rgn) {
			if (rgn.w <= 0 || rgn.h <= 0) return;
			const g = new pixi.Graphics().rect(rgn.x, rgn.y, rgn.w, rgn.h).fill(0xffffff);
			g.blendMode = "erase";
			this.#append(g);
			this.version++;
		}

		/** CopyPixels (Video.h:44) — putImageData as a one-off sprite. */
		copyPixels(bufDest, pixelBuf) {
			const data = new Uint8ClampedArray(pixelBuf.buffer ?? pixelBuf, pixelBuf.byteOffset ?? 0);
			const cnv = toCanvas(data.subarray(0, bufDest.w * bufDest.h * 4), bufDest.w, bufDest.h);
			const sprite = new pixi.Sprite(toTexture(cnv));
			sprite.position.set(bufDest.x, bufDest.y);
			this.#append(sprite);
			this.version++;
		}

		/** RenderOnDisplay (Video.h:46) — composite this buffer onto the display at
		 * its origin (SDL20Video.cpp:446–447). Re-appending moves the persistent
		 * composite sprite to the top, so per-frame draw order is preserved. */
		renderOnDisplay(display) {
			this.flush();
			if (!this.composite) {
				this.composite = new pixi.Sprite(this.rt);
				this.composite.isBufferComposite = true;
			} else if (this.composite.texture.source !== this.rt.source) this.composite.texture = this.rt;
			this.composite.position.set(this.rect.x, this.rect.y);
			display.content.addChild(this.composite);
			return true;
		}

		/** Render the frame container into this buffer's RenderTexture (offscreen) or
		 * the canvas (display). Idempotent within a frame: only when dirty. A buffer
		 * never drawn this frame still gets its (transparent) RenderTexture, so
		 * compositing it stays a no-op like the canvas driver's blank canvas. */
		flush() {
			if (this.isDisplay) {
				renderer.render({ container: stage });
				return;
			}
			const w = Math.max(1, Math.round(this.rect.w));
			const h = Math.max(1, Math.round(this.rect.h));
			if (!this.rt || this.rt.width !== w || this.rt.height !== h) {
				const old = this.rt;
				this.rt = pixi.RenderTexture.create({
					width: w,
					height: h,
					resolution: 1,
					antialias: false,
				});
				this.rt.source.scaleMode = "nearest";
				if (this.composite) this.composite.texture = this.rt;
				if (old) old.destroy(true);
			}
			if (!this.dirty) return;
			video.stats.buffersFlushed++;
			renderer.render({ container: this.content, target: this.rt, clear: true });
			this.dirty = false;
		}

		/** Drop the frame's display objects (shared textures survive). Persistent
		 * composite sprites (displayContent children added by renderOnDisplay) are
		 * NOT frame nodes — they survive across frames and are never destroyed here. */
		endFrame() {
			for (const node of this.frameNodes) {
				node.destroy({ children: true, texture: false, textureSource: false });
			}
			this.frameNodes.length = 0;
			// mask run-groups of a clipped frame are frame nodes too; anything left in
			// content that is not a composite (defensive: never destroy composites)
			for (const child of [...this.content.children]) {
				if (!child.isBufferComposite) this.content.removeChild(child);
			}
			this.run = null;
			this.dirty = false;
		}

		/** DestroyBuffer seam (Video.cpp:84–97) — owned GPU resources die here;
		 * shared sprite textures live in the texture cache, not on the buffer. */
		dispose() {
			if (this.composite) {
				this.composite.destroy({ children: false });
				this.composite = null;
			}
			this.endFrame();
			this.masks.clear();
			if (this.rt) {
				this.rt.destroy(true);
				this.rt = null;
			}
		}

		/** BlitSpriteNativeClipped (SDL20Video.cpp:380–441) for this buffer. */
		blitSprite(spr, src, dst, flags, tint) {
			const alpha = blitAlpha(flags, tint);
			if (alpha <= 0 || dst.w <= 0 || dst.h <= 0) return;
			const { texture, tint: tintInt } = textureFor(spr, flags, tint);
			video.stats.blits++;
			const sb = flags & F.STENCIL_MASK ? video.stencilBuffer : null;
			if (!sb) {
				this.#append(this.#spriteView(texture, src, dst, flags, alpha, tintInt));
				this.version++;
				return;
			}
			// 1. draw the sprite into a masked holder, 2. the holder's alpha mask keeps
			// only where the stencil channel is 0 (canvas driver: scratch + destination-out)
			const holder = new pixi.Container();
			holder.position.set(dst.x, dst.y);
			const sprite = this.#spriteView(
				texture,
				src,
				new Region(0, 0, dst.w, dst.h),
				flags,
				alpha,
				tintInt,
			);
			holder.addChild(sprite);
			const o = sb.origin();
			const maskTex = this.#stencilMaskTexture(
				sb,
				stencilChannel(flags),
				Boolean(flags & F.STENCIL_DITHER),
			);
			const maskSprite = new pixi.Sprite(
				new pixi.Texture({
					source: maskTex.source,
					frame: new pixi.Rectangle(dst.x - o.x, dst.y - o.y, dst.w, dst.h),
				}),
			);
			holder.addChild(maskSprite);
			holder.mask = maskSprite;
			this.#append(holder);
			this.version++;
		}

		#spriteView(texture, src, dst, flags, alpha, tintInt) {
			const sprite = new pixi.Sprite(subrectView(texture, src));
			const place = pixiMirrorPlacement(src, dst, flags);
			sprite.position.set(place.x, place.y);
			sprite.scale.set(place.scaleX, place.scaleY);
			sprite.alpha = alpha;
			sprite.tint = tintInt;
			sprite.blendMode = pixiBlendMode(flags);
			return sprite;
		}

		/** The stencil keep-mask texture for (version, channel, dither), in stencil
		 * buffer coordinates. Flushes the stencil buffer, reads its pixels once per
		 * version (canvas driver: getImageData per version) and inverts the cut. */
		#stencilMaskTexture(sb, channel, dither) {
			const key = `${sb.version}|${channel}|${dither ? 1 : 0}`;
			let m = this.masks.get(key);
			if (m) return m;
			if (this.masks.size > 8) this.masks.clear();
			sb.flush();
			const W = Math.max(1, sb.rect.w);
			const H = Math.max(1, sb.rect.h);
			const out = renderer.extract.pixels({ target: sb.rt });
			const data = out.pixels ?? out;
			const o = sb.origin();
			video.stats.maskBuilds++;
			m = toTexture(toCanvas(stencilKeepMaskRGBA(data, W, H, channel, dither, o.x, o.y), W, H));
			this.masks.set(key, m);
			return m;
		}

		/** UpdateRenderTarget (SDL20Video.cpp:344–378): BLENDED blends, MOD multiplies,
		 * else the colour replaces what is there (erase + fill, in draw order). */
		primitive(color, flags, draw) {
			video.stats.primitives++;
			const g = new pixi.Graphics();
			const c = pixiColorInt(color);
			const alpha = pixiAlpha(color);
			const replace = !(flags & (F.BLENDED | F.MOD));
			draw(g, replace, c, alpha);
			// replace = clear the spans first (canvas fillPx); the erase geometry is
			// collected by #fillSpan and appended just before the fill
			if (g.__erase) {
				g.__erase.blendMode = "erase";
				this.#append(g.__erase);
			}
			g.blendMode = flags & F.MOD ? "multiply" : "normal";
			this.#append(g);
			this.version++;
		}

		/** Host-side sprite appends (BlitVideoBuffer family) — same clip-run law. */
		appendSprite(sprite) {
			this.#append(sprite);
			this.version++;
		}

		/**
		 * The canvas driver's fillPx: `replace` clears the span before filling.
		 * The erase graphics fills opaque white (pure alpha carrier for the erase
		 * blend); the visible fill uses the caller's colour + alpha.
		 */
		#fillSpan(g, replace, x, y, w, h, c, alpha) {
			if (w <= 0 || h <= 0) return;
			if (replace) {
				g.__erase ??= new pixi.Graphics();
				g.__erase.rect(x, y, w, h).fill(0xffffff);
			}
			g.rect(x, y, w, h).fill({ color: c, alpha });
		}

		/** DrawRectImp (SDL20Video.cpp:691–699). */
		drawRect(rgn, color, fill, flags) {
			this.primitive(color, flags, (g, replace, c, alpha) => {
				if (fill) this.#fillSpan(g, replace, rgn.x, rgn.y, rgn.w, rgn.h, c, alpha);
				else
					g.setStrokeStyle({ width: 1, color: c, alpha })
						.rect(rgn.x + 0.5, rgn.y + 0.5, rgn.w - 1, rgn.h - 1)
						.stroke();
			});
		}

		/** DrawLineImp (SDL20Video.cpp:685–689). */
		drawLine(p1, p2, color, flags) {
			this.primitive(color, flags, (g, _replace, c, alpha) => {
				g.moveTo(p1.x + 0.5, p1.y + 0.5)
					.lineTo(p2.x + 0.5, p2.y + 0.5)
					.setStrokeStyle({ width: 1, color: c, alpha })
					.stroke();
			});
		}

		/** DrawLinesImp (SDL20Video.cpp DrawSDLLines). */
		drawLines(points, color, flags) {
			if (!points.length) return;
			this.primitive(color, flags, (g, _replace, c) => {
				g.moveTo(points[0].x + 0.5, points[0].y + 0.5);
				for (let i = 1; i < points.length; i++) g.lineTo(points[i].x + 0.5, points[i].y + 0.5);
				g.setStrokeStyle({ width: 1, color: c }).stroke();
			});
		}

		/** DrawPointImp (SDL20Video.cpp:665–669). */
		drawPoint(p, color, flags) {
			this.primitive(color, flags, (g, replace) => this.#fillSpan(g, replace, p.x, p.y, 1, 1));
		}

		/** DrawPointsImp (SDL20Video.cpp:651–663). SDL blits the contiguous point
		 * vector; per-pixel rects are 300k+ calls for the map-page fog, so contiguous
		 * runs (row-major, as MapControl::DrawFog emits) collapse into one fill span
		 * per run — same pixels, same order. Accepts packed x,y pairs (typed array)
		 * or {x,y} objects. */
		drawPoints(points, color, flags) {
			if (!points.length) return;
			this.primitive(color, flags, (g, replace) => {
				const flat = typeof points[0] === "number";
				let runY = -1;
				let runStart = 0;
				let runLen = 0;
				const flush = () => {
					if (runLen) this.#fillSpan(g, replace, runStart, runY, runLen, 1);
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
		}

		/** DrawPolygonImp (SDL20Video.cpp:701–730): fill walks the rasterized spans
		 * (relative to the bounding box), the outline joins the vertices. */
		drawPolygon(poly, origin, color, fill, flags) {
			this.primitive(color, flags, (g, replace, c) => {
				if (fill) {
					const rows = poly.rasterData ?? [];
					for (let r = 0; r < rows.length; r++) {
						for (const seg of rows[r]) {
							this.#fillSpan(
								g,
								replace,
								origin.x + seg.start,
								origin.y + r,
								seg.end - seg.start + 1,
								1,
							);
						}
					}
					return;
				}
				const v = poly.vertices ?? [];
				if (!v.length) return;
				const bx = poly.BBox.x;
				const by = poly.BBox.y;
				g.moveTo(v[0].x - bx + origin.x + 0.5, v[0].y - by + origin.y + 0.5);
				for (let i = 1; i < v.length; i++)
					g.lineTo(v[i].x - bx + origin.x + 0.5, v[i].y - by + origin.y + 0.5);
				g.closePath();
				g.setStrokeStyle({ width: 1, color: c }).stroke();
			});
		}

		/** DrawEllipseImp (SDLVideo.cpp:391–395) — a 1px ellipse outline in the rect. */
		drawEllipse(rect, color, flags) {
			this.primitive(color, flags, (g, _replace, c) => {
				g.ellipse(rect.x + rect.w / 2, rect.y + rect.h / 2, rect.w / 2, rect.h / 2)
					.setStrokeStyle({ width: 1, color: c })
					.stroke();
			});
		}

		/** DrawCircleImp (SDLVideo.cpp:397–401). */
		drawCircle(origin, r, color, flags) {
			this.primitive(color, flags, (g, _replace, c) => {
				g.circle(origin.x, origin.y, r).setStrokeStyle({ width: 1, color: c }).stroke();
			});
		}
	}

	const target = () => video.drawingBuffer ?? video.display;
	const toBuf =
		(name) =>
		(...args) =>
			target()[name](...args);

	const services = {
		setFullscreenMode: (on) => setCanvasFullscreen(canvas, on),
		captureMouse: canvasMouseCapture(canvas), // Video.h:135 → pointer capture
		init: () => 0,
		newVideoBuffer: (r, fmt) => new PixiVideoBuffer(r, fmt),
		/** CreateDriverDisplay (SDLVideo.cpp:33–39; SDL20Video.cpp:140 `SDL_CreateWindow`):
		 * the window title is the document title here (SetWindowTitle, Video.h:121). An
		 * empty title is the construction-time surface, before Interface::CreateDisplay
		 * passes LoadGemRBINI's `WindowTitle` — it leaves the stage title alone. */
		createDriverDisplay: (title) => {
			video.display = new PixiVideoBuffer(
				new Region(0, 0, video.screenSize.w, video.screenSize.h),
				BufferFormat.DISPLAY,
				true,
			);
			if (title) video.setWindowTitle(String(title));
			return 0;
		},
		// CreateSprite (SDLVideo.cpp:340–366): the surface pitch follows the format's
		// bytes per pixel — a paletted light is w bytes a row, not w * 4
		createSprite: (rgn, pixels, fmt) => new Sprite2D(rgn, pixels, fmt, rgn.w * (fmt?.Bpp ?? 4)),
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

		// The adapter-level Video.h seams (title/grab/text/touch/pointer/gamma/raw) —
		// one home for both browser backends (video-driver-seams.js, wave-13 S1-14).
		...driverSeams({ canvas }),

		blitSpriteNativeClipped: toBuf("blitSprite"),
		/** BlitVideoBuffer (SDL20Video.cpp:443–452). */
		blitVideoBuffer: (buf, p, flags, tint) => {
			const t = target();
			if (buf === t) console.warn("pixi-video: SELF-BLIT BlitVideoBuffer", new Error().stack);
			buf.flush();
			const sprite = new pixi.Sprite(buf.rt);
			// SDL20Video.cpp:446–447 — the buffer's own origin plus the offset.
			sprite.position.set((buf.rect?.origin?.x ?? 0) + p.x, (buf.rect?.origin?.y ?? 0) + p.y);
			sprite.alpha = blitAlpha(flags, tint);
			sprite.blendMode = pixiBlendMode(flags);
			t.appendSprite(sprite);
		},
		/** BlitVideoBufferFully (Video.h:164–165): the whole buffer at its origin. */
		blitVideoBufferFully: (buf, flags, tint) => {
			const t = target();
			if (buf === t) console.warn("pixi-video: SELF-BLIT BlitVideoBufferFully", new Error().stack);
			buf.flush();
			const sprite = new pixi.Sprite(buf.rt);
			sprite.position.set(buf.rect?.origin?.x ?? 0, buf.rect?.origin?.y ?? 0);
			sprite.alpha = blitAlpha(flags, tint);
			sprite.blendMode = pixiBlendMode(flags);
			t.appendSprite(sprite);
		},
		/** BlitVideoBufferScaled — the scaled BlitVideoBuffer: upstream's SDL_RenderCopy
		 * draws the source rect onto a destination rect (SDL20Video.cpp:443–452). The
		 * host's camera zoom composes the world raster with it (decisions.md r1102). */
		blitVideoBufferScaled: (buf, src, dst, flags, tint) => {
			const t = target();
			buf.flush();
			const sprite = new pixi.Sprite(
				new pixi.Texture({
					source: buf.rt.source,
					frame: new pixi.Rectangle(src.x, src.y, src.w, src.h),
				}),
			);
			sprite.position.set(dst.x, dst.y);
			sprite.scale.set(dst.w / Math.max(1, src.w), dst.h / Math.max(1, src.h));
			sprite.alpha = blitAlpha(flags, tint);
			sprite.blendMode = pixiBlendMode(flags);
			t.appendSprite(sprite);
		},
		drawRectImp: toBuf("drawRect"),
		drawLineImp: toBuf("drawLine"),
		drawLinesImp: toBuf("drawLines"),
		drawPointImp: toBuf("drawPoint"),
		drawPointsImp: toBuf("drawPoints"),
		drawPolygonImp: toBuf("drawPolygon"),
		drawEllipseImp: toBuf("drawEllipse"),
		drawCircleImp: toBuf("drawCircle"),

		/** SwapBuffersImp: compose the pushed buffers onto the display, in order,
		 * then present — one GPU render of the whole frame (SDL_RenderPresent). */
		swapBuffersImp(buffers) {
			video.stats.frames++;
			for (const b of buffers) if (b !== video.display) b.renderOnDisplay(video.display);
			video.display.flush();
			for (const b of buffers) b.endFrame();
		},

		/** GetScreenshot (SDL20Video.cpp:732–754): read the renderer target — the
		 * given buffer's RenderTexture, else the composed display — into an RGBA
		 * sprite. The engine scales previews itself (WindowManager.cpp:750–754). */
		getScreenshot: (rgn, buffer = null) => {
			const w = rgn.w || video.screenSize.w;
			const h = rgn.h || video.screenSize.h;
			try {
				let pixels;
				if (buffer) {
					buffer.flush();
					const out = renderer.extract.pixels({ target: buffer.rt });
					pixels = out.pixels ?? out;
				} else {
					for (const b of video.buffers) if (b !== video.display) b.renderOnDisplay(video.display);
					if (
						!video.shotRt ||
						video.shotRt.width !== video.screenSize.w ||
						video.shotRt.height !== video.screenSize.h
					) {
						video.shotRt?.destroy(true);
						video.shotRt = pixi.RenderTexture.create({
							width: Math.max(1, video.screenSize.w),
							height: Math.max(1, video.screenSize.h),
							resolution: 1,
						});
					}
					renderer.render({ container: displayContent, target: video.shotRt, clear: true });
					const out = renderer.extract.pixels({ target: video.shotRt });
					pixels = out.pixels ?? out;
				}
				video.stats.screenshots++;
				const srcW = buffer ? Math.max(1, buffer.rect.w) : Math.max(1, video.screenSize.w);
				const sliced = new Uint8ClampedArray(w * h * 4);
				for (let y = 0; y < h; y++) {
					sliced.set(
						pixels.subarray(
							((rgn.y + y) * srcW + rgn.x) * 4,
							((rgn.y + y) * srcW + rgn.x) * 4 + w * 4,
						),
						y * w * 4,
					);
				}
				const fmt = PixelFormat.rgba32Bit();
				return new Sprite2D(new Region(0, 0, w, h), new Uint8Array(sliced.buffer), fmt, w * 4);
			} catch (error) {
				console.error("pixi-video: GetScreenshot failed", error);
				return null;
			}
		},
	};

	const video = new Video(services);
	video.loadFontFace = (bytes, pxSize) => loadFontFace(bytes, pxSize, mkCanvas);
	video.display = null;
	video.stats = newStats();
	video.backend = `pixi-${backend}`;
	/** Follow a resized canvas (the stage is fluid): new screen size, full clip. */
	video.resize = (w, h) => {
		if (canvas.width !== w) canvas.width = w;
		if (canvas.height !== h) canvas.height = h;
		renderer.resize(w, h);
		video.screenSize = { w, h };
		if (video.display) video.display.rect = new Region(0, 0, w, h);
		video.setScreenClip(null);
	};
	/** getStats (plan §13): renderer identity + frame counters for the debug overlay. */
	video.getStats = () => ({
		...video.stats,
		backend: video.backend,
		screenSize: { ...video.screenSize },
	});
	// rule 12: a lost GL context must be visible; Pixi restores via its own systems.
	// H-14: named + replaceable, so a re-boot on the same canvas doesn't stack listeners.
	const onCtxLost = (e) => {
		e.preventDefault?.(); // allow the context to be restored
		console.error("pixi-video: WebGL context lost", e);
	};
	canvas.removeEventListener?.("webglcontextlost", canvas.__grbCtxLost);
	canvas.__grbCtxLost = onCtxLost;
	canvas.addEventListener?.("webglcontextlost", onCtxLost);

	video.createDisplay({ w: canvas.width, h: canvas.height }, 32, false, "", false);
	return video;
}
