// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/SDLVideo/SDL20Video.cpp plugins/SDLVideo/SDL20Video.h
// Purpose: SDL20Video implementation for resource or engine plugin behavior.
// Readiness: 90% (partial)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful port of plugins/SDLVideo/SDL20Video.{h,cpp} — SDLTextureVideoBuffer and
// SDL20VideoDriver — for the default upstream build, OPENGL_BACKEND=None
// (CMakeLists.txt:53): every `#if USE_OPENGL_BACKEND` block is the excluded branch, so
// stencils go through the scratch buffer with stencilAlphaBlender, and GREY/SEPIA/tints
// of paletted sprites through SDLSurfaceSprite2D::PrepareForRendering. The code calls
// the injected SDL API (./SDL.js) exactly where upstream calls libSDL2.
//
// Deviations:
// - Window icon (BAKE_ICON, SDL20Video.cpp:22–38) is omitted: the icon array is generated at
//   configure time from gemrb.png, an asset this port does not carry, and the host owns the
//   window/page icon. The KMSDRM soft-fullscreen probe (SDL20Video.cpp:152–168) IS ported: the
//   proxy's SDL_GetWindowWMInfo reports a subsystem when the host supplies `getWindowWMInfo`, so a
//   KMSDRM host gets upstream's measure-then-window behaviour and a canvas host skips it exactly as
//   SDL_FALSE does (r1826).
// - Input: ProcessEvent is ported; ProcessControllerEvent (r1337) handles controller
//   device/axis/button events when config.GamepadSupport is on, incl. the d-pad soft
//   keyboard during text input. The touch/gesture branches are ported too (r1338:
//   GetTouchFingers + FINGERDOWN/UP/MOTION + MULTIGESTURE, SDL20Video.cpp:759–784,
//   876–916); SDL_DOLLARGESTURE stays a faithful no-op TODO (:910).
// - blitVideoBufferScaled is a host-requested seam (decisions.md r1102): the same
//   BlitSpriteNativeClipped with a scaled destination rect.

import { GEM_ERROR, GEM_OK } from "@gemrb-js/formats/core/errors.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region, Size } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { PixelFormat } from "@gemrb-js/formats/core/Video/Pixels.js";
import { EventMgr, FINGER_MAX, fingerState, GEM_KEY } from "../../core/GUI/EventMgr.js";
import { getMouseScrollSpeed } from "../../core/Interface.js";
import { BufferFormat, NO_TINT, VideoBuffer } from "../../core/Video/Video.js";
import { DPadSoftKeyboard } from "./DPadSoftKeyboard.js";
import { SDL } from "./SDL.js";
import { SDLTextureSprite2D } from "./SDLSurfaceSprite2D.js";

import { GetModState, SDLVideoDriver } from "./SDLVideo.js";

/** C `int = float * int`: the product in float precision, then truncation toward zero. */
const floatToInt = (v) => Math.trunc(Math.fround(v));

/** RectFromRegion (SDLVideo.h) — Region and SDL_Rect share x/y/w/h. */
const RectFromRegion = (r) => ({ x: r.x, y: r.y, w: r.w, h: r.h });
/** RectFromRegion into a caller-owned SDL_Rect (the stack `SDL_Rect`s of SDL20Video.cpp:392–393). */
function rectInto(out, r) {
	out.x = r.x;
	out.y = r.y;
	out.w = r.w;
	out.h = r.h;
	return out;
}

/** SDLPixelFormatFromBufferFormat (SDL20Video.h:22–51). */
export function SDLPixelFormatFromBufferFormat(fmt, renderer = null) {
	switch (fmt) {
		case BufferFormat.RGB555:
			return SDL.SDL_PIXELFORMAT_RGB555;
		case BufferFormat.RGBA8888:
			return SDL.SDL_PIXELFORMAT_RGBA8888;
		case BufferFormat.YV12:
			return SDL.SDL_PIXELFORMAT_YV12;
		// biome-ignore lint/suspicious/noFallthroughSwitchClause: SDL20Video.h:30–36 falls through
		case BufferFormat.RGBPAL8:
			if (renderer === null) {
				return SDL.SDL_PIXELFORMAT_INDEX8;
			}
		// the renderer will throw an error for such a format
		// fall-through
		case BufferFormat.DISPLAY:
		// fall-through
		case BufferFormat.DISPLAY_ALPHA:
			if (renderer) {
				// I looked at the SDL source code to determine that the format at index 0 is the default
				const info = {};
				SDL.SDL_GetRendererInfo(renderer, info);
				return info.texture_formats[0];
			}
			// no "display" to query
			return SDL.SDL_PIXELFORMAT_UNKNOWN;
		default:
			return SDL.SDL_PIXELFORMAT_UNKNOWN;
	}
}

/** What decides how a sprite meets the ground; left out while it is copied to the scratchpad. */
const OWN_BLEND =
	BlitFlags.ALPHA_MOD |
	BlitFlags.HALFTRANS |
	BlitFlags.BLENDED |
	BlitFlags.ADD |
	BlitFlags.MOD |
	BlitFlags.MUL |
	BlitFlags.SRC |
	BlitFlags.DST |
	BlitFlags.ONE_MINUS_DST;

/** SDLTextureVideoBuffer (SDL20Video.h:53–200). */
export class SDLTextureVideoBuffer extends VideoBuffer {
	/** TextureRegion (SDL20Video.h:67–72). */
	static TextureRegion(tex, p) {
		const { w, h } = SDL.SDL_QueryTexture(tex);
		return new Region(p.x, p.y, w, h);
	}

	/** SDLTextureVideoBuffer (SDL20Video.h:75–89). */
	constructor(p, texture, fmt, renderer) {
		super(SDLTextureVideoBuffer.TextureRegion(texture, p));
		this.texture = texture;
		this.renderer = renderer;
		// the format of the pixel data the client thinks we use, we may have to convert in CopyPixels()
		this.inputFormat = SDLPixelFormatFromBufferFormat(fmt, null);
		const q = SDL.SDL_QueryTexture(texture);
		this.nativeFormat = q.format;
		this.conversionBuffer = null;

		if (this.inputFormat !== this.nativeFormat || q.access === SDL.SDL_TEXTUREACCESS_STREAMING) {
			this.conversionBuffer = SDL.SDL_CreateRGBSurfaceWithFormat(
				0,
				this.rect.w,
				this.rect.h,
				SDL.SDL_BITSPERPIXEL(this.nativeFormat),
				this.nativeFormat,
			);
		}

		this.clear();
	}

	/** ~SDLTextureVideoBuffer (SDL20Video.h:91–95). */
	dispose() {
		SDL.SDL_DestroyTexture(this.texture);
		SDL.SDL_FreeSurface(this.conversionBuffer);
	}

