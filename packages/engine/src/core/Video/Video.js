// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Video/Video.cpp core/Video/Video.h
// Purpose: Video implementation for video and raster services.
// Readiness: 100% (ported)
// Priority: wave 6
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of the buffer-management slice of GemRB core/Video/Video.h
// + Video.cpp (round 428, wave 6 — partial). The Video driver's buffer stack
// (CreateBuffer/DestroyBuffer/PushDrawingBuffer/PopDrawingBuffer), the stencil
// buffer, and ClippedDrawingRect. BufferFormat enumerates the pixel formats.
//
// Stage: buffer management, clipping, drawing wrappers and frame pacing are
// verified. The drawing primitives (DrawRectImp/DrawLineImp/...), SwapBuffers
// and display creation remain abstract — the host video plugin implements them.
//
// Sprite blits (milestone 1 of moving world drawing into the engine, 2026-11-19):
// BlitGameSprite / BlitSprite(src, dst) / BlitSpriteClipped are pure virtuals in
// Video.h:150–157 that every upstream driver gets from SDLVideoDriver
// (SDLVideo.cpp:368–482). Their clipping and flag bookkeeping is platform-free, so it
// lives here and every JS driver shares it; only the native copy
// (BlitSpriteNativeClipped, SDL20Video.cpp:380–441) is the driver's
// `services.blitSpriteNativeClipped`.
//
// Deviations: NewVideoBuffer is injected (services.newVideoBuffer); the
// VideoBufferPtr shared_ptr/deque collapses to JS array references. The RLE sprite
// branch and the colour-key palette hack (SDLVideo.cpp:456–476) are skipped: engine
// sprites are decoded RGBA, never RLE or paletted.

import { GEM_ERROR } from "../errors.js";
import { LogLevel } from "../Logging/Logger.js";
import { log as Log } from "../Logging/Logging.js";
import { Plugin } from "../Plugin.js";
import { Point, Region } from "../Region.js";
import { Color } from "../RGBAColor.js";
import { BlitFlags } from "../Sprite2D.js";
import { TypeID } from "../TypeID.js";
import { PixelFormat } from "./Pixels.js";

const missingHostMethods = new Set();
const gammaCurves = () => ({
	gamma10toGamma22: Array.from({ length: 256 }, (_, i) =>
		Math.floor(0.5 + (i / 255) ** (1 / 2.2) * 255),
	),
	gamma22toGamma10: Array.from({ length: 256 }, (_, i) => Math.floor(0.5 + (i / 255) ** 2.2 * 255)),
});

/** ApplyFlagsForColor (Video.cpp:270–296) — verified, unit-tested (batch52-video.test.js). Upstream's
 * GREY and SEPIA branches (`:284–287`) are empty comment-only stubs (the colour
 * pipelines they name are commented out), so the port omits them, which is why
 * the census counts two branches fewer — no behaviour is dropped. */
export function applyFlagsForColor(inCol, flags) {
	const outC = new Color(inCol.r, inCol.g, inCol.b, inCol.a);
	let f = flags;
	if (f & BlitFlags.HALFTRANS) outC.a = 128; // optimized half-transparency
	if (f & BlitFlags.COLOR_MOD) f |= BlitFlags.MOD;
	// clear handled flags.
	f &= ~(BlitFlags.HALFTRANS | BlitFlags.GREY | BlitFlags.SEPIA | BlitFlags.COLOR_MOD);
	return { color: outC, flags: f };
}

/** Every pixel of a sprite, r g b a each, as `getPixel` gives them, with one reader for all. */
export function pixelsOf(sprite) {
	const { w, h } = sprite.Frame;
	const out = new Uint8Array(w * h * 4);
	const reader = sprite.getIterator();
	if (!reader) return out;
	for (let at = 0; at < out.length; at += 4) {
		const c = reader.readRGBA();
		out[at] = c.r;
		out[at + 1] = c.g;
		out[at + 2] = c.b;
		out[at + 3] = c.a;
		reader.advance(1);
	}
	return out;
}

/**
 * VideoBuffer (Video.h:32–52) — a drawing target with its own origin. Drivers subclass
 * it and implement clear(rgn), copyPixels and renderOnDisplay.
 */
export class VideoBuffer {
	constructor(r) {
		this.rect = new Region(r.x, r.y, r.w, r.h); // Video.h:29
	}

	/** Size (Video.h:36–36). */
	size() {
		return this.rect.size;
	}

	/** Origin (Video.h:37–37). */
	origin() {
		return this.rect.origin;
	}

	/** Rect (Video.h:38–38). */
	getRect() {
		return this.rect;
	}

	/** SetOrigin (Video.h:40–40). */
	setOrigin(p) {
		this.rect.x = p.x;
		this.rect.y = p.y;
	}

	/**
	 * Port addition (WALLMASK-1): the parts of a wall mask that hold walls, in the buffer's own pixels;
	 * null when nobody said, and then every place counts as covered.
	 * @type {Region[]|null}
	 */
	covered = null;

