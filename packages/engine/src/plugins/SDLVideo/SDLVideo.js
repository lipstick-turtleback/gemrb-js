// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/SDLVideo/SDLVideo.cpp plugins/SDLVideo/SDLVideo.h
// Purpose: SDLVideo implementation for resource or engine plugin behavior.
// Readiness: 60% (partial) / 100% (ported)
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful port of plugins/SDLVideo/SDLVideo.{h,cpp} (SDLVideoDriver), SDL 2 branch,
// against the injected SDL API (./SDL.js). SDLVideoDriver is a Video subclass, as
// upstream: the driver methods are its own; Video's service seams resolve to them.
//
// Deviations:
// - Input: PollEvents drains SDL_PollEvent like upstream, but ProcessEvent's key/mouse
//   translation (SDLVideo.cpp:57–330) is not ported yet — the host still feeds EventMgr
//   directly (decisions.md r1193); a queued SDL event is logged once per type.
// - Gamepad (GamepadControl, ProcessAxisMotion) is not ported: SDL_NumJoysticks is 0.

import { GEM_ERROR, GEM_OK } from "../../core/errors.js";
import { plotCircle, plotEllipse } from "../../core/Geometry.js";
import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";
import { Point, Region } from "../../core/Region.js";
import { ColorBlack } from "../../core/RGBAColor.js";
import { BlitFlags } from "../../core/Sprite2D.js";
import { decodeRLEData } from "../../core/Video/RLE.js";
import { BufferFormat, Video } from "../../core/Video/Video.js";
import { SDL, setSDL } from "./SDL.js";
import { SDLTextureSprite2D } from "./SDLSurfaceSprite2D.js";

/** KMOD_* (SDL_keycode.h) and GEM_MOD_* (EventMgr.h). */
const KMOD_SHIFT = 0x0003;
const KMOD_CTRL = 0x00c0;
const KMOD_ALT = 0x0300;
const GEM_MOD_SHIFT = 1;
const GEM_MOD_CTRL = 2;
const GEM_MOD_ALT = 4;

/** GetModState (SDLVideo.h:37–44). */
export function GetModState(modstate) {
	let value = 0;
	if (modstate & KMOD_SHIFT) value |= GEM_MOD_SHIFT;
	if (modstate & KMOD_CTRL) value |= GEM_MOD_CTRL;
	if (modstate & KMOD_ALT) value |= GEM_MOD_ALT;
	return value;
}

/**
 * Video's service seams are this driver's own methods — but never Video's own
 * public wrappers of the same name (those would call back into the seam).
 */
function driverSeams(self) {
	return new Proxy(
		{},
		{
			get(_t, name) {
				const f = self[name];
				if (typeof f !== "function" || f === Video.prototype[name]) return undefined;
				return f.bind(self);
			},
		},
	);
}

/** SDLVideoDriver (SDLVideo.h:46–104). */
export class SDLVideoDriver extends Video {
	constructor(sdl) {
		super({});
		setSDL(sdl);
		this.services = driverSeams(this);
		this.scratchBuffer = null; // SDLVideo.h:72
		this.refreshRate = 30; // SDLVideo.h:73
		this.unhandledEvents = new Set();
	}

	/** ~SDLVideoDriver (SDLVideo.cpp:14–21). */
	dispose() {
		super.dispose();
		SDL.SDL_QuitSubSystem(SDL.SDL_INIT_GAMECONTROLLER | SDL.SDL_INIT_JOYSTICK | SDL.SDL_INIT_VIDEO);
	}

	/** Init (SDLVideo.cpp:23–31). */
	init() {
		if (SDL.SDL_InitSubSystem(SDL.SDL_INIT_VIDEO) === -1) {
			Log(LogLevel.ERROR, "SDLVideo", `InitSubSystem failed: ${SDL.SDL_GetError()}`);
			return GEM_ERROR;
		}
		SDL.SDL_ShowCursor(SDL.SDL_DISABLE);
		return GEM_OK;
	}

	/** CreateDriverDisplay (SDLVideo.cpp:33–39). */
	createDriverDisplay(title, vsync) {
		const ret = this.createSDLDisplay(title, vsync);
		this.scratchBuffer = this.createBuffer(
			new Region(new Point(), this.screenSize),
			BufferFormat.DISPLAY_ALPHA,
		);
		this.scratchBuffer?.clear();
		return ret;
	}

	/** PollEvents (SDLVideo.cpp:41–55). */
	pollEvents() {
		let ret = GEM_OK;
		const currentEvent = {};
		while (ret !== GEM_ERROR && SDL.SDL_PollEvent(currentEvent)) {
			ret = this.processEvent(currentEvent);
		}
		return ret;
	}

