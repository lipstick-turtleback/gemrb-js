// @gemrb-js/sdl — the SDL2 API subset GemRB's plugins/SDLVideo calls, in JavaScript, so the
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
// - Input arrives through the senders a video backend calls (SDL_mouse.c
//   SDL_SendMouseMotion/Button/Wheel, SDL_keyboard.c SDL_SendKeyboardKey/Text and
//   SDL_ResetKeyboard, SDL_windowevents.c SDL_SendWindowEvent, SDL_touch.c), so the
//   SDL-side bookkeeping (relative motion, click counts, key state, focus dedupe) lives
//   here and the host adapter only translates its events (audit SWA-3…SWA-6).
// SPDX-License-Identifier: Zlib

import { createSoftwareBackend } from "./render/software.js";
import * as audio from "./SDL_audio.js";
import * as blend from "./SDL_blendmode.js";
import * as error from "./SDL_error.js";
import { encodeEvent, fillEvent, SDL_PRESSED, SDL_RELEASED } from "./SDL_event_union.js";
import * as sdlEvents from "./SDL_events.js";
import { createMixer } from "./SDL_mixer.js";
import * as pixels from "./SDL_pixels.js";
import * as render from "./SDL_render.js";
import * as surface from "./SDL_surface.js";

export * from "./SDL_audio.js";
export * from "./SDL_blendmode.js";
export * from "./SDL_error.js";
export * from "./SDL_event_union.js";
export * from "./SDL_events.js";
export * from "./SDL_mixer.js";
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
export const SDL_INIT_HAPTIC = 0x1000;
export const SDL_INIT_GAMECONTROLLER = 0x2000;
export const SDL_INIT_EVENTS = 0x4000;
export const SDL_INIT_SENSOR = 0x8000;
/** SDL_INIT_EVERYTHING (SDL.h) */
export const SDL_INIT_EVERYTHING =
	SDL_INIT_TIMER |
	SDL_INIT_AUDIO |
	SDL_INIT_VIDEO |
	SDL_INIT_EVENTS |
	SDL_INIT_JOYSTICK |
	SDL_INIT_HAPTIC |
	SDL_INIT_GAMECONTROLLER |
	SDL_INIT_SENSOR;

/** The video-host hooks `createSDL` options and `setVideoHost` accept. */
const VIDEO_HOST_KEYS = Object.freeze([
	"backend",
	"canvas",
	"createWebGLBackend",
	"density",
	"refreshRate",
	"setFullscreen",
	"captureMouse",
	"showCursor",
	"setWindowTitle",
	"setTextInputRect",
	"getWindowWMInfo",
	"pumpEvents",
]);

export const SDL_WINDOW_FULLSCREEN = 0x1;
export const SDL_WINDOW_OPENGL = 0x2;
export const SDL_WINDOW_SHOWN = 0x4;
export const SDL_WINDOW_BORDERLESS = 0x10;
export const SDL_WINDOW_RESIZABLE = 0x20;
export const SDL_WINDOW_FULLSCREEN_DESKTOP = SDL_WINDOW_FULLSCREEN | 0x1000;
export const SDL_WINDOWPOS_CENTERED = 0x2fff0000;

/** SDL_SYSWM_TYPE (SDL_syswm.h:136–152) — the ABI-ordered enum, with MIR kept for compatibility. */
export const SDL_SYSWM_UNKNOWN = 0;
export const SDL_SYSWM_KMSDRM = 13;

export const SDL_QUERY = -1;
export const SDL_DISABLE = 0;
export const SDL_ENABLE = 1;

export const SDL_HINT_RENDER_SCALE_QUALITY = "SDL_RENDER_SCALE_QUALITY";
export const SDL_HINT_RENDER_DRIVER = "SDL_RENDER_DRIVER";
export const SDL_HINT_RENDER_BATCHING = "SDL_RENDER_BATCHING";

/** SDL_Window */
export class SDL_Window {
	constructor(title, w, h, flags, createBackend, getHint = () => null, id = 1) {
		this.id = id; // SDL_GetWindowID — SDL_VideoInit starts next_object_id at 1
		this.title = title;
		this.w = w;
		this.h = h;
		this.flags = flags;
		this.createBackend = createBackend;
		this.getHint = getHint; // SDL_GetHint, read by SDL_CreateTexture (scale quality)
		this.renderer = null;
		this.grab = false;
		this.mouseFocus = false; // SDL_WINDOW_MOUSE_FOCUS
		this.inputFocus = false; // SDL_WINDOW_INPUT_FOCUS
	}
}

/** SDL_mouse.c defaults when the hints are unset (non-Windows): 500 ms, 32 pixels. */
const DOUBLE_CLICK_TIME_MS = 500;
const DOUBLE_CLICK_RADIUS = 32;
/** SDL_events.h: SDL_TextInputEvent.text is char[32]. */
const TEXT_INPUT_BYTES = 31;

/** Default SDL_SetError log hook when the host passes none (rule 12: never silent). */
const defaultErrorLog = (message) => console.error(`SDL: ${message}`);

/** SDL_SendKeyboardKeyInternal: the KMOD_* bit a modifier keycode holds while down. */
function modifierForKeycode(keycode) {
	switch (keycode) {
		case sdlEvents.SDLK_LCTRL:
			return sdlEvents.KMOD_LCTRL;
		case sdlEvents.SDLK_RCTRL:
			return sdlEvents.KMOD_RCTRL;
		case sdlEvents.SDLK_LSHIFT:
			return sdlEvents.KMOD_LSHIFT;
		case sdlEvents.SDLK_RSHIFT:
			return sdlEvents.KMOD_RSHIFT;
		case sdlEvents.SDLK_LALT:
			return sdlEvents.KMOD_LALT;
		case sdlEvents.SDLK_RALT:
			return sdlEvents.KMOD_RALT;
		case sdlEvents.SDLK_LGUI:
			return sdlEvents.KMOD_LGUI;
		case sdlEvents.SDLK_RGUI:
			return sdlEvents.KMOD_RGUI;
		default:
			return sdlEvents.KMOD_NONE;
	}
}