	/** Whether something drawn at `rect` (screen pixels) can meet what this mask holds. */
	covers(rect) {
		if (!this.covered) return true;
		const x = rect.x - this.rect.x;
		const y = rect.y - this.rect.y;
		// a pixel more on each side: the edges of a polygon are smoothed
		return this.covered.some(
			(r) =>
				x <= r.x + r.w + 1 && x + rect.w >= r.x - 1 && y <= r.y + r.h + 1 && y + rect.h >= r.y - 1,
		);
	}

	/** Clear (Video.h:41–42) — no region clears the whole buffer. */
	clear(rgn = new Region(0, 0, this.rect.w, this.rect.h)) {
		this.clearRegion(rgn);
	}

	/** Clear(const Region&) (Video.h:42) — pure virtual, driver-implemented. */
	clearRegion(_rgn) {
		throw new Error("VideoBuffer.clearRegion is driver-implemented");
	}

	/** CopyPixels (Video.h:44) — pure virtual, driver-implemented. */
	copyPixels(_bufDest, _pixelBuf, _pitch) {
		throw new Error("VideoBuffer.copyPixels is driver-implemented");
	}

	/** RenderOnDisplay (Video.h:47–47) — pure virtual, driver-implemented. */
	renderOnDisplay(_display) {
		throw new Error("VideoBuffer.renderOnDisplay is driver-implemented");
	}
}

/**
 * VideoDriver (Video.h:206, assigned in Interface.cpp:1086) — the engine-wide video driver.
 * An ES live binding: importers read the current driver; the host installs it with
 * setVideoDriver once its platform driver exists (after boot).
 * @type {Video|null}
 */
export let VideoDriver = null;

/** Install the engine-wide video driver (Interface.cpp:1086). */
export function setVideoDriver(video) {
	VideoDriver = video;
}

/** BufferFormat (Video.h:61–68). */
export const BufferFormat = Object.freeze({
	DISPLAY: 0,
	DISPLAY_ALPHA: 1,
	RGBPAL8: 2,
	RGB555: 3,
	RGBA8888: 4,
	YV12: 5,
});

/** Video (Video.h:57–125) — the buffer-management slice. */
/**
 * `Color tint = Color()` (Video.h:153–163): the default argument is a by-value black. One
 * shared instance stands in for it; it is frozen, so a callee that wrote to it would throw
 * instead of changing every later default (ALC-5 A5-3). Drivers copy a tint they keep.
 */
export const NO_TINT = Object.freeze(new Color());

/** Region::x/y/w/h assignment in place (the stack Region refilled). */
function setRegion(r, x, y, w, h) {
	r.origin.x = x;
	r.origin.y = y;
	r.size.w = w;
	r.size.h = h;
}

/** For every new pixel along one side: the old pixels it covers, each with the covered part. */
function coveredPixels(from, to) {
	const step = from / to;
	return Array.from({ length: to }, (_, i) => {
		const covered = [];
		const end = Math.min(from, (i + 1) * step);
		for (let p = Math.floor(i * step); p < end; p++) {
			const part = Math.min(end, p + 1) - Math.max(i * step, p);
			if (part > 1e-9) covered.push([p, part]);
		}
		return covered;
	});
}

/** For every new pixel along one side: the old pixels it is made of and their weights, which add up to one. */
function cubicTaps(from, to, scale) {
	const wide = Math.max(1, 1 / scale);
	const start = (from - to / scale) / 2; // the middle of the picture is kept
	const cubic = (t) =>
		t < 1 ? 1 + t * t * (1.5 * t - 2.5) : t < 2 ? 2 + t * (-4 + t * (2.5 - 0.5 * t)) : 0;
	return Array.from({ length: to }, (_, i) => {
		const centre = start + (i + 0.5) / scale - 0.5;
		const taps = [];
		let sum = 0;
		for (let p = Math.ceil(centre - 2 * wide); p <= centre + 2 * wide; p++) {
			const weight = cubic(Math.abs(p - centre) / wide);
			if (weight === 0) continue;
			taps.push([Math.min(from - 1, Math.max(0, p)), weight]);
			sum += weight;
		}
		return taps.map(([p, weight]) => [p, weight / sum]);
	});
}

export class Video extends Plugin {
	/** Sprite → its last SpriteFit result: one entry per sprite, dropped with the sprite. */
	#fitted = new WeakMap();
	/** Sprite → its last SpriteCover result. */
	#covering = new WeakMap();

	static ID = new TypeID("Video");

	/** Video (Video.cpp:26–33) — verified, unit-tested (batch52-video.test.js). */
	constructor(services = {}) {
		super();
		this.services = services;
		this.lastTime = 0; // Video.h:71
		this.screenClip = new Region(); // Video.h:74
		this.screenSize = { w: 0, h: 0 }; // Video.h:75
		this.bpp = 0; // Video.h:76
		this.fullscreen = false; // Video.h:77
		this.EvntManager = null; // Video.h:73
		const curves = gammaCurves();
		this.Gamma10toGamma22 = curves.gamma10toGamma22; // Video.h:79
		this.Gamma22toGamma10 = curves.gamma22toGamma10; // Video.h:80
		this.buffers = []; // Video.h:82
		this.drawingBuffers = []; // Video.h:86
		this.drawingBuffer = null; // Video.h:88
		this.stencilBuffer = null; // Video.h:89
		// BlitGameSprite's `srect`/`drect` stack Regions (SDLVideo.cpp:378–379) and the blit's
		// clipped rect: owned by the driver and refilled per blit (ALC-5 A5-3). A blit runs to
		// completion before the next starts and nothing below keeps them.
		this.blitRects = { src: new Region(), dst: new Region(), clipped: new Region() };
	}