	/** ProcessEvent (SDLVideo.cpp:140–257) — pending (see header). */
	processEvent(event) {
		if (!this.unhandledEvents.has(event.type)) {
			this.unhandledEvents.add(event.type);
			Log(
				LogLevel.WARNING,
				"SDLVideo",
				`ProcessEvent: SDL event type ${event.type} is not ported yet`,
			);
		}
		return GEM_OK;
	}

	/** Wait (SDLVideo.h:89). */
	wait(w) {
		SDL.SDL_Delay(w);
	}

	/** GetDisplayRefreshRate (SDLVideo.h:58). */
	getDisplayRefreshRate() {
		return this.refreshRate;
	}

	/** GetVirtualRefreshCap (SDLVideo.h:59). */
	getVirtualRefreshCap() {
		return 0;
	}

	/** ConfigurePointer (SDLVideo.cpp:333–336) — gamepad pointer settings, kept. */
	configurePointer(pointerSpeed, pointerAccel, deadZoneL, deadZoneR) {
		this.pointerConfig = { pointerSpeed, pointerAccel, deadZoneL, deadZoneR };
	}

	/** CreateSprite (SDLVideo.cpp:338–353), SDL 2: RLE is decoded first. */
	createSprite(rgn, pixels, fmt) {
		if (fmt.RLE) {
			// SDL2 should not allow RLE sprites so convert it
			const newpixels = decodeRLEData(pixels, rgn.size, fmt.ColorKey);
			const newfmt = Object.assign(Object.create(Object.getPrototypeOf(fmt)), fmt);
			newfmt.RLE = false;
			return new SDLTextureSprite2D(rgn, newpixels, newfmt);
		}
		return new SDLTextureSprite2D(rgn, pixels, fmt);
	}

	/** CurrentRenderClip (SDLVideo.cpp:370–374). */
	currentRenderClip() {
		const bufferRegion = new Region(new Point(), this.drawingBuffer.size());
		return this.screenClip.intersect(bufferRegion);
	}

	/** DrawEllipseImp (SDLVideo.cpp:380–384). */
	drawEllipseImp(rect, color, flags) {
		const points = plotEllipse(rect);
		this.drawPoints(points, color, flags);
	}

	/** DrawCircleImp (SDLVideo.cpp:386–390). */
	drawCircleImp(origin, r, color, flags) {
		const points = plotCircle(origin, r, 0xff);
		this.drawPoints(points, color, flags);
	}

	/** BlitSpriteClipped (SDLVideo.cpp:392–480), SDL 2 branch. */
	blitSpriteClipped(engineSprite, srcIn, dst, flagsIn, tint) {
		// the native sprite upstream's CreateSprite would have made (SDLSurfaceSprite2D.js header)
		const spr = SDLTextureSprite2D.forSprite(engineSprite);
		if (!spr) return;
		let src = new Region(srcIn);
		let flags = flagsIn;
		// in SDL2 SDL_RenderCopyEx will flip the src rect internally … lets just not worry
		// about clipping on SDL2 (SDLVideo.cpp:395–404)
		const originalSrc = new Region(src);
		// FIXME?: srect isn't verified
		let dclipped = this.clippedDrawingRect(dst);
		let trim = dst.h - dclipped.h;
		if (trim) {
			src.h -= trim;
			if (dclipped.y > dst.y) {
				// top clipped
				src.y += trim;
			} // already have appropriate y for bottom clip
		}
		trim = dst.w - dclipped.w;
		if (trim) {
			src.w -= trim;
			if (dclipped.x > dst.x) {
				// left clipped
				src.x += trim;
			}
		} // already have appropriate y for right clip

		if (dclipped.size.isInvalid() || src.size.isInvalid()) {
			return;
		}

		dclipped = dst;
		src = originalSrc;

		if (spr.renderFlags & BlitFlags.MIRRORX) {
			flags ^= BlitFlags.MIRRORX;
		}

		if (spr.renderFlags & BlitFlags.MIRRORY) {
			flags ^= BlitFlags.MIRRORY;
		}

		flags |= spr.renderFlags & BlitFlags.BLEND_MASK;

		if (!spr.hasTransparency()) {
			flags &= ~BlitFlags.BLENDED;
		}

		const pal = spr.getPalette();
		let ck = ColorBlack;
		if (flags & (BlitFlags.ONE_MINUS_DST | BlitFlags.DST | BlitFlags.SRC)) {
			// FIXME: this is a hack. the video driver just needs to be able to ignore the color key during any blending
			if (pal) {
				ck = pal.getColorAt(0);
				if (!ck.equals(ColorBlack)) {
					pal.setColor(0, ColorBlack);
				}
			}
		}

		if (spr.format.RLE) {
			this.blitSpriteRLEClipped(spr, src, dclipped, flags, tint);
		} else {
			const native = spr;
			this.blitSpriteNativeClipped(native, src, dclipped, flags, tint);
		}

		if (!ck.equals(ColorBlack)) {
			pal.setColor(0, ck);
		}
	}
}