const utf8 = new TextEncoder();
const fromUtf8 = new TextDecoder();

/**
 * Split UTF-8 text into SDL_TextInputEvent payloads: SDL_utf8strlcpy copies at most
 * 31 bytes and never splits a sequence (SDL_SendKeyboardText's loop).
 * @param {string} text
 * @returns {string[]}
 */
export function splitTextInput(text) {
	const bytes = utf8.encode(text);
	const out = [];
	let pos = 0;
	while (pos < bytes.length) {
		let end = Math.min(pos + TEXT_INPUT_BYTES, bytes.length);
		// back off a continuation byte so the chunk ends on a sequence boundary
		while (end < bytes.length && end > pos && (bytes[end] & 0xc0) === 0x80) end--;
		if (end === pos) break; // a malformed sequence longer than the buffer: SDL stops (advance 0)
		out.push(fromUtf8.decode(bytes.subarray(pos, end)));
		pos = end;
	}
	return out;
}

/**
 * Create one SDL instance.
 * @param {{
 *   backend?: "software"|"webgl"|((window: SDL_Window) => object),
 *   canvas?: HTMLCanvasElement|OffscreenCanvas,
 *   createWebGLBackend?: (opts: object) => object,
 *   density?: number,
 *   now?: () => number,
 *   refreshRate?: () => number,
 *   setFullscreen?: (on: boolean) => boolean,
 *   captureMouse?: (on: boolean) => boolean,
 *   showCursor?: (on: boolean) => void,
 *   setTextInputRect?: (rect: {x:number,y:number,w:number,h:number}) => void,
 *   setWindowTitle?: (title: string) => void,
 *   pumpEvents?: (sdl: object) => void,
 *   log?: (message: string) => void,
 * }} [opts]
 */
