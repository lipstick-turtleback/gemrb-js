/**
 * The training itself. It runs in a browser page, since that is where JavaScript reaches the graphics card; learning/run-lesson.js opens
 * the page. Every step makes 16 new examples, looks how wrong the network is on them, and moves its numbers a little.
 *
 * Every half minute it is scored on icons it never learns from. The score is the share of the pixels marked by either the network or the
 * right answer that both marked; 1 is perfect. A better network is saved at once.
 */
// SPDX-License-Identifier: GPL-2.0-or-later

import { CHANNELS, seen } from "@gemrb-js/shadow-finder/network";
import * as tf from "@tensorflow/tfjs";
import { createExamples, SIDE } from "../examples/make-example.js";
import { shareOf } from "./average.js";
import { buildModel, getNumbers, setNumbers } from "./model.js";
import { stepSize } from "./pace.js";

/** Examples in a step, steps between two looks at the average, and milliseconds between two scores. */
const [BATCH, FOLLOW, PAUSE] = [16, 10, 30_000];
/** What it is scored on. Without drawn things, threads, openwork, models and shadows to the left, what it learns of them would not be saved. */
const TEST = { recolored: 128, drawn: 32, left: 16, threads: 32, openwork: 32, models: 32 };
/** These are icons of the games; the others are drawn by scripts. */
const REAL = ["recolored", "left"];
/** Trained on one kind only, it is scored on that kind: so `generated` needs no game at all. */
export const testsFor = (only) =>
	Object.entries(TEST).filter(([kind]) => !only || REAL.includes(kind) === (only === "real"));

/** What the network sees of examples, and the right answers. */
function toTensors(examples) {
	const pixels = SIDE * SIDE;
	const input = new Float32Array(examples.length * pixels * CHANNELS);
	const answer = new Float32Array(examples.length * pixels);
	for (const [n, { rgba, label }] of examples.entries()) {
		input.set(seen(rgba, SIDE, SIDE), n * pixels * CHANNELS);
		answer.set(label, n * pixels);
	}
	return {
		input: tf.tensor4d(input, [examples.length, SIDE, SIDE, CHANNELS]),
		answer: tf.tensor4d(answer, [examples.length, SIDE, SIDE, 1]),
	};
}
/** 1 for each pixel that is there; the others do not count. */
const thereOf = (input) => input.slice([0, 0, 0, 0], [-1, -1, -1, 1]);

function howWrong(model, { input, answer }) {
	return tf.tidy(() => {
		const said = model.apply(input, { training: true }).clipByValue(1e-5, 1 - 1e-5);
		const there = thereOf(input);
		const right = answer.mul(said.log()).add(tf.sub(1, answer).mul(tf.sub(1, said).log()));
		return right.neg().mul(there).sum().div(there.sum());
	});
}

/** @returns {(model: object) => Promise<number>} scores a network, always on the same examples */
function createTest({ example, toTest }, only) {
	const tests = testsFor(only).map(([kind, count]) =>
		toTensors(Array.from({ length: count }, (_, n) => example(toTest, n, kind))),
	);
	return async (model) => {
		let [both, either] = [0, 0];
		for (const { input, answer } of tests) {
			const counts = tf.tidy(() => {
				const marked = model.predict(input).greater(0.5).toFloat().mul(thereOf(input));
				return tf.stack([marked.mul(answer).sum(), marked.maximum(answer).sum()]);
			});
			const [inBoth, inEither] = await counts.data();
			counts.dispose();
			both += inBoth;
			either += inEither;
		}
		return both / either;
	};
}

/**
 * @param {object} given
 * @param {object[]} given.icons
 * @param {object[]} given.plain pictures without a shadow
 * @param {number[]} given.widths
 * @param {{layers: object[]}|null} given.start the network to go on from, or null for a new one
 * @param {number} given.minutes
 * @param {"real"|"generated"} [given.only] what it learns from, when not from both
 */
export async function learn({ icons, plain, widths, start, minutes, only }) {
	await tf.ready();
	const examples = createExamples(icons, { plain, only });
	const { toLearn, toTest, example } = examples;
	const [model, average] = [buildModel(widths, SIDE), buildModel(widths, SIDE)];
	if (start) setNumbers(model, start);
	average.setWeights(model.getWeights());
	const follow = (step) =>
		tf.tidy(() => {
			const share = shareOf(FOLLOW, start ? Infinity : step);
			const latest = model.getWeights();
			average.setWeights(
				average.getWeights().map((mean, i) => mean.add(latest[i].sub(mean).mul(share))),
			);
		});
	const score = createTest(examples, only);
	const optimizer = tf.train.adam(stepSize(0, minutes, !start));
	const first = start ? Date.now() % 1e9 : 0; // going on, it gets new examples

	let best = start ? await score(average) : 0; // only what is better than the start is saved
	const save = async (now) => {
		if (now <= best) return;
		best = now;
		await window.save(await getNumbers(average));
	};
	await window.tell({
		what: "start",
		device: tf.getBackend(),
		numbers: model.countParams(),
		learnsFrom: toLearn.length,
		testedOn: toTest.length,
		best,
	});
	const begun = performance.now();
	const until = begun + minutes * 60_000;
	let step = 0;
	// bound: the clock
	for (let last = begun; performance.now() < until; step++) {
		optimizer.learningRate = stepSize((performance.now() - begun) / 60_000, minutes, !start);
		const made = Array.from({ length: BATCH }, (_, n) =>
			example(toLearn, first + step * BATCH + n),
		);
		const batch = toTensors(made);
		const wrong = optimizer.minimize(() => howWrong(model, batch), true);
		if (step % FOLLOW === FOLLOW - 1) follow(step);
		if (performance.now() - last > PAUSE) {
			last = performance.now();
			const now = await score(average);
			const [loss] = await wrong.data();
			const news = { what: "score", step, loss, score: now, before: best };
			await save(now);
			await window.tell({ ...news, took: last - begun, left: until - last });
		}
		tf.dispose([batch, wrong]);
		if (step % FOLLOW === 0) await tf.nextFrame();
	}
	await save(await score(average));
	await window.tell({ what: "end", step, best });
}