	/** Clear() (SDL20Video.h:97–110) and Clear(const Region&) (:112–124). */
	clear(rgn) {
		if (rgn === undefined) {
			SDL.SDL_SetRenderTarget(this.renderer, this.texture);
			SDL.SDL_SetRenderDrawColor(this.renderer, 0, 0, 0, SDL.SDL_ALPHA_TRANSPARENT);
			SDL.SDL_RenderClear(this.renderer);
			return;
		}
		this.clearRect(RectFromRegion(rgn));
	}

	/** Clear(const Region&) (SDL20Video.h:120–123) — the VideoBuffer pure virtual. */
	clearRegion(rgn) {
		this.clearRect(RectFromRegion(rgn));
	}

	/** Clear(const SDL_Rect&) (SDL20Video.h:112–118). */
	clearRect(rgn) {
		SDL.SDL_SetRenderTarget(this.renderer, this.texture);
		SDL.SDL_SetRenderDrawColor(this.renderer, 0, 0, 0, SDL.SDL_ALPHA_TRANSPARENT);
		SDL.SDL_SetRenderDrawBlendMode(this.renderer, SDL.SDL_BLENDMODE_NONE);
		SDL.SDL_RenderFillRect(this.renderer, rgn);
	}

	/** RenderOnDisplay (SDL20Video.h:125–135). */
	renderOnDisplay(display) {
		const targetRenderer = display;
		const dst = RectFromRegion(this.rect);
		SDL.SDL_SetTextureBlendMode(this.texture, SDL.SDL_BLENDMODE_BLEND);
		const ret = SDL.SDL_RenderCopy(targetRenderer, this.texture, null, dst);
		if (ret !== 0) {
			Log(LogLevel.ERROR, "SDLVideo", SDL.SDL_GetError());
		}
		return true;
	}

	/**
	 * CopyPixels (SDL20Video.h:137–193). The C varargs become trailing arguments: YV12
	 * passes (uPlane, uPitch, vPlane, vPitch), RGBPAL8 passes the Palette.
	 */
	copyPixels(bufDest, pixelBuf, pitch = null, ...args) {
		const sdlpitch = bufDest.w * SDL.SDL_BYTESPERPIXEL(this.nativeFormat);
		const dest = RectFromRegion(bufDest);

		if (this.nativeFormat === SDL.SDL_PIXELFORMAT_YV12) {
			const [u, uStride, v, vStride] = args;
			SDL.SDL_UpdateYUVTexture(this.texture, dest, pixelBuf, pitch, v, vStride, u, uStride);
		} else if (this.nativeFormat === this.inputFormat) {
			SDL.SDL_UpdateTexture(this.texture, dest, pixelBuf, pitch ?? sdlpitch);
		} else if (this.inputFormat === SDL.SDL_PIXELFORMAT_INDEX8) {
			// SDL_ConvertPixels doesn't support palettes... must do it ourselves
			const pal = args[0];
			const dst = this.conversionBuffer.pixels;
			const pxfmt = SDL.SDL_AllocFormat(this.nativeFormat);
			const hasalpha = SDL.SDL_ISPIXELFORMAT_ALPHA(this.nativeFormat);
			const bpp = pxfmt.BytesPerPixel;
			let o = 0;
			for (let xy = 0; xy < bufDest.w * bufDest.h; ++xy) {
				const c = pal.getColorAt(pixelBuf[xy]);
				const v =
					((c.r << pxfmt.Rshift) |
						(c.g << pxfmt.Gshift) |
						(c.b << pxfmt.Bshift) |
						(c.a << pxfmt.Ashift)) >>>
					0;
				// *dst++ = …; without alpha the 32-bit store advances one byte less
				dst[o] = v & 0xff;
				dst[o + 1] = (v >>> 8) & 0xff;
				dst[o + 2] = (v >>> 16) & 0xff;
				if (bpp > 3) dst[o + 3] = (v >>> 24) & 0xff;
				o += hasalpha === false ? 3 : 4;
			}
			SDL.SDL_FreeFormat(pxfmt);

			const ret = SDL.SDL_UpdateTexture(this.texture, dest, this.conversionBuffer.pixels, sdlpitch);
			if (ret !== 0) {
				Log(LogLevel.ERROR, "SDL20Video", SDL.SDL_GetError());
			}
		} else {
			let ret = SDL.SDL_ConvertPixels(
				bufDest.w,
				bufDest.h,
				this.inputFormat,
				pixelBuf,
				pitch ?? sdlpitch,
				this.nativeFormat,
				this.conversionBuffer.pixels,
				sdlpitch,
			);
			if (ret === 0) {
				ret = SDL.SDL_UpdateTexture(this.texture, dest, this.conversionBuffer.pixels, sdlpitch);
			}

			if (ret !== 0) {
				Log(LogLevel.ERROR, "SDL20Video", SDL.SDL_GetError());
			}
		}
	}

	/** GetTexture (SDL20Video.h:201–204). */
	getTexture() {
		return this.texture;
	}
}

/** SDL20VideoDriver (SDL20Video.h:207). */
export class SDL20VideoDriver extends SDLVideoDriver {
	/** `static bool unitIsPixels` of ProcessEvent's wheel heuristic (SDL20Video.cpp:915). */
	static unitIsPixels = false;

	/** SDL20VideoDriver (SDL20Video.cpp:41–68). */
	constructor(sdl) {
		super(sdl);
		// BlitSpriteNativeClipped's stack SDL_Rects (SDL20Video.cpp:392–393), refilled per blit
		this.nativeRects = { src: { x: 0, y: 0, w: 0, h: 0 }, dst: { x: 0, y: 0, w: 0, h: 0 } };
		this.renderer = null;
		this.window = null;
		this.brightness = 1.0;
		this.contrast = 1.0;

		this.stencilAlphaBlender = SDL.SDL_ComposeCustomBlendMode(
			SDL.SDL_BLENDFACTOR_ZERO,
			SDL.SDL_BLENDFACTOR_ONE,
			SDL.SDL_BLENDOPERATION_ADD,
			SDL.SDL_BLENDFACTOR_ZERO,
			SDL.SDL_BLENDFACTOR_ONE_MINUS_SRC_ALPHA,
			SDL.SDL_BLENDOPERATION_ADD,
		);

		// Port addition (WALLMASK-1): takes the color away with the alpha
		this.stencilColorBlender = SDL.SDL_ComposeCustomBlendMode(
			SDL.SDL_BLENDFACTOR_ZERO,
			SDL.SDL_BLENDFACTOR_ONE_MINUS_SRC_ALPHA,
			SDL.SDL_BLENDOPERATION_ADD,
			SDL.SDL_BLENDFACTOR_ZERO,
			SDL.SDL_BLENDFACTOR_ONE_MINUS_SRC_ALPHA,
			SDL.SDL_BLENDOPERATION_ADD,
		);

		this.oneMinusDstBlender = SDL.SDL_ComposeCustomBlendMode(
			SDL.SDL_BLENDFACTOR_ONE_MINUS_DST_COLOR,
			SDL.SDL_BLENDFACTOR_ONE,
			SDL.SDL_BLENDOPERATION_ADD,
			SDL.SDL_BLENDFACTOR_ONE_MINUS_DST_COLOR,
			SDL.SDL_BLENDFACTOR_ONE,
			SDL.SDL_BLENDOPERATION_ADD,
		);

		this.dstBlender = SDL.SDL_ComposeCustomBlendMode(
			SDL.SDL_BLENDFACTOR_DST_COLOR,
			SDL.SDL_BLENDFACTOR_ONE,
			SDL.SDL_BLENDOPERATION_ADD,
			SDL.SDL_BLENDFACTOR_DST_COLOR,
			SDL.SDL_BLENDFACTOR_ONE,
			SDL.SDL_BLENDOPERATION_ADD,
		);

		this.srcBlender = SDL.SDL_ComposeCustomBlendMode(
			SDL.SDL_BLENDFACTOR_SRC_COLOR,
			SDL.SDL_BLENDFACTOR_ONE,
			SDL.SDL_BLENDOPERATION_ADD,
			SDL.SDL_BLENDFACTOR_SRC_COLOR,
			SDL.SDL_BLENDFACTOR_ONE,
			SDL.SDL_BLENDOPERATION_ADD,
		);

		const ver = {};
		SDL.SDL_GetVersion(ver);
		this.sdl2_runtime_version = SDL.SDL_VERSIONNUM(ver.major, ver.minor, ver.patch);

		this.gameController = null; // SDL20Video.h:218 SDL_GameController*
		this.dPadSoftKeyboard = new DPadSoftKeyboard(); // SDL20Video.h:219
		/** SDL20Video.h:225 `Size customFullscreenSize` — invalid until CalculateCustomFullscreen runs. */
		this.customFullscreenSize = new Size();
	}

