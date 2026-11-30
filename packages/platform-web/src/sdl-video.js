// SDL video for the browser: GemRB's own SDL 2 driver (the engine's mechanical port of
// plugins/SDLVideo/SDL20Video.cpp) running on @grb/sdl — by default on its own raw
// WebGL2 renderer (render/webgl.js, SDL's GLES2 renderer rules), or on the PixiJS
// renderer (`backend: "pixi"`, kept only as an opt-in comparison). This module
// is only wiring — every drawing decision is the engine's SDL20VideoDriver; the
// platform half is the SDL API implementation (packages/sdl).
//
// Host seams (decisions.md 2026-11-28 SDL compatibility layer):
// - resize: the stage is fluid, so a canvas resize becomes SDL_SetWindowSize +
//   SDL_RenderSetLogicalSize + a new screen-size scratch buffer — what a video-mode
//   change does upstream (Video::CreateDisplay), without recreating the window.
// - loadFontFace: TTF rastering is the canvas driver's platform face service.
// - SDL_Delay is a no-op: frames are paced by requestAnimationFrame. SDL_PollEvent
//   drains the event queue the host fills (sdl-input.js → SDL_PushEvent); the driver's
//   PollEvents/ProcessEvent runs inside SwapBuffers (r1328).
// SPDX-License-Identifier: GPL-2.0-or-later

import { BufferFormat, Point, Region, SDL20VideoDriver } from "@grb/engine";
import { createSDL } from "@grb/sdl";
import { createPixiBackend } from "@grb/sdl/pixi";
import { createWebGLBackend } from "@grb/sdl/webgl";
import { loadFontFace } from "./canvas-video.js";

/**
 * Create the engine's SDL20VideoDriver over `canvas`.
 * @param {HTMLCanvasElement} canvas
 * @param {{ backend?: "webgl"|"pixi"|"software" }} [opts]
 */
export async function createSDLVideo(canvas, opts = {}) {
	const kind = opts.backend ?? "webgl";
	const log = (message) => console.error(`SDL: ${message}`);
	let backend = kind;
	if (kind === "pixi") {
		const PIXI = await import("pixi.js");
		const pixi = await createPixiBackend(PIXI, {
			canvas,
			width: canvas.width || 1024,
			height: canvas.height || 768,
			log,
		});
		backend = () => pixi;
	}
	// SDL reads the display refresh rate (SDL20Video.cpp:241–249); sample rAF intervals.
	let refreshRate = 0;
	if (typeof requestAnimationFrame === "function") {
		const intervals = [];
		let last = 0;
		const sample = (time) => {
			if (last) intervals.push(time - last);
			last = time;
			if (intervals.length < 31) {
				requestAnimationFrame(sample);
				return;
			}
			intervals.sort((a, b) => a - b);
			if (intervals[15] > 0) refreshRate = Math.round(1000 / intervals[15]);
		};
		requestAnimationFrame(sample);
	}
	const SDL = createSDL({
		backend,
		canvas,
		createWebGLBackend,
		refreshRate: () => refreshRate,
		setFullscreen: (on) => {
			// the Fullscreen API needs a user gesture; report the request outcome
			const el = canvas.parentElement ?? canvas;
			const p = on ? el.requestFullscreen?.() : document.exitFullscreen?.();
			p?.catch?.((e) => console.error("sdl-video: fullscreen refused", e));
			return Boolean(p);
		},
		log,
	});
	const video = new SDL20VideoDriver(SDL);
	if (video.init() !== 0) throw new Error(`SDL video init failed: ${SDL.SDL_GetError()}`);
	const w = canvas.width || 1024;
	const h = canvas.height || 768;
	const ret = video.createDisplay({ w, h }, 32, false, "GemRB", false);
	if (ret !== 0) throw new Error(`SDL CreateDisplay failed: ${SDL.SDL_GetError()}`);

	video.backend = `sdl-${video.renderer.name}`;
	video.SDL = SDL;
	video.loadFontFace = (bytes, pxSize) =>
		loadFontFace(bytes, pxSize, (cw, ch) => {
			const c = document.createElement("canvas");
			c.width = cw;
			c.height = ch;
			return c;
		});
	video.resize = (nw, nh) => {
		if (nw === video.screenSize.w && nh === video.screenSize.h) return;
		SDL.SDL_SetWindowSize(video.window, nw, nh);
		video.screenSize = { w: nw, h: nh };
		SDL.SDL_RenderSetLogicalSize(video.renderer, nw, nh);
		if (video.scratchBuffer) video.destroyBuffer(video.scratchBuffer);
		video.scratchBuffer = video.createBuffer(
			new Region(new Point(), video.screenSize),
			BufferFormat.DISPLAY_ALPHA,
		);
		video.scratchBuffer?.clear();
		video.setScreenClip(null);
	};
	video.getStats = () => ({
		backend: video.backend,
		screenSize: { ...video.screenSize },
		textures: video.renderer.textures.size,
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
