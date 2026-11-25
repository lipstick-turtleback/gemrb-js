// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Video/Video.cpp core/Video/Video.h
// Purpose: Video implementation for video and raster services.
// Readiness: 92% (partial) / 85% (partial)
// Priority: wave 6
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of the buffer-management slice of GemRB core/Video/Video.h
// + Video.cpp (round 428, wave 6 — partial). The Video driver's buffer stack
// (CreateBuffer/DestroyBuffer/PushDrawingBuffer/PopDrawingBuffer), the stencil
// buffer, and ClippedDrawingRect. BufferFormat enumerates the pixel formats.
//
// Stage: the buffer management + clipping are ported. The drawing primitives
// (DrawRectImp/DrawLineImp/...), SwapBuffers and display creation are abstract
// — the host video plugin implements them.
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

import { LogLevel } from "../Logging/Logger.js";
import { log as Log } from "../Logging/Logging.js";
import { Point, Region } from "../Region.js";
import { Color } from "../RGBAColor.js";
import { BlitFlags } from "../Sprite2D.js";
import { PixelFormat } from "./Pixels.js";

// Identity gamma tables (the driver builds the real 2.2↔1.0 curves).
const IDENTITY_GAMMA = Array.from({ length: 256 }, (_, i) => i);

/** ApplyFlagsForColor (Video.cpp:267–291) — handle the color blit flags.
 * Returns { color, flags } with the handled flags cleared. */
export function applyFlagsForColor(inCol, flags) {
	const outC = new Color(inCol.r, inCol.g, inCol.b, inCol.a);
	let f = flags;
	if (f & BlitFlags.HALFTRANS) outC.a = 128; // optimized half-transparency
	if (f & BlitFlags.COLOR_MOD) f |= BlitFlags.MOD;
	// clear handled flags.
	f &= ~(BlitFlags.HALFTRANS | BlitFlags.GREY | BlitFlags.SEPIA | BlitFlags.COLOR_MOD);
	return { color: outC, flags: f };
}

/**
 * VideoBuffer (Video.h:27–47) — a drawing target with its own origin. Drivers subclass
 * it and implement clear(rgn), copyPixels and renderOnDisplay.
 */
export class VideoBuffer {
	constructor(r) {
		this.rect = new Region(r.x, r.y, r.w, r.h); // Video.h:29
	}

	/** Size (Video.h:35). */
	size() {
		return this.rect.size;
	}

	/** Origin (Video.h:36). */
	origin() {
		return this.rect.origin;
	}

	/** Rect (Video.h:37). */
	getRect() {
		return this.rect;
	}

