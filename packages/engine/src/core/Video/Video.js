// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Video/Video.cpp core/Video/Video.h
// Purpose: Video implementation for video and raster services.
// Readiness: 50% (partial)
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
}
