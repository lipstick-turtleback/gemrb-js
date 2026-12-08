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
export const SDL_INIT_GAMECONTROLLER = 0x2000;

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
	constructor(title, w, h, flags, createBackend, getHint = () => null) {
		this.title = title;
		this.w = w;
		this.h = h;
		this.flags = flags;
		this.createBackend = createBackend;
		this.getHint = getHint; // SDL_GetHint, read by SDL_CreateTexture (scale quality)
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
 *   showCursor?: (on: boolean) => void,
 *   setWindowTitle?: (title: string) => void,
 *   pumpEvents?: (sdl: object) => void,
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
	let cursorShown = true; // SDL_mouse.c: the system cursor starts visible
	let clipboard = ""; // the host's view of the system clipboard (see setClipboardMirror)
	let initialized = 0;
	let mouseWindow = null; // the window touch→mouse emulation targets (SDL_GetMouseFocus)
	// SDL_touch.c: touch devices with their down fingers; SDL_gesture.c per-device state
	const touches = new Map(); // touchId -> { fingers: SDL_Finger[], down, cx, cy }
	const touchMouse = { touching: false, touchId: 0, fingerId: 0, buttons: 0, x: null, y: null };
	// SDL_joystick.c / SDL_gamecontroller.c: attached devices in device-index order
	let joysticks = []; // { instanceId, name, isGameController }
	const controllers = new Map(); // instanceId -> opened SDL_GameController
	// SDL_audio.c: the platform's audio output (null = SDL's dummy driver)
	let audioHost = opts.audio ?? null;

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

	/** Touch position (0..1) → window pixels, clamped (SDL_SendTouch's pos_x/pos_y). */
	const touchPixel = (x, y) => {
		const w = mouseWindow;
		if (!w) return null;
		const clamp = (v, max) => Math.min(Math.max(v, 0), max - 1);
		return { x: clamp(Math.trunc(x * w.w), w.w), y: clamp(Math.trunc(y * w.h), w.h) };
	};
	/** SDL_SendMouseMotion / SDL_SendMouseButton with SDL_TOUCH_MOUSEID. */
	const pushTouchMouse = (type, p, pressed) => {
		const which = sdlEvents.SDL_TOUCH_MOUSEID;
		if (type === sdlEvents.SDL_MOUSEMOTION) {
			// SDL_PrivateSendMouseMotion drops a motion that does not move the mouse
			if (touchMouse.x === p.x && touchMouse.y === p.y) return;
			touchMouse.x = p.x;
			touchMouse.y = p.y;
			api.SDL_PushEvent({ type, motion: { which, state: touchMouse.buttons, x: p.x, y: p.y } });
			return;
		}
		const button = sdlEvents.SDL_BUTTON_LEFT;
		if (pressed) touchMouse.buttons |= sdlEvents.SDL_BUTTON(button);
		else touchMouse.buttons &= ~sdlEvents.SDL_BUTTON(button);
		api.SDL_PushEvent({ type, button: { which, button, clicks: 1, x: p.x, y: p.y } });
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
		SDL_INIT_GAMECONTROLLER,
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
		SDL_InitSubSystem(flags) {
			// SDL_InitSubSystem: the game-controller subsystem brings up joysticks
			const deps = flags & SDL_INIT_GAMECONTROLLER ? SDL_INIT_JOYSTICK : 0;
			initialized |= flags | deps;
			return 0;
		},
		SDL_QuitSubSystem(flags) {
			initialized &= ~flags;
		},
		SDL_WasInit: (flags) => initialized & flags,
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
				if (shown !== cursorShown) opts.showCursor?.(shown);
				cursorShown = shown;
			}
			return cursorShown ? SDL_ENABLE : SDL_DISABLE;
		},

		// --- video ---
		SDL_CreateWindow(title, _x, _y, w, h, flags) {
			if (!(initialized & SDL_INIT_VIDEO)) {
				error.SDL_SetError("Video subsystem has not been initialized");
				return null;
			}
			const window = new SDL_Window(title, w, h, flags, backendFor, api.SDL_GetHint);
			mouseWindow ??= window;
			if (title) opts.setWindowTitle?.(String(title)); // SDL_CreateWindow → SDL_SetWindowTitle
			return window;
		},
		SDL_DestroyWindow(window) {
			if (window?.renderer) render.SDL_DestroyRenderer(window.renderer);
		},
		/** SDL_SetWindowTitle — SDL's Emscripten backend sets the page title. */
		SDL_SetWindowTitle(window, title) {
			if (!window) return;
			window.title = title;
			opts.setWindowTitle?.(String(title));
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
		/**
		 * SDL_GetWindowWMInfo — SDL returns SDL_TRUE only for a backend it knows, filling
		 * `info.subsystem` (SDL_syswm.h:154–161). A canvas host has no system window manager, so the
		 * default is SDL_FALSE; a host that does (a Node/SDL build on Linux TTY, say) supplies
		 * `getWindowWMInfo()` and the proxy reports its subsystem, which is what makes GemRB's KMSDRM
		 * soft-fullscreen probe reachable (SDL20Video.cpp:154–166).
		 */
		SDL_GetWindowWMInfo(_window, info) {
			if (typeof opts.getWindowWMInfo !== "function") return 0;
			const subsystem = opts.getWindowWMInfo();
			if (subsystem === undefined || subsystem === null) return 0;
			info.subsystem = subsystem;
			return 1;
		},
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
				wheel: { which: 0, x: ix, y: iy, preciseX: x, preciseY: y, direction },
			});
		},
		/** SDL_PumpEvents — the host gathers device state here (joysticks: SDL_JoystickUpdate). */
		SDL_PumpEvents() {
			opts.pumpEvents?.(api);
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
			api.SDL_PushEvent({
				type,
				tfinger: { touchId, fingerId, x, y, dx: 0, dy: 0, pressure, windowID: 1 },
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
				tfinger: { touchId, fingerId, x, y, dx, dy, pressure, windowID: 1 },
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
				c = { instanceId: j.instanceId, name: j.name, refs: 0 };
				controllers.set(j.instanceId, c);
			}
			c.refs++;
			return c;
		},
		SDL_GameControllerFromInstanceID: (id) => controllers.get(id) ?? null,
		SDL_GameControllerGetAttached: (c) =>
			c && joysticks.some((j) => j.instanceId === c.instanceId) ? 1 : 0,
		SDL_GameControllerName: (c) => c?.name ?? null,
		SDL_GameControllerClose(c) {
			if (!c || controllers.get(c.instanceId) !== c) return;
			if (--c.refs <= 0) controllers.delete(c.instanceId);
		},
		/** Host seam: a joystick appeared (SDL_PrivateJoystickAdded + the controller watcher). */
		joystickAdded({ instanceId, name = "", isGameController = false }) {
			if (joysticks.some((j) => j.instanceId === instanceId)) return;
			joysticks = [...joysticks, { instanceId, name, isGameController }];
			if (isGameController && initialized & SDL_INIT_GAMECONTROLLER)
				api.SDL_PushEvent({
					type: sdlEvents.SDL_CONTROLLERDEVICEADDED,
					cdevice: { which: joysticks.length - 1 }, // the device index
				});
		},
		/** Host seam: a joystick went away (SDL_PrivateJoystickRemoved). */
		joystickRemoved(instanceId) {
			if (!joysticks.some((j) => j.instanceId === instanceId)) return;
			joysticks = joysticks.filter((j) => j.instanceId !== instanceId);
			// only an opened controller reports its removal (SDL_GameControllerEventWatcher)
			if (controllers.has(instanceId))
				api.SDL_PushEvent({
					type: sdlEvents.SDL_CONTROLLERDEVICEREMOVED,
					cdevice: { which: instanceId },
				});
		},
		/** Host seam: SDL_PrivateGameControllerAxis — opened controllers only. */
		controllerAxis(instanceId, axis, value) {
			if (!controllers.has(instanceId)) return;
			api.SDL_PushEvent({
				type: sdlEvents.SDL_CONTROLLERAXISMOTION,
				caxis: { which: instanceId, axis, value },
			});
		},
		/** Host seam: SDL_PrivateGameControllerButton — opened controllers only. */
		controllerButton(instanceId, button, pressed) {
			if (!controllers.has(instanceId)) return;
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
		setAudioHost(host) {
			audioHost = host ?? null;
		},
		...audio.createAudioDevices({ SDL_WasInit: (flags) => initialized & flags }, () => audioHost),
	};
	// SDL_mixer links against this SDL (Mix_* reads SDL_GetTicks and the audio device)
	createMixer(api);
	return api;
}
