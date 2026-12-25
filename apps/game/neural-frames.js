// Creature frames enlarged by the network that also enlarges window art
// (owner requests 2026-12-23 and 2026-12-24; docs/engine/mechanics/presentation/rendering.md § Creature edges).
// SPDX-License-Identifier: GPL-2.0-or-later
import { createDoubler, REACH, spread } from "./doubler.js";
import { enlarge } from "./fine-frames.js";
import { createTwinStore, openDisk, remembering } from "./twin-store.js";

/** Bytes in the browser for creature frames, packed. */
const FRAMES_ON_DISK = 128_000_000;

/** Give the enlarged frame `fine` the colours of the shader's picture, which has the wider ground. */
export function recolour(fine, w, h, colours) {
	const line = 2 * (w + 2 * REACH);
	for (let y = 0; y < 2 * h; y++)
		for (let x = 0; x < 2 * w; x++) {
			const o = (y * 2 * w + x) * 4;
			if (!fine[o + 3]) continue;
			const i = ((y + 2 * REACH) * line + x + 2 * REACH) * 4;
			for (let c = 0; c < 3; c++) fine[o + c] = colours[i + c];
		}
	return fine;
}

/**
 * How frames are enlarged: colours by the network, the outline by `enlarge`, which keeps slopes straighter.
 * Where the network cannot run, `enlarge` does both. It is built with the first frame.
 * Frames made on an earlier visit are read again.
 * @param {{picture: number}} clock a number that is new for each drawn picture (createFrameBudget)
 * @returns {(rgba: Uint8Array, w: number, h: number, piece?: boolean) => () => Uint8Array|null} starts a frame; the
 *   answer gives the picture, or null while the graphics card is still at it
 */
export function createNeuralScale(
	log,
	clock,
	{ create, open = () => openDisk("grb-twins-creatures") } = {},
) {
	const double = createDoubler(
		(why) => log(`creature frames are enlarged without the network: ${why}`),
		clock,
		{ create },
	);
	const byNetwork = (rgba, w, h, piece) => {
		const ground = spread(rgba, w, h);
		const finish = double(ground.pixels, ground.w, ground.h);
		return () => {
			const colours = finish();
			return colours && recolour(enlarge(rgba, w, h, piece), w, h, colours);
		};
	};
	const forgets = (why) => log(`enlarged creature frames are not kept in the browser: ${why}`);
	let kept = null;
	return (rgba, w, h, piece = false) => {
		kept ??= remembering(byNetwork, "1", createTwinStore(open, FRAMES_ON_DISK, forgets));
		const finish = kept(rgba, w, h, piece);
		return () => {
			const fine = finish();
			return fine === undefined ? enlarge(rgba, w, h, piece) : fine;
		};
	};
}
