// An enlarged picture with all that the game draws under it, for a page that shows single pictures.
// SPDX-License-Identifier: GPL-2.0-or-later
import { traceIcon } from "../drawing/icon-line.js";

/**
 * A picture over its dark line and its soft shadow, as the game shows it. Both are black.
 * @param {{rgba: Uint8Array, w: number, h: number, icon?: boolean, shadow: {rgba: Uint8Array, w: number, h: number, rim: number} | null}} picture
 * @returns {{rgba: Uint8ClampedArray, w: number, h: number}}
 */
export function asShown({ rgba, w, h, icon, shadow }) {
	const line = icon ? traceIcon(rgba, w, h) : null;
	const rim = Math.max(shadow?.rim ?? 0, line?.rim ?? 0);
	const [wide, high] = [w + 2 * rim, h + 2 * rim];
	const out = new Uint8ClampedArray(wide * high * 4);
	const lay = (from, opacity) => {
		if (!from) return;
		const edge = rim - from.rim;
		for (let y = 0, i = 0; y < from.h; y++)
			for (let x = 0; x < from.w; x++, i++) {
				const o = ((y + edge) * wide + x + edge) * 4 + 3;
				out[o] = 255 - ((255 - out[o]) * (255 - opacity(i))) / 255;
			}
	};
	lay(shadow, (i) => shadow.rgba[i * 4 + 3]);
	lay(line, (i) => line.alpha[i]);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const [i, o] = [(y * w + x) * 4, ((y + rim) * wide + x + rim) * 4];
			const own = rgba[i + 3] / 255;
			const below = (out[o + 3] / 255) * (1 - own);
			const sum = own + below;
			if (!own) continue;
			for (let c = 0; c < 3; c++) out[o + c] = (rgba[i + c] * own) / sum;
			out[o + 3] = 255 * sum;
		}
	return { rgba: out, w: wide, h: high };
}
