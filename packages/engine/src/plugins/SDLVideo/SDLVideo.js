// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/SDLVideo/SDLVideo.cpp plugins/SDLVideo/SDLVideo.h
// Purpose: SDLVideo implementation for resource or engine plugin behavior.
// Readiness: 90% (partial)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful port of plugins/SDLVideo/SDLVideo.{h,cpp} (SDLVideoDriver), SDL 2 branch,
// against the injected SDL API (./SDL.js). SDLVideoDriver is a Video subclass, as
// upstream: the driver methods are its own; Video's service seams resolve to them.
//
// `core->` state the driver cannot reach as a module goes through the `core` seam object
// the host installs (driver.core): getGameControl(), getMoviePlayer(), askAndExit(),
// pauseMusic(), resumeMusic(), setPause(on), config {GamepadSupport, GUIEnhancements}.
// The Interface functions themselves (InCutSceneMode, PlayingMovie, DisableGameControl,
// GetDictionary, IsFreezed, IsConsoleWindowOpen, GetMouseScrollSpeed) are Interface.js.
//
// GamepadControl (SDLVideo.h:73) is ported and driven by ProcessControllerEvent
// (SDL20Video.cpp:777–860) plus ProcessAxisMotion (SDLVideo.cpp:274–342), called
// from pollEvents when SDL_NumJoysticks() > 0 (:45–47).

import { GEM_ERROR, GEM_OK } from "@gemrb-js/formats/core/errors.js";
import { plotCircle, plotEllipse } from "@gemrb-js/formats/core/Geometry.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Color, ColorBlack } from "@gemrb-js/formats/core/RGBAColor.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { decodeRLEData } from "@gemrb-js/formats/core/Video/RLE.js";
import { EventMgr, GEM_KEY, gemFunctionX } from "../../core/GUI/EventMgr.js";
import {
	disableGameControl,
	getDictionary,
	inCutSceneMode,
	isConsoleWindowOpen,
	isFreezed,
	playingMovie,
} from "../../core/Interface.js";
import { BufferFormat, Video } from "../../core/Video/Video.js";
import { GamepadControl } from "./GamepadControl.js";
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