	/** ~SDL20VideoDriver (SDL20Video.cpp:71–87). */
	dispose() {
		// we must release all buffers before SDL_DestroyRenderer
		this.scratchBuffer = null;
		this.destroyBuffers();
		SDL.SDL_DestroyRenderer(this.renderer);
		SDL.SDL_DestroyWindow(this.window);
		super.dispose();
	}

	/** Init (SDL20Video.cpp:90–112). */
	init() {
		const ret = super.init();

		if (!this.coreConfig().GamepadSupport) {
			Log(LogLevel.MESSAGE, "SDL2", "Gamepad support disabled via config (GamepadSupport=0)");
			return ret;
		}

		if (SDL.SDL_InitSubSystem(SDL.SDL_INIT_GAMECONTROLLER) === -1) {
			Log(LogLevel.ERROR, "SDL2", `InitSubSystem failed: ${SDL.SDL_GetError()}`);
			return ret;
		}

		for (let i = 0; i < SDL.SDL_NumJoysticks(); ++i) {
			if (SDL.SDL_IsGameController(i)) {
				this.gameController = SDL.SDL_GameControllerOpen(i);
				if (this.gameController != null) {
					break;
				}
			}
		}

		return ret;
	}

	/** SetWindowTitle (SDL20Video.h:240). */
	setWindowTitle(title) {
		SDL.SDL_SetWindowTitle(this.window, title);
	}

	/** CreateSDLDisplay (SDL20Video.cpp:116–263), OPENGL_BACKEND=None. */
	createSDLDisplay(title, vsync) {
		Log(LogLevel.MESSAGE, "SDL 2 Driver", "Creating display");
		SDL.SDL_SetHint(SDL.SDL_HINT_RENDER_SCALE_QUALITY, this.coreConfig().ScaleQuality);

		if (this.sdl2_runtime_version >= SDL.SDL_VERSIONNUM(2, 0, 10)) {
			SDL.SDL_SetHint(SDL.SDL_HINT_RENDER_BATCHING, "1");
		}

		const winFlags = SDL.SDL_WINDOW_SHOWN | SDL.SDL_WINDOW_RESIZABLE;

		this.window = SDL.SDL_CreateWindow(
			title,
			SDL.SDL_WINDOWPOS_CENTERED,
			SDL.SDL_WINDOWPOS_CENTERED,
			this.screenSize.w,
			this.screenSize.h,
			winFlags,
		);
		if (this.window === null) {
			Log(LogLevel.ERROR, "SDL 2 Driver", `couldn't create window: ${SDL.SDL_GetError()}`);
			return GEM_ERROR;
		}

		// SDL20Video.cpp:152–168 — the KMSDRM soft-fullscreen probe. On a slow device launched from a
		// TTY, SDL2 does EGL + KMS and a true fullscreen can be painfully slow at high resolutions, so
		// upstream measures the display once (a fullscreen attempt is what makes SDL learn its size)
		// and keeps a window at the same aspect instead. That needs `SDL_GetWindowWMInfo` to name the
		// backend: the SDL proxy reports a subsystem only when the host supplies `getWindowWMInfo`
		// (packages/sdl/src/index.js), so on the web this block is skipped exactly as SDL's own
		// SDL_FALSE would skip it.
		if (this.sdl2_runtime_version >= SDL.SDL_VERSIONNUM(2, 0, 16)) {
			const wmInfo = { subsystem: SDL.SDL_SYSWM_UNKNOWN };
			const infoResult = SDL.SDL_GetWindowWMInfo(this.window, wmInfo);
			if (infoResult && wmInfo.subsystem === SDL.SDL_SYSWM_KMSDRM) {
				const currentMode = {};

				// SDL won't know the display size until it has tried
				this.setFullscreenMode(true);
				if (SDL.SDL_GetCurrentDisplayMode(0, currentMode) === 0) {
					this.calculateCustomFullscreen(currentMode);
					Log(
						LogLevel.MESSAGE,
						"SDL2",
						`Will perform a soft-fullscreen to ${this.customFullscreenSize.w}x${this.customFullscreenSize.h}`,
					);
				}
				this.setFullscreenMode(false);
			}
		}

		let rendererFlags = SDL.SDL_RENDERER_TARGETTEXTURE | SDL.SDL_RENDERER_ACCELERATED;
		if (vsync) {
			rendererFlags |= SDL.SDL_RENDERER_PRESENTVSYNC;
		}

		this.renderer = SDL.SDL_CreateRenderer(this.window, -1, rendererFlags);

		// Deviation, ordering only (rule 12): upstream calls SDL_RenderSetLogicalSize and
		// SDL_GetRendererInfo *before* its null check (SDL20Video.cpp:199–209), which dereferences a
		// null renderer on failure. The port checks the renderer first and then does the same two
		// calls, so the successful path is identical and the failing one is a logged error.
		if (this.renderer === null) {
			Log(LogLevel.ERROR, "SDL 2 Driver", `couldnt create renderer: ${SDL.SDL_GetError()}`);
			return GEM_ERROR;
		}

		// we set logical size so that platforms where the window can be a different size then requested
		// function properly.
		SDL.SDL_RenderSetLogicalSize(this.renderer, this.screenSize.w, this.screenSize.h);

		const info = {};
		SDL.SDL_GetRendererInfo(this.renderer, info);
		Log(LogLevel.DEBUG, "SDL20Video", `Renderer: ${info.name}`);

		if (SDL.SDL_GetNumVideoDisplays() > 1) {
			Log(
				LogLevel.WARNING,
				"SDL 2",
				"More than one display reported, possibly reporting wrong refresh rate.",
			);
		}

		const dm = {};
		const displayModeResult = SDL.SDL_GetCurrentDisplayMode(0, dm);
		if (displayModeResult !== 0 || dm.refresh_rate === 0) {
			Log(LogLevel.WARNING, "SDL 2", "Unable to fetch refresh rate.");
			return 0;
		}

		this.refreshRate = dm.refresh_rate;

		SDL.SDL_StopTextInput(); // for some reason this is enabled from start

		return GEM_OK;
	}

