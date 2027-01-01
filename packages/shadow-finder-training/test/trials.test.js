// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { stepSize } from "../learning/pace.js";
import { pictures, splitPlain, winner } from "../learning/trials.js";

test("fine-tuning cools over short trials and restarts only after two hours", () => {
	const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-10);
	near(stepSize(0, 60), 0.00015);
	near(stepSize(30, 60), 0.0000775);
	near(stepSize(60, 60), 0.000005);
	near(stepSize(120, 240), 0.00015);
	near(stepSize(240, 240), 0.000005);
});

test("validation keeps the benchmark and separates repeated plain pictures", () => {
	const icons = Array.from({ length: 20 }, (_, i) => ({ rgba: [i] }));
	const { train, held, distinct } = splitPlain([...icons, ...icons]);
	assert.equal(distinct, 18);
	assert.deepEqual(held, [icons[0], icons[10]]);
	assert.equal(train.length, 36);
	assert.ok(train.every((icon) => !held.includes(icon)));
	assert.throws(() => splitPlain([]), /distinct/);
	const examples = { toTest: icons, example: (from, i) => ({ from, i }) };
	const legacy = Array.from(pictures(examples));
	assert.equal(Array.from(pictures(examples, held, 4200000)).length, 304);
	assert.equal(legacy.length, 272);
	assert.equal(legacy[128].i, 0);
	assert.equal(Array.from(pictures(examples, null, 0, 1, "real")).length, 144);
	const fresh = Array.from(pictures(examples, held, 8300000, 3));
	assert.equal(fresh.length, 912);
	assert.equal(fresh.at(-1).from, held);
	assert.ok(fresh.every((pic) => pic.i >= 8300000));
});

test("baseline survives ties and regressions", () => {
	const baseline = { score: 0.97 };
	const better = { score: 0.98 };
	assert.equal(winner([baseline, { score: 0.97 }, { score: 0.96 }]), baseline);
	assert.equal(winner([baseline, better, { score: 0.97 }]), better);
});

test("both losses correct saturated mistakes and ignore transparent pixels", async (t) => {
	if (!existsSync(new URL("../node_modules/@tensorflow/tfjs", import.meta.url)))
		return t.skip("install the training dependencies for the gradient test");
	const tf = await import("@tensorflow/tfjs");
	const { fineLoss } = await import("../learning/lesson.js");
	for (const dice of [false, true])
		tf.tidy(() => {
			const grad = tf.grad((x) =>
				fineLoss(x, tf.tensor1d([1, 0, 1]), tf.tensor1d([1, 1, 0]), dice),
			);
			const [a, b, c] = grad(tf.tensor1d([-100, 100, -100])).dataSync();
			assert.ok(a < -0.3 && b > 0.3);
			assert.ok(c === 0);
		});
});

test("the mini training model packs into the runtime format and can grow into small", async (t) => {
	if (!existsSync(new URL("../node_modules/@tensorflow/tfjs", import.meta.url)))
		return t.skip("install the training dependencies for the model test");
	const { buildModel, getNumbers } = await import("../learning/model.js");
	const { packNetwork } = await import("../learning/network-file.js");
	const { growNetwork } = await import("../learning/grow-network.js");
	const { SIZES, readFinder, markShadow } = await import("@gemrb-js/shadow-finder/network");
	const model = buildModel(SIZES.mini, 72);
	try {
		assert.equal(model.countParams(), 13233);
		const bytes = packNetwork(await getNumbers(model));
		assert.equal(bytes.length, 26466);
		const mini = readFinder(bytes.buffer);
		const small = readFinder(packNetwork(growNetwork(mini, SIZES.small)).buffer);
		const rgba = new Uint8Array(13 * 7 * 4).fill(255);
		assert.deepEqual(markShadow(mini, rgba, 13, 7), markShadow(small, rgba, 13, 7));
	} finally {
		model.dispose();
	}
});

test("edge training doubles the weight on both sides of a shadow without weighting transparency", async (t) => {
	if (!existsSync(new URL("../node_modules/@tensorflow/tfjs", import.meta.url)))
		return t.skip("install the training dependencies for the gradient test");
	const tf = await import("@tensorflow/tfjs");
	const { fineLoss } = await import("../learning/lesson.js");
	tf.tidy(() => {
		const row = (values) => tf.tensor4d(values, [1, 1, values.length, 1]);
		const grad = tf.grad((x) =>
			fineLoss(x, row([0, 0, 1, 1, 0]), row([1, 1, 1, 1, 0]), false, true),
		);
		const [body, rim, edge, shadow, transparent] = grad(row([0, 0, 0, 0, 0])).dataSync();
		assert.ok(body > 0 && shadow < 0);
		assert.equal(rim, 2 * body);
		assert.equal(edge, 2 * shadow);
		assert.equal(transparent, 0);
		assert.ok(Math.abs(body - 1 / 12) < 1e-6);
	});
});
