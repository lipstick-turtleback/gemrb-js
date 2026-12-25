// The line around a joined silhouette, shared by the outline worker and the synchronous fallback.
// SPDX-License-Identifier: GPL-2.0-or-later
import { enlarge } from "./enlarge.js";
import { fingerprint } from "./twin-store.js";

const reach = (line) => Math.ceil(line.middle + line.width / 2 + line.soft) + 1;
export const outlineMargin = (line) => Math.ceil(reach(line) / 2) + 1;

/** Black at every pixel. Only the opacity at twice the size needs to be stored. */
export function traceOutline({ mask, w, h, line }) {
	const far = reach(line);
	const flat = new Uint32Array(w * h);
	for (let i = 0; i < flat.length; i++) flat[i] = mask[i] ? 0xffffffff : 0;
	const fine = enlarge(new Uint8Array(flat.buffer), w, h);
	const W = 2 * w;
	const H = 2 * h;
	/** How far each pixel is from the outline: more than 0 outside, less inside. */
	const away = new Float32Array(W * H);
	for (let i = 0; i < away.length; i++) away[i] = fine[i * 4 + 3] >= 128 ? -far : far;
	// the pixels around one, and how far each is; the clear rim is wider than that
	const [steps, aparts] = [[], []];
	for (let y = -far; y <= far; y++)
		for (let x = -far; x <= far; x++) {
			steps.push(y * W + x);
			aparts.push(Math.hypot(x, y));
		}
	for (let q = far * W; q < (H - far) * W; q++) {
		const alpha = fine[q * 4 + 3];
		if (!alpha) continue;
		if (
			alpha === 255 &&
			fine[q * 4 - 1] &&
			fine[q * 4 + 7] &&
			fine[(q - W) * 4 + 3] &&
			fine[(q + W) * 4 + 3]
		)
			continue;
		// The outline runs through this pixel or beside it: tell the pixels around.
		const own = 0.5 - alpha / 255;
		for (let i = 0; i < steps.length; i++) {
			const o = q + steps[i];
			const known = away[o];
			if (known < 0) {
				if (own - aparts[i] > known) away[o] = own - aparts[i];
			} else if (own + aparts[i] < known) away[o] = own + aparts[i];
		}
	}
	const alpha = new Uint8Array(W * H);
	for (let y = 1; y < H - 1; y++)
		for (let x = 1; x < W - 1; x++) {
			const o = y * W + x;
			if (away[o] === far || away[o] === -far) continue;
			// a little of the neighbours takes the last steps out of the line
			const near = away[o - 1] + away[o + 1] + away[o - W] + away[o + W];
			const off = Math.abs(away[o] * 0.5 + near * 0.125 - line.middle);
			const share = Math.min(1, Math.max(0, (line.width / 2 + line.soft / 2 - off) / line.soft));
			alpha[o] = Math.round(255 * line.dark * share);
		}
	return alpha;
}

/** The line at the game's size beside the dense one, which stays opacity alone (OUTLINERAM-1): the graphics card
 * takes black ink that way. Each addition to the smaller picture truncates. */
export function outlinePixels(alpha, w, h) {
	const pixels = new Uint8Array(w * h * 4);
	for (let y = 0, i = 0; y < 2 * h; y++)
		for (let x = 0; x < 2 * w; x++, i++) {
			if (!alpha[i]) continue;
			pixels[((y >> 1) * w + (x >> 1)) * 4 + 3] += alpha[i] >> 2;
		}
	return { pixels, dense: alpha };
}

/** The mask already includes the palette, arrangement and reflections. Bump the recipe if tracing changes. */
export async function storedOutline(store, input) {
	const {
		mask,
		w,
		h,
		line: { middle, width, soft, dark },
	} = input;
	const key = [1, w, h, middle, width, soft, dark, fingerprint(new Uint8Array(mask.buffer))].join(
		",",
	);
	let alpha = store.has(key) ? await store.get(key) : null;
	if (!alpha) {
		alpha = traceOutline(input);
		store.put(key, alpha.slice()); // it waits to be packed, and the page takes the other
	}
	return outlinePixels(alpha, w, h);
}