	/** NewVideoBuffer (SDL20Video.cpp:282–295). */
	newVideoBuffer(r, fmt) {
		const format = SDLPixelFormatFromBufferFormat(fmt, this.renderer);
		if (format === SDL.SDL_PIXELFORMAT_UNKNOWN) {
			// Port addition (rule 12): upstream returns nullptr silently.
			Log(LogLevel.ERROR, "SDL 2", `NewVideoBuffer: no SDL format for buffer format ${fmt}`);
			return null;
		}

		const tex = SDL.SDL_CreateTexture(
			this.renderer,
			format,
			SDL.SDL_TEXTUREACCESS_TARGET,
			r.w,
			r.h,
		);
		if (tex === null) {
			Log(LogLevel.ERROR, "SDL 2", SDL.SDL_GetError());
			return null;
		}
		return new SDLTextureVideoBuffer(r.origin, tex, fmt, this.renderer);
	}

	/** DestroyBuffer's VideoBufferPtr release — the shared_ptr deleter. */
	destroyVideoBuffer(buffer) {
		buffer?.dispose?.();
	}

	/** SwapBuffers (SDL20Video.cpp:297–331). */
	swapBuffersImp(buffers) {
		SDL.SDL_SetRenderTarget(this.renderer, null);
		SDL.SDL_SetRenderDrawColor(this.renderer, 0, 0, 0, SDL.SDL_ALPHA_OPAQUE);
		SDL.SDL_RenderClear(this.renderer);

		for (const it of buffers) {
			it.renderOnDisplay(this.renderer);
		}

		SDL.SDL_RenderPresent(this.renderer);
	}

	/** GetMilliseconds (globals.h) — the platform clock, through SDL_GetTicks. */
	getMilliseconds() {
		return SDL.SDL_GetTicks64();
	}

	/** ScratchBuffer (SDL20Video.cpp:328–332). */
	ScratchBuffer() {
		return this.scratchBuffer.getTexture();
	}

	/** CurrentRenderBuffer (SDL20Video.cpp:334–338). */
	CurrentRenderBuffer() {
		return this.drawingBuffer.getTexture();
	}

	/** CurrentStencilBuffer (SDL20Video.cpp:340–344). */
	CurrentStencilBuffer() {
		return this.stencilBuffer.getTexture();
	}

	/** UpdateRenderTarget (SDL20Video.cpp:346–380). */
	updateRenderTarget(color = null, flags = BlitFlags.NONE) {
		// TODO: add support for BlitFlags::HALFTRANS, BlitFlags::COLOR_MOD, and others (no use for them ATM)

		const target = this.CurrentRenderBuffer();

		const ret = SDL.SDL_SetRenderTarget(this.renderer, target);
		if (ret !== 0) {
			Log(LogLevel.ERROR, "SDLVideo", SDL.SDL_GetError());
			return ret;
		}

		if (this.screenClip.w === this.screenSize.w && this.screenClip.h === this.screenSize.h) {
			// Some SDL backends complain on having a clip rect of the entire renderer size
			SDL.SDL_RenderSetClipRect(this.renderer, null);
		} else {
			SDL.SDL_RenderSetClipRect(this.renderer, RectFromRegion(this.screenClip));
		}

		if (color) {
			if (flags & BlitFlags.BLENDED) {
				SDL.SDL_SetRenderDrawBlendMode(this.renderer, SDL.SDL_BLENDMODE_BLEND);
			} else if (flags & BlitFlags.MOD) {
				SDL.SDL_SetRenderDrawBlendMode(this.renderer, SDL.SDL_BLENDMODE_MOD);
			} else {
				SDL.SDL_SetRenderDrawBlendMode(this.renderer, SDL.SDL_BLENDMODE_NONE);
			}

			return SDL.SDL_SetRenderDrawColor(this.renderer, color.r, color.g, color.b, color.a);
		}

		return 0;
	}

	/**
	 * BlitSpriteNativeClipped — both overloads: the sprite one (SDL20Video.cpp:386–391)
	 * and the SDL_Texture one (:393–442, non-GL branch).
	 */
	blitSpriteNativeClipped(spr, src, dst, flagsIn = BlitFlags.NONE, tint = null) {
		let flags = flagsIn;
		let texSprite = spr;
		if (!(spr instanceof SDL.SDL_Texture)) {
			const native = SDLTextureSprite2D.forSprite(spr);
			if (!native) return;
			flags &= ~native.prepareForRendering(flags, tint);
			texSprite = native.getTexture(this.renderer);
		}

		// stack SDL_Rects upstream (:392–393): the driver's own pair, refilled per blit. SDL copies
		// rect values it keeps (SDL_RenderCopyEx goes through the renderer's scratch), and the
		// stencil branch copies drect before shifting it (ALC-5 A5-5).
		const srect = rectInto(this.nativeRects.src, src);
		const drect = rectInto(this.nativeRects.dst, dst);

		// Port addition (WALLMASK-1): a sprite that meets no wall needs no mask, and looks the same without.
		if (flags & BlitFlags.STENCIL_MASK && !this.stencilBuffer.covers(drect))
			flags &= ~BlitFlags.STENCIL_MASK;

		let ret = 0;
		if (flags & BlitFlags.STENCIL_MASK) {
			// Port deviation (rule 25; WALLMASK-1): SDL20Video.cpp:402–433 clears a segment of the scratchpad,
			// blends the sprite into it and blends that onto the screen. So see-through art was weakened by its
			// own alpha twice, light that takes the ground's color (DST) met black and vanished, SRC light was
			// squared twice, and no light was hidden, because only alpha was masked. Here the sprite is copied as it
			// is, which overwrites the segment and needs no clearing, masked, and blended once, onto the screen.
			SDL.SDL_SetRenderTarget(this.renderer, this.ScratchBuffer());

			const stencilTex = this.CurrentStencilBuffer();
			// these blend by color alone, so the wall must take color away
			const byColor = flags & (BlitFlags.SRC | BlitFlags.DST | BlitFlags.ONE_MINUS_DST);
			SDL.SDL_SetTextureBlendMode(
				stencilTex,
				byColor ? this.stencilColorBlender : this.stencilAlphaBlender,
			);
			this.renderCopyShaded(texSprite, srect, drect, flags & ~OWN_BLEND, tint);
			const stencilRect = { ...drect };
			stencilRect.x -= this.stencilBuffer.origin().x;
			stencilRect.y -= this.stencilBuffer.origin().y;
			SDL.SDL_RenderCopy(this.renderer, stencilTex, stencilRect, drect);

			// Port deviation (rule 25; MASKALPHA-1): SDL20Video.cpp:420–429 sets the scratchpad's alpha only for a
			// transparent sprite and never sets it back, so after one half-transparent creature behind a wall
			// every creature behind a wall was as transparent.
			let alpha = flags & BlitFlags.ALPHA_MOD ? tint.a : SDL.SDL_ALPHA_OPAQUE;
			if (flags & BlitFlags.HALFTRANS) alpha = Math.trunc(alpha / 2);
			SDL.SDL_SetTextureAlphaMod(this.ScratchBuffer(), alpha);
			SDL.SDL_SetRenderTarget(this.renderer, this.CurrentRenderBuffer());
			this.setTextureBlendMode(this.ScratchBuffer(), flags);
			ret = SDL.SDL_RenderCopy(this.renderer, this.ScratchBuffer(), drect, drect);
		} else {
			this.updateRenderTarget();
			ret = this.renderCopyShaded(texSprite, srect, drect, flags, tint);
		}

		if (ret !== 0) {
			Log(LogLevel.ERROR, "SDLVideo", SDL.SDL_GetError());
		}
	}