export function createSDL(opts = {}) {
	const now = opts.now ?? (() => performance.now());
	const t0 = now();
	// SDL keeps one error string per process; the hook is module-wide too, so an
	// instance made without `log` must not silence the others (audit SWA-1).
	error.setErrorLogHook(opts.log ?? defaultErrorLog);
	// the platform's video-side hooks; setVideoHost fills them in later when the one SDL
	// instance of a page is made before its renderer is chosen (audit SWA-13)
	const host = {};
	for (const k of VIDEO_HOST_KEYS) if (opts[k] !== undefined) host[k] = opts[k];
	const hints = new Map();
	const events = [];
	let queueFullReported = false;
	const wheelAccum = { x: 0, y: 0 }; // SDL_Mouse accumulated_wheel_x/y
	let modState = 0;
	const keystate = new Uint8Array(sdlEvents.SDL_NUM_SCANCODES); // SDL_Keyboard keystate
	const keymap = new Map(); // scancode -> keycode learned from the host layout (≤ 512 keys)
	// SDL_Mouse: position, button state and per-button click state (buttons are Uint8)
	const mouse = { x: 0, y: 0, lastX: 0, lastY: 0, hasPosition: false, buttonstate: 0 };
	const clickstate = new Map(); // button -> { lastTimestamp, lastX, lastY, clickCount }
	let nextWindowId = 1;
	let textInput = false;
	let cursorShown = true; // SDL_mouse.c: the system cursor starts visible
	let clipboard = ""; // the host's view of the system clipboard (see setClipboardMirror)
	// SDL.c: SDL_SubsystemRefCount, indexed by the flag's most significant bit
	const refcount = new Uint8Array(32);
	const bitIndex = (flag) => 31 - Math.clz32(flag); // SDL_MostSignificantBitIndex32 (-1 for 0)
	const shouldInit = (flag) => bitIndex(flag) >= 0 && refcount[bitIndex(flag)] === 0;
	const shouldQuit = (flag) => bitIndex(flag) >= 0 && refcount[bitIndex(flag)] === 1;
	const refIncr = (flag) => {
		const i = bitIndex(flag);
		if (i >= 0 && refcount[i] < 255) refcount[i]++; // SDL asserts < 255
	};
	const refDecr = (flag) => {
		const i = bitIndex(flag);
		if (i >= 0 && refcount[i] > 0) refcount[i]--;
	};
	/** SDL_PrivateInitOrIncrSubsystem — a dependency is counted once more, or brought up. */
	const initOrIncr = (flag) => {
		if (!shouldInit(flag)) refIncr(flag);
		else api.SDL_InitSubSystem(flag);
	};
	let mouseWindow = null; // the window host input targets (one SDL window per canvas)
	// SDL_touch.c: touch devices with their down fingers; SDL_gesture.c per-device state
	const touches = new Map(); // touchId -> { fingers: SDL_Finger[], down, cx, cy }
	const touchMouse = { touching: false, touchId: 0, fingerId: 0 };
	// SDL_joystick.c / SDL_gamecontroller.c: attached devices in device-index order
	let joysticks = []; // { instanceId, name, isGameController }
	const controllers = new Map(); // instanceId -> opened SDL_GameController
	// SDL_audio.c: the platform's audio output (null = SDL's dummy driver)
	let audioHost = opts.audio ?? null;

	const backendFor = (window) => {
		if (typeof host.backend === "function") return host.backend(window);
		if (host.backend === "webgl") {
			if (!host.createWebGLBackend) {
				error.SDL_SetError("webgl backend requested without createWebGLBackend");
				return null;
			}
			const density = host.density ?? 1;
			if (host.canvas) {
				host.canvas.width = window.w * density;
				host.canvas.height = window.h * density;
			}
			// The webgl backend throws on an unavailable context; SDL_CreateRenderer
			// must see a null + error string instead, like SDL2 with no matching driver.
			try {
				const log = opts.log ?? defaultErrorLog;
				return host.createWebGLBackend({ canvas: host.canvas, density, log });
			} catch (e) {
				error.SDL_SetError(`webgl backend init failed: ${e?.message ?? e}`);
				return null;
			}
		}
		return createSoftwareBackend({ w: window.w, h: window.h });
	};

	/** Touch position (0..1) → window pixels, clamped (SDL_SendTouch's pos_x/pos_y). */
	const touchPixel = (x, y) => {
		const w = mouseWindow;
		if (!w) return null;
		const clamp = (v, max) => Math.min(Math.max(v, 0), max - 1);
		return { x: clamp(Math.trunc(x * w.w), w.w), y: clamp(Math.trunc(y * w.h), w.h) };
	};
	const windowID = () => mouseWindow?.id ?? 0;
	/** SDL_SendMouseMotion / SDL_SendMouseButton with SDL_TOUCH_MOUSEID. */
	const pushTouchMouse = (type, p, pressed) => {
		const which = sdlEvents.SDL_TOUCH_MOUSEID;
		if (type === sdlEvents.SDL_MOUSEMOTION) {
			api.sendMouseMotion(p.x, p.y, which);
			return;
		}
		api.sendMouseButton(pressed ? SDL_PRESSED : SDL_RELEASED, sdlEvents.SDL_BUTTON_LEFT, which);
	};
	/** SDL_touch.c: SDL_HINT_TOUCH_MOUSE_EVENTS (default on) — the first finger drives a mouse. */
	const touchToMouse = (touchId, fingerId, down, x, y) => {
		if ((hints.get("SDL_TOUCH_MOUSE_EVENTS") ?? "1") === "0") return;
		const tracked =
			touchMouse.touching && touchMouse.touchId === touchId && touchMouse.fingerId === fingerId;
		const p = touchPixel(x, y);
		if (p && down && !touchMouse.touching) {
			pushTouchMouse(sdlEvents.SDL_MOUSEMOTION, p);
			pushTouchMouse(sdlEvents.SDL_MOUSEBUTTONDOWN, p, true);
		} else if (p && !down && tracked) {
			pushTouchMouse(sdlEvents.SDL_MOUSEBUTTONUP, p, false);
		}
		if (down && !touchMouse.touching)
			Object.assign(touchMouse, { touching: true, touchId, fingerId });
		else if (!down && tracked) touchMouse.touching = false;
	};
	/** SDL_GestureProcessEvent (SDL_gesture.c), multigesture part: centroid, dTheta, dDist. */
	const gestureProcessEvent = (event) => {
		const f = event.tfinger;
		if (!f) return;
		const t = touches.get(f.touchId);
		if (!t) return;
		const { x, y } = f;
		if (event.type === sdlEvents.SDL_FINGERUP) {
			t.down--;
			if (t.down > 0) {
				t.cx = (t.cx * (t.down + 1) - x) / t.down;
				t.cy = (t.cy * (t.down + 1) - y) / t.down;
			}
		} else if (event.type === sdlEvents.SDL_FINGERMOTION) {
			const dx = f.dx;
			const dy = f.dy;
			const lastX = x - dx;
			const lastY = y - dy;
			const lastCx = t.cx;
			const lastCy = t.cy;
			t.cx += dx / t.down;
			t.cy += dy / t.down;
			if (t.down > 1) {
				let lvx = lastX - lastCx;
				let lvy = lastY - lastCy;
				const lDist = Math.sqrt(lvx * lvx + lvy * lvy);
				let vx = x - t.cx;
				let vy = y - t.cy;
				const dist = Math.sqrt(vx * vx + vy * vy);
				lvx /= lDist;
				lvy /= lDist;
				vx /= dist;
				vy /= dist;
				let dTheta = Math.atan2(lvx * vy - lvy * vx, lvx * vx + lvy * vy);
				let dDist = dist - lDist;
				if (lDist === 0) {
					dDist = 0;
					dTheta = 0;
				}
				api.SDL_PushEvent({
					type: sdlEvents.SDL_MULTIGESTURE,
					mgesture: { touchId: f.touchId, dTheta, dDist, x: t.cx, y: t.cy, numFingers: t.down },
				});
			}
		} else if (event.type === sdlEvents.SDL_FINGERDOWN) {
			t.down++;
			t.cx = (t.cx * (t.down - 1) + x) / t.down;
			t.cy = (t.cy * (t.down - 1) + y) / t.down;
		}
	};

	// SDL_audio.c device table; SDL_WasInit is read through `api` once it exists
	const audioDevices = audio.createAudioDevices(
		{ SDL_WasInit: (flags) => api.SDL_WasInit(flags) },
		() => audioHost,
	);
	/** SDL_GameControllerInit: "Send added events for controllers currently attached". */
	const gameControllerInit = () => {
		for (let i = 0; i < joysticks.length; i++) {
			if (!joysticks[i].isGameController) continue;
			api.SDL_PushEvent({ type: sdlEvents.SDL_CONTROLLERDEVICEADDED, cdevice: { which: i } });
		}
	};

	const api = {
		...audio,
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
		SDL_INIT_HAPTIC,
		SDL_INIT_GAMECONTROLLER,
		SDL_INIT_EVENTS,
		SDL_INIT_SENSOR,
		SDL_INIT_EVERYTHING,
		SDL_WINDOW_FULLSCREEN,
		SDL_WINDOW_OPENGL,
		SDL_WINDOW_SHOWN,
		SDL_WINDOW_BORDERLESS,
		SDL_WINDOW_RESIZABLE,
		SDL_WINDOW_FULLSCREEN_DESKTOP,
		SDL_WINDOWPOS_CENTERED,
		SDL_SYSWM_UNKNOWN,
		SDL_SYSWM_KMSDRM,
		SDL_QUERY,
		SDL_PRESSED,
		SDL_RELEASED,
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
		/**
		 * SDL_InitSubSystem (SDL.c) — per-subsystem reference counts in SDL's order: EVENTS,
		 * TIMER, VIDEO, AUDIO, JOYSTICK, GAMECONTROLLER, then the rest. VIDEO, AUDIO and
		 * JOYSTICK imply EVENTS, GAMECONTROLLER implies JOYSTICK (audit SWA-15).
		 */
		SDL_InitSubSystem(flags) {
			if (flags & SDL_INIT_EVENTS) refIncr(SDL_INIT_EVENTS);
			if (flags & SDL_INIT_TIMER) refIncr(SDL_INIT_TIMER);
			if (flags & SDL_INIT_VIDEO) {
				if (shouldInit(SDL_INIT_VIDEO)) {
					initOrIncr(SDL_INIT_EVENTS);
					// SDL_VideoInit turns text input on (SDL_video.c), which is why GemRB stops
					// it right after creating its window (SDL20Video.cpp, port :421) — SWA-2
					textInput = true;
				}
				refIncr(SDL_INIT_VIDEO);
			}
			for (const flag of [SDL_INIT_AUDIO, SDL_INIT_JOYSTICK]) {
				if (!(flags & flag)) continue;
				if (shouldInit(flag)) initOrIncr(SDL_INIT_EVENTS);
				refIncr(flag);
			}
			if (flags & SDL_INIT_GAMECONTROLLER) {
				if (shouldInit(SDL_INIT_GAMECONTROLLER)) {
					initOrIncr(SDL_INIT_JOYSTICK);
					gameControllerInit();
				}
				refIncr(SDL_INIT_GAMECONTROLLER);
			}
			for (const flag of [SDL_INIT_HAPTIC, SDL_INIT_SENSOR]) if (flags & flag) refIncr(flag);
			return 0;
		},
		/**
		 * SDL_Quit (SDL.c) — every initialised subsystem, innermost first. `SDL_Quit` is
		 * `SDL_QuitSubSystem` over the whole init set, so a driver that tears the process down
		 * never has to know which subsystems it left running (found-issues SDL-1).
		 */
		SDL_Quit() {
			for (const flag of [
				SDL_INIT_SENSOR,
				SDL_INIT_HAPTIC,
				SDL_INIT_GAMECONTROLLER,
				SDL_INIT_JOYSTICK,
				SDL_INIT_AUDIO,
				SDL_INIT_VIDEO,
				SDL_INIT_TIMER,
				SDL_INIT_EVENTS,
			]) {
				if (refcount[bitIndex(flag)] > 0) api.SDL_QuitSubSystem(flag);
			}
		},
		/** SDL_QuitSubSystem (SDL.c) — SDL's quit order; a subsystem stops at its last quit. */
		SDL_QuitSubSystem(flags) {
			if (flags & SDL_INIT_SENSOR) refDecr(SDL_INIT_SENSOR);
			if (flags & SDL_INIT_GAMECONTROLLER) {
				if (shouldQuit(SDL_INIT_GAMECONTROLLER)) {
					controllers.clear(); // SDL_GameControllerQuit closes every controller
					api.SDL_QuitSubSystem(SDL_INIT_JOYSTICK);
				}
				refDecr(SDL_INIT_GAMECONTROLLER);
			}
			if (flags & SDL_INIT_JOYSTICK) {
				if (shouldQuit(SDL_INIT_JOYSTICK)) {
					joysticks = []; // SDL_JoystickQuit: the drivers forget their devices
					api.SDL_QuitSubSystem(SDL_INIT_EVENTS);
				}
				refDecr(SDL_INIT_JOYSTICK);
			}
			if (flags & SDL_INIT_HAPTIC) refDecr(SDL_INIT_HAPTIC);
			if (flags & SDL_INIT_AUDIO) {
				if (shouldQuit(SDL_INIT_AUDIO)) {
					audioDevices.audioQuit(); // SDL_AudioQuit closes every open device
					api.SDL_QuitSubSystem(SDL_INIT_EVENTS);
				}
				refDecr(SDL_INIT_AUDIO);
			}
			if (flags & SDL_INIT_VIDEO) {
				if (shouldQuit(SDL_INIT_VIDEO)) api.SDL_QuitSubSystem(SDL_INIT_EVENTS);
				refDecr(SDL_INIT_VIDEO);
			}
			if (flags & SDL_INIT_TIMER) refDecr(SDL_INIT_TIMER);
			if (flags & SDL_INIT_EVENTS) refDecr(SDL_INIT_EVENTS);
		},
		/** SDL_WasInit — one flag answers by its own count; 0 asks about everything. */
		SDL_WasInit(flags) {
			const ask = flags || SDL_INIT_EVERYTHING;
			let up = 0;
			for (let i = 0; i < 32; i++) if (ask & (1 << i) && refcount[i] > 0) up |= 1 << i;
			return up >>> 0;
		},
		/**
		 * Host seam (not SDL API): install video-side hooks after creation — the canvas,
		 * renderer backend, refresh rate, fullscreen/capture/cursor/title hooks and the
		 * SDL_PumpEvents device pump. One SDL instance per page (rule 23, audit SWA-13).
		 * @param {Record<string, any>} hooks
		 */
		/** Host seam: how many pictures the window has shown (SDL_RenderPresent). */
		get presented() {
			return mouseWindow?.renderer?.presented ?? 0;
		},
		/** Host seam: real pixels behind one window pixel, each way. */
		get pixelDensity() {
			return host.density ?? 1;
		},
		/** Host seam: change `pixelDensity` while running, and look again at which dense twins to show. */
		setPixelDensity(density) {
			const renderer = mouseWindow?.renderer;
			if (renderer && render.SDL_RefreshDensity(renderer, density) !== 0) return false;
			host.density = density; // without a renderer yet, it starts with it
			return true;
		},
		setVideoHost(hooks) {
			for (const [k, v] of Object.entries(hooks ?? {})) {
				if (!VIDEO_HOST_KEYS.includes(k)) {
					error.SDL_SetError(`setVideoHost: unknown video host hook "${k}"`);
					continue;
				}
				host[k] = v;
			}
		},
		SDL_SetHint(name, value) {
			if (value == null)
				hints.delete(name); // a NULL value leaves the hint unset
			else hints.set(name, String(value));
			return 1;
		},
		SDL_GetHint: (name) => hints.get(name) ?? null,
		/**
		 * SDL_ShowCursor(toggle) — SDL_QUERY reports, ENABLE/DISABLE switch the system
		 * cursor and return the new state (SDL_mouse.c). GemRB disables it at Init
		 * (SDLVideo.cpp:60) and draws its own (WindowManager::DrawCursor).
		 */
		SDL_ShowCursor(toggle) {
			if (toggle >= 0) {
				const shown = Boolean(toggle);
				if (shown !== cursorShown) host.showCursor?.(shown);
				cursorShown = shown;
			}
			return cursorShown ? SDL_ENABLE : SDL_DISABLE;
		},

		// --- video ---
		SDL_CreateWindow(title, _x, _y, w, h, flags) {
			if (!api.SDL_WasInit(SDL_INIT_VIDEO)) {
				error.SDL_SetError("Video subsystem has not been initialized");
				return null;
			}
			const window = new SDL_Window(
				title,
				w,
				h,
				flags,
				backendFor,
				api.SDL_GetHint,
				nextWindowId++,
			);
			mouseWindow ??= window;
			if (title) host.setWindowTitle?.(String(title)); // SDL_CreateWindow → SDL_SetWindowTitle
			return window;
		},
		SDL_DestroyWindow(window) {
			if (window?.renderer) render.SDL_DestroyRenderer(window.renderer);
			if (mouseWindow === window) mouseWindow = null; // the host input target is gone
		},
		SDL_GetWindowID: (window) => window?.id ?? 0,
		/** SDL_SetWindowTitle — SDL's Emscripten backend sets the page title. */
		SDL_SetWindowTitle(window, title) {
			if (!window) return;
			window.title = title;
			host.setWindowTitle?.(String(title));
		},
		SDL_SetWindowSize(window, w, h) {
			window.w = w;
			window.h = h;
			const b = window.renderer?.backend;
			if (b?.resize) b.resize(w, h);
			else if (host.canvas) {
				host.canvas.width = w;
				host.canvas.height = h;
			}
		},
		SDL_GetWindowSize: (window) => ({ w: window.w, h: window.h }),
		SDL_SetWindowFullscreen(window, flags) {
			if (!host.setFullscreen) return error.SDL_Unsupported("SDL_SetWindowFullscreen");
			const ok = host.setFullscreen(Boolean(flags & SDL_WINDOW_FULLSCREEN));
			if (!ok) return error.SDL_SetError("The host refused the fullscreen change");
			window.flags = (window.flags & ~SDL_WINDOW_FULLSCREEN_DESKTOP) | flags;
			return 0;
		},
		SDL_GetWindowGrab: (window) => (window.grab ? 1 : 0),
		SDL_SetWindowGrab(window, grabbed) {
			window.grab = Boolean(grabbed);
		},
		SDL_CaptureMouse(enabled) {
			if (!host.captureMouse) return error.SDL_Unsupported("SDL_CaptureMouse");
			if (!host.captureMouse(Boolean(enabled)))
				return error.SDL_SetError("The host refused the mouse capture change");
			return 0;
		},
		/**
		 * SDL_GetWindowWMInfo — SDL returns SDL_TRUE only for a backend it knows, filling
		 * `info.subsystem` (SDL_syswm.h:154–161). A canvas host has no system window manager, so the
		 * default is SDL_FALSE; a host that does (a Node/SDL build on Linux TTY, say) supplies
		 * `getWindowWMInfo()` and the proxy reports its subsystem, which is what makes GemRB's KMSDRM
		 * soft-fullscreen probe reachable (SDL20Video.cpp:156–168).
		 */
		SDL_GetWindowWMInfo(_window, info) {
			if (typeof host.getWindowWMInfo !== "function") return 0;
			const subsystem = host.getWindowWMInfo();
			if (subsystem === undefined || subsystem === null) return 0;
			info.subsystem = subsystem;
			return 1;
		},
		SDL_GetNumVideoDisplays: () => 1,
		/** SDL_GetCurrentDisplayMode(index, mode) — fills the struct. */
		SDL_GetCurrentDisplayMode(_index, mode) {
			const c = host.canvas;
			mode.format = pixels.SDL_PIXELFORMAT_RGB888;
			mode.w = c?.width ?? 0;
			mode.h = c?.height ?? 0;
			mode.refresh_rate = Math.round(host.refreshRate?.() ?? 0);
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
			// SDL_PushEvent stamps the event; the queue holds the union bytes (S10/S11)
			const bytes = encodeEvent(event, api.SDL_GetTicks());
			if (!bytes) return error.SDL_SetError("SDL_PushEvent: event without a numeric type");
			events.push(bytes);
			gestureProcessEvent(event); // SDL_events.c: after the event is queued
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
				wheel: {
					windowID: windowID(),
					which: 0,
					x: ix,
					y: iy,
					preciseX: x,
					preciseY: y,
					direction,
					mouseX: mouse.x, // SDL 2.26+: the stored mouse position, not the wheel's
					mouseY: mouse.y,
				},
			});
		},
		/**
		 * SDL_SendMouseMotion(window, mouseID, 0, x, y) — SDL_PrivateSendMouseMotion (SDL_mouse.c)
		 * in absolute mode: xrel/yrel against the last position (0 on the first one), a
		 * motion that does not move the mouse is dropped, `state` is SDL's button state.
		 * @returns {number} 1 queued, 0 dropped, -1 refused
		 */
		sendMouseMotion(px, py, which = 0) {
			const x = Math.trunc(px);
			const y = Math.trunc(py);
			let xrel = x - mouse.lastX;
			let yrel = y - mouse.lastY;
			if (!mouse.hasPosition) {
				// "Ignore relative motion when first positioning the mouse"
				xrel = 0;
				yrel = 0;
				mouse.hasPosition = true;
			} else if (!xrel && !yrel) {
				return 0; // "Drop events that don't change state"
			}
			mouse.x = mouse.lastX = x;
			mouse.y = mouse.lastY = y;
			return api.SDL_PushEvent({
				type: sdlEvents.SDL_MOUSEMOTION,
				motion: { windowID: windowID(), which, state: mouse.buttonstate, x, y, xrel, yrel },
			});
		},
		/**
		 * SDL_SendMouseButton(window, mouseID, state, button) — SDL_PrivateSendMouseButton:
		 * a press or release that does not change the button state is dropped; `clicks`
		 * counts presses within SDL_HINT_MOUSE_DOUBLE_CLICK_TIME (500 ms) and _RADIUS
		 * (32 px), capped at 255; x/y are the mouse position SDL already holds.
		 * @returns {number} 1 queued, 0 dropped, -1 refused
		 */
		sendMouseButton(state, sdlButton, which = 0) {
			const button = sdlButton & 0xff;
			const mask = sdlEvents.SDL_BUTTON(button);
			const pressed = state === SDL_PRESSED;
			const buttonstate = pressed ? mouse.buttonstate | mask : mouse.buttonstate & ~mask;
			if (buttonstate === mouse.buttonstate) return 0; // "no state change"
			mouse.buttonstate = buttonstate;
			let click = clickstate.get(button);
			if (!click) {
				click = { lastTimestamp: 0, lastX: 0, lastY: 0, clickCount: 0 };
				clickstate.set(button, click); // ≤ 256 entries: buttons are Uint8
			}
			if (pressed) {
				const time = Number(api.SDL_GetHint("SDL_MOUSE_DOUBLE_CLICK_TIME")) || DOUBLE_CLICK_TIME_MS;
				const radius =
					Number(api.SDL_GetHint("SDL_MOUSE_DOUBLE_CLICK_RADIUS")) || DOUBLE_CLICK_RADIUS;
				const ticks = api.SDL_GetTicks64();
				if (
					ticks >= click.lastTimestamp + time ||
					Math.abs(mouse.x - click.lastX) > radius ||
					Math.abs(mouse.y - click.lastY) > radius
				) {
					click.clickCount = 0;
				}
				click.lastTimestamp = ticks;
				click.lastX = mouse.x;
				click.lastY = mouse.y;
				if (click.clickCount < 255) click.clickCount++;
			}
			return api.SDL_PushEvent({
				type: pressed ? sdlEvents.SDL_MOUSEBUTTONDOWN : sdlEvents.SDL_MOUSEBUTTONUP,
				button: {
					windowID: windowID(),
					which,
					button,
					state,
					clicks: click.clickCount,
					x: mouse.x,
					y: mouse.y,
				},
			});
		},
		/** SDL_GetMouseState — the button mask, with the position written to `pos` if given. */
		SDL_GetMouseState(pos) {
			if (pos) {
				pos.x = mouse.x;
				pos.y = mouse.y;
			}
			return mouse.buttonstate;
		},
		/**
		 * SDL_SendWindowEvent (SDL_windowevents.c) for the events a web backend sends:
		 * ENTER/LEAVE are dropped when SDL_WINDOW_MOUSE_FOCUS already matches,
		 * FOCUS_GAINED/LOST when SDL_WINDOW_INPUT_FOCUS does; others always post.
		 * @returns {number} 1 queued, 0 dropped, -1 refused
		 */
		sendWindowEvent(windowevent, data1 = 0, data2 = 0) {
			const w = mouseWindow;
			if (w) {
				const E = sdlEvents;
				const flag =
					windowevent === E.SDL_WINDOWEVENT_ENTER || windowevent === E.SDL_WINDOWEVENT_LEAVE
						? "mouseFocus"
						: windowevent === E.SDL_WINDOWEVENT_FOCUS_GAINED ||
								windowevent === E.SDL_WINDOWEVENT_FOCUS_LOST
							? "inputFocus"
							: null;
				if (flag) {
					const on =
						windowevent === E.SDL_WINDOWEVENT_ENTER ||
						windowevent === E.SDL_WINDOWEVENT_FOCUS_GAINED;
					if (w[flag] === on) return 0;
					w[flag] = on;
				}
			}
			return api.SDL_PushEvent({
				type: sdlEvents.SDL_WINDOWEVENT,
				window: { windowID: windowID(), event: windowevent, data1, data2 },
			});
		},
		/** SDL_PumpEvents — the host gathers device state here (joysticks: SDL_JoystickUpdate). */
		SDL_PumpEvents() {
			host.pumpEvents?.(api);
		},
		/**
		 * SDL_PollEvent(event) — pumps, then copies the next queued event into `event`,
		 * which becomes a byte-exact SDL_Event union (SDL_event_union.js).
		 */
		SDL_PollEvent(event) {
			if (!event) return error.SDL_SetError("SDL_PollEvent: invalid event"); // SDL_InvalidParamError("event")
			api.SDL_PumpEvents();
			const next = events.shift();
			if (!next) return 0;
			fillEvent(event, next);
			return 1;
		},
		SDL_GetModState: () => modState,
		/** SDL_GetKeyboardState — SDL_NUM_SCANCODES bytes, 1 while the key is down (live view). */
		SDL_GetKeyboardState: () => keystate,
		/**
		 * SDL_SendKeyboardKey(state, scancode) — SDL_SendKeyboardKeyInternal. `sym` is the
		 * layout's keycode for the scancode and `mod` the modifier state the backend synced
		 * from the host (the Cocoa/X11 backends sync it from the OS the same way). Repeat is
		 * SDL's: a press of a key already down; a release of a key that is not down is
		 * dropped, as is scancode 0 (SDL_SCANCODE_UNKNOWN).
		 * @returns {number} 1 queued, 0 dropped, -1 refused
		 */
		sendKeyboardKey(state, scancode, sym, mod = modState) {
			if (!scancode || scancode >= sdlEvents.SDL_NUM_SCANCODES) return 0;
			const pressed = state === SDL_PRESSED ? 1 : 0;
			const repeat = pressed && keystate[scancode] ? 1 : 0;
			if (keystate[scancode] === pressed && !repeat) return 0; // "Drop events that don't change state"
			keystate[scancode] = pressed;
			modState = mod;
			return api.SDL_PushEvent({
				type: pressed ? sdlEvents.SDL_KEYDOWN : sdlEvents.SDL_KEYUP,
				key: { windowID: windowID(), state, repeat, keysym: { scancode, sym, mod } },
			});
		},
		/**
		 * SDL_ResetKeyboard — release every key that is down (focus loss). Each release
		 * clears its modifier bit as SDL_SendKeyboardKeyInternal does; lock bits stay.
		 */
		resetKeyboard() {
			for (let scancode = 1; scancode < keystate.length; scancode++) {
				if (!keystate[scancode]) continue;
				const sym = api.SDL_GetKeyFromScancode(scancode);
				api.sendKeyboardKey(SDL_RELEASED, scancode, sym, modState & ~modifierForKeycode(sym));
			}
		},
		/**
		 * SDL_SendKeyboardText — posted only while text input is on (SDL_StartTextInput
		 * enables SDL_TEXTINPUT); text whose first byte is a control character is dropped;
		 * long text goes out in 31-byte pieces.
		 * @returns {number} 1 if anything was queued, else 0
		 */
		sendKeyboardText(text) {
			const s = String(text ?? "");
			const first = s.charCodeAt(0);
			if (!s || first < 0x20 || first === 127) return 0;
			if (!textInput) return 0;
			let posted = 0;
			for (const piece of splitTextInput(s)) {
				if (
					api.SDL_PushEvent({
						type: sdlEvents.SDL_TEXTINPUT,
						text: { windowID: windowID(), text: piece },
					}) > 0
				)
					posted = 1;
			}
			return posted;
		},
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
		SDL_SetTextInputRect(rect) {
			if (rect) host.setTextInputRect?.({ ...rect });
		},
		SDL_StartTextInput() {
			textInput = true;
		},
		SDL_StopTextInput() {
			textInput = false;
		},
		SDL_IsTextInputActive: () => (textInput ? 1 : 0),
		// --- touch (SDL_touch.c) ---
		SDL_GetNumTouchDevices: () => touches.size,
		SDL_GetTouchDevice(index) {
			const id = [...touches.keys()][index];
			if (id === undefined) {
				error.SDL_SetError(`Unknown touch device index ${index}`);
				return 0;
			}
			return id;
		},
		SDL_GetNumTouchFingers(touchId) {
			const t = touches.get(touchId);
			if (!t) {
				error.SDL_SetError(`Unknown touch device id ${touchId}`);
				return 0;
			}
			return t.fingers.length;
		},
		SDL_GetTouchFinger(touchId, index) {
			const t = touches.get(touchId);
			if (!t) {
				error.SDL_SetError(`Unknown touch device id ${touchId}`);
				return null;
			}
			const f = t.fingers[index];
			if (!f) {
				error.SDL_SetError(`Unknown touch finger ${index}`);
				return null;
			}
			return { ...f };
		},
		/** Host seam: SDL_AddTouch (idempotent, as the Emscripten backend calls it per event). */
		addTouch(touchId) {
			if (!touches.has(touchId)) touches.set(touchId, { fingers: [], down: 0, cx: 0, cy: 0 });
		},
		/** Host seam: SDL_SendTouch(id, fingerid, window, down, x, y, pressure) — x/y 0..1. */
		sendTouch(touchId, fingerId, down, x, y, pressure = 1) {
			const t = touches.get(touchId);
			if (!t) return error.SDL_SetError(`Unknown touch device id ${touchId}`);
			touchToMouse(touchId, fingerId, down, x, y);
			const i = t.fingers.findIndex((f) => f.id === fingerId);
			const type = down ? sdlEvents.SDL_FINGERDOWN : sdlEvents.SDL_FINGERUP;
			if (down) {
				if (i >= 0) api.sendTouch(touchId, fingerId, false, x, y, pressure); // already down: up first
				t.fingers.push({ id: fingerId, x, y, pressure });
			} else if (i < 0) {
				return 0; // this finger is already up
			}
			// FINGERUP reports where the finger last was (SDL_SendTouch: finger->x/y)
			const at = down ? { x, y } : t.fingers[t.fingers.findIndex((f) => f.id === fingerId)];
			api.SDL_PushEvent({
				type,
				tfinger: {
					touchId,
					fingerId,
					x: at.x,
					y: at.y,
					dx: 0,
					dy: 0,
					pressure,
					windowID: windowID(),
				},
			});
			if (!down)
				t.fingers.splice(
					t.fingers.findIndex((f) => f.id === fingerId),
					1,
				);
			return 0;
		},
		/** Host seam: SDL_SendTouchMotion(id, fingerid, window, x, y, pressure). */
		sendTouchMotion(touchId, fingerId, x, y, pressure = 1) {
			const t = touches.get(touchId);
			if (!t) return error.SDL_SetError(`Unknown touch device id ${touchId}`);
			if (
				touchMouse.touching &&
				touchMouse.touchId === touchId &&
				touchMouse.fingerId === fingerId
			) {
				const p = touchPixel(x, y);
				if (p) pushTouchMouse(sdlEvents.SDL_MOUSEMOTION, p);
			}
			const f = t.fingers.find((g) => g.id === fingerId);
			if (!f) return api.sendTouch(touchId, fingerId, true, x, y, pressure);
			const dx = x - f.x;
			const dy = y - f.y;
			const dp = pressure - f.pressure;
			if (dx === 0 && dy === 0 && dp === 0) return 0; // drop events that change nothing
			f.x = x;
			f.y = y;
			f.pressure = pressure;
			api.SDL_PushEvent({
				type: sdlEvents.SDL_FINGERMOTION,
				tfinger: { touchId, fingerId, x, y, dx, dy, pressure, windowID: windowID() },
			});
			return 0;
		},

		// --- joysticks / game controllers (SDL_joystick.c, SDL_gamecontroller.c) ---
		SDL_NumJoysticks: () => joysticks.length,
		SDL_IsGameController: (index) => (joysticks[index]?.isGameController ? 1 : 0),
		SDL_GameControllerOpen(index) {
			const j = joysticks[index];
			if (!j) {
				error.SDL_SetError(`There are ${joysticks.length} joysticks available`);
				return null;
			}
			if (!j.isGameController) {
				error.SDL_SetError(`Couldn't find mapping for device (${index})`);
				return null;
			}
			let c = controllers.get(j.instanceId);
			if (!c) {
				c = {
					instanceId: j.instanceId,
					name: j.controllerName ?? j.name, // the mapping's name (SDL_GameControllerName)
					refs: 0,
					// the logical state RecenterGameController and the getters read
					buttons: new Uint8Array(sdlEvents.SDL_CONTROLLER_BUTTON_MAX),
					axes: new Int16Array(sdlEvents.SDL_CONTROLLER_AXIS_MAX),
				};
				controllers.set(j.instanceId, c);
			}
			c.refs++;
			return c;
		},
		SDL_GameControllerFromInstanceID: (id) => controllers.get(id) ?? null,
		SDL_GameControllerGetAttached: (c) =>
			c && joysticks.some((j) => j.instanceId === c.instanceId) ? 1 : 0,
		SDL_GameControllerName: (c) => c?.name ?? null,
		/** SDL_GameControllerGetButton — 1 while held (0 for an unknown button or controller). */
		SDL_GameControllerGetButton: (c, button) => c?.buttons?.[button] ?? 0,
		/** SDL_GameControllerGetAxis — the last value sent for the axis. */
		SDL_GameControllerGetAxis: (c, axis) => c?.axes?.[axis] ?? 0,
		SDL_GameControllerClose(c) {
			if (!c || controllers.get(c.instanceId) !== c) return;
			if (--c.refs <= 0) controllers.delete(c.instanceId);
		},
		/**
		 * Host seam: a joystick appeared (SDL_PrivateJoystickAdded). While the game-controller
		 * subsystem is up, its event watcher turns SDL_JOYDEVICEADDED into
		 * SDL_CONTROLLERDEVICEADDED (device index) for a game controller.
		 * `controllerName` is the mapping's name (Emscripten's default: "Standard Gamepad").
		 */
		joystickAdded({ instanceId, name = "", isGameController = false, controllerName }) {
			if (!api.SDL_WasInit(SDL_INIT_JOYSTICK)) {
				error.SDL_SetError(
					`joystickAdded(${instanceId}): the joystick subsystem is not initialized`,
				);
				return;
			}
			if (joysticks.some((j) => j.instanceId === instanceId)) return;
			joysticks = [...joysticks, { instanceId, name, isGameController, controllerName }];
			if (isGameController && api.SDL_WasInit(SDL_INIT_GAMECONTROLLER))
				api.SDL_PushEvent({
					type: sdlEvents.SDL_CONTROLLERDEVICEADDED,
					cdevice: { which: joysticks.length - 1 }, // the device index
				});
		},
		/**
		 * Host seam: a joystick went away (SDL_PrivateJoystickRemoved). The game-controller
		 * watcher recenters an opened controller (RecenterGameController: button-ups, axes
		 * to 0) and then reports REMOVED for any joystick — "We don't know if this was a
		 * game controller, so go ahead and send an event" (audit SWA-17).
		 */
		joystickRemoved(instanceId) {
			if (!joysticks.some((j) => j.instanceId === instanceId)) return;
			const c = controllers.get(instanceId);
			if (c) {
				for (let b = 0; b < c.buttons.length; b++)
					if (c.buttons[b]) api.controllerButton(instanceId, b, false);
				for (let a = 0; a < c.axes.length; a++)
					if (c.axes[a] !== 0) api.controllerAxis(instanceId, a, 0);
			}
			joysticks = joysticks.filter((j) => j.instanceId !== instanceId);
			if (api.SDL_WasInit(SDL_INIT_GAMECONTROLLER))
				api.SDL_PushEvent({
					type: sdlEvents.SDL_CONTROLLERDEVICEREMOVED,
					cdevice: { which: instanceId },
				});
		},
		/** Host seam: SDL_PrivateGameControllerAxis — opened controllers only, no dedupe. */
		controllerAxis(instanceId, axis, value) {
			const c = controllers.get(instanceId);
			if (!c) return;
			if (axis >= 0 && axis < c.axes.length) c.axes[axis] = value;
			api.SDL_PushEvent({
				type: sdlEvents.SDL_CONTROLLERAXISMOTION,
				caxis: { which: instanceId, axis, value },
			});
		},
		/** Host seam: SDL_PrivateGameControllerButton — opened controllers only. */
		controllerButton(instanceId, button, pressed) {
			const c = controllers.get(instanceId);
			if (!c) return;
			if (button >= 0 && button < c.buttons.length) c.buttons[button] = pressed ? 1 : 0;
			api.SDL_PushEvent({
				type: pressed ? sdlEvents.SDL_CONTROLLERBUTTONDOWN : sdlEvents.SDL_CONTROLLERBUTTONUP,
				cbutton: { which: instanceId, button },
			});
		},

		/**
		 * Clipboard. A browser hands clipboard text to the page only inside a paste
		 * event, so the host keeps this mirror current (setClipboardMirror) and delivers
		 * the paste shortcut's key event after it (sdl-input.js). The driver's own
		 * SDL_HasClipboardText/SDL_GetClipboardText reads then match desktop SDL.
		 */
		SDL_HasClipboardText: () => (clipboard ? 1 : 0),
		SDL_GetClipboardText: () => clipboard,
		SDL_SetClipboardText(text) {
			clipboard = text == null ? "" : String(text);
			return 0;
		},
		/** Host seam: the system clipboard text the host last observed. */
		setClipboardMirror(text) {
			clipboard = text == null ? "" : String(text);
		},
		SDL_free: () => {},
		/** Host seam: install the platform audio output (see SDL_audio.js createAudioDevices). */
		setAudioHost(output) {
			audioHost = output ?? null;
		},
		...audioDevices,
	};
	// SDL_mixer links against this SDL (Mix_* reads SDL_GetTicks and the audio device)
	createMixer(api);
	return api;
}
