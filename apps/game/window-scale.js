// How window art and icons are enlarged (owner requests 2026-12-24 and 2026-12-25; docs/engine/mechanics/presentation/
// rendering.md § Window art). Runs in the worker (scale-worker.js).
// SPDX-License-Identifier: GPL-2.0-or-later
import { createDoubler } from "./doubler.js";
import { createTwinStore, openDisk, remembering } from "./twin-store.js";

const LINEAR = Float32Array.from({ length: 256 }, (_, v) => (v / 255) ** 2.2);

/**
 * A picture made smaller, each new pixel the average of what it covers, in linear light and weighted by
 * opacity (as Video.spriteFit does it, but to a given size).
 */
export function shrink(rgba, w, h, W, H) {
	if (w === W && h === H) return rgba;
	const out = new Uint8Array(W * H * 4);
	for (let Y = 0; Y < H; Y++)
		for (let X = 0; X < W; X++) {
			const [left, right] = [(X * w) / W, ((X + 1) * w) / W];
			const [top, bottom] = [(Y * h) / H, ((Y + 1) * h) / H];
			const sum = [0, 0, 0];
			let covered = 0;
			for (let y = Math.floor(top); y < Math.min(h, bottom); y++)
				for (let x = Math.floor(left); x < Math.min(w, right); x++) {
					const part =
						(Math.min(x + 1, right) - Math.max(x, left)) *
						(Math.min(y + 1, bottom) - Math.max(y, top));
					const i = (y * w + x) * 4;
					const weight = part * rgba[i + 3];
					covered += weight;
					for (let c = 0; c < 3; c++) sum[c] += LINEAR[rgba[i + c]] * weight;
				}
			const o = (Y * W + X) * 4;
			if (covered <= 0) continue;
			for (let c = 0; c < 3; c++) out[o + c] = Math.round(255 * (sum[c] / covered) ** (1 / 2.2));
			out[o + 3] = Math.round((covered * W * H) / (w * h));
		}
	return out;
}

/** `double` for pictures that were shrunk to fit their slot too: `W`x`H` is made from all of the original. */
export function fitting(double) {
	return (rgba, w, h, W = 2 * w, H = 2 * h) => {
		if (W <= w && H <= h) return () => shrink(rgba, w, h, W, H);
		const finish = double(rgba, w, h);
		return () => {
			const twice = finish();
			return twice && shrink(twice, 2 * w, 2 * h, W, H);
		};
	};
}

/**
 * By the network, with a memory in the browser.
 * @param {string} name of the kind, for the log and the browser's database
 * @param {number} limit bytes in the browser, packed
 */
export function createWindowScale(name, log, clock, limit, network = undefined) {
	const double = createDoubler((why) => log(`${name} stay as they are: ${why}`), clock, {
		network,
	});
	const forgets = (why) => log(`enlarged ${name} are not kept in the browser: ${why}`);
	const store = createTwinStore(() => openDisk(`grb-twins-${name}`), limit, forgets);
	const scale = remembering(fitting(double), "1", store);
	scale.prepare = double.prepare;
	return scale;
}