	/** BlitVideoBuffer (SDL20Video.cpp:444–453). */
	blitVideoBuffer(buf, p, flags, tint = NO_TINT) {
		const tex = buf.getTexture();
		const r = buf.getRect();
		const origin = new Point(r.x + p.x, r.y + p.y);

		const srect = new Region(0, 0, r.w, r.h);
		const drect = new Region(origin.x, origin.y, r.w, r.h);
		this.blitSpriteNativeClipped(tex, srect, drect, flags, tint);
	}

	/** BlitVideoBufferScaled — host seam (header): src rect scaled onto dst rect. */
	blitVideoBufferScaled(buf, src, dst, flags = BlitFlags.NONE, tint = NO_TINT) {
		this.blitSpriteNativeClipped(buf.getTexture(), src, dst, flags, tint);
	}

	/** BlitVideoBufferFully (SDL20Video.cpp:455–459). */
	blitVideoBufferFully(buf, flags, tint = NO_TINT) {
		const tex = buf.getTexture();
		this.blitSpriteNativeClipped(tex, buf.getRect(), this.drawingBuffer.getRect(), flags, tint);
	}

	/** RenderCopyShaded (SDL20Video.cpp:461–589), non-GL branch. */
	renderCopyShaded(texture, srcrect, dstrect, flags, tint = null) {
		let alpha = SDL.SDL_ALPHA_OPAQUE;
		if (flags & BlitFlags.ALPHA_MOD) {
			alpha = tint.a;
		}

		if (flags & BlitFlags.HALFTRANS) {
			alpha = Math.trunc(alpha / 2);
		}

		SDL.SDL_SetTextureAlphaMod(texture, alpha);

		if (flags & BlitFlags.COLOR_MOD) {
			SDL.SDL_SetTextureColorMod(texture, tint.r, tint.g, tint.b);
		} else {
			SDL.SDL_SetTextureColorMod(texture, 0xff, 0xff, 0xff);
		}

		this.setTextureBlendMode(texture, flags);

		let flipflags = flags & BlitFlags.MIRRORY ? SDL.SDL_FLIP_VERTICAL : SDL.SDL_FLIP_NONE;
		flipflags =
			flipflags | (flags & BlitFlags.MIRRORX ? SDL.SDL_FLIP_HORIZONTAL : SDL.SDL_FLIP_NONE);

		return SDL.SDL_RenderCopyEx(this.renderer, texture, srcrect, dstrect, 0.0, null, flipflags);
	}

	/** SetTextureBlendMode (SDL20Video.cpp:591–612). */
	setTextureBlendMode(texture, flags) {
		if (flags & BlitFlags.ADD) {
			SDL.SDL_SetTextureBlendMode(texture, SDL.SDL_BLENDMODE_ADD);
		} else if (flags & BlitFlags.MOD) {
			SDL.SDL_SetTextureBlendMode(texture, SDL.SDL_BLENDMODE_MOD);
		} else if (flags & BlitFlags.MUL) {
			SDL.SDL_SetTextureBlendMode(texture, SDL.SDL_BLENDMODE_MUL);
		} else if (flags & BlitFlags.SRC) {
			SDL.SDL_SetTextureBlendMode(texture, this.srcBlender);
		} else if (flags & BlitFlags.ONE_MINUS_DST) {
			SDL.SDL_SetTextureBlendMode(texture, this.oneMinusDstBlender);
		} else if (flags & BlitFlags.DST) {
			SDL.SDL_SetTextureBlendMode(texture, this.dstBlender);
		} else if (flags & (BlitFlags.BLENDED | BlitFlags.HALFTRANS)) {
			SDL.SDL_SetTextureBlendMode(texture, SDL.SDL_BLENDMODE_BLEND);
		} else {
			SDL.SDL_SetTextureBlendMode(texture, SDL.SDL_BLENDMODE_NONE);
		}
	}

	/** DrawRawGeometry (SDL20Video.cpp:614–650). `vertices` are x,y floats. */
	drawRawGeometry(vertices, colors, blitFlags) {
		if (blitFlags & BlitFlags.BLENDED) {
			SDL.SDL_SetRenderDrawBlendMode(this.renderer, SDL.SDL_BLENDMODE_BLEND);
		}

		SDL.SDL_RenderGeometryRaw(
			this.renderer,
			null,
			vertices,
			2 * 4,
			colors,
			4,
			null,
			0,
			vertices.length / 2,
			null,
			0,
			0,
		);
	}

	/** DrawPointsImp (SDL20Video.cpp:652–655). */
	drawPointsImp(points, color, flags) {
		this.drawSDLPoints(points, color, flags);
	}

	/** DrawSDLPoints (SDL20Video.cpp:657–664). */
	drawSDLPoints(points, color, flags = BlitFlags.NONE) {
		if (points.length === 0) {
			return;
		}
		this.updateRenderTarget(color, flags);
		SDL.SDL_RenderDrawPoints(this.renderer, points);
	}

	/** DrawPointImp (SDL20Video.cpp:666–670). */
	drawPointImp(p, color, flags) {
		this.updateRenderTarget(color, flags);
		SDL.SDL_RenderDrawPoint(this.renderer, p.x, p.y);
	}

	/** DrawLinesImp (SDL20Video.cpp:672–675). */
	drawLinesImp(points, color, flags) {
		this.drawSDLLines(points, color, flags);
	}

