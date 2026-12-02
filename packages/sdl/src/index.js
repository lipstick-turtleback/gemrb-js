// @grb/sdl — the SDL2 API subset GemRB's plugins/SDLVideo calls, in JavaScript, so the
// driver ports 1:1 into packages/engine/src/plugins/SDLVideo: the engine is handed one
// `SDL` namespace object (createSDL) the same way GemRB links libSDL2, and calls
// SDL_CreateTexture / SDL_RenderCopyEx / SDL_ComposeCustomBlendMode … verbatim.
//
// Backends: "software" (CPU, headless reference — render/software.js) and "webgl"
// (WebGL2 — render/webgl.js). The window/timer/event parts are thin host seams:
// - SDL_Delay cannot block a JS event loop; it is a no-op (hosts pace frames).
// - SDL_PollEvent drains a queue the host fills with SDL_PushEvent.
// - Fullscreen, mouse capture and grab go to optional host hooks; without one they
//   fail with SDL_SetError, like an SDL video driver that lacks the feature.
// SPDX-License-Identifier: GPL-2.0-or-later

import { createSoftwareBackend } from "./render/software.js";
import * as blend from "./SDL_blendmode.js";
import * as error from "./SDL_error.js";
import * as sdlEvents from "./SDL_events.js";
import * as pixels from "./SDL_pixels.js";
import * as render from "./SDL_render.js";
import * as surface from "./SDL_surface.js";

export * from "./SDL_blendmode.js";
export * from "./SDL_error.js";
export * from "./SDL_events.js";
export * from "./SDL_pixels.js";
export * from "./SDL_render.js";
export * from "./SDL_surface.js";
export { createSoftwareBackend };

/** SDL_version of the API level this implementation follows. */
export const SDL_MAJOR_VERSION = 2;
export const SDL_MINOR_VERSION = 30;
export const SDL_PATCHLEVEL = 0;
/** SDL_VERSIONNUM */
export const SDL_VERSIONNUM = (x, y, z) => x * 1000 + y * 100 + z;
export const SDL_COMPILEDVERSION = SDL_VERSIONNUM(
	SDL_MAJOR_VERSION,
	SDL_MINOR_VERSION,
	SDL_PATCHLEVEL,
);
/** SDL_VERSION_ATLEAST */
export const SDL_VERSION_ATLEAST = (x, y, z) => SDL_COMPILEDVERSION >= SDL_VERSIONNUM(x, y, z);

export const SDL_INIT_TIMER = 0x1;
export const SDL_INIT_AUDIO = 0x10;
export const SDL_INIT_VIDEO = 0x20;
export const SDL_INIT_JOYSTICK = 0x200;
export const SDL_INIT_GAMECONTROLLER = 0x2000;

export const SDL_WINDOW_FULLSCREEN = 0x1;
export const SDL_WINDOW_OPENGL = 0x2;
export const SDL_WINDOW_SHOWN = 0x4;
export const SDL_WINDOW_BORDERLESS = 0x10;
export const SDL_WINDOW_RESIZABLE = 0x20;
export const SDL_WINDOW_FULLSCREEN_DESKTOP = SDL_WINDOW_FULLSCREEN | 0x1000;
export const SDL_WINDOWPOS_CENTERED = 0x2fff0000;

export const SDL_DISABLE = 0;
export const SDL_ENABLE = 1;

export const SDL_HINT_RENDER_SCALE_QUALITY = "SDL_RENDER_SCALE_QUALITY";
export const SDL_HINT_RENDER_DRIVER = "SDL_RENDER_DRIVER";
export const SDL_HINT_RENDER_BATCHING = "SDL_RENDER_BATCHING";

/** SDL_Window */
export class SDL_Window {
	constructor(title, w, h, flags, createBackend) {
		this.title = title;
		this.w = w;
		this.h = h;
		this.flags = flags;
		this.createBackend = createBackend;
		this.renderer = null;
		this.grab = false;
	}
}

/**
 * Create one SDL instance.
 * @param {{
 *   backend?: "software"|"webgl"|((window: SDL_Window) => object),
 *   canvas?: HTMLCanvasElement|OffscreenCanvas,
 *   createWebGLBackend?: (opts: object) => object,
 *   now?: () => number,
 *   refreshRate?: () => number,
 *   setFullscreen?: (on: boolean) => boolean,
 *   captureMouse?: (on: boolean) => boolean,
 *   log?: (message: string) => void,
 * }} [opts]
 */