	/** SetOrigin (Video.h:39). */
	setOrigin(p) {
		this.rect.x = p.x;
		this.rect.y = p.y;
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

	/** RenderOnDisplay (Video.h:46) — pure virtual, driver-implemented. */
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
export class Video {
	constructor(services = {}) {
		this.services = services;
		this.screenClip = new Region(); // Video.h:74
		this.screenSize = { w: 0, h: 0 }; // Video.h:75
		this.bpp = 0; // Video.h:76
		this.fullscreen = false; // Video.h:77
		this.EvntManager = null; // Video.h:73
		this.Gamma10toGamma22 = IDENTITY_GAMMA; // Video.h:79
		this.Gamma22toGamma10 = IDENTITY_GAMMA; // Video.h:80
		this.buffers = []; // Video.h:82
		this.drawingBuffers = []; // Video.h:86
		this.drawingBuffer = null; // Video.h:88
		this.stencilBuffer = null; // Video.h:89
	}

	/** ClippedDrawingRect (Video.cpp:54–69). */
	clippedDrawingRect(target, clip = null) {
		// upstream always has a drawing buffer pushed; before the first push the
		// screen is the target
		const bufRgn = new Region(new Point(0, 0), this.drawingBuffer?.size() ?? this.screenSize);
		let r = target.intersect(this.screenClip).intersect(bufRgn);
		if (clip) r = clip.intersect(r);
		// the clip must be "safe" — no negative values.
		if (r.size.isInvalid()) {
			r.size.h = 0;
			r.size.w = 0;
		}
		return r;
	}

	/** CreateBuffer (Video.cpp:71–82). */
	createBuffer(r, fmt) {
		const buf = this.services.newVideoBuffer?.(r, fmt);
		if (buf) {
			this.buffers.push(buf);
			return buf;
		}
		return null;
	}

	/** DestroyBuffer (Video.cpp:84–97). */
	destroyBuffer(buffer) {
		let i = this.drawingBuffers.indexOf(buffer);
		if (i !== -1) this.drawingBuffers.splice(i, 1);
		i = this.buffers.indexOf(buffer);
		if (i !== -1) this.buffers.splice(i, 1);
	}

	/** PushDrawingBuffer (Video.cpp:99–104). */
	pushDrawingBuffer(buf) {
		this.drawingBuffers.push(buf);
		this.drawingBuffer = this.drawingBuffers[this.drawingBuffers.length - 1];
	}

	/** PopDrawingBuffer (Video.cpp:106–114). */
	popDrawingBuffer() {
		if (this.drawingBuffers.length <= 1) return; // can't pop the last buffer
		this.drawingBuffers.pop();
		this.drawingBuffer = this.drawingBuffers[this.drawingBuffers.length - 1];
	}

	/** SetStencilBuffer (Video.cpp:116–119). */
	setStencilBuffer(stencil) {
		this.stencilBuffer = stencil;
	}

	/** DestroyBuffers (Video.cpp:31–37). */
	destroyBuffers() {
		this.buffers.length = 0;
	}

	/** CreateDisplay (Video.cpp:39–52) — CreateDriverDisplay is the host seam. */
	createDisplay(s, bits, fs, title, vsync) {
		this.bpp = bits;
		this.screenSize = s;
		const ret = this.services.createDriverDisplay?.(title, vsync) ?? 0;
		if (ret === 0) {
			this.setScreenClip(null);
			if (fs) this.toggleFullscreenMode();
		}
		return ret;
	}

	/** SetScreenClip (Video.cpp:148–158). */
	setScreenClip(clip, toScreen = false) {
		this.screenClip = new Region(0, 0, this.screenSize.w, this.screenSize.h);
		if (clip) {
			this.screenClip = toScreen ? this.screenClip.intersect(clip) : clip;
		}
	}

	/** ToggleFullscreenMode (Video.cpp:160–163). */
	toggleFullscreenMode() {
		return this.setFullscreenMode(!this.fullscreen);
	}

	/** SetFullscreenMode (Video.h:125) — host seam, tracks the flag. */
	setFullscreenMode(set) {
		this.fullscreen = set;
		return this.services.setFullscreenMode?.(set) ?? true;
	}

	/** GetFullscreenMode (Video.cpp:173–176). */
	getFullscreenMode() {
		return this.fullscreen;
	}

	/** SetEventMgr (Video.cpp:166–170). */
	setEventMgr(evnt) {
		this.EvntManager = evnt;
	}

	/** SpriteGetPixelSum (Video.cpp:243–265) — gamma-correct averaged downscale. */
	spriteGetPixelSum(sprite, xbase, ybase, ratio) {
		const count = ratio * ratio;
		let r = 0;
		let g = 0;
		let b = 0;
		let a = 0;
		for (let x = 0; x < ratio; x++) {
			for (let y = 0; y < ratio; y++) {
				const c = sprite.getPixel(new Point(xbase * ratio + x, ybase * ratio + y));
				r += this.Gamma22toGamma10[c.r];
				g += this.Gamma22toGamma10[c.g];
				b += this.Gamma22toGamma10[c.b];
				a += this.Gamma22toGamma10[c.a];
			}
		}
		return new Color(
			this.Gamma10toGamma22[Math.floor(r / count)],
			this.Gamma10toGamma22[Math.floor(g / count)],
			this.Gamma10toGamma22[Math.floor(b / count)],
			this.Gamma10toGamma22[Math.floor(a / count)],
		);
	}

	/** CreateSprite (Video.h:150) — driver-implemented (SDLVideo.cpp:340–366). */
	createSprite(rgn, pixels, fmt) {
		return this.services.createSprite?.(rgn, pixels, fmt) ?? null;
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
	blitGameSprite(spr, p, flags, tint = new Color()) {
		if (!spr) return;
		const srect = new Region(0, 0, spr.Frame.w, spr.Frame.h);
		const drect = new Region(p.x - spr.Frame.x, p.y - spr.Frame.y, spr.Frame.w, spr.Frame.h);
		this.blitSpriteClipped(spr, srect, drect, flags, tint);
	}

	/** BlitSprite(spr, src, dst, flags, tint) (Video.h:153; SDLVideo.cpp:368–374). */
	blitSpriteRegion(spr, src, dst, flags, tint = new Color()) {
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
		this.services.blitSpriteNativeClipped?.(spr, src, dst, f, tint);
	}

	/** BlitVideoBuffer (Video.h:162) — driver-implemented. */
	blitVideoBuffer(buf, p, flags, tint = new Color()) {
		this.services.blitVideoBuffer?.(buf, p, flags, tint);
	}

	/** BlitGameSpriteWithPalette (Video.cpp:204–215) — mechanical port, unverified. */
	blitGameSpriteWithPalette(spr, pal, p, flags, tint) {
		if (pal) {
			const oldpal = spr.getPalette?.();
			spr.setPalette?.(pal);
			this.blitGameSprite?.(spr, p, flags, tint);
			spr.setPalette?.(oldpal);
		} else {
			this.blitGameSprite?.(spr, p, flags, tint);
		}
	}

	/** BlitSprite (Video.cpp:178–202) — clip, then the virtual BlitSprite(src, dst). */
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

	/** DrawCircle (Video.cpp:316–320) — mechanical port, unverified (host DrawCircleImp). */
	drawCircle(origin, r, color, flags) {
		const c = applyFlagsForColor(color, flags);
		this.services.drawCircleImp?.(origin, r, c.color, c.flags);
	}

	/** DrawEllipse (Video.cpp:322–326) — mechanical port, unverified (host DrawEllipseImp). */
	drawEllipse(rect, color, flags) {
		const c = applyFlagsForColor(color, flags);
		this.services.drawEllipseImp?.(rect, c.color, c.flags);
	}

	/** DrawLine (Video.cpp:334–338) — mechanical port, unverified (host DrawLineImp). */
	drawLine(p1, p2, color, flags) {
		const c = applyFlagsForColor(color, flags);
		this.services.drawLineImp?.(p1, p2, c.color, c.flags);
	}

	/** DrawLines (Video.cpp:340–344) — mechanical port, unverified (host DrawLinesImp). */
	drawLines(points, color, flags) {
		const c = applyFlagsForColor(color, flags);
		this.services.drawLinesImp?.(points, c.color, c.flags);
	}

	/** DrawPoint (Video.cpp:304–308) — mechanical port, unverified (host DrawPointImp). */
	drawPoint(p, color, flags) {
		const c = applyFlagsForColor(color, flags);
		this.services.drawPointImp?.(p, c.color, c.flags);
	}

	/** DrawPoints (Video.cpp:310–314) — mechanical port, unverified (host DrawPointsImp). */
	drawPoints(points, color, flags) {
		const c = applyFlagsForColor(color, flags);
		this.services.drawPointsImp?.(points, c.color, c.flags);
	}

	/** DrawPolygon (Video.cpp:328–332) — mechanical port, unverified (host DrawPolygonImp). */
	drawPolygon(poly, origin, color, fill, flags) {
		const c = applyFlagsForColor(color, flags);
		this.services.drawPolygonImp?.(poly, origin, c.color, fill, c.flags);
	}

	/** DrawRect (Video.cpp:298–302) — mechanical port, unverified (host DrawRectImp). */
	drawRect(rgn, color, fill, flags) {
		const c = applyFlagsForColor(color, flags);
		this.services.drawRectImp?.(rgn, c.color, fill, c.flags);
	}

	/** SpriteScaleDown (Video.cpp:217–240) — mechanical port, unverified (host CreateSprite). */
	spriteScaleDown(sprite, ratio) {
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
		const small =
			this.services.createSprite?.(scaledFrame, new Uint8Array(pixels.buffer), fmt) ?? null;
		if (small) {
			small.Frame.x = Math.trunc(sprite.Frame.x / ratio);
			small.Frame.y = Math.trunc(sprite.Frame.y / ratio);
		}
		return small;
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

	/** GetDisplayRefreshRate (Video.h:137), 0 when the host cannot tell. */
	getDisplayRefreshRate() {
		return this.services.getDisplayRefreshRate?.() ?? 0;
	}

	/** SwapBuffers (Video.cpp:121–146) — mechanical port, unverified (host SwapBuffersImp). */
	swapBuffers(fpscap) {
		this.services.swapBuffersImp?.(this.drawingBuffers);
		this.drawingBuffers.length = 0;
		this.drawingBuffer = null;
		this.setScreenClip(null);
		let cap = fpscap;
		const deviceCap = this.services.getVirtualRefreshCap?.() ?? 0;
		if (deviceCap > 0) cap = cap > 0 ? Math.min(deviceCap, cap) : deviceCap;
		if (cap > 0) {
			const lim = Math.floor(1000 / cap);
			let time = this.services.getMilliseconds?.() ?? 0;
			if (time - (this._lastTime ?? 0) < lim) {
				this.services.wait?.(lim - (time - (this._lastTime ?? 0)));
				time = this.services.getMilliseconds?.() ?? 0;
			}
			this._lastTime = time;
		} else {
			this._lastTime = this.services.getMilliseconds?.() ?? 0;
		}
		return this.services.pollEvents?.() ?? 0;
	}
}