	/** DrawSDLLines (SDL20Video.cpp:677–684). */
	drawSDLLines(points, color, flags = BlitFlags.NONE) {
		if (points.length === 0) {
			return;
		}
		this.updateRenderTarget(color, flags);
		SDL.SDL_RenderDrawLines(this.renderer, points);
	}

	/** DrawLineImp (SDL20Video.cpp:686–690). */
	drawLineImp(p1, p2, color, flags) {
		this.updateRenderTarget(color, flags);
		SDL.SDL_RenderDrawLine(this.renderer, p1.x, p1.y, p2.x, p2.y);
	}

	/** DrawRectImp (SDL20Video.cpp:692–700). */
	drawRectImp(rgn, color, fill, flags) {
		this.updateRenderTarget(color, flags);
		if (fill) {
			SDL.SDL_RenderFillRect(this.renderer, RectFromRegion(rgn));
		} else {
			SDL.SDL_RenderDrawRect(this.renderer, RectFromRegion(rgn));
		}
	}

	/** DrawPolygonImp (SDL20Video.cpp:702–731). Raster rows are BBox-relative spans. */
	drawPolygonImp(poly, origin, color, fill, flags) {
		if (fill) {
			this.updateRenderTarget(color, flags);

			const rows = poly.rasterData ?? [];
			for (let y = 0; y < rows.length; y++) {
				for (const segment of rows[y]) {
					// SDL_RenderDrawLines actually is for drawing polygons so it is, ironically, not what we want
					// when drawing the "rasterized" data.
					const p1 = new Point(segment.start + origin.x, y + origin.y);
					const p2 = new Point(segment.end + origin.x, y + origin.y);
					SDL.SDL_RenderDrawLine(this.renderer, p1.x, p1.y, p2.x, p2.y);
				}
			}
		} else {
			const count = poly.vertices.length;
			const points = new Array(count + 1);
			let i = 0;
			for (; i < count; ++i) {
				const v = poly.vertices[i];
				points[i] = { x: v.x - poly.BBox.x + origin.x, y: v.y - poly.BBox.y + origin.y };
			}

			// close the polygon with first point
			points[i] = points[0];

			this.drawSDLLines(points, color, flags);
		}
	}

	/** GetScreenshot (SDL20Video.cpp:733–755). */
	getScreenshot(r, buf = null) {
		const rect = RectFromRegion(r);

		const Width = r.w ? r.w : this.screenSize.w;
		const Height = r.h ? r.h : this.screenSize.h;

		const fmt = new PixelFormat(3, 0x00ff0000, 0x0000ff00, 0x000000ff, 0);
		const screenshot = new SDLTextureSprite2D(new Region(0, 0, Width, Height), null, fmt);

		const target = SDL.SDL_GetRenderTarget(this.renderer);
		if (buf) {
			const texture = buf.getTexture();
			SDL.SDL_SetRenderTarget(this.renderer, texture);
		} else {
			SDL.SDL_SetRenderTarget(this.renderer, null);
		}

		const surface = screenshot.getSurface();
		SDL.SDL_RenderReadPixels(
			this.renderer,
			rect,
			SDL.SDL_PIXELFORMAT_BGR24,
			surface.pixels,
			surface.pitch,
		);

		SDL.SDL_SetRenderTarget(this.renderer, target);

		return screenshot;
	}

	/** ProcessControllerEvent (SDL20Video.cpp:788–871) — ported r1337. Handles the
	 * controller device add/remove, axis motion through gamepadControl, and the
	 * d-pad soft keyboard while text input is active; other buttons dispatch a
	 * ControllerButton event. Returns whether the event was consumed. */
	processControllerEvent(event) {
		let processed = true;
		switch (event.type) {
			case SDL.SDL_CONTROLLERDEVICEREMOVED:
				if (this.gameController != null) {
					const removed = SDL.SDL_GameControllerFromInstanceID(event.jdevice.which);
					if (removed === this.gameController) {
						SDL.SDL_GameControllerClose(this.gameController);
						this.gameController = null;
					}
				}
				break;
			case SDL.SDL_CONTROLLERDEVICEADDED:
				// I guess we assume that if you plug in a device while play that is the one to use?
				if (this.gameController == null) {
					this.gameController = SDL.SDL_GameControllerOpen(event.jdevice.which);
				}
				break;
			case SDL.SDL_CONTROLLERAXISMOTION:
				this.gamepadControl.handleAxisEvent(event.caxis.axis, event.caxis.value);
				break;
			case SDL.SDL_CONTROLLERBUTTONDOWN:
			case SDL.SDL_CONTROLLERBUTTONUP: {
				if (this.inTextInput() && event.type === SDL.SDL_CONTROLLERBUTTONDOWN) {
					const bsp = EventMgr.createKeyEvent(GEM_KEY.BACKSPACE, true); // GEM_BACKSP
					switch (event.cbutton.button) {
						case SDL.SDL_CONTROLLER_BUTTON_DPAD_LEFT:
							this.dPadSoftKeyboard.removeCharacter();
							this.EvntManager.dispatchEvent(bsp);
							break;
						case SDL.SDL_CONTROLLER_BUTTON_DPAD_RIGHT:
							this.dPadSoftKeyboard.addCharacter();
							this.EvntManager.dispatchEvent(this.dPadSoftKeyboard.getTextEvent());
							break;
						case SDL.SDL_CONTROLLER_BUTTON_DPAD_DOWN:
							this.dPadSoftKeyboard.nextCharacter();
							this.EvntManager.dispatchEvent(bsp);
							this.EvntManager.dispatchEvent(this.dPadSoftKeyboard.getTextEvent());
							break;
						case SDL.SDL_CONTROLLER_BUTTON_DPAD_UP:
							this.dPadSoftKeyboard.previousCharacter();
							this.EvntManager.dispatchEvent(bsp);
							this.EvntManager.dispatchEvent(this.dPadSoftKeyboard.getTextEvent());
							break;
						case SDL.SDL_CONTROLLER_BUTTON_LEFTSHOULDER:
						case SDL.SDL_CONTROLLER_BUTTON_RIGHTSHOULDER:
							this.dPadSoftKeyboard.toggleUppercase();
							this.EvntManager.dispatchEvent(bsp);
							this.EvntManager.dispatchEvent(this.dPadSoftKeyboard.getTextEvent());
							break;
						default:
							processed = false;
							break;
					}
				} else {
					processed = false;
				}
				if (!processed) {
					const down = event.type === SDL.SDL_CONTROLLERBUTTONDOWN;
					const e2 = EventMgr.createControllerButtonEvent(event.cbutton.button, down);
					this.EvntManager.dispatchEvent(e2);
				}
				processed = true;
				break;
			}
			default:
				processed = false;
				break;
		}
		return processed;
	}