export function createSDL(opts = {}) {
	const t0 = (opts.now ?? (() => performance.now()))();
	const now = opts.now ?? (() => performance.now());
	error.setErrorLogHook(opts.log ?? null);
	const hints = new Map();
	const events = [];
	let queueFullReported = false;
	const wheelAccum = { x: 0, y: 0 }; // SDL_Mouse accumulated_wheel_x/y
	let modState = 0;
	const keymap = new Map(); // scancode -> keycode learned from the host layout
	let textInput = false;
	let initialized = 0;

	const backendFor = (window) => {
		if (typeof opts.backend === "function") return opts.backend(window);
		if (opts.backend === "webgl") {
			if (!opts.createWebGLBackend) {
				error.SDL_SetError("webgl backend requested without createWebGLBackend");
				return null;
			}
			if (opts.canvas) {
				opts.canvas.width = window.w;
				opts.canvas.height = window.h;
			}
			// The webgl backend throws on an unavailable context; SDL_CreateRenderer
			// must see a null + error string instead, like SDL2 with no matching driver.
			try {
				return opts.createWebGLBackend({ canvas: opts.canvas, log: opts.log });
			} catch (e) {
				error.SDL_SetError(`webgl backend init failed: ${e?.message ?? e}`);
				return null;
			}
		}
		return createSoftwareBackend({ w: window.w, h: window.h });
	};

	const api = {
		...blend,
		...error,
		...sdlEvents,
		...pixels,
		...surface,
		...render,
		SDL_MAJOR_VERSION,
		SDL_MINOR_VERSION,
		SDL_PATCHLEVEL,
		SDL_VERSIONNUM,
		SDL_COMPILEDVERSION,
		SDL_VERSION_ATLEAST,
		SDL_INIT_TIMER,
		SDL_INIT_AUDIO,
		SDL_INIT_VIDEO,
		SDL_INIT_JOYSTICK,
		SDL_INIT_GAMECONTROLLER,
		SDL_WINDOW_FULLSCREEN,
		SDL_WINDOW_OPENGL,
		SDL_WINDOW_SHOWN,
		SDL_WINDOW_BORDERLESS,
		SDL_WINDOW_RESIZABLE,
		SDL_WINDOW_FULLSCREEN_DESKTOP,
		SDL_WINDOWPOS_CENTERED,
		SDL_DISABLE,
		SDL_ENABLE,
		SDL_HINT_RENDER_SCALE_QUALITY,
		SDL_HINT_RENDER_DRIVER,
		SDL_HINT_RENDER_BATCHING,
		SDL_Window,

		/** SDL_GetVersion(ver) — fills the struct. */
		SDL_GetVersion(ver) {
			ver.major = SDL_MAJOR_VERSION;
			ver.minor = SDL_MINOR_VERSION;
			ver.patch = SDL_PATCHLEVEL;
		},
		SDL_Init: (flags) => api.SDL_InitSubSystem(flags),
		SDL_InitSubSystem(flags) {
			initialized |= flags;
			return 0;
		},
		SDL_QuitSubSystem(flags) {
			initialized &= ~flags;
		},
		SDL_WasInit: (flags) => initialized & flags,
		SDL_SetHint(name, value) {
			hints.set(name, String(value));
			return 1;
		},
		SDL_GetHint: (name) => hints.get(name) ?? null,
		/** SDL_ShowCursor — the engine draws its own cursor (WindowManager::DrawCursor). */
		SDL_ShowCursor: (_toggle) => SDL_DISABLE,

		// --- video ---
		SDL_CreateWindow(title, _x, _y, w, h, flags) {
			if (!(initialized & SDL_INIT_VIDEO)) {
				error.SDL_SetError("Video subsystem has not been initialized");
				return null;
			}
			return new SDL_Window(title, w, h, flags, backendFor);
		},
		SDL_DestroyWindow(window) {
			if (window?.renderer) render.SDL_DestroyRenderer(window.renderer);
		},
		SDL_SetWindowTitle(window, title) {
			if (window) window.title = title;
		},
		SDL_SetWindowSize(window, w, h) {
			window.w = w;
			window.h = h;
			const b = window.renderer?.backend;
			if (b?.resize) b.resize(w, h);
			else if (opts.canvas) {
				opts.canvas.width = w;
				opts.canvas.height = h;
			}
		},
		SDL_GetWindowSize: (window) => ({ w: window.w, h: window.h }),
		SDL_SetWindowFullscreen(window, flags) {
			if (!opts.setFullscreen) return error.SDL_Unsupported("SDL_SetWindowFullscreen");
			const ok = opts.setFullscreen(Boolean(flags & SDL_WINDOW_FULLSCREEN));
			if (!ok) return error.SDL_SetError("The host refused the fullscreen change");
			window.flags = (window.flags & ~SDL_WINDOW_FULLSCREEN_DESKTOP) | flags;
			return 0;
		},
		SDL_GetWindowGrab: (window) => (window.grab ? 1 : 0),
		SDL_SetWindowGrab(window, grabbed) {
			window.grab = Boolean(grabbed);
		},
		SDL_CaptureMouse(enabled) {
			if (!opts.captureMouse) return error.SDL_Unsupported("SDL_CaptureMouse");
			if (!opts.captureMouse(Boolean(enabled)))
				return error.SDL_SetError("The host refused the mouse capture change");
			return 0;
		},
		/** SDL_GetWindowWMInfo — no system window manager info (never KMSDRM). */
		SDL_GetWindowWMInfo: (_window, _info) => 0,
		SDL_GetNumVideoDisplays: () => 1,
		/** SDL_GetCurrentDisplayMode(index, mode) — fills the struct. */
		SDL_GetCurrentDisplayMode(_index, mode) {
			const c = opts.canvas;
			mode.format = pixels.SDL_PIXELFORMAT_RGB888;
			mode.w = c?.width ?? 0;
			mode.h = c?.height ?? 0;
			mode.refresh_rate = Math.round(opts.refreshRate?.() ?? 0);
			return 0;
		},

		// --- timer ---
		SDL_GetTicks: () => Math.trunc(now() - t0) >>> 0,
		SDL_GetTicks64: () => Math.trunc(now() - t0),
		/** SDL_Delay — a JS event loop cannot sleep; frames are paced by the host. */
		SDL_Delay: (_ms) => {},

		// --- events and input state ---
		/**
		 * SDL_PushEvent — hosts translate their input into SDL_Event objects. A full queue
		 * refuses the event (SDL_events.c SDL_AddEvent: "Event queue is full", -1) — the
		 * bound keeps an unpolled queue (loop paused, page hidden) from growing forever.
		 * The refusal is reported once per full episode (rule 12) instead of per event.
		 */
		SDL_PushEvent(event) {
			if (!event) return error.SDL_SetError("SDL_PushEvent: invalid event"); // SDL_InvalidParamError("event")
			if (events.length >= sdlEvents.SDL_MAX_QUEUED_EVENTS) {
				if (!queueFullReported) {
					queueFullReported = true;
					error.SDL_SetError(`Event queue is full (${events.length} events)`);
				}
				return -1;
			}
			queueFullReported = false;
			events.push(event);
			return 1;
		},
		/**
		 * SDL_SendMouseWheel (SDL_mouse.c, SDL 2.0.18+) — the video backend's entry: the
		 * float deltas accumulate per axis (reset when the direction flips), the whole
		 * steps go out as wheel.x/y and the raw deltas as preciseX/Y. An event is posted
		 * for any non-zero delta, whole steps or not.
		 */
		sendMouseWheel(x, y, direction = sdlEvents.SDL_MOUSEWHEEL_NORMAL) {
			if (x === 0 && y === 0) return 0;
			const step = (axis, d) => {
				if (d > 0 && wheelAccum[axis] < 0) wheelAccum[axis] = 0;
				else if (d < 0 && wheelAccum[axis] > 0) wheelAccum[axis] = 0;
				wheelAccum[axis] += d;
				const a = wheelAccum[axis];
				// (int) of SDL_floor/SDL_ceil: never -0
				const whole = (a > 0 ? Math.floor(a) : a < 0 ? Math.ceil(a) : 0) + 0;
				wheelAccum[axis] -= whole;
				return whole;
			};
			const ix = step("x", x);
			const iy = step("y", y);
			return api.SDL_PushEvent({
				type: sdlEvents.SDL_MOUSEWHEEL,
				wheel: { which: 0, x: ix, y: iy, preciseX: x, preciseY: y, direction },
			});
		},
		/** SDL_PollEvent(event) — copies the next queued event into `event`. */
		SDL_PollEvent(event) {
			if (!event) return error.SDL_SetError("SDL_PollEvent: invalid event"); // SDL_InvalidParamError("event")
			const next = events.shift();
			if (!next) return 0;
			Object.assign(event, next);
			return 1;
		},
		SDL_GetModState: () => modState,
		/** SDL_GetKeyFromScancode — the host-reported layout, else the US default keymap. */
		SDL_GetKeyFromScancode: (scancode) =>
			keymap.get(scancode) ?? sdlEvents.defaultKeyFromScancode(scancode),
		/** Host seam: record the current layout's key for a scancode (SDL_SetKeymap). */
		setKeymapEntry(scancode, keycode) {
			keymap.set(scancode, keycode);
		},
		/** Host seam: the current keyboard modifier state (KMOD_* bits). */
		setModState(state) {
			modState = state;
		},
		SDL_StartTextInput() {
			textInput = true;
		},
		SDL_StopTextInput() {
			textInput = false;
		},
		SDL_IsTextInputActive: () => (textInput ? 1 : 0),
		SDL_GetNumTouchDevices: () => 0,
		SDL_GetNumTouchFingers: () => 0,
		SDL_GetTouchFinger: () => null,
		SDL_NumJoysticks: () => 0,
		SDL_IsGameController: () => 0,
		SDL_GameControllerOpen: () => null,
		SDL_GameControllerGetAttached: () => 0,
		SDL_GameControllerClose: () => {},
		SDL_GameControllerFromInstanceID: () => null,
		SDL_HasClipboardText: () => 0,
		SDL_GetClipboardText: () => "",
		SDL_free: () => {},
	};
	return api;
}
