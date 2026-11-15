// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Video/Video.cpp core/Video/Video.h
// Purpose: Video implementation for video and raster services.
// Readiness: 78% (partial) / 60% (partial)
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
// — the host video plugin (platform-web canvas) implements them.
//
// Deviations: NewVideoBuffer is injected (services.newVideoBuffer); the
// VideoBufferPtr shared_ptr/deque collapses to JS array references.

import { Point, Region } from "../Region.js";
import { Color } from "../RGBAColor.js";
import { BlitFlags } from "../Sprite2D.js";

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
		const bufRgn = new Region(new Point(0, 0), this.drawingBuffer.size());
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

	/** BlitGameSpriteWithPalette (Video.cpp) — STUB, not yet ported. */
	blitGameSpriteWithPalette(spr, pal, p, flags, tint) {
		console.warn("not implemented: Video.BlitGameSpriteWithPalette");
	}

	/** BlitSprite (Video.cpp) — STUB, not yet ported. */
	blitSprite(spr, p, clip, flags) {
		console.warn("not implemented: Video.BlitSprite");
	}

	/** DrawCircle (Video.cpp) — STUB, not yet ported. */
	drawCircle(origin, r, color, flags) {
		console.warn("not implemented: Video.DrawCircle");
	}

	/** DrawEllipse (Video.cpp) — STUB, not yet ported. */
	drawEllipse(rect, color, flags) {
		console.warn("not implemented: Video.DrawEllipse");
	}

	/** DrawLine (Video.cpp) — STUB, not yet ported. */
	drawLine(p1, p2, color, flags) {
		console.warn("not implemented: Video.DrawLine");
	}

	/** DrawLines (Video.cpp) — STUB, not yet ported. */
	drawLines(points, color, flags) {
		console.warn("not implemented: Video.DrawLines");
	}

	/** DrawPoint (Video.cpp) — STUB, not yet ported. */
	drawPoint(p, color, flags) {
		console.warn("not implemented: Video.DrawPoint");
	}

	/** DrawPoints (Video.cpp) — STUB, not yet ported. */
	drawPoints(points, color, flags) {
		console.warn("not implemented: Video.DrawPoints");
	}

	/** DrawPolygon (Video.cpp) — STUB, not yet ported. */
	drawPolygon(poly, origin, color, fill, flags) {
		console.warn("not implemented: Video.DrawPolygon");
	}

	/** DrawRect (Video.cpp) — STUB, not yet ported. */
	drawRect(rgn, color, fill, flags) {
		console.warn("not implemented: Video.DrawRect");
	}

	/** SpriteScaleDown (Video.cpp) — STUB, not yet ported. */
	spriteScaleDown(sprite, ratio) {
		console.warn("not implemented: Video.SpriteScaleDown");
		return null;
	}

	/** SwapBuffers (Video.cpp) — STUB, not yet ported. */
	swapBuffers(fpscap) {
		console.warn("not implemented: Video.SwapBuffers");
		return 0;
	}
}