	/** GetTouchFingers (SDL20Video.cpp:759–784) — ported r1338. Fills `fingers` with up to
	 * FINGER_MAX {id,x,y,deltaX,deltaY} entries (screen pixels; deltas vs FingerState). */
	getTouchFingers(fingers, device) {
		const numf = SDL.SDL_GetNumTouchFingers(device);
		for (let i = 0; i < numf; i++) {
			const finger = SDL.SDL_GetTouchFinger(device, i);
			if (!finger) continue; // upstream asserts; rule-12 skip
			fingers[i] = fingers[i] ?? {};
			fingers[i].id = finger.id;
			fingers[i].x = floatToInt(finger.x * this.screenSize.w); // int fields (EventMgr.h:99)
			fingers[i].y = floatToInt(finger.y * this.screenSize.h);
			fingers[i].deltaX = 0; // upstream zero-inits the fingers array
			fingers[i].deltaY = 0;
			const current = fingerState(finger.id);
			if (current) {
				fingers[i].deltaX = fingers[i].x - current.x;
				fingers[i].deltaY = fingers[i].y - current.y;
			}
		}
		return numf;
	}

	/** ProcessEvent (SDL20Video.cpp:864–1061). */
	processEvent(event) {
		const modstate = GetModState(SDL.SDL_GetModState()); // :839
		let e;

		// `core->config.GamepadSupport && ProcessControllerEvent(event)` (:842–844)
		if (this.coreConfig().GamepadSupport && this.processControllerEvent(event)) {
			return GEM_OK;
		}

		switch (event.type) {
			case SDL.SDL_CONTROLLERDEVICEREMOVED:
			case SDL.SDL_CONTROLLERDEVICEADDED:
			case SDL.SDL_CONTROLLERAXISMOTION:
			case SDL.SDL_CONTROLLERBUTTONDOWN:
			case SDL.SDL_CONTROLLERBUTTONUP:
				// ignore, handled in ProcessControllerEvent when needed (:874–880)
				break;
			// FINGERDOWN shares FINGERUP's body (SDL20Video.cpp:884); the two labels are
			// adjacent, so this is a label pair, not a fallthrough clause — the suppression
			// comment this code carried was unused, and biome reports an unused suppression
			// as an error (r2202).
			case SDL.SDL_FINGERDOWN:
			case SDL.SDL_FINGERUP: {
				// :884–896
				const fingers = [{}];
				// float * int stored into ScreenEvent's int fields (EventMgr.h:99–100)
				fingers[0].x = floatToInt(event.tfinger.x * this.screenSize.w);
				fingers[0].y = floatToInt(event.tfinger.y * this.screenSize.h);
				fingers[0].deltaX = floatToInt(event.tfinger.dx * this.screenSize.w);
				fingers[0].deltaY = floatToInt(event.tfinger.dy * this.screenSize.h);
				fingers[0].id = event.tfinger.fingerId;
				e = EventMgr.createTouchEvent(
					fingers,
					1,
					event.type === SDL.SDL_FINGERDOWN,
					event.tfinger.pressure,
				);
				e.mod = modstate;
				this.EvntManager.dispatchEvent(e);
				break;
			}
			// For swipes only. Gestures requiring pinch or rotate need to use SDL_MULTIGESTURE or SDL_DOLLARGESTURE
			case SDL.SDL_FINGERMOTION: {
				// :889–901
				const fingers = new Array(FINGER_MAX).fill(null);
				const numf = this.getTouchFingers(fingers, event.mgesture.touchId);
				const touch = EventMgr.createTouchEvent(fingers, numf, true, event.tfinger.pressure);
				// TODO: it may make more sense to calculate a pinch/rotation from screen center?
				e = EventMgr.createTouchGesture(touch, 0.0, 0.0);
				e.mod = modstate;
				this.EvntManager.dispatchEvent(e);
				break;
			}
			case SDL.SDL_DOLLARGESTURE:
				// TODO: this could be useful for predefining gestures
				break;
			case SDL.SDL_MULTIGESTURE: {
				// use this for pinch or rotate gestures. see also SDL_DOLLARGESTURE (:902–916)
				const fingers = new Array(FINGER_MAX).fill(null);
				const numf = this.getTouchFingers(fingers, event.mgesture.touchId);
				// TODO: it may make more sense to calculate the pressure as an avg?
				const touch = EventMgr.createTouchEvent(fingers, numf, true, 0.0);
				e = EventMgr.createTouchGesture(touch, event.mgesture.dTheta, event.mgesture.dDist);
				if (e.deltaX !== 0 || e.deltaY !== 0) {
					e.mod = modstate;
					this.EvntManager.dispatchEvent(e);
				}
				break;
			}
			case SDL.SDL_MOUSEWHEEL:
				{
					if (SDL.SDL_TOUCH_MOUSEID === event.wheel.which) {
						break;
					}

					// HACK: some mouse devices report the delta in pixels, but others (like regular mouse wheels) are going to be in "clicks"
					// there is no good way to find which is the case so heuristically we will just switch if we see a delta larger than one
					if (event.wheel.y > 1 || event.wheel.x > 1) {
						SDL20VideoDriver.unitIsPixels = true;
					}

					const speed = SDL20VideoDriver.unitIsPixels ? 1 : getMouseScrollSpeed();
					if (SDL.SDL_GetModState() & SDL.KMOD_SHIFT) {
						e = EventMgr.createMouseWheelEvent(
							new Point(event.wheel.y * speed, event.wheel.x * speed),
						);
					} else {
						e = EventMgr.createMouseWheelEvent(
							new Point(event.wheel.x * speed, event.wheel.y * speed),
						);
					}

					this.EvntManager.dispatchEvent(e);
				}
				break;
			/* not user input events */
			case SDL.SDL_TEXTINPUT:
				e = EventMgr.createTextEvent(event.text.text);
				this.EvntManager.dispatchEvent(e);
				break;
			// TODO: these events will be sent by the D3D renderer and we will need to handle them
			case SDL.SDL_RENDER_DEVICE_RESET:
			// TODO: must destroy all SDLTextureSprite2D textures
			// fallthrough
			case SDL.SDL_APP_DIDENTERFOREGROUND:
			case SDL.SDL_RENDER_TARGETS_RESET:
				e = EventMgr.createRedrawRequestEvent();
				this.EvntManager.dispatchEvent(e);
				break;
			case SDL.SDL_WINDOWEVENT: //SDL 1.2
				switch (event.window.event) {
					case SDL.SDL_WINDOWEVENT_LEAVE:
						if (this.coreConfig().GUIEnhancements & 8) this.DisableGameControl(true);
						break;
					case SDL.SDL_WINDOWEVENT_ENTER:
						if (this.coreConfig().GUIEnhancements & 8) this.DisableGameControl(false);
						break;
					case SDL.SDL_WINDOWEVENT_MINIMIZED: //SDL 1.3
						// We pause the game and audio when the window is minimized.
						if (this.touchInputEnabled()) {
							this.coreCall("pauseMusic"); //this is for ANDROID mostly
							this.coreCall("setPause", true);
						}
						break;
					case SDL.SDL_WINDOWEVENT_RESTORED: //SDL 1.3
						this.coreCall("resumeMusic"); //this is for ANDROID mostly
						break;
					case SDL.SDL_WINDOWEVENT_SIZE_CHANGED: // SDL20Video.cpp:988–992
						if (this.textInputRegion && !this.textInputRegion.size.isInvalid())
							this.setTextInputRegion(this.textInputRegion);
						break;
					default:
						break;
				}
				break;

			// conditionally handle mouse events
			// discard them if they are produced by touch events
			// do NOT discard mouse wheel events
			case SDL.SDL_MOUSEMOTION:
			case SDL.SDL_MOUSEBUTTONDOWN:
			case SDL.SDL_MOUSEBUTTONUP:
				if (event.button.which === SDL.SDL_TOUCH_MOUSEID) {
					// ignoring mouse events from touch devices
					// because we handle touch input at the view level
					break;
				}
				/**
				 * As being SDL2-only, try to query the clipboard state to
				 * paste when middle clicking the mouse.
				 */
				if (
					event.button.button === SDL.SDL_BUTTON_MIDDLE &&
					event.type === SDL.SDL_MOUSEBUTTONDOWN &&
					SDL.SDL_HasClipboardText()
				) {
					const pasteValue = SDL.SDL_GetClipboardText();

					if (pasteValue) {
						e = EventMgr.createTextEvent(pasteValue);
						this.EvntManager.dispatchEvent(e);
						SDL.SDL_free(pasteValue);
					}
				}
				// we do not want these events to cascade down to SDL_KEYDOWN, so we return here instead of at default .
				return super.processEvent(event);
			case SDL.SDL_KEYDOWN:
				if (SDL.SDL_GetModState() & SDL.KMOD_CTRL) {
					switch (event.key.keysym.sym) {
						case SDL.SDLK_v:
							if (SDL.SDL_HasClipboardText()) {
								const text = SDL.SDL_GetClipboardText();
								e = EventMgr.createTextEvent(text);
								SDL.SDL_free(text);
								this.EvntManager.dispatchEvent(e);
								return GEM_OK;
							}
							break;
						default:
							break;
					}
				}
				return super.processEvent(event);
			default:
				return super.processEvent(event);
		}
		return GEM_OK;
	}

