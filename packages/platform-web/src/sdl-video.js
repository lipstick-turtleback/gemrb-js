// SDL video for the browser: GemRB's own SDL 2 driver (the engine's mechanical port of
// plugins/SDLVideo/SDL20Video.cpp) running on @gemrb-js/sdl — by default on its own raw
// WebGL2 renderer (render/webgl.js, SDL's GLES2 renderer rules), or on the PixiJS
// renderer (`backend: "pixi"`, kept only as an opt-in comparison). This module
// is only wiring — every drawing decision is the engine's SDL20VideoDriver; the
// platform half is the SDL API implementation (packages/sdl).
//
// Host seams (decisions.md 2026-11-28 SDL compatibility layer):
// - the display is created at the host's video mode (opts.width/height), like
//   Interface::Init → Video::CreateDisplay with the configured Width/Height; the CSS
//   letterbox (fitCanvasToStage) scales the page element, never the mode.
// - core->config is installed before Init, as upstream loads GemRB.cfg first: the
//   driver reads GamepadSupport and ScaleQuality from it (SDL20Video.cpp:90, 111).
// - the display refresh rate is measured from requestAnimationFrame before
//   CreateSDLDisplay reads SDL_GetCurrentDisplayMode (SDL20Video.cpp:241–249).
// - loadFontFace: TTF rastering is the canvas driver's platform face service.
// - SDL_Delay is a no-op: frames are paced by requestAnimationFrame. SDL_PollEvent
//   drains the event queue the host fills (sdl-input.js → SDL_PushEvent); the driver's
//   PollEvents/ProcessEvent runs inside SwapBuffers (r1328).
// SPDX-License-Identifier: GPL-2.0-or-later

import { SDL20VideoDriver } from "@gemrb-js/engine";
import { createSDL, setDensePixels } from "@gemrb-js/sdl";
import { createPixiBackend } from "@gemrb-js/sdl/pixi";
import { createWebGLBackend } from "@gemrb-js/sdl/webgl";
import { loadFontFace } from "./font-face.js";
import { createGamepadPump } from "./sdl-gamepad.js";
import { canvasMouseCapture, setCanvasFullscreen } from "./video.js";

/** rAF samples taken for the refresh rate, and the wait bound (a hidden tab pauses rAF). */
const REFRESH_SAMPLES = 31;
const REFRESH_TIMEOUT_MS = 1500;

const defaultLog = (message) => console.error(`SDL: ${message}`);

/**
 * The display refresh rate in Hz from the median requestAnimationFrame interval —
 * what SDL_GetCurrentDisplayMode reports natively. Resolves 0 (unknown, which GemRB
 * handles: SDL20Video.cpp:245–248) when rAF is missing or stalls past the bound,
 * logging why (rule 12).
 *
 * A hidden page gets no rAF callbacks, yet its display still has a rate. Sampling then
 * would report 0, and GemRB's CreateSDLDisplay returns before its SDL_StopTextInput at
 * 0 Hz (SDL20Video.cpp:246–255), leaving text input on and swallowing printable hotkeys.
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
 * Create the engine's SDL20VideoDriver over `canvas`.
 * `density` is how many real pixels stand behind one pixel of the video mode, each way: 1, or 2 for
 * more detail in what has it, as TrueType letters do (docs/engine/plans/retina-plan.md).
 * `sharp` shows that detail in letters and lines. `video.setDetail` changes both while running.
 * @param {HTMLCanvasElement} canvas
 * @param {{
 *   backend?: "webgl"|"pixi"|"software",
 *   width?: number, height?: number, density?: number, sharp?: boolean,
 *   config?: Record<string, any>,
 *   SDL?: Record<string, any>,
 * }} [opts] width/height: the video mode (default 1024×768); config: core->config;
 *   SDL: the page's one SDL instance (createSDL) to attach to — real SDL is one library
 *   shared by the audio and video plugins (audit SWA-13); omitted, a new one is made
 */