	// Video.h:94–165,198 — pure virtual driver methods stay behind the service bag.
	// Report a missing implementation once instead of silently dropping output;
	// VideoBuffer disposal likewise needs an explicit host lifetime seam.
	#host(name, ...args) {
		const implementation = this.services[name];
		if (typeof implementation === "function") return implementation.call(this.services, ...args);
		if (!missingHostMethods.has(name)) {
			missingHostMethods.add(name);
			Log(LogLevel.WARNING, "Video", `Missing video driver seam: ${name}`);
		}
		return undefined;
	}

	#destroyVideoBuffer(buffer) {
		if (typeof this.services.destroyVideoBuffer === "function") {
			this.services.destroyVideoBuffer(buffer);
		} else if (typeof buffer?.dispose === "function") {
			buffer.dispose();
		} else if (!missingHostMethods.has("destroyVideoBuffer")) {
			missingHostMethods.add("destroyVideoBuffer");
			Log(LogLevel.WARNING, "Video", "DestroyBuffer: missing destroyVideoBuffer/dispose seam");
		}
	}

	/** Video::~Video (Video.cpp:26–29) — verified, unit-tested (batch52-video.test.js). */
	dispose() {
		this.destroyBuffers();
	}

	/**
	 * ClippedDrawingRect (Video.cpp:54–69). Upstream returns the Region by value and its
	 * intersections are stack temporaries; the port computes the same three intersections
	 * as numbers (intersecting is max of the left edges, min of the right edges, so the chain
	 * folds) and writes the result into `out` — a caller on the blit path passes a Region it
	 * owns, so no Region is built per blit (ALC-5 A5-2).
	 * @param {Region} target
	 * @param {Region|null} [clip]
	 * @param {Region} [out] receives the result; a fresh Region by default
	 */
	clippedDrawingRect(target, clip = null, out = new Region()) {
		// upstream always has a drawing buffer pushed; before the first push the
		// screen is the target. bufRgn(Point(), drawingBuffer->Size())
		const buf = this.drawingBuffer?.size() ?? this.screenSize;
		const sc = this.screenClip;
		// target.Intersect(screenClip).Intersect(bufRgn) (:57–58, Region.cpp:169–177)
		let x1 = Math.max(target.x, sc.x, 0);
		let x2 = Math.min(target.x + target.w, sc.x + sc.w, buf.w);
		let y1 = Math.max(target.y, sc.y, 0);
		let y2 = Math.min(target.y + target.h, sc.y + sc.h, buf.h);
		if (clip) {
			// r = clip->Intersect(r) (:59–62)
			x1 = Math.max(clip.x, x1);
			x2 = Math.min(clip.x + clip.w, x2);
			y1 = Math.max(clip.y, y1);
			y2 = Math.min(clip.y + clip.h, y2);
		}
		out.origin.x = x1;
		out.origin.y = y1;
		out.size.w = x2 - x1;
		out.size.h = y2 - y1;
		// the clip must be "safe" — no negative values (:64–67).
		if (out.size.isInvalid()) {
			out.size.h = 0;
			out.size.w = 0;
		}
		return out;
	}

	/** CreateBuffer (Video.cpp:71–82) — verified, unit-tested (batch52-video.test.js). */
	createBuffer(r, fmt = BufferFormat.DISPLAY) {
		const buf = this.#host("newVideoBuffer", r, fmt);
		if (buf) {
			this.buffers.push(buf);
			return buf;
		}
		return null;
	}

	/** DestroyBuffer (Video.cpp:84–97) — verified, unit-tested (batch52-video.test.js). */
	destroyBuffer(buffer) {
		let i = this.drawingBuffers.indexOf(buffer);
		if (i !== -1) this.drawingBuffers.splice(i, 1);
		i = this.buffers.indexOf(buffer);
		if (i !== -1) this.buffers.splice(i, 1);
		this.#destroyVideoBuffer(buffer);
	}

	/** PushDrawingBuffer (Video.cpp:99–104). */
	pushDrawingBuffer(buf) {
		this.drawingBuffers.push(buf);
		this.drawingBuffer = this.drawingBuffers[this.drawingBuffers.length - 1];
	}

	/** PopDrawingBuffer (Video.cpp:106–114). */
	popDrawingBuffer(offscreen = false) {
		if (!offscreen && this.drawingBuffers.length <= 1) return; // can't pop the last presentation buffer
		this.drawingBuffers.pop();
		this.drawingBuffer = this.drawingBuffers.at(-1) ?? null;
	}

	/** SetStencilBuffer (Video.cpp:116–119). */
	setStencilBuffer(stencil) {
		this.stencilBuffer = stencil;
	}

	/** DestroyBuffers (Video.cpp:31–37) — verified, unit-tested (batch52-video.test.js). */
	destroyBuffers() {
		for (const buffer of this.buffers) this.#destroyVideoBuffer(buffer);
		this.buffers.length = 0;
	}

	/** CreateDisplay (Video.cpp:39–52) — CreateDriverDisplay is the host seam. */
	createDisplay(s, bits, fs, title, vsync) {
		this.bpp = bits;
		this.screenSize = { w: s.w, h: s.h }; // Video.cpp:42 — Size is copied by value.
		const result = this.#host("createDriverDisplay", title, vsync);
		const ret = Number.isInteger(result) ? result : GEM_ERROR;
		if (ret !== 0) {
			// Port addition: upstream's virtual driver is required; report failed creation.
			Log(LogLevel.ERROR, "Video", "CreateDisplay failed: driver returned {}", result);
		}
		if (ret === 0) {
			this.setScreenClip(null);
			if (fs) this.toggleFullscreenMode();
		}
		return ret;
	}

	/** SetScreenClip (Video.cpp:148–158, Video.h:193–196) — verified, unit-tested (batch52-video.test.js). */
	setScreenClip(clip, toScreen = true) {
		this.screenClip = new Region(0, 0, this.screenSize.w, this.screenSize.h);
		if (clip) {
			this.screenClip = toScreen ? this.screenClip.intersect(clip) : new Region(clip);
		}
	}

	/** GetScreenClip (Video.h:196) — verified, unit-tested (batch52-video.test.js). */
	getScreenClip() {
		return this.screenClip;
	}

	/** ToggleFullscreenMode (Video.cpp:160–163). */
	toggleFullscreenMode() {
		return this.setFullscreenMode(!this.fullscreen);
	}

	/** SetFullscreenMode (Video.h:123–125, SDL20Video.cpp:1078–1100) — verified, unit-tested (r1825-sdl20-fullscreen.test.js). */
	setFullscreenMode(set) {
		const enabled = Boolean(set);
		if (this.#host("setFullscreenMode", enabled) !== true) {
			// Port addition: a refused or unavailable platform transition is visible.
			Log(LogLevel.WARNING, "Video", "SetFullscreenMode failed for {}", enabled);
			return false;
		}
		this.fullscreen = enabled;
		return true;
	}

	/** GetFullscreenMode (Video.cpp:173–176). */
	getFullscreenMode() {
		return this.fullscreen;
	}

	/** SetEventMgr (Video.cpp:166–170) — verified, unit-tested (batch52-video.test.js). */
	setEventMgr(evnt) {
		this.EvntManager = evnt;
	}

	/** Init (Video.h:118) — verified, unit-tested (batch52-video.test.js). */
	init() {
		const result = this.#host("init");
		if (!Number.isInteger(result) || result === GEM_ERROR) {
			Log(LogLevel.ERROR, "Video", "Init failed: driver returned {}", result);
			return GEM_ERROR;
		}
		return result;
	}

	/** SetWindowTitle (Video.h:121) — verified, unit-tested (batch52-video.test.js). */
	setWindowTitle(title) {
		this.#host("setWindowTitle", title);
	}

	/** ToggleGrabInput (Video.h:133–134) — verified, unit-tested (batch52-video.test.js). */
	toggleGrabInput() {
		return this.#host("toggleGrabInput") ?? false;
	}

	/** CaptureMouse (Video.h:135) — verified, unit-tested (batch52-video.test.js). */
	captureMouse(enabled) {
		this.#host("captureMouse", enabled);
	}

	/** StartTextInput (Video.h:140) — verified, unit-tested (batch52-video.test.js). */
	startTextInput() {
		this.#host("startTextInput");
	}

	/** StopTextInput (Video.h:141) — verified, unit-tested (batch52-video.test.js). */
	stopTextInput() {
		this.#host("stopTextInput");
	}

	/** InTextInput (Video.h:142) — verified, unit-tested (batch52-video.test.js). */
	inTextInput() {
		return this.#host("inTextInput") ?? false;
	}

	/** TouchInputEnabled (Video.h:144) — verified, unit-tested (batch52-video.test.js). */
	touchInputEnabled() {
		return this.#host("touchInputEnabled") ?? false;
	}

	/** ConfigurePointer (Video.h:146) — verified, unit-tested (batch52-video.test.js). */
	configurePointer(pointerSpeed, pointerAccel, deadZoneL, deadZoneR) {
		this.#host("configurePointer", pointerSpeed, pointerAccel, deadZoneL, deadZoneR);
	}

	/** SetGamma (Video.h:198) — verified, unit-tested (batch52-video.test.js). */
	setGamma(brightness, contrast) {
		this.#host("setGamma", brightness, contrast);
	}

	/** SpriteGetPixelSum (Video.cpp:243–265) — verified, unit-tested (batch52-video.test.js). */
	spriteGetPixelSum(sprite, xbase, ybase, ratio) {
		if (!Number.isInteger(ratio) || ratio <= 0) {
			Log(LogLevel.ERROR, "Video", `SpriteGetPixelSum: invalid ratio ${ratio}`);
			return null;
		}
		const count = ratio * ratio;
		// Port deviation (owner directive 2026-12-15, ICON-SCALE-1): Pixels.cpp:170–184
		// leaves the key's RGB intact at zero alpha. Weight linear RGB by coverage
		// so hidden colors cannot tint edges. Keep Video.cpp:258–265 for output alpha.
		let coverage = 0;
		let r = 0;
		let g = 0;
		let b = 0;
		let a = 0;
		for (let x = 0; x < ratio; x++) {
			for (let y = 0; y < ratio; y++) {
				const c = sprite.getPixel(new Point(xbase * ratio + x, ybase * ratio + y));
				coverage += c.a;
				r += this.Gamma22toGamma10[c.r] * c.a;
				g += this.Gamma22toGamma10[c.g] * c.a;
				b += this.Gamma22toGamma10[c.b] * c.a;
				a += this.Gamma22toGamma10[c.a];
			}
		}
		if (coverage === 0) return new Color(0, 0, 0, 0);
		return new Color(
			this.Gamma10toGamma22[Math.floor(r / coverage)],
			this.Gamma10toGamma22[Math.floor(g / coverage)],
			this.Gamma10toGamma22[Math.floor(b / coverage)],
			this.Gamma10toGamma22[Math.floor(a / count)],
		);
	}

	/** CreateSprite (Video.h:148) — verified, unit-tested (batch52-video.test.js). */
	createSprite(rgn, pixels, fmt) {
		return this.#host("createSprite", rgn, pixels, fmt) ?? null;
	}

	/** CanDrawRawGeometry (Video.h:146) — false unless the driver says otherwise. */
	canDrawRawGeometry() {
		return this.services.canDrawRawGeometry?.() ?? false;
	}

	/** GetScreenSize (Video.h:137). */
	getScreenSize() {
		return this.screenSize;
	}

	/**
	 * BlitGameSprite (Video.h:156; SDLVideo.cpp:376–381): source = the whole frame,
	 * destination = `p - Frame.origin` at frame size.
	 */
	blitGameSprite(spr, p, flags, tint = NO_TINT) {
		if (!spr) return;
		const { src: srect, dst: drect } = this.blitRects;
		setRegion(srect, 0, 0, spr.Frame.w, spr.Frame.h);
		setRegion(drect, p.x - spr.Frame.x, p.y - spr.Frame.y, spr.Frame.w, spr.Frame.h);
		this.blitSpriteClipped(spr, srect, drect, flags, tint);
	}

	/** BlitSprite(spr, src, dst, flags, tint) (Video.h:153; SDLVideo.cpp:368–374). */
	blitSpriteRegion(spr, src, dst, flags, tint = NO_TINT) {
		const d = new Region(dst.x - spr.Frame.x, dst.y - spr.Frame.y, dst.w, dst.h);
		this.blitSpriteClipped(spr, src, d, flags, tint);
	}

	/**
	 * BlitSpriteClipped (SDLVideo.cpp:406–482), SDL2 branch: the clip is computed only to
	 * skip fully clipped blits; the original src/dst go to the native copy. Then the
	 * sprite's own MIRRORX/MIRRORY renderFlags are XORed in, its BLEND_MASK bits ORed in,
	 * and BLENDED dropped when the sprite has no transparency.
	 */
	blitSpriteClipped(spr, src, dst, flags, tint) {
		const dclipped = this.clippedDrawingRect(dst);
		const s = new Region(src);
		let trim = dst.h - dclipped.h;
		if (trim) {
			s.h -= trim;
			if (dclipped.y > dst.y) s.y += trim; // top clipped
		}
		trim = dst.w - dclipped.w;
		if (trim) {
			s.w -= trim;
			if (dclipped.x > dst.x) s.x += trim; // left clipped
		}
		if (dclipped.size.isInvalid() || s.size.isInvalid()) return;
		let f = flags;
		if (spr.renderFlags & BlitFlags.MIRRORX) f ^= BlitFlags.MIRRORX;
		if (spr.renderFlags & BlitFlags.MIRRORY) f ^= BlitFlags.MIRRORY;
		f |= spr.renderFlags & BlitFlags.BLEND_MASK;
		if (!spr.hasTransparency()) f &= ~BlitFlags.BLENDED;
		// SDL2: "lets just not worry about clipping" — the original rects go through.
		this.#host("blitSpriteNativeClipped", spr, src, dst, f, tint);
	}

	/** BlitVideoBuffer (Video.h:162–163) — verified, unit-tested (batch52-video.test.js). */
	blitVideoBuffer(buf, p, flags, tint = NO_TINT) {
		this.#host("blitVideoBuffer", buf, p, flags, tint);
	}

	/**
	 * BlitVideoBufferScaled — the scaled form of BlitVideoBuffer: upstream's
	 * SDL_RenderCopy scales the source rect onto the destination rect
	 * (SDL20Video.cpp:443–452 pass a dstrect). The web host's camera zoom uses it
	 * to compose the world raster into the scene buffer (decisions.md r1102 seam).
	 */
	blitVideoBufferScaled(buf, src, dst, flags = BlitFlags.NONE, tint = NO_TINT) {
		this.#host("blitVideoBufferScaled", buf, src, dst, flags, tint);
	}

	/** Port addition (AREAFILM-1): the sprite `scale` times as large, from the corner of `dst` and cut to it. */
	blitSpriteScaled(spr, scale, dst, flags, tint = NO_TINT) {
		this.#host("blitSpriteScaled", spr, scale, dst, flags, tint);
	}

	/** BlitVideoBufferFully (Video.h:164–165) — verified, unit-tested (batch52-video.test.js). */
	blitVideoBufferFully(buf, flags, tint = NO_TINT) {
		this.#host("blitVideoBufferFully", buf, flags, tint);
	}

	/** BlitGameSpriteWithPalette (Video.cpp:204–215) — verified, unit-tested (video-blit.test.js). */
	blitGameSpriteWithPalette(spr, pal, p, flags, tint = NO_TINT) {
		if (pal) {
			let oldpal = null;
			try {
				oldpal = spr.borrowPalette(pal);
				this.blitGameSprite(spr, p, flags, tint);
			} catch (error) {
				Log(LogLevel.ERROR, "Video", `BlitGameSpriteWithPalette failed: ${error.message}`);
				throw error;
			} finally {
				spr.borrowPalette(oldpal);
			}
		} else {
			this.blitGameSprite(spr, p, flags, tint);
		}
	}

	/** BlitSprite (Video.cpp:178–202) — clip, then the virtual BlitSprite(src, dst).
	 * The upstream `assert(src.w == fClip.w && src.h == fClip.h)` (`:195`) is a
	 * debug-only consistency check that compiles out of a release build, so the
	 * port does not carry it (that `&&` is the census's one-branch difference). */
	blitSprite(spr, p, clip = null, flags = BlitFlags.NONE) {
		const dst = new Region(
			p.x - spr.Frame.origin.x,
			p.y - spr.Frame.origin.y,
			spr.Frame.size.w,
			spr.Frame.size.h,
		);
		const fClip = this.clippedDrawingRect(dst, clip);
		if (fClip.size.isInvalid()) return; // already know the blit fails
		const src = new Region(0, 0, spr.Frame.w, spr.Frame.h);
		// adjust the src region to account for the clipping
		src.x += fClip.x - dst.x; // left edge
		src.w -= dst.w - fClip.w; // right edge
		src.y += fClip.y - dst.y; // top edge
		src.h -= dst.h - fClip.h; // bottom edge
		// re-add the Pos because the next (public) stage removes it again
		fClip.x += spr.Frame.x;
		fClip.y += spr.Frame.y;
		this.blitSpriteRegion(spr, src, fClip, flags | BlitFlags.BLENDED);
	}

	/** DrawCircle (Video.cpp:316–320, Video.h:177) — verified, unit-tested (batch52-video.test.js). */
	drawCircle(origin, r, color, flags = BlitFlags.NONE) {
		const c = applyFlagsForColor(color, flags);
		this.#host("drawCircleImp", origin, r, c.color, c.flags);
	}

	/** DrawEllipse (Video.cpp:322–326, Video.h:179) — verified, unit-tested (batch52-video.test.js). */
	drawEllipse(rect, color, flags = BlitFlags.NONE) {
		const c = applyFlagsForColor(color, flags);
		this.#host("drawEllipseImp", rect, c.color, c.flags);
	}

	/** DrawLine (Video.cpp:334–338, Video.h:183) — verified, unit-tested (batch52-video.test.js). */
	drawLine(p1, p2, color, flags = BlitFlags.NONE) {
		const c = applyFlagsForColor(color, flags);
		this.#host("drawLineImp", p1, p2, c.color, c.flags);
	}

	/** DrawLines (Video.cpp:340–344, Video.h:184) — verified, unit-tested (batch52-video.test.js). */
	drawLines(points, color, flags = BlitFlags.NONE) {
		const c = applyFlagsForColor(color, flags);
		this.#host("drawLinesImp", points, c.color, c.flags);
	}

	/** DrawPoint (Video.cpp:304–308, Video.h:173) — verified, unit-tested (batch52-video.test.js). */
	drawPoint(p, color, flags = BlitFlags.NONE) {
		const c = applyFlagsForColor(color, flags);
		this.#host("drawPointImp", p, c.color, c.flags);
	}

	/** DrawPoints (Video.cpp:310–314, Video.h:174) — verified, unit-tested (batch52-video.test.js). */
	drawPoints(points, color, flags = BlitFlags.NONE) {
		const c = applyFlagsForColor(color, flags);
		this.#host("drawPointsImp", points, c.color, c.flags);
	}

	/** DrawPolygon (Video.cpp:328–332, Video.h:181) — verified, unit-tested (batch52-video.test.js). */
	drawPolygon(poly, origin, color, fill = false, flags = BlitFlags.NONE) {
		const c = applyFlagsForColor(color, flags);
		this.#host("drawPolygonImp", poly, origin, c.color, fill, c.flags);
	}

	/** DrawRect (Video.cpp:298–302, Video.h:171) — verified, unit-tested (video-raster.test.js). */
	drawRect(rgn, color, fill = true, flags = BlitFlags.NONE) {
		const c = applyFlagsForColor(color, flags);
		this.#host("drawRectImp", rgn, c.color, fill, c.flags);
	}

	/** DrawRawGeometry (Video.h:185–189) — verified, unit-tested (batch52-video.test.js). */
	drawRawGeometry(vertices, colors, blitFlags) {
		// Video.h:185–189 defaults to a no-op; report a missing host seam (port addition).
		this.#host("drawRawGeometry", vertices, colors, blitFlags);
	}

	/** SpriteScaleDown (Video.cpp:217–240) — pinned (video-sprite-scale-down.test.js).
	 * Upstream asserts a positive ratio (:246); JS logs the refusal instead. */
	spriteScaleDown(sprite, ratio) {
		if (!Number.isInteger(ratio) || ratio <= 0) {
			Log(LogLevel.ERROR, "Video", `SpriteScaleDown: invalid ratio ${ratio}`);
			return null;
		}
		const scaledFrame = new Region(sprite.Frame);
		scaledFrame.w = Math.floor(scaledFrame.w / ratio);
		scaledFrame.h = Math.floor(scaledFrame.h / ratio);
		const pixels = new Uint32Array(scaledFrame.w * scaledFrame.h);
		let i = 0;
		for (let y = 0; y < scaledFrame.h; y++) {
			for (let x = 0; x < scaledFrame.w; x++) {
				const c = this.spriteGetPixelSum(sprite, x, y, ratio);
				pixels[i++] = c.r + (c.g << 8) + (c.b << 16) + (c.a << 24);
			}
		}
		// fmt(4, 0x000000ff, 0x0000ff00, 0x00ff0000, 0xff000000) — R in the low byte
		const fmt = PixelFormat.rgba32Bit();
		const small = this.createSprite(scaledFrame, new Uint8Array(pixels.buffer), fmt);
		if (small) {
			// Video.cpp:236–237 — `Frame.x` is `int` and `ratio` `unsigned int`, so the
			// division is UNSIGNED: a negative offset folds to a huge positive and the
			// scaled picture is drawn off-screen. Reproduced, not "fixed" (rule 11);
			// unreachable on shipped data (portrait/icon frame origins are 0).
			small.Frame.x = Math.trunc((sprite.Frame.x >>> 0) / ratio) | 0;
			small.Frame.y = Math.trunc((sprite.Frame.y >>> 0) / ratio) | 0;
		}
		return small;
	}

	/**
	 * Shrink a sprite until it fits, keeping its proportions; a sprite that fits is returned as it is.
	 * Port deviation (rule 25; ICONHALF-1): SpriteScaleDown above divides by whole numbers only, so a
	 * picture one pixel too wide came out at half size. The original game scales by any ratio. Each new
	 * pixel is the average of the area it covers, in linear light and weighted by opacity, like
	 * SpriteGetPixelSum. The last result is kept with its sprite, because the action bar asks again on
	 * every refresh.
	 */
	spriteFit(sprite, maxW, maxH = Number.POSITIVE_INFINITY) {
		const { w: srcW, h: srcH } = sprite.Frame;
		if (!(maxW > 0 && maxH > 0)) {
			Log(LogLevel.ERROR, "Video", `SpriteFit: no room in ${maxW}x${maxH}`);
			return sprite;
		}
		const scale = Math.min(1, maxW / srcW, maxH / srcH);
		if (!(scale < 1)) return sprite; // also a sprite without pixels (0/0)
		const w = Math.max(1, Math.round(srcW * scale));
		const h = Math.max(1, Math.round(srcH * scale));
		const kept = this.#fitted.get(sprite);
		if (kept?.Frame.w === w && kept.Frame.h === h) return kept;

		const columns = coveredPixels(srcW, w);
		const rows = coveredPixels(srcH, h);
		const area = (srcW / w) * (srcH / h);
		const source = pixelsOf(sprite);
		const pixels = new Uint8Array(w * h * 4);
		let i = 0;
		for (const row of rows) {
			for (const column of columns) {
				let r = 0;
				let g = 0;
				let b = 0;
				let a = 0;
				for (const [y, partY] of row) {
					for (const [x, partX] of column) {
						const from = (y * srcW + x) * 4;
						const weight = source[from + 3] * partX * partY;
						r += this.Gamma22toGamma10[source[from]] * weight;
						g += this.Gamma22toGamma10[source[from + 1]] * weight;
						b += this.Gamma22toGamma10[source[from + 2]] * weight;
						a += weight;
					}
				}
				if (a > 0) {
					pixels[i] = this.Gamma10toGamma22[Math.min(255, Math.round(r / a))];
					pixels[i + 1] = this.Gamma10toGamma22[Math.min(255, Math.round(g / a))];
					pixels[i + 2] = this.Gamma10toGamma22[Math.min(255, Math.round(b / a))];
					pixels[i + 3] = Math.min(255, Math.round(a / area));
				}
				i += 4;
			}
		}
		const frame = new Region(
			Math.round(sprite.Frame.x * scale),
			Math.round(sprite.Frame.y * scale),
			w,
			h,
		);
		const small = this.createSprite(frame, pixels, PixelFormat.rgba32Bit());
		if (!small) return sprite; // createSprite logged the missing driver
		this.#fitted.set(sprite, small);
		return small;
	}

	/**
	 * Resize a picture until it covers a room, and keep its middle: the way the original game
	 * puts a portrait into its frame (port deviation, rule 25; PORTFILL-1). Catmull-Rom, widened when
	 * the picture shrinks so that no pixel is left out. The last result is kept with its sprite.
	 */
	spriteCover(sprite, w, h) {
		const { w: srcW, h: srcH } = sprite.Frame;
		if (!(w > 0 && h > 0 && srcW > 0 && srcH > 0)) {
			Log(LogLevel.ERROR, "Video", `SpriteCover: ${srcW}x${srcH} into ${w}x${h}`);
			return sprite;
		}
		if (srcW === w && srcH === h) return sprite;
		const kept = this.#covering.get(sprite);
		if (kept?.Frame.w === w && kept.Frame.h === h) return kept;

		const scale = Math.max(w / srcW, h / srcH);
		const columns = cubicTaps(srcW, w, scale);
		const rows = cubicTaps(srcH, h, scale);
		const across = new Float32Array(w * srcH * 4);
		const source = pixelsOf(sprite);
		for (let y = 0; y < srcH; y++) {
			for (let x = 0; x < w; x++) {
				const at = (y * w + x) * 4;
				for (const [p, weight] of columns[x]) {
					const from = (y * srcW + p) * 4;
					const share = (weight * source[from + 3]) / 255; // clear pixels lend no colour
					across[at] += source[from] * share;
					across[at + 1] += source[from + 1] * share;
					across[at + 2] += source[from + 2] * share;
					across[at + 3] += share;
				}
			}
		}
		const pixels = new Uint8ClampedArray(w * h * 4);
		for (let y = 0; y < h; y++)
			for (let x = 0; x < w; x++) {
				const at = (y * w + x) * 4;
				const sum = [0, 0, 0, 0];
				for (const [p, weight] of rows[y])
					for (let c = 0; c < 4; c++) sum[c] += across[(p * w + x) * 4 + c] * weight;
				for (let c = 0; c < 3; c++) pixels[at + c] = sum[3] > 0 ? sum[c] / sum[3] : 0;
				pixels[at + 3] = sum[3] * 255;
			}
		const made = this.createSprite(
			new Region(0, 0, w, h),
			new Uint8Array(pixels.buffer),
			PixelFormat.rgba32Bit(),
		);
		if (!made) return sprite; // createSprite logged the missing driver
		this.#covering.set(sprite, made);
		return made;
	}

	/** GetScreenshot (Video.h:169) — driver-implemented upstream (SDL20Video.cpp:732–754);
	 * this port injects it as `services.getScreenshot(region, buffer)`. */
	getScreenshot(rgn, buffer = null) {
		const shot = this.services.getScreenshot?.(rgn, buffer) ?? null;
		if (!shot) {
			// Upstream reads the renderer framebuffer; rule 12 names the missing seam.
			Log(LogLevel.ERROR, "Video", "GetScreenshot: the video driver seam is unavailable");
		}
		return shot;
	}

	/** GetDisplayRefreshRate (Video.h:137) — verified, unit-tested (batch52-video.test.js). */
	getDisplayRefreshRate() {
		return this.#host("getDisplayRefreshRate") ?? 0;
	}

	/** GetVirtualRefreshCap (Video.h:138) — verified, unit-tested (batch52-video.test.js). */
	/** GetMilliseconds (globals.h:161–166) — truncates the host clock to integer ms. */
	getMilliseconds() {
		return Math.trunc(this.#host("getMilliseconds") ?? 0);
	}

	getVirtualRefreshCap() {
		return this.#host("getVirtualRefreshCap") ?? 0;
	}

	/** SwapBuffers (Video.cpp:121–146, Video.h:128) — verified, unit-tested (batch52-video.test.js). */
	swapBuffers(fpscap = 30) {
		this.#host("swapBuffersImp", this.drawingBuffers);
		this.drawingBuffers.length = 0;
		this.drawingBuffer = null;
		this.setScreenClip(null);
		let cap = fpscap;
		const deviceCap = this.getVirtualRefreshCap();
		if (deviceCap > 0) cap = cap > 0 ? Math.min(deviceCap, cap) : deviceCap;
		// globals.h:160–165 — GetMilliseconds truncates steady-clock time to integer milliseconds.
		const now = () => Math.trunc(this.#host("getMilliseconds") ?? 0);
		if (cap > 0) {
			const lim = Math.floor(1000 / cap);
			let time = now();
			if (time - this.lastTime < lim) {
				this.#host("wait", lim - (time - this.lastTime));
				time = now();
			}
			this.lastTime = time;
		} else {
			this.lastTime = now();
		}
		return this.#host("pollEvents") ?? 0;
	}
}
