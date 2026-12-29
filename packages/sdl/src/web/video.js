// SDL's video on a canvas of a page, as SDL's own Emscripten backend does it (SDL_emscriptenvideo.c).
// SPDX-License-Identifier: Zlib

import { createSDL } from "../index.js";
import { createPixiBackend } from "../render/pixi.js";
import { createWebGLBackend } from "../render/webgl.js";
import { canvasMouseCapture, setCanvasFullscreen } from "./canvas.js";
import { createGamepadPump } from "./gamepad.js";

const defaultLog = (message) => console.error(`SDL: ${message}`);

/** rAF samples taken for the refresh rate, and the wait bound (a hidden tab pauses rAF). */
const REFRESH_SAMPLES = 31;
const REFRESH_TIMEOUT_MS = 1500;

/**
 * The display refresh rate in Hz from the median requestAnimationFrame interval —
 * what SDL_GetCurrentDisplayMode reports natively. Resolves 0 (unknown, which GemRB
 * handles: SDL20Video.cpp:247–250) when rAF is missing or stalls past the bound,
 * logging why (rule 12).
 *
 * A hidden page gets no rAF callbacks, yet its display still has a rate. Sampling then
 * would report 0, and GemRB's CreateSDLDisplay returns before its SDL_StopTextInput at
 * 0 Hz (SDL20Video.cpp:248–257), leaving text input on and swallowing printable hotkeys.
 * So a hidden page waits until it is visible before sampling (audit SWA-20).
 * @param {((cb: (t: number) => void) => unknown)|undefined} [raf]
 * @param {number} [timeoutMs] bound on the sampling once it starts
 * @param {(message: string) => void} [log]
 * @param {{ hidden?: boolean, addEventListener?: Function, removeEventListener?: Function }} [doc]
 *   the host page, for its visibility (none in Node)
 * @returns {Promise<number>}
 */
export async function measureRefreshRate(
	raf = globalThis.requestAnimationFrame,
	timeoutMs = REFRESH_TIMEOUT_MS,
	log = defaultLog,
	doc = globalThis.document,
) {
	if (typeof raf !== "function") {
		log("no requestAnimationFrame in this host; display refresh rate unknown (0)");
		return 0;
	}
	if (doc?.hidden && typeof doc.addEventListener === "function") {
		log("page hidden: measuring the display refresh rate once it is visible");
		await new Promise((resolve) => {
			const onChange = () => {
				if (doc.hidden) return;
				doc.removeEventListener?.("visibilitychange", onChange);
				resolve();
			};
			doc.addEventListener("visibilitychange", onChange);
		});
	}
	return new Promise((resolve) => {
		const intervals = [];
		let last = 0;
		let done = false;
		const finish = (rate) => {
			if (done) return;
			done = true;
			clearTimeout(timer);
			if (!rate) log("no display refresh rate from requestAnimationFrame (stalled or 0 interval)");
			resolve(rate);
		};
		const timer = setTimeout(() => finish(0), timeoutMs);
		const sample = (time) => {
			if (done) return;
			if (last) intervals.push(time - last);
			last = time;
			if (intervals.length < REFRESH_SAMPLES - 1) {
				raf(sample);
				return;
			}
			intervals.sort((a, b) => a - b);
			const median = intervals[intervals.length >> 1];
			finish(median > 0 ? Math.round(1000 / median) : 0);
		};
		raf(sample);
	});
}

/**
 * SDL with `canvas` as its window. A program then calls SDL_Init, SDL_CreateWindow and SDL_CreateRenderer as anywhere.
 * @param {HTMLCanvasElement} canvas
 * @param {object} [options]
 * @param {"webgl"|"pixi"|"software"} [options.renderer]
 * @param {number} [options.width] of the window to come; only the Pixi renderer has to know it before
 * @param {number} [options.height]
 * @param {number} [options.density] how many real pixels stand behind one of the window's, each way; only for "webgl"
 * @param {ReturnType<typeof createSDL>} [options.SDL] the page's one SDL, when it has sound already: SDL is one library
 * @param {(message: string) => void} [options.log]
 * @returns {Promise<ReturnType<typeof createSDL>>}
 */
export async function createCanvasSDL(
	canvas,
	{ renderer = "webgl", width = 1024, height = 768, density = 1, SDL, log = defaultLog } = {},
) {
	let backend = renderer;
	if (renderer === "pixi") {
		const PIXI = await import("pixi.js");
		const pixi = await createPixiBackend(PIXI, { canvas, width, height, log });
		backend = () => pixi;
	}
	// a driver may ask for it as soon as the window is there (SDL_GetCurrentDisplayMode)
	const refreshRate = await measureRefreshRate(
		globalThis.requestAnimationFrame,
		REFRESH_TIMEOUT_MS,
		log,
		canvas.ownerDocument,
	);
	const videoHost = {
		backend,
		canvas,
		createWebGLBackend,
		density: renderer === "webgl" ? density : 1,
		// A program may take 0 for a failure and stop its setup there: GemRB then leaves text input on, and no letter works as
		// a hot key for the whole session (SDL20Video.cpp:248–257). 60 Hz is the likeliest rate of a browser that gave none.
		refreshRate: () => refreshRate || 60,
		setFullscreen: (on) => setCanvasFullscreen(canvas, on),
		captureMouse: canvasMouseCapture(canvas), // SDL_CaptureMouse → pointer capture
		pumpEvents: createGamepadPump(), // SDL_PumpEvents → SDL_JoystickUpdate
		showCursor: (on) => {
			canvas.style.cursor = on ? "" : "none"; // SDL_ShowCursor
		},
		setTextInputRect: ({ x, y, w, h }) => {
			// The IME expects viewport coordinates when an EditContext is attached.
			if (!canvas.editContext) return;
			const box = canvas.getBoundingClientRect();
			const sx = (box.width * videoHost.density) / canvas.width,
				sy = (box.height * videoHost.density) / canvas.height;
			canvas.editContext.updateControlBounds(
				new DOMRect(box.x + x * sx, box.y + y * sy, w * sx, h * sy),
			);
		},
		setWindowTitle: (title) => {
			if (canvas.ownerDocument) canvas.ownerDocument.title = title; // Emscripten_SetWindowTitle
		},
	};
	watchContext(canvas, log);
	if (!SDL) return createSDL({ ...videoHost, log });
	SDL.setVideoHost(videoHost);
	return SDL;
}

const watched = new WeakMap(); // canvas → its listener, so that a second start on it does not add another

/** The browser may take the graphics card away. Say so, and let it give it back. */
function watchContext(canvas, log) {
	canvas.removeEventListener?.("webglcontextlost", watched.get(canvas));
	const lost = (event) => {
		event.preventDefault?.();
		log("WebGL context lost");
	};
	watched.set(canvas, lost);
	canvas.addEventListener?.("webglcontextlost", lost);
}