/** TranslateKeycode (SDLVideo.cpp:57–129). */
export function TranslateKeycode(sym) {
	switch (sym) {
		case SDL.SDLK_ESCAPE:
			return GEM_KEY.ESCAPE;
		case SDL.SDLK_END:
		case SDL.SDLK_KP_1:
			return GEM_KEY.END;
		case SDL.SDLK_HOME:
		case SDL.SDLK_KP_7:
			return GEM_KEY.HOME;
		case SDL.SDLK_UP:
		case SDL.SDLK_KP_8:
			return GEM_KEY.UP;
		case SDL.SDLK_DOWN:
		case SDL.SDLK_KP_2:
			return GEM_KEY.DOWN;
		case SDL.SDLK_LEFT:
		case SDL.SDLK_KP_4:
			return GEM_KEY.LEFT;
		case SDL.SDLK_RIGHT:
		case SDL.SDLK_KP_6:
			return GEM_KEY.RIGHT;
		case SDL.SDLK_DELETE:
			// TARGET_OS_IPHONE < 1
			return GEM_KEY.DELETE;
		case SDL.SDLK_BACKSPACE:
			return GEM_KEY.BACKSPACE;
		case SDL.SDLK_RETURN:
		case SDL.SDLK_KP_ENTER:
			return GEM_KEY.RETURN;
		case SDL.SDLK_LALT:
		case SDL.SDLK_RALT:
			return GEM_KEY.ALT;
		case SDL.SDLK_TAB:
			return GEM_KEY.TAB;
		case SDL.SDLK_PAGEUP:
		case SDL.SDLK_KP_9:
			return GEM_KEY.PGUP;
		case SDL.SDLK_PAGEDOWN:
		case SDL.SDLK_KP_3:
			return GEM_KEY.PGDOWN;
		case SDL.SDLK_SCROLLLOCK:
			return GEM_KEY.GRAB;
		case SDL.SDLK_F1:
		case SDL.SDLK_F2:
		case SDL.SDLK_F3:
		case SDL.SDLK_F4:
		case SDL.SDLK_F5:
		case SDL.SDLK_F6:
		case SDL.SDLK_F7:
		case SDL.SDLK_F8:
		case SDL.SDLK_F9:
		case SDL.SDLK_F10:
		case SDL.SDLK_F11:
		case SDL.SDLK_F12:
			//assuming they come sequentially,
			//also, there is no need to ever produce more than 12
			return gemFunctionX(1) + sym - SDL.SDLK_F1;
		default:
			break;
	}
	return sym;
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
		this.gamepadControl = new GamepadControl(); // SDLVideo.h:73
		this.core = null; // the core-> seam (header); installed by the host
		this.missingCore = new Set();
	}

	/** One `core->` call through the seam; a missing member is reported once (rule 12). */
	coreCall(name, ...args) {
		const f = this.core?.[name];
		if (typeof f === "function") return f.apply(this.core, args);
		if (!this.missingCore.has(name)) {
			this.missingCore.add(name);
			Log(LogLevel.WARNING, "SDLVideo", `core seam missing: ${name}`);
		}
		return undefined;
	}

	/** core->config (InterfaceConfig) through the seam. */
	coreConfig() {
		return this.core?.config ?? {};
	}

	/** core->InCutSceneMode (Interface.cpp:2452–2463). */
	InCutSceneMode(checkDialog = true) {
		return inCutSceneMode(() => this.coreCall("getGameControl"), checkDialog);
	}

	/** core->DisableGameControl (Interface.cpp:3625–3629). */
	DisableGameControl(disable) {
		disableGameControl(disable, {
			gameControl: this.coreCall("getGameControl"),
			inCutSceneMode: this.InCutSceneMode(),
		});
	}

	/**
	 * BlocksEvents (SDLVideo.cpp:130–141) — in cutscenes: disable everything but cursor
	 * moves, cheats and console interaction, and make sure textscreens still work.
	 */
	blocksEvents(event, modState) {
		if (event.type === SDL.SDL_MOUSEMOTION || event.type === SDL.SDL_QUIT || modState !== 0)
			return false;
		if ((getDictionary().get("AskAndExit") ?? 2) === 1) return false; // asking to quit
		if (!this.InCutSceneMode(false)) return false;
		if (isConsoleWindowOpen() || playingMovie(this.coreCall("getMoviePlayer"))) return false;
		// paused during a cutscene, as needed for CI exit textscreen to work
		if (isFreezed()) {
			return false;
		}
		// Port addition (CUTSKIP-1): Escape skips a scene that SetCutSceneBreakable(TRUE) opened up.
		if (event.type === SDL.SDL_KEYDOWN && event.key.keysym.sym === SDL.SDLK_ESCAPE)
			return !this.coreCall("getGameControl")?.cutSceneBreakable;
		return true;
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
		if (SDL.SDL_NumJoysticks() > 0) {
			this.processAxisMotion(); // SDLVideo.cpp:45–47
		}
		const currentEvent = {};
		// :50–52 — upstream re-stamps lastAxisMovementTime only in ProcessAxisMotion (:278); a
		// per-event stamp here (UE-PI-3) collapsed the pad's deltaTime while mouse/key traffic flowed.
		while (ret !== GEM_ERROR && SDL.SDL_PollEvent(currentEvent)) {
			ret = this.processEvent(currentEvent);
		}
		return ret;
	}

	/** ProcessAxisMotion (SDLVideo.cpp:274–342) — held stick axes become cursor
	 * motion (left stick) and scroll key press/release transitions (right stick). */
	processAxisMotion() {
		const gp = this.gamepadControl;
		const currentTime = this.getMilliseconds(); // :276
		const deltaTime = currentTime - gp.lastAxisMovementTime; // :277 (uint32 wrap)
		gp.lastAxisMovementTime = currentTime; // :278

		// 1) cursor movement (:280–302)
		const xAxisLSign = (gp.xAxisLValue > gp.deadZoneL) - (gp.xAxisLValue < gp.deadZoneL);
		const yAxisLSign = (gp.yAxisLValue > gp.deadZoneL) - (gp.yAxisLValue < gp.deadZoneL);
		if (xAxisLSign !== 0 || yAxisLSign !== 0) {
			const dtSeconds = deltaTime / 1000;
			const xDelta =
				Math.abs(gp.xAxisLValue) ** gp.joyPointerAccel *
				xAxisLSign *
				dtSeconds *
				gp.getPointerSpeed();
			const yDelta =
				Math.abs(gp.yAxisLValue) ** gp.joyPointerAccel *
				yAxisLSign *
				dtSeconds *
				gp.getPointerSpeed();
			gp.xAxisFloatPos += xDelta;
			gp.yAxisFloatPos += yDelta;
			const size = this.getScreenSize();
			gp.xAxisFloatPos = Math.min(Math.max(gp.xAxisFloatPos, 0), size.w); // Clamp :293–294
			gp.yAxisFloatPos = Math.min(Math.max(gp.yAxisFloatPos, 0), size.h);
			const e = EventMgr.createMouseMotionEvent(
				new Point(Math.trunc(gp.xAxisFloatPos), Math.trunc(gp.yAxisFloatPos)),
			);
			this.EvntManager?.dispatchEvent(e); // :301–302
		}

		// 2) map scroll — key down/up on axis-value transitions (:304–340)
		const wantRight = gp.xAxisRValue > 0;
		const wantLeft = gp.xAxisRValue < 0;
		const wantDown = gp.yAxisRValue > 0;
		const wantUp = gp.yAxisRValue < 0;
		if (gp.gamepadScrollRightKeyPressed && !wantRight) {
			gp.gamepadScrollRightKeyPressed = false;
			this.EvntManager?.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RIGHT, false, 0));
		}
		if (gp.gamepadScrollLeftKeyPressed && !wantLeft) {
			gp.gamepadScrollLeftKeyPressed = false;
			this.EvntManager?.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.LEFT, false, 0));
		}
		if (gp.gamepadScrollDownKeyPressed && !wantDown) {
			gp.gamepadScrollDownKeyPressed = false;
			this.EvntManager?.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.DOWN, false, 0));
		}
		if (gp.gamepadScrollUpKeyPressed && !wantUp) {
			gp.gamepadScrollUpKeyPressed = false;
			this.EvntManager?.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.UP, false, 0));
		}
		if (wantRight && !gp.gamepadScrollRightKeyPressed) {
			gp.gamepadScrollRightKeyPressed = true;
			this.EvntManager?.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RIGHT, true, 0));
		}
		if (wantLeft && !gp.gamepadScrollLeftKeyPressed) {
			gp.gamepadScrollLeftKeyPressed = true;
			this.EvntManager?.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.LEFT, true, 0));
		}
		if (wantDown && !gp.gamepadScrollDownKeyPressed) {
			gp.gamepadScrollDownKeyPressed = true;
			this.EvntManager?.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.DOWN, true, 0));
		}
		if (wantUp && !gp.gamepadScrollUpKeyPressed) {
			gp.gamepadScrollUpKeyPressed = true;
			this.EvntManager?.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.UP, true, 0));
		}
	}

	/** ProcessEvent (SDLVideo.cpp:149–258), SDL 2 branch. */
	processEvent(event) {
		if (!this.EvntManager) {
			// Port addition (rule 12): upstream returns GEM_ERROR silently here.
			if (!this.missingCore.has("EvntManager")) {
				this.missingCore.add("EvntManager");
				Log(
					LogLevel.WARNING,
					"SDLVideo",
					"ProcessEvent: no EventMgr installed yet, dropping event type {}",
					event.type,
				);
			}
			return GEM_ERROR;
		}

		// FIXME: technically event.key.keysym.mod should be the mod,
		// but for the mod keys themselves this is 0 and therefore not what GemRB expects
		const modstate = GetModState(SDL.SDL_GetModState());
		let sym = event.key.keysym.sym; // union read on every event, as upstream (:152)
		let key;
		let e;
		let btn;

		// eat up events in special circumstances
		if (this.blocksEvents(event, modstate)) {
			return GEM_OK;
		}

		switch (event.type) {
			case SDL.SDL_QUIT:
				/* Quit event originated from outside GemRB so ask the user if we should exit */
				this.coreCall("askAndExit");
				return GEM_OK;
			case SDL.SDL_KEYUP:
				key = TranslateKeycode(sym);
				if (key !== 0) {
					e = EventMgr.createKeyEvent(key, false, modstate);
					this.EvntManager.dispatchEvent(e);
				}
				break;
			case SDL.SDL_KEYDOWN:
				// reenable special numpad keys unless numlock is off
				if (SDL.SDL_GetModState() & SDL.KMOD_NUM) {
					switch (sym) {
						case SDL.SDLK_KP_1:
							sym = SDL.SDLK_1;
							break;
						case SDL.SDLK_KP_2:
							sym = SDL.SDLK_2;
							break;
						case SDL.SDLK_KP_3:
							sym = SDL.SDLK_3;
							break;
						case SDL.SDLK_KP_4:
							sym = SDL.SDLK_4;
							break;
						// 5 is not special
						case SDL.SDLK_KP_6:
							sym = SDL.SDLK_6;
							break;
						case SDL.SDLK_KP_7:
							sym = SDL.SDLK_7;
							break;
						case SDL.SDLK_KP_8:
							sym = SDL.SDLK_8;
							break;
						case SDL.SDLK_KP_9:
							sym = SDL.SDLK_9;
							break;
						default:
							break;
					}
				}
				key = TranslateKeycode(sym);

				e = EventMgr.createKeyEvent(key, true, modstate);
				if (e.character) {
					if (this.inTextInput() && modstate === 0) {
						return GEM_OK;
					}
					// SDLVideo.cpp:217 — C++ narrows the `SDL_Keycode` (uint32) into
					// `KeyboardEvent::character`, a `KeyboardKey` = unsigned short
					// (EventMgr.h:118), so the assigned value is 16-bit there too (INPT-2).
					e.character = SDL.SDL_GetKeyFromScancode(event.key.keysym.scancode) & 0xffff;
				}

				this.EvntManager.dispatchEvent(e);
				break;
			case SDL.SDL_MOUSEMOTION:
				// SDLVideo.cpp:225–229 — with a pad attached the mouse re-syncs the
				// gamepad's virtual cursor, so a following stick nudge continues from
				// where the mouse is instead of from the pad's last position (INPT-1).
				if (SDL.SDL_NumJoysticks() > 0) {
					this.gamepadControl.setGamepadPosition(event.motion.x, event.motion.y);
				}
				e = EventMgr.createMouseMotionEvent(new Point(event.motion.x, event.motion.y), modstate);
				this.EvntManager.dispatchEvent(e);
				break;
			case SDL.SDL_MOUSEBUTTONDOWN:
			case SDL.SDL_MOUSEBUTTONUP:
				btn = SDL.SDL_BUTTON(event.button.button);
				if (btn) {
					// it has been observed that multibutton mice can
					// result in 0 for some of their extra buttons
					// on at least some platforms
					const down = event.type === SDL.SDL_MOUSEBUTTONDOWN;
					const p = new Point(event.button.x, event.button.y);
					e = EventMgr.createMouseBtnEvent(p, btn, down, modstate);
					this.EvntManager.dispatchEvent(e);
				}
				break;
			default:
				break;
		}

		return GEM_OK;
	}

	/** Wait (SDLVideo.h:89). */
	wait(w) {
		SDL.SDL_Delay(w);
	}

	/** GetDisplayRefreshRate (SDLVideo.h:59–59). */
	getDisplayRefreshRate() {
		return this.refreshRate;
	}

	/** GetVirtualRefreshCap (SDLVideo.h:60–60). */
	getVirtualRefreshCap() {
		return 0;
	}

	/** ConfigurePointer (SDLVideo.cpp:346–349) — upstream forwards straight to
	 * the gamepad's pointer settings (`gamepadControl.ConfigurePointer`, which
	 * scales speed/accel and stores both dead zones, GamepadControl.cpp:7–13).
	 * Keeping the values here instead left the gamepad at its field defaults, so
	 * `GetPointerSpeed()` stayed 0 and the left stick never moved the cursor
	 * (INPT-4). The driver keeps no copy: upstream has none. */
	configurePointer(pointerSpeed, pointerAccel, deadZoneL, deadZoneR) {
		this.gamepadControl.configurePointer(pointerSpeed, pointerAccel, deadZoneL, deadZoneR);
	}

	/** CreateSprite (SDLVideo.cpp:351–366), SDL 2: RLE is decoded first. */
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

	/** CurrentRenderClip (SDLVideo.cpp:384–388). */
	currentRenderClip() {
		const bufferRegion = new Region(new Point(), this.drawingBuffer.size());
		return this.screenClip.intersect(bufferRegion);
	}

	/** DrawEllipseImp (SDLVideo.cpp:394–398). */
	drawEllipseImp(rect, color, flags) {
		const points = plotEllipse(rect);
		this.drawPoints(points, color, flags);
	}

	/** DrawCircleImp (SDLVideo.cpp:400–404). */
	drawCircleImp(origin, r, color, flags) {
		const points = plotCircle(origin, r, 0xff);
		this.drawPoints(points, color, flags);
	}

	/** BlitSpriteClipped (SDLVideo.cpp:406–483), SDL 2 branch. */
	blitSpriteClipped(engineSprite, srcIn, dst, flagsIn, tint) {
		// the native sprite upstream's CreateSprite would have made (SDLSurfaceSprite2D.js header)
		const spr = SDLTextureSprite2D.forSprite(engineSprite);
		if (!spr) return;
		let flags = flagsIn;
		// in SDL2 SDL_RenderCopyEx will flip the src rect internally … upstream's SDL2
		// BlitSpriteClipped does not clip either (SDLVideo.cpp:406–483). `Region src` is a
		// by-value copy that only this test trims, and `originalSrc` (:417) is what goes on, so
		// the caller's src goes on unchanged and the trim runs on two numbers (ALC-5 A5-4). The
		// x/y shifts for a top or left clip (:425, :432) do not enter the test.
		// FIXME?: srect isn't verified
		const clipped = this.clippedDrawingRect(dst, null, this.blitRects.clipped);
		let srcW = srcIn.w;
		let srcH = srcIn.h;
		let trim = dst.h - clipped.h;
		if (trim) srcH -= trim;
		trim = dst.w - clipped.w;
		if (trim) srcW -= trim;

		// Size::IsInvalid (Region.h:130) on dclipped and the trimmed src
		if (clipped.size.isInvalid() || srcW <= 0 || srcH <= 0) {
			return;
		}

		const dclipped = dst;
		const src = srcIn;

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
				// SDLVideo.cpp:466 copies (`Color ck = pal->GetColorAt(0)`): the palette
				// stores values, so the snapshot must be a copy or the transparent write
				// below would overwrite it and the restore would be skipped (r1504).
				const saved = pal.getColorAt(0);
				ck = new Color(saved.r, saved.g, saved.b, saved.a);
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

	/**
	 * Port addition (AREAFILM-1): the sprite `scale.x` by `scale.y` times as large, from the corner of `dst` and cut to it. Only whole
	 * pixels of the sprite are cut off, so that the picture does not tremble while the view moves.
	 */
	blitSpriteScaled(spr, scale, dst, flags, tint) {
		const clip = this.clippedDrawingRect(dst);
		if (clip.size.isInvalid()) return;
		const left = Math.floor((clip.x - dst.x) / scale.x);
		const top = Math.floor((clip.y - dst.y) / scale.y);
		const w = Math.min(spr.Frame.w, Math.ceil((clip.x + clip.w - dst.x) / scale.x)) - left;
		const h = Math.min(spr.Frame.h, Math.ceil((clip.y + clip.h - dst.y) / scale.y)) - top;
		if (w <= 0 || h <= 0) return;
		this.blitSpriteNativeClipped(
			spr,
			new Region(left, top, w, h),
			new Region(
				Math.round(dst.x + left * scale.x),
				Math.round(dst.y + top * scale.y),
				Math.round(w * scale.x),
				Math.round(h * scale.y),
			),
			flags,
			tint,
		);
	}
}
