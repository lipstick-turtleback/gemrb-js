// Creature frames enlarged by the network that also enlarges window art
// (owner requests 2026-12-23 and 2026-12-24; docs/engine/mechanics/presentation/rendering.md § Creature edges).
// SPDX-License-Identifier: GPL-2.0-or-later
import { createDoubler, REACH, spread } from "./doubler.js";
import { enlarge } from "./fine-frames.js";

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
 * @param {{picture: number}} clock a number that is new for each drawn picture (createFrameBudget)
 * @returns {(rgba: Uint8Array, w: number, h: number, piece?: boolean) => () => Uint8Array|null} starts a frame; the
 *   answer gives the picture, or null while the graphics card is still at it
 */
export function createNeuralScale(log, clock, create) {
	const double = createDoubler(
		(why) => log(`creature frames are enlarged without the network: ${why}`),
		clock,
		create,
	);
	return (rgba, w, h, piece) => {
		const ground = spread(rgba, w, h);
		const finish = double(ground.pixels, ground.w, ground.h);
		return () => {
			const colours = finish();
			if (colours === null) return null;
			const fine = enlarge(rgba, w, h, piece);
			return colours ? recolour(fine, w, h, colours) : fine;
		};
	};
}
