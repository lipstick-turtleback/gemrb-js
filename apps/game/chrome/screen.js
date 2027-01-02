// SPDX-License-Identifier: GPL-2.0-or-later
// The game's picture on the page: the canvas with the engine's video driver, how sharp it is, the finer pictures and the
// filter over it.
import { Button, CoreSettings, mainLogger, WindowManager } from "@gemrb-js/engine";
import {
	createPicturePool,
	DEFAULT_PICTURE_BYTES,
	installFinerPictures,
	SMALL_PICTURE_BYTES,
} from "@gemrb-js/finer-pictures";
import { createSDLVideo } from "@gemrb-js/host";
import { canHoldEscape, fitCanvasToStage, setCanvasFullscreen } from "@gemrb-js/sdl/web";
import { bindSwitch } from "./controls.js";
import { bindCreatureSwitches } from "./creature-switches.js";
import { bindDetail } from "./detail.js";
import { bindFilmGrain } from "./film-grain.js";
import { bindFilterChoice } from "./filter-choice.js";

const byId = (id) => document.getElementById(id);

function bindFullscreen(canvas) {
	for (const [id, on] of [
		["fullscreen", true],
		["fullscreen-exit", false],
	])
		byId(id).addEventListener("click", () => {
			setCanvasFullscreen(canvas, on);
			canvas.focus();
		});
	if (!canHoldEscape()) return;
	byId("fullscreen").title = "Fill the whole screen with the game (hold Esc to leave)";
	byId("fullscreen-exit").title = "Leave full screen (hold Esc)";
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {object} options
 * @param {object} options.sdl the page's SDL
 * @param {URLSearchParams} options.params
 */
export function createScreen(canvas, { sdl, params }) {
	const stage = byId("stage");
	let video = null;
	let fit = () => {};
	/** @type {{ markAllDirty(): void } | null} */
	let windows = null; // windows keep their picture until something in them changes
	const redraw = () => windows?.markAllDirty();

	bindFullscreen(canvas);
	const pool = createPicturePool();
	bindSwitch("large-picture-cache", "grb.largePictureCache", (on) =>
		pool.resize(on ? DEFAULT_PICTURE_BYTES : SMALL_PICTURE_BYTES),
	);
	const detail = bindDetail(params, () => {
		if (!video) return; // the next game starts with it
		if (!video.setDetail(detail))
			mainLogger.warning("Host", "The sharpness of the picture could not be changed");
		fit(); // the canvas has other pixels now
		redraw();
	});
	const filter = bindFilterChoice(byId("shader"), {
		canvas,
		params,
		density: () => video?.density ?? 1,
		presented: () => sdl.presented,
	});
	bindFilmGrain(stage, params);

	return {
		canvas,
		stage,
		/**
		 * The driver comes before anything else takes a context of the canvas. The game's frame is its video mode
		 * (Video.cpp:54–69); the size of the page only changes the black around it.
		 * @param {{w: number, h: number}} frame
		 * @param {AbortSignal} signal
		 * @param {string} game its name in the library
		 */
		async open(frame, signal, game) {
			video = await createSDLVideo(canvas, {
				backend: params.get("sdl") ?? "webgl",
				SDL: sdl,
				width: frame.w,
				height: frame.h,
				density: detail.density,
				sharp: detail.sharp,
				config: new CoreSettings(), // what GemRB.cfg has when it says nothing
			});
			const finer = installFinerPictures(video, {
				detail,
				edges: bindCreatureSwitches(params),
				Button,
				WindowManager,
				redraw,
				// ?iconlines=0, for pictures of the game as it was drawn in 2000 (npm run release:check)
				lines: params.get("iconlines") !== "0",
				pool,
				game,
			});
			signal.addEventListener("abort", finer.stop, { once: true });
			window.__grbRenderStats = finer.stats;
			window.__grbVideo = video;
			fit = () => fitCanvasToStage(canvas, stage, frame, video.density);
			fit();
			const observer = new ResizeObserver(fit);
			observer.observe(stage);
			signal.addEventListener("abort", () => observer.disconnect(), { once: true });
			await filter.start();
			return video;
		},
		/** @param {{ markAllDirty(): void }} manager the windows on the canvas */
		shows(manager) {
			windows = manager;
		},
		drawFilter: filter.render,
	};
}
