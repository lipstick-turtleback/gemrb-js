// Dark lines around silhouettes, for renderers that cannot make them on the graphics card (outline-card.js) and for the
// preparation's own pictures.
// SPDX-License-Identifier: GPL-2.0-or-later
import { enlarge } from "@gemrb-js/upscalers";

/** Doubled pixels from the edge to where a line has ended. */
export const reach = (line) => Math.ceil(line.middle + line.width / 2 + line.soft) + 1;
export const outlineMargin = (line) => Math.ceil(reach(line) / 2) + 1;

/** The line around a mask of game pixels: its opacity at twice the size. */
export function traceOutline({ mask, w, h, line }) {
	const flat = new Uint32Array(w * h);
	for (let i = 0; i < flat.length; i++) flat[i] = mask[i] ? 0xffffffff : 0;
	const fine = enlarge(new Uint8Array(flat.buffer), w, h);
	return lineAround(
		Uint8Array.from({ length: 4 * w * h }, (_, i) => fine[i * 4 + 3]),
		2 * w,
		2 * h,
		line,
	);
}

/**
 * The opacity of a picture with a clear rim around it, and nothing between clear and solid that is only a trace of the
 * network that enlarged it: such pixels are no edge.
 */
export function silhouette(rgba, W, H, rim) {
	const [wide, high] = [W + 2 * rim, H + 2 * rim];
	const cover = new Uint8Array(wide * high);
	for (let y = 0, i = 3; y < H; y++)
		for (let x = 0, o = (y + rim) * wide + rim; x < W; x++, i += 4, o++)
			cover[o] = rgba[i] < 24 ? 0 : rgba[i] > 231 ? 255 : rgba[i];
	return { cover, W: wide, H: high };
}

/** The line around `cover`, the opacity of `W`×`H` doubled pixels; as wide a rim as the line reaches is clear. */
export function lineAround(cover, W, H, line) {
	const far = reach(line);
	/** How far each pixel is from the outline: more than 0 outside, less inside. */
	const away = new Float32Array(W * H);
	for (let i = 0; i < away.length; i++) away[i] = cover[i] >= 128 ? -far : far;
	// the pixels around one, and how far each is; the clear rim is wider than that
	const [steps, aparts] = [[], []];
	for (let y = -far; y <= far; y++)
		for (let x = -far; x <= far; x++) {
			steps.push(y * W + x);
			aparts.push(Math.hypot(x, y));
		}
	for (let q = far * W; q < (H - far) * W; q++) {
		const alpha = cover[q];
		if (!alpha) continue;
		if (alpha === 255 && cover[q - 1] && cover[q + 1] && cover[q - W] && cover[q + W]) continue;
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

/** The line at the game's size beside the dense one, which stays opacity alone. Each addition to the smaller
 * picture truncates. */
export function outlinePixels(alpha, w, h) {
	const pixels = new Uint8Array(w * h * 4);
	for (let y = 0, i = 0; y < 2 * h; y++)
		for (let x = 0; x < 2 * w; x++, i++) {
			if (!alpha[i]) continue;
			pixels[((y >> 1) * w + (x >> 1)) * 4 + 3] += alpha[i] >> 2;
		}
	return { pixels, dense: alpha };
}
