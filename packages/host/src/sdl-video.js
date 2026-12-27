// The engine's video driver on a canvas: GemRB's own SDL 2 driver (the engine's port of plugins/SDLVideo/SDL20Video.cpp) over
// @gemrb-js/sdl. This is only wiring: what is drawn is the driver's business, and how SDL draws it is the package's.
//
// - The display has the size of the host's video mode, as Interface::Init → Video::CreateDisplay makes it from the
//   configured Width and Height. The page scales the canvas (fitCanvasToStage), never the mode.
// - core->config is there before Init, as upstream loads GemRB.cfg first: the driver reads GamepadSupport and
//   ScaleQuality from it (SDL20Video.cpp:90, 111).
// - The browser's font engine stands in for FreeType (loadFontFace).
// SPDX-License-Identifier: GPL-2.0-or-later

import { mainLogger, SDL20VideoDriver } from "@gemrb-js/engine";
import { setDensePixels } from "@gemrb-js/sdl";
import { createCanvasSDL, loadFontFace } from "@gemrb-js/sdl/web";
import { loadOutlineFont } from "./outline-letters.js";

/**
 * The engine's SDL20VideoDriver over `canvas`.
 * @param {HTMLCanvasElement} canvas
 * @param {object} [options]
 * @param {"webgl"|"pixi"|"software"} [options.backend]
 * @param {number} [options.width] the video mode
 * @param {number} [options.height]
 * @param {number} [options.density] how many real pixels stand behind one pixel of the video mode, each way: 1, or 2 for more
 *   detail in what has it, as TrueType letters do (docs/engine/plans/retina-plan.md)
 * @param {boolean} [options.sharp] shows that detail in letters and lines; `video.setDetail` changes both while running
 * @param {Record<string, any>} [options.config] core->config
 * @param {Record<string, any>} [options.SDL] the page's one SDL (createSDL), shared with the audio plugin (audit SWA-13)
 */
export async function createSDLVideo(
	canvas,
	{ backend = "webgl", width = 1024, height = 768, density = 1, sharp, config = {}, SDL } = {},
) {
	const isDense = backend === "webgl"; // the other renderers draw 1:1
	let isSharp = sharp ?? (isDense && density > 1);
	const sdl = await createCanvasSDL(canvas, { renderer: backend, width, height, density, SDL });
	const video = new SDL20VideoDriver(sdl);
	video.core = { config }; // the host replaces it with the full seam later
	// Interface::InitVideo + CreateDisplay (Interface.cpp:458–466, 1083–1092) belong to boot,
	// which runs both on this driver. Running them here too built a second SDL window and
	// renderer and leaked the first (CHU-6). The host only states the video mode.
	video.screenSize = { w: width, h: height };
	video.SDL = sdl;
	Object.defineProperties(video, {
		// the renderer exists only once boot has created the display
		backend: { configurable: true, get: () => `sdl-${video.renderer?.name ?? backend}` },
		density: { configurable: true, get: () => sdl.pixelDensity },
		sharp: { configurable: true, get: () => isSharp && sdl.pixelDensity > 1 },
	});
	video.loadFontFace = (bytes, pxSize) => loadFontFace(bytes, pxSize, { density: isDense ? 2 : 1 }); // also while they are not shown: the switch works at once
	video.loadOutlineFont = (name) => (isDense ? loadOutlineFont(name, { density: 2 }) : null);
	video.setDetail = (detail) => {
		if (!isDense) {
			mainLogger.error("Video", "The {} renderer draws one pixel for each of the game's", backend);
			return false;
		}
		isSharp = detail.sharp;
		return sdl.setPixelDensity(detail.density);
	};
	// the engine offers its letters without a word on when; those follow the switch
	video.setDensePixels = (pixels, d, dense, shown = () => isSharp, once = false) =>
		setDensePixels(pixels, d, dense, shown, once);
	/** Whether a denser twin may be a function that paints it on the graphics card. */
	video.paintsPictures = isDense;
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
	return video;
}
