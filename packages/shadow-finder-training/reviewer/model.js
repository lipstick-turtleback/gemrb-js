// SPDX-License-Identifier: GPL-2.0-or-later
import * as tf from "@tensorflow/tfjs";
import { SIDE } from "../examples/make-example.js";
import { createRandom } from "../examples/random.js";
import { corrupt } from "./candidates.js";
import { damage, describe } from "./features.js";

function build(width) {
	const model = tf.sequential();
	for (const [i, units] of [32, 16, 2].entries())
		model.add(
			tf.layers.dense({
				...(i === 0 ? { inputShape: [width] } : {}),
				units,
				activation: i === 2 ? "linear" : "relu",
				kernelInitializer: tf.initializers.glorotUniform({ seed: 734 + i }),
			}),
		);
	return model;
}

/** One pass over synthetic pictures, keeping only the small feature vectors and two targets. */
export async function train(pictures, epochs, log) {
	const rows = [];
	let n = 0;
	for (const picture of pictures) {
		const maps = corrupt(picture, SIDE, 37000000 + n++);
		for (const q of Object.values(maps)) {
			const { features } = describe(picture.rgba, SIDE, SIDE, q);
			const { lost, left } = damage(picture, SIDE, SIDE, q);
			rows.push({ features, target: [Math.log1p(lost), Math.log1p(left)] });
		}
	}
	const random = createRandom();
	random.start(611);
	for (let i = rows.length - 1; i > 0; i--) {
		const j = random.whole(0, i);
		[rows[j], rows[i]] = [rows[i], rows[j]];
	}
	const width = rows[0].features.length;
	const model = build(width);
	const optimizer = tf.train.adam(0.003);
	model.compile({ optimizer, loss: "meanSquaredError" });
	const x = tf.tensor2d(rows.map((row) => row.features));
	const y = tf.tensor2d(rows.map((row) => row.target));
	try {
		await model.fit(x, y, {
			epochs,
			batchSize: 128,
			shuffle: false,
			verbose: 0,
			callbacks: {
				onEpochEnd: (epoch, info) => {
					if (!Number.isFinite(info.loss)) throw new Error("Non-finite reviewer training loss");
					log(epoch + 1, info.loss);
				},
			},
		});
		const weights = model
			.getWeights()
			.map((t) => ({ shape: t.shape, values: Array.from(t.dataSync()) }));
		return {
			version: 1,
			width,
			images: n,
			rows: rows.length,
			epochs,
			parameters: model.countParams(),
			weights,
		};
	} finally {
		tf.dispose([x, y]);
		model.dispose();
		optimizer.dispose();
	}
}

/** Inference accepts feature vectors only. Negative predictions are clipped at zero. */
export function predict(saved, features) {
	if (saved.version !== 1 || saved.width !== 18)
		throw new Error("Unknown reviewer version or feature count");
	const model = build(saved.width);
	try {
		return tf.tidy(() => {
			const expected = model.getWeights();
			if (saved.weights.length !== expected.length) throw new Error("Invalid reviewer layer count");
			model.setWeights(
				expected.map(({ shape, size }, i) => {
					const { values } = saved.weights[i];
					if (values.length !== size || !values.every(Number.isFinite))
						throw new Error(`Invalid reviewer weights at ${i}`);
					return tf.tensor(values, shape);
				}),
			);
			const predictions = model.predict(tf.tensor2d(features)).arraySync();
			return predictions.map(([a, b]) => {
				const lost = Math.max(0, Math.expm1(a)),
					left = Math.max(0, Math.expm1(b));
				if (!Number.isFinite(lost + left)) throw new Error("Invalid reviewer prediction");
				return { lost, left };
			});
		});
	} finally {
		model.dispose();
	}
}