export async function createSDLVideo(canvas, opts = {}) {
	const kind = opts.backend ?? "webgl";
	const density = kind === "webgl" ? (opts.density ?? 1) : 1; // the other renderers draw 1:1
	let sharp = opts.sharp ?? density > 1;
	const log = defaultLog;
	let backend = kind;
	if (kind === "pixi") {
		const PIXI = await import("pixi.js");
		const pixi = await createPixiBackend(PIXI, {
			canvas,
			width: opts.width ?? 1024,
			height: opts.height ?? 768,
			log,
		});
		backend = () => pixi;
	}
	// SDL reads the display refresh rate (SDL20Video.cpp:241–249).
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
		density,
		refreshRate: () => refreshRate,
		setFullscreen: (on) => setCanvasFullscreen(canvas, on),
		captureMouse: canvasMouseCapture(canvas), // SDL_CaptureMouse → pointer capture
		pumpEvents: createGamepadPump(), // SDL_PumpEvents → SDL_JoystickUpdate
		showCursor: (on) => {
			canvas.style.cursor = on ? "" : "none"; // SDL_ShowCursor
		},
		setWindowTitle: (title) => {
			if (canvas.ownerDocument) canvas.ownerDocument.title = title; // Emscripten_SetWindowTitle
		},
	};
	let SDL = opts.SDL;
	if (SDL) SDL.setVideoHost(videoHost);
	else SDL = createSDL({ ...videoHost, log });
	const video = new SDL20VideoDriver(SDL);
	video.core = { config: opts.config ?? {} }; // the host replaces it with the full seam later
	// Interface::InitVideo + CreateDisplay (Interface.cpp:458–466, 1083–1092) belong to boot,
	// which runs both on this driver. Running them here too built a second SDL window and
	// renderer and leaked the first (CHU-6). The host only states the video mode.
	video.screenSize = { w: opts.width ?? 1024, h: opts.height ?? 768 };

	// the renderer exists only once boot has created the display
	Object.defineProperty(video, "backend", {
		configurable: true,
		get: () => `sdl-${video.renderer?.name ?? kind}`,
	});
	video.SDL = SDL;
	video.loadFontFace = (bytes, pxSize) =>
		loadFontFace(
			bytes,
			pxSize,
			(cw, ch) => {
				const c = document.createElement("canvas");
				c.width = cw;
				c.height = ch;
				return c;
			},
			kind === "webgl" ? 2 : 1, // also while they are not shown: the switch works at once
		);
	Object.defineProperties(video, {
		density: { configurable: true, get: () => SDL.pixelDensity },
		sharp: { configurable: true, get: () => sharp && SDL.pixelDensity > 1 },
	});
	video.setDetail = (detail) => {
		if (kind !== "webgl") {
			log(`sdl-video: the ${kind} renderer draws one pixel for each of the game's`);
			return false;
		}
		sharp = detail.sharp;
		return SDL.setPixelDensity(detail.density);
	};
	// the engine offers its letters without a word on when; those follow the switch
	video.setDensePixels = (pixels, d, dense, shown = () => sharp, once = false) =>
		setDensePixels(pixels, d, dense, shown, once);
	/** Whether a denser twin may be a function that paints it on the graphics card. */
	video.paintsPictures = kind === "webgl";
	/** How the next pictures are drawn (COPY_STYLE); false where the renderer has no such styles. */
	video.setCopyStyle = (style) => {
		const { setCopyStyle } = video.renderer?.backend ?? {};
		setCopyStyle?.(style);
		return setCopyStyle !== undefined;
	};
	video.getStats = () => ({
		backend: video.backend,
		screenSize: { ...video.screenSize },
		textures: video.renderer?.textures.size ?? 0,
	});
	// H-14: named + replaceable, so a re-boot on the same canvas doesn't stack listeners.
	const onCtxLost = (e) => {
		e.preventDefault?.(); // allow the context to be restored (SDL_RENDER_DEVICE_RESET upstream)
		console.error("sdl-video: WebGL context lost", e);
	};
	canvas.removeEventListener?.("webglcontextlost", canvas.__grbCtxLost);
	canvas.__grbCtxLost = onCtxLost;
	canvas.addEventListener?.("webglcontextlost", onCtxLost);
	return video;
}
