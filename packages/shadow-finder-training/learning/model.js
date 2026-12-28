/**
 * The network for TensorFlow.js, with the same layers in the same order as packages/shadow-finder/src/network.js runs them: down three times to
 * half the size, and up again, each time with what was seen at that size on the way down.
 */
// SPDX-License-Identifier: GPL-2.0-or-later

import { CHANNELS } from "@gemrb-js/shadow-finder/network";
import * as tf from "@tensorflow/tfjs";

const layer = (filters, more = {}) =>
	tf.layers.conv2d({
		filters,
		kernelSize: 3,
		padding: "same",
		activation: "relu",
		kernelInitializer: "heNormal",
		...more,
	});

export function buildModel(widths, side, logits = false) {
	const input = tf.input({ shape: [side, side, CHANNELS] });
	const seen = [];
	let at = input;
	for (const [i, width] of widths.entries()) {
		at = layer(width, i ? { strides: 2 } : {}).apply(at);
		at = layer(width).apply(at);
		seen.push(at);
	}
	for (const [i, width] of [...widths.slice(0, -1).entries()].reverse()) {
		at = tf.layers.upSampling2d({ size: [2, 2] }).apply(at);
		at = layer(width).apply(tf.layers.concatenate().apply([at, seen[i]]));
	}
	const answer = layer(1, {
		activation: logits ? "linear" : "sigmoid",
		kernelInitializer: "glorotNormal",
	}).apply(at);
	return tf.model({ inputs: input, outputs: answer });
}

/** Gives it the numbers of a network. */
export function setNumbers(model, { layers }) {
	const numbers = layers.flatMap(({ weights, bias }) => [weights, bias]);
	const tensors = model.getWeights().map(({ shape }, i) => tf.tensor(numbers[i], shape));
	model.setWeights(tensors);
	tf.dispose(tensors);
}

/** Its numbers, `{ layers }`. */
export async function getNumbers(model) {
	const numbers = await Promise.all(model.getWeights().map((one) => one.data()));
	const layers = [];
	for (let i = 0; i < numbers.length; i += 2)
		layers.push({ weights: numbers[i], bias: numbers[i + 1] });
	return { layers };
}
