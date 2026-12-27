/** The picture of the guide's story: why a thing and its shadow have to be taken apart before they are enlarged. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { enlarge } from "@gemrb-js/upscalers";
import { pixelImage } from "./labeled-pictures.js";
import { GROUND } from "./png.js";

/** Twice the size, twice. */
const TIMES = 4;
/** The new shadow: how far its edge is soft, in enlarged pixels to each side, and how dark it is. */
const [REACH, DARK] = [5, 0.6];

const enlargeTwice = (rgba, side) => enlarge(enlarge(rgba, side, side), side * 2, side * 2);

/** The average over the pixels around each, along rows and then along columns. */
function blur(values, side) {
	const along = (from, step, next) => {
		const to = new Float32Array(from.length);
		for (let line = 0; line < side; line++)
			for (let at = 0; at < side; at++) {
				let sum = 0;
				for (let k = -REACH; k <= REACH; k++)
					if (at + k >= 0 && at + k < side) sum += from[line * next + (at + k) * step];
				to[line * next + at * step] = sum / (2 * REACH + 1);
			}
		return to;
	};
	return along(along(values, 1, side), side, 1);
}

/** Colors over a ground that differs from pixel to pixel. */
const over = (rgba, i, ground) => {
	const share = rgba[i * 4 + 3] / 255;
	return ground.map((c, n) => Math.round(rgba[i * 4 + n] * share + c * (1 - share)));
};

/**
 * Three pictures for each icon: as the file has it, enlarged as it is, and enlarged after the shadow was taken out and made anew.
 * @param {{name: string, rgba: Uint8Array, label: Uint8Array, shape: Uint8Array}[]} icons `label` marks the painted shadow, `shape` has
 *   all of it, that under the thing too
 * @param {number} side of an icon
 * @param {number} width of a picture on the page
 */
export function enlargedTwoWays(icons, side, width) {
	const large = side * TIMES;
	const rows = icons.map(({ rgba, label, shape }) => {
		const thing = rgba.slice();
		for (let i = 0; i < side * side; i++) if (label[i]) thing.fill(0, i * 4, i * 4 + 4);
		const [whole, alone] = [enlargeTwice(rgba, side), enlargeTwice(thing, side)];
		const spread = Float32Array.from({ length: large * large }, (_, i) => {
			const [x, y] = [i % large, Math.floor(i / large)].map((at) => Math.floor(at / TIMES));
			return shape[y * side + x];
		});
		const soft = blur(blur(spread, large), large);
		return [
			pixelImage(side, width, (x, y) => over(rgba, y * side + x, GROUND)),
			pixelImage(large, width, (x, y) => over(whole, y * large + x, GROUND)),
			pixelImage(large, width, (x, y) => {
				const i = y * large + x;
				return over(
					alone,
					i,
					GROUND.map((c) => c * (1 - soft[i] * DARK)),
				);
			}),
		];
	});
	const heads = ["1. In the file", "2. Enlarged as it is", "3. Taken apart, then enlarged"];
	const cells = [...heads.map((head) => `<b class="top">${head}</b>`), ...rows.flat()];
	return `<div style="display: inline-grid; gap: 10px 14px; grid-template-columns: repeat(3, auto)">${cells.join("")}</div>`;
}
