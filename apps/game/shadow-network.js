// Which pixels of an item's picture are its painted shadow, by a small network of our own (owner request 2026-12-26;
// docs/engine/mechanics/presentation/rendering.md § Soft shadows). The project in training/ teaches it and writes its numbers. It runs on the
// processor, in the worker: one picture takes some milliseconds.
// SPDX-License-Identifier: GPL-2.0-or-later
import { fromHalf } from "@gemrb-js/upscalers/half-float";

/** What it sees of each pixel. */
export const CHANNELS = 6;
/**
 * The networks there may be. Each keeps so many values for a pixel at the picture's own size, at half of it, at a quarter and at an
 * eighth. Most of the work is at the picture's own size, so the large one is wider only where the picture is small.
 */
export const SIZES = {
	small: [12, 16, 24, 32],
	normal: [24, 32, 48, 64],
	large: [24, 32, 64, 128],
};
/** The sides of a picture have to be a multiple of this. */
const STEP = 8;

/** Its layers in the order of the file: values in, values out, and 2 where it halves the size. */
function layersOf(widths) {
	const all = [];
	let into = CHANNELS;
	for (const [i, out] of widths.entries()) {
		all.push({ into, out, stride: i ? 2 : 1 }, { into: out, out, stride: 1 });
		into = out;
	}
	for (const out of widths.slice(0, -1).reverse()) {
		all.push({ into: into + out, out, stride: 1 });
		into = out;
	}
	return [...all, { into, out: 1, stride: 1 }];
}
const numbersOf = (layers) => layers.reduce((sum, { into, out }) => sum + (9 * into + 1) * out, 0);

/**
 * @param {ArrayBuffer} file half floats: for each layer the weights [3][3][in][out], then a bias for each value that comes out.
 *   Its length says which of `SIZES` it has.
 */
export function readFinder(file) {
	const all = new Uint16Array(file);
	const widths = Object.values(SIZES).find((some) => numbersOf(layersOf(some)) === all.length);
	if (!widths) throw new Error(`a shadow finder cannot have ${all.length} numbers`);
	let at = 0;
	const take = (count) => {
		at += count;
		return Float32Array.from(all.subarray(at - count, at), fromHalf);
	};
	const layers = layersOf(widths).map((layer) => ({
		...layer,
		weights: take(9 * layer.into * layer.out),
		bias: take(layer.out),
	}));
	return { widths, layers };
}

/** Is it there, its colors with the dark ones spread out, its light, and how many of the pixels around it have exactly its color. */
export function seen(rgba, w, h, W = w, H = h) {
	const out = new Float32Array(W * H * CHANNELS);
	const same = (a, b) =>
		rgba[a * 4] === rgba[b * 4] &&
		rgba[a * 4 + 1] === rgba[b * 4 + 1] &&
		rgba[a * 4 + 2] === rgba[b * 4 + 2] &&
		rgba[a * 4 + 3] === rgba[b * 4 + 3];
	for (let y = 0, i = 0; y < h; y++)
		for (let x = 0; x < w; x++, i++) {
			if (rgba[i * 4 + 3] < 128) continue;
			const o = (y * W + x) * CHANNELS;
			let alike = 0;
			for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++)
				for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++)
					if (same(v * w + u, i)) alike++;
			out[o] = 1;
			let light = 0;
			for (let c = 0; c < 3; c++) {
				const value = rgba[i * 4 + c];
				out[o + 1 + c] = Math.log2(1 + value) / 8;
				light += value;
			}
			out[o + 4] = light / 765;
			out[o + 5] = alike / 9;
		}
	return out;
}

/** One layer of 3x3 pixels; what comes out below zero counts as nothing, but for the last. */
function convolve(from, W, H, { into, out, stride, weights, bias }) {
	const [w, h] = [W / stride, H / stride];
	const to = new Float32Array(w * h * out);
	const before = stride === 1 ? 1 : 0; // halving, it looks at a pixel and the two after it
	const pair = into * out;
	const sum = new Float64Array(out);
	for (let y = 0, at = 0; y < h; y++)
		for (let x = 0; x < w; x++, at += out) {
			for (let o = 0; o < out; o++) sum[o] = bias[o];
			const [left, top] = [x * stride - before, y * stride - before];
			for (let dy = 0; dy < 3; dy++) {
				const v = top + dy;
				if (v < 0 || v >= H) continue;
				for (let dx = 0; dx < 3; dx++) {
					const u = left + dx;
					if (u < 0 || u >= W) continue;
					const base = (v * W + u) * into;
					const row = (dy * 3 + dx) * pair;
					for (let i = 0; i < into; i++) {
						const value = from[base + i];
						if (value === 0) continue; // most are
						const first = row + i * out;
						for (let o = 0; o < out; o++) sum[o] += value * weights[first + o];
					}
				}
			}
			for (let o = 0; o < out; o++) to[at + o] = out > 1 && sum[o] < 0 ? 0 : sum[o];
		}
	return to;
}

/** Twice the size, each value four times, and beside it what was seen at that size on the way down. */
function widen(small, w, h, values, other, more) {
	const all = values + more;
	const out = new Float32Array(4 * w * h * all);
	for (let y = 0, i = 0; y < 2 * h; y++)
		for (let x = 0; x < 2 * w; x++, i++) {
			const from = ((y >> 1) * w + (x >> 1)) * values;
			out.set(small.subarray(from, from + values), i * all);
			out.set(other.subarray(i * more, (i + 1) * more), i * all + values);
		}
	return out;
}

/**
 * What the network answers for each pixel: above 0 it is rather shadow, below rather not, near 0 it is unsure.
 * @param {ReturnType<typeof readFinder>} finder
 */
export function askFinder({ widths, layers }, rgba, w, h) {
	let [W, H] = [w, h].map((side) => Math.ceil(side / STEP) * STEP);
	const full = W;
	const rest = layers.values();
	const next = () => rest.next().value;
	let values = seen(rgba, w, h, W, H);
	const down = [];
	for (const width of widths) {
		for (const layer of [next(), next()]) {
			values = convolve(values, W, H, layer);
			[W, H] = [W / layer.stride, H / layer.stride];
		}
		down.push({ values, width });
	}
	let { width } = down.pop();
	while (down.length) {
		const other = down.pop();
		values = widen(values, W, H, width, other.values, other.width);
		[W, H] = [2 * W, 2 * H];
		values = convolve(values, W, H, next());
		width = other.width;
	}
	const answer = convolve(values, W, H, next());
	return Float32Array.from({ length: w * h }, (_, i) =>
		rgba[i * 4 + 3] >= 128 ? answer[((i / w) | 0) * full + (i % w)] : -Infinity,
	);
}

/** 1 for each pixel that is rather shadow. */
export const marksOf = (answers) => Uint8Array.from(answers, (answer) => (answer > 0 ? 1 : 0));
export const markShadow = (finder, rgba, w, h) => marksOf(askFinder(finder, rgba, w, h));

/**
 * For the worker: finds the shadows of pictures, one after the other.
 * @param {() => Promise<ArrayBuffer>} load gives the numbers, once
 * @param {(why: string) => void} log
 * @returns {(rgba: Uint8Array, w: number, h: number) => () => Uint8Array|null|undefined} null: later; undefined: it cannot run
 */
export function createFinder(load, log) {
	let finder = null;
	load()
		.then((file) => {
			finder = readFinder(file);
		})
		.catch((error) => {
			finder = undefined;
			log(`the network that finds shadows cannot run, so the rules do it: ${error.message}`);
		});
	return (rgba, w, h) => () => finder && markShadow(finder, rgba, w, h);
}
