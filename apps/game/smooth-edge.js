// The edge of an enlarged icon as a smooth line (owner request 2026-12-25; docs/engine/mechanics/presentation/rendering.md §
// Smooth edges). A picture with a palette is there or not at each pixel, and a network takes the steps of that for a part of the drawing.
// So the shape is blurred over about one pixel, and its edge drawn anew where the blurred shape has the height of an edge.
// SPDX-License-Identifier: GPL-2.0-or-later

/** The blurs, in pixels of the original. The first is enough for steps of two or three; the second, for what the first one loses, keeps every pixel. */
const BLURS = [1, 0.55];
const REACH = 3;
const FAR = REACH + 1; // the shape goes on beyond the picture, where it touches the edge
/** A pixel is lost when less than this much of its middle is on its own side of the edge. */
const LOST = 0.3;

/** The error function, to 0.0000002 (Abramowitz and Stegun, 7.1.26). */
function erf(x) {
	const t = 1 / (1 + 0.3275911 * Math.abs(x));
	const sum =
		t *
		(0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
	return Math.sign(x) * (1 - sum * Math.exp(-x * x));
}

/**
 * How high the edge of a stripe is, once blurred, for the height of its middle: half for a wide one. A thin one is low as a whole,
 * and at half the height a string or a blade would be gone. It is the same for every blur.
 */
const HEIGHTS = (() => {
	const table = new Float32Array(257).fill(0.5);
	let at = 0;
	// bound: a stripe eight blurs wide is as high as any
	for (let width = 0; width < 8; width += 0.005) {
		const middle = erf(width / 2 / Math.SQRT2);
		const edge = erf(width / Math.SQRT2) / 2;
		for (; at <= middle * 256; at++) table[at] = edge;
	}
	return table;
})();
const heightOf = (middle) => HEIGHTS[Math.min(256, Math.round(middle * 256))];

/** Is every pixel all there or not at all? Others have soft edges of their own. */
export function isHard(rgba) {
	for (let i = 3; i < rgba.length; i += 4) if (rgba[i] !== 0 && rgba[i] !== 255) return false;
	return true;
}

/** Weights of the pixels around a place that is `offset` beside the middle of one. */
function weightsAt(offset, blur) {
	const all = Array.from({ length: 2 * REACH + 1 }, (_, i) =>
		Math.exp(-((i - REACH - offset) ** 2) / 2 / blur ** 2),
	);
	const sum = all.reduce((a, b) => a + b);
	return all.map((v) => v / sum);
}

/** The shape, 1 or 0 for each pixel, with a border of `FAR` around it. */
function shapeOf(rgba, w, h) {
	const [wide, high] = [w + 2 * FAR, h + 2 * FAR];
	const shape = new Float32Array(wide * high);
	const inside = (v, size) => Math.min(Math.max(v - FAR, 0), size - 1);
	for (let y = 0; y < high; y++)
		for (let x = 0; x < wide; x++)
			shape[y * wide + x] = rgba[(inside(y, h) * w + inside(x, w)) * 4 + 3] ? 1 : 0;
	return shape;
}

/** The blurred shape at places `1 / fine` apart, with one more on each side. */
function blurred(shape, w, h, fine, blur) {
	const [wide, high] = [w + 2 * FAR, h + 2 * FAR];
	const [W, H] = [w * fine + 2, h * fine + 2];
	const steps = Array.from({ length: fine }, (_, i) => weightsAt((i + 0.5) / fine - 0.5, blur));
	const place = (n) => {
		const pixel = Math.floor((n - 1) / fine);
		return { from: pixel + FAR - REACH, weights: steps[n - 1 - pixel * fine] };
	};
	const rows = new Float32Array(W * high);
	for (let X = 0; X < W; X++) {
		const { from, weights } = place(X);
		for (let y = 0; y < high; y++)
			for (let k = 0; k < weights.length; k++)
				rows[y * W + X] += weights[k] * shape[y * wide + from + k];
	}
	const out = new Float32Array(W * H);
	for (let Y = 0; Y < H; Y++) {
		const { from, weights } = place(Y);
		for (let k = 0; k < weights.length; k++)
			for (let X = 0; X < W; X++) out[Y * W + X] += weights[k] * rows[(from + k) * W + X];
	}
	return out;
}

/** A value for each place of the large picture, between those of the pixels around it; `values` has one more on each side. */
function between(values, w, h, times) {
	const out = new Float32Array(w * times * h * times);
	const row = w + 2;
	for (let Y = 0, i = 0; Y < h * times; Y++) {
		const y = (Y + 0.5) / times + 0.5;
		const [top, down] = [Math.floor(y), y % 1];
		for (let X = 0; X < w * times; X++, i++) {
			const x = (X + 0.5) / times + 0.5;
			const [at, right] = [top * row + Math.floor(x), x % 1];
			const upper = values[at] * (1 - right) + values[at + 1] * right;
			const lower = values[at + row] * (1 - right) + values[at + row + 1] * right;
			out[i] = upper * (1 - down) + lower * down;
		}
	}
	return out;
}

/** Call `see(index, whole)` for each pixel beside pixel x, y, with whether the shape has it. */
function beside(shape, w, h, x, y, see) {
	for (let v = Math.max(0, y - 1); v <= Math.min(h + 1, y + 1); v++)
		for (let u = Math.max(0, x - 1); u <= Math.min(w + 1, x + 1); u++)
			see(v * (w + 2) + u, shape[(v + FAR - 1) * (w + 2 * FAR) + u + FAR - 1] === 1);
}

/** How much of each place of the large picture is inside the smooth edge that one blur gives, 0 to 1. */
function coverOf(shape, w, h, times, blur) {
	// For each pixel, how high the edge is there: the highest pixel of the shape beside it is the middle of a stripe, and the lowest
	// clear one that of a gap.
	const own = blurred(shape, w, h, 1, blur);
	const edges = new Float32Array(own.length);
	for (let y = 0; y < h + 2; y++)
		for (let x = 0; x < w + 2; x++) {
			let [middle, gap] = [0, 1];
			beside(shape, w, h, x, y, (i, whole) => {
				if (whole) middle = Math.max(middle, own[i]);
				else gap = Math.min(gap, own[i]);
			});
			edges[y * (w + 2) + x] =
				0.5 + (middle ? heightOf(middle) : 0.5) - (gap < 1 ? heightOf(1 - gap) : 0.5);
		}
	const edge = between(edges, w, h, times);
	const fine = blurred(shape, w, h, times, blur);
	const row = w * times + 2;
	const out = new Float32Array(edge.length);
	for (let Y = 0, o = 0; Y < h * times; Y++)
		for (let X = 0; X < w * times; X++, o++) {
			const i = (Y + 1) * row + X + 1;
			const slope = Math.hypot(fine[i + 1] - fine[i - 1], fine[i + row] - fine[i - row]) / 2;
			// so many of the large pixels from the edge
			out[o] = Math.min(1, Math.max(0, 0.5 + (fine[i] - edge[o]) / Math.max(slope, 0.004)));
		}
	return out;
}

/**
 * The opacity of a picture `times` as large.
 * @param {Uint8Array} rgba isHard
 * @param {number} times even
 * @returns {Uint8Array} one value for each pixel
 */
export function smoothEdge(rgba, w, h, times) {
	const shape = shapeOf(rgba, w, h);
	const smooth = coverOf(shape, w, h, times, BLURS[0]);
	const row = w * times;
	const lost = new Uint8Array((w + 2) * (h + 2));
	let any = false;
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const i = (y * row + x) * times + (times / 2) * (row + 1);
			const middle = (smooth[i] + smooth[i - 1] + smooth[i - row] + smooth[i - row - 1]) / 4;
			const whole = shape[(y + FAR) * (w + 2 * FAR) + x + FAR] === 1;
			if ((whole ? middle : 1 - middle) >= LOST) continue;
			lost[(y + 1) * (w + 2) + x + 1] = 1;
			any = true;
		}
	if (any) {
		const near = new Float32Array(lost.length);
		for (let y = 0; y < h + 2; y++)
			for (let x = 0; x < w + 2; x++)
				beside(shape, w, h, x, y, (i) => {
					if (lost[i]) near[y * (w + 2) + x] = 1;
				});
		const share = between(near, w, h, times);
		const exact = coverOf(shape, w, h, times, BLURS[1]);
		for (let i = 0; i < smooth.length; i++) smooth[i] += (exact[i] - smooth[i]) * share[i];
	}
	return Uint8Array.from(smooth, (v) => Math.round(v * 255));
}
