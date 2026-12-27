/** Makes a network larger without losing what it has learned. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { CHANNELS } from "@gemrb-js/shadow-finder/network";

const sum = (list) => list.reduce((a, b) => a + b, 0);

/** What each layer gets, from the layer below and from the way down apart, and what it gives. */
function layersOf(widths) {
	const down = widths.flatMap((width, i) => [
		{ gets: [i ? widths[i - 1] : CHANNELS], gives: width },
		{ gets: [width], gives: width },
	]);
	const up = widths
		.slice(0, -1)
		.map((width, i) => ({ gets: [widths[i + 1], width], gives: width }))
		.reverse();
	return [...down, ...up, { gets: [widths[0]], gives: 1 }];
}

/** One layer with room for more. The new weights are random, as in a new network, but what was there does not listen to what is new. */
function growLayer({ weights, bias }, old, { gets, gives }, chance) {
	const into = sum(gets);
	const spread = Math.sqrt(2 / (9 * into));
	const normal = () =>
		spread * Math.sqrt(-2 * Math.log(1 - chance())) * Math.cos(2 * Math.PI * chance());
	/** Where each value that it got before is now. */
	const place = old.gets.flatMap((count, part) =>
		Array.from({ length: count }, (_, i) => sum(gets.slice(0, part)) + i),
	);
	const grown = new Float32Array(9 * into * gives);
	for (let pixel = 0; pixel < 9; pixel++) {
		for (let i = 0; i < into; i++)
			for (let o = old.gives; o < gives; o++) grown[(pixel * into + i) * gives + o] = normal();
		for (const [i, now] of place.entries())
			for (let o = 0; o < old.gives; o++)
				grown[(pixel * into + now) * gives + o] =
					weights[(pixel * place.length + i) * old.gives + o];
	}
	const allBias = new Float32Array(gives);
	allBias.set(bias);
	return { weights: grown, bias: allBias };
}

/**
 * The same network with more values in its layers. At first it gives the same answers.
 * @param {{widths: number[], layers: object[]}} network
 * @param {number[]} widths one of `SIZES` (packages/shadow-finder/src/network.js)
 */
export function growNetwork(network, widths, chance = Math.random) {
	if (network.widths.some((width, i) => width > widths[i]))
		throw new Error(
			`a network of ${network.widths.join("-")} cannot shrink to ${widths.join("-")}`,
		);
	const [before, after] = [network.widths, widths].map(layersOf);
	return {
		widths,
		layers: after.map((layer, n) => growLayer(network.layers[n], before[n], layer, chance)),
	};
}
