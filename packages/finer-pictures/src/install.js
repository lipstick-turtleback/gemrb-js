// Everything at once: the finer pictures over the drawing of a running engine
// (packages/finer-pictures/docs/how-it-works.md § Window art).
// SPDX-License-Identifier: GPL-2.0-or-later
import { mainLogger } from "@gemrb-js/engine";
import { createIconLines, installEdges } from "./drawing/creature-edges.js";
import { installFineShapes } from "./drawing/fine-shapes.js";
import { createIconShadows } from "./drawing/icon-shadow.js";
import { createPicturePool } from "./drawing/picture-cache.js";
import { contentName, installWindowArt } from "./drawing/window-art.js";
import { createWorkerScale } from "./making/scale-client.js";
import { forgetOldStores } from "./making/twin-store.js";
import { createRenderStats } from "./render-stats.js";

/**
 * All choices are read at every draw, so a switch works in the middle of a game.
 * @param {object} video the engine's driver
 * @param {object} options
 * @param {{art: boolean}} options.detail whether windows, icons and figures are drawn from enlarged pictures
 * @param {{outline: boolean, circles: boolean, wantCircles?: () => void}} options.edges what is drawn around creatures and under them;
 *   `wantCircles` hears that the player asked for circles in the game's own options
 * @param {Function} options.Button the engine's class
 * @param {Function} options.WindowManager the engine's class
 * @param {() => void} options.redraw draws all windows again: one of their pictures is there now
 * @param {boolean} [options.lines] the dark lines around icons and the figure in the inventory
 * @param {string} [options.game] names the game in the browser's store, so that its pictures can be told from those of others
 * @param {ReturnType<typeof createPicturePool>} [options.pool] how much memory the ready pictures may take
 * @returns {{stats: (print?: boolean) => Promise<object>, stop: () => void}} `stop` restores the driver and shared engine prototypes
 */
export function installFinerPictures(
	video,
	{
		detail,
		edges,
		Button,
		WindowManager,
		redraw,
		lines = true,
		pool = createPicturePool(),
		game = "",
	},
) {
	createWorkerScale.playing(game);
	const caches = {};
	const findShadow = createWorkerScale("shadows", (why) =>
		mainLogger.warning("IconShadows", "{}", why),
	);
	const shadows = createIconShadows(video, contentName, pool, undefined, findShadow);
	const restoreEdges = installEdges(video, edges, { Button: lines ? Button : null, caches, pool });
	const restoreShapes = installFineShapes(video);
	const restoreArt = installWindowArt(video, detail, redraw, {
		Button,
		WindowManager,
		line: lines ? createIconLines(video, caches) : null,
		caches,
		pool,
		shadows,
	});
	forgetOldStores((why) => mainLogger.warning("PictureStore", why));
	const stop = () => {
		restoreArt();
		restoreShapes();
		restoreEdges();
	};
	return { stats: createRenderStats(video, caches, { art: createWorkerScale.stats }, pool), stop };
}