	/** StopTextInput (SDL20Video.cpp:1063–1067) — stops the D-pad soft keyboard too. */
	stopTextInput() {
		SDL.SDL_StopTextInput();
	}

	/** SetTextInputRegion (SDL20Video.cpp:1069–1085) */
	setTextInputRegion(region) {
		const rect = RectFromRegion(region);
		this.textInputRegion = new Region(rect.x, rect.y, rect.w, rect.h);
		const target = SDL.SDL_GetRenderTarget(this.renderer);
		SDL.SDL_SetRenderTarget(this.renderer, null);
		const origin = SDL.SDL_RenderLogicalToWindow(this.renderer, rect.x, rect.y);
		const end = SDL.SDL_RenderLogicalToWindow(this.renderer, rect.x + rect.w, rect.y + rect.h);
		SDL.SDL_SetRenderTarget(this.renderer, target);
		SDL.SDL_SetTextInputRect({ ...origin, w: end.x - origin.x, h: end.y - origin.y });
	}
	/** StartTextInput (SDL20Video.cpp:1087–1093). */
	startTextInput() {
		SDL.SDL_StartTextInput();
	}

	/** InTextInput (SDL20Video.cpp:1095–1098). */
	inTextInput() {
		return Boolean(SDL.SDL_IsTextInputActive());
	}

	/** TouchInputEnabled (SDL20Video.cpp:1100–1104). */
	touchInputEnabled() {
		return SDL.SDL_GetNumTouchDevices() > 0;
	}

	/** CanDrawRawGeometry (SDL20Video.cpp:1106–1113). */
	canDrawRawGeometry() {
		return SDL.SDL_VERSION_ATLEAST(2, 0, 18);
	}

	/** SetGamma (SDL20Video.cpp:1115–1120) — consumed only by the GL shader upstream. */
	setGamma(newBrightness, newContrast) {
		// Steps chosen empirically to give ranges close to originals.
		this.brightness = 1.0 + newBrightness * 0.0015;
		this.contrast = 1.0 + newContrast * 0.05;
	}

	/**
	 * CalculateCustomFullscreen (SDL20Video.cpp:261–279) — the KMSDRM soft-fullscreen size: keep the
	 * game's height and take the width the display's aspect ratio implies, rounded up to an even number.
	 * Upstream calls it from CreateSDLDisplay's KMSDRM probe (:156–168), which this port cannot reach
	 * (the SDL proxy's `SDL_GetWindowWMInfo` never reports KMSDRM), but the arithmetic and the
	 * `SetFullscreenMode` branch it feeds are ported so a host that does report it behaves identically.
	 * @param {{w: number, h: number}} mode the current display mode
	 */
	calculateCustomFullscreen(mode) {
		// Only cover the case when screen is larger than the actual game window
		if (!(mode.w >= this.screenSize.w && mode.h >= this.screenSize.h)) return;
		// Only cover the case when width and height have the same alignment in both cases
		if (!(Math.trunc(mode.w / mode.h) > 0 && Math.trunc(this.screenSize.w / this.screenSize.h) > 0))
			return;
		// e.g. display is 1920x1080, game is 1024x768 -> fullscreen window 1366x768
		let width = Math.trunc((mode.w * this.screenSize.h) / mode.h); // C int division
		if (width % 2 !== 0) width += 1;
		this.customFullscreenSize = new Size(width, this.screenSize.h);
	}

	/** SetFullscreenMode (SDL20Video.cpp:1122–1187) — desktop fullscreen, or the custom soft-fullscreen
	 * size once CalculateCustomFullscreen has set one. */
	setFullscreenMode(set) {
		if (this.customFullscreenSize.isInvalid()) {
			let flags = 0;
			if (set) {
				flags = SDL.SDL_WINDOW_FULLSCREEN_DESKTOP | SDL.SDL_WINDOW_BORDERLESS;
			}
			if (SDL.SDL_SetWindowFullscreen(this.window, flags) === GEM_OK) {
				this.fullscreen = set;
				return true;
			}
			return false;
		}
		SDL.SDL_SetWindowFullscreen(this.window, 0);
		if (set) {
			SDL.SDL_SetWindowSize(this.window, this.customFullscreenSize.w, this.customFullscreenSize.h);
		} else {
			SDL.SDL_SetWindowSize(this.window, this.screenSize.w, this.screenSize.h);
		}
		this.fullscreen = set;
		return true;
	}

	/** ToggleGrabInput (SDL20Video.cpp:1188–1193). */
	toggleGrabInput() {
		const isGrabbed = SDL.SDL_GetWindowGrab(this.window);
		SDL.SDL_SetWindowGrab(this.window, !isGrabbed);
		return isGrabbed !== SDL.SDL_GetWindowGrab(this.window);
	}

	/** CaptureMouse (SDL20Video.cpp:1195–1198). */
	captureMouse(enabled) {
		SDL.SDL_CaptureMouse(Boolean(enabled));
	}
}
