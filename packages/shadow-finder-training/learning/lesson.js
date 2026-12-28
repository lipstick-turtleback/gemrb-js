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
import { fineRate, stepSize } from "./pace.js";
import { pictures } from "./trials.js";

/** Examples in a step, steps between two looks at the average, and milliseconds between two scores. */
const [BATCH, FOLLOW, PAUSE] = [16, 10, 30_000];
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

/** Stable binary cross entropy on logits. A wrong, confident pixel still has a gradient. */
export function fineLoss(logits, answer, there, dice) {
	const bce = tf
		.softplus(tf.where(answer.greater(0), logits.neg(), logits))
		.mul(there)
		.sum()
		.div(there.sum().maximum(1));
	if (!dice) return bce;
	const marked = tf.sigmoid(logits).mul(there);
	const truth = answer.mul(there);
	const overlap = marked.mul(truth).sum().mul(2).add(1).div(marked.sum().add(truth.sum()).add(1));
	return bce.mul(0.8).add(tf.sub(1, overlap).mul(0.2));
}

/** Replay one misclassified example at the next step only. */
async function hardest(model, batch, made) {
	const index = tf.tidy(() => {
		const misses = model
			.predict(batch.input)
			.greater(0)
			.toFloat()
			.sub(batch.answer)
			.abs()
			.mul(thereOf(batch.input))
			.sum([1, 2, 3]);
		return tf.stack([misses.argMax().toFloat(), misses.max()]);
	});
	const [at, count] = await index.data();
	index.dispose();
	return count ? made[at] : null;
}

function howWrong(model, { input, answer }, trial) {
	return tf.tidy(() => {
		if (trial)
			return fineLoss(model.apply(input, { training: true }), answer, thereOf(input), trial.dice);
		const said = model.apply(input, { training: true }).clipByValue(1e-5, 1 - 1e-5);
		const there = thereOf(input);
		const right = answer.mul(said.log()).add(tf.sub(1, answer).mul(tf.sub(1, said).log()));
		return right.neg().mul(there).sum().div(there.sum());
	});
}

/** @returns {(model: object) => Promise<number>} scores a network, always on the same examples */
function createTest(examples, only, trial) {
	const all = Array.from(pictures(examples, trial?.held, trial ? 4200000 : 0, 1, only));
	const tests = [];
	for (let i = 0; i < all.length; i += 32) tests.push(toTensors(all.slice(i, i + 32)));
	return async (model) => {
		let [both, either] = [0, 0];
		for (const { input, answer } of tests) {
			const counts = tf.tidy(() => {
				const marked = model
					.predict(input)
					.greater(trial ? 0 : 0.5)
					.toFloat()
					.mul(thereOf(input));
				return tf.stack([marked.mul(answer).sum(), marked.maximum(answer).sum()]);
			});
			const [inBoth, inEither] = await counts.data();
			counts.dispose();
			both += inBoth;
			either += inEither;
		}
		if (!either || !Number.isFinite(both / either)) throw new Error("Invalid validation score");
		return both / either;
	};
}

/**
 * @param {object} given
 * @param {object[]} given.icons
 * @param {object[]} given.plain pictures without a shadow
 * @param {number[]} given.widths
 * @param {{layers: object[]}|null} given.start the network to go on from, or null for a new one
 * @param {{held:object[],dice:boolean,seed:number}} [given.trial] overnight fine-tuning
 * @param {number} given.minutes
 * @param {"real"|"generated"} [given.only] what it learns from, when not from both
 */
export async function learn({ icons, plain, widths, start, minutes, only, trial }) {
	await tf.ready();
	const examples = createExamples(icons, { plain, only, fineTune: !!trial });
	const { toLearn, toTest, example } = examples;
	const [model, average] = [buildModel(widths, SIDE, !!trial), buildModel(widths, SIDE, !!trial)];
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
	const score = createTest(examples, only, trial);
	const rate = (t) => (trial ? fineRate(t, minutes) : stepSize(t, minutes, !start));
	let replay = null;
	const optimizer = tf.train.adam(rate(0));
	const first = trial ? trial.seed : start ? Date.now() % 1e9 : 0; // going on, it gets new examples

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
		optimizer.learningRate = rate((performance.now() - begun) / 60_000);
		const made = Array.from({ length: BATCH }, (_, n) =>
			n === 0 && replay ? replay : example(toLearn, first + step * BATCH + n),
		);
		const batch = toTensors(made);
		replay = trial && step % FOLLOW === FOLLOW - 1 ? await hardest(model, batch, made) : null;
		const wrong = optimizer.minimize(() => howWrong(model, batch, trial), true);
		if (step % FOLLOW === FOLLOW - 1) follow(step);
		if (performance.now() - last > PAUSE) {
			last = performance.now();
			const now = await score(average);
			const [loss] = await wrong.data();
			if (!Number.isFinite(loss)) throw new Error(`Non-finite training loss at step ${step}`);
			const news = {
				rate: optimizer.learningRate,
				what: "score",
				step,
				loss,
				score: now,
				before: best,
			};
			await save(now);
			await window.tell({ ...news, took: last - begun, left: until - last });
		}
		tf.dispose([batch, wrong]);
		if (step % FOLLOW === 0) await tf.nextFrame();
	}
	await save(await score(average));
	await window.tell({ what: "end", step, best });
}
