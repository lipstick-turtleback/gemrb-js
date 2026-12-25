/**
 * Teaches a small network which pixels of an item's picture are its painted shadow. The rules in apps/game/icon-shadow.js
 * cannot tell a black thing from its black shadow. The examples it learns from are made by shadow-examples.mjs, which says how.
 *
 *   npm install --prefix grb-tmp/tfjs --ignore-scripts @tensorflow/tfjs@4      once; it is not a part of this project
 *   npm run shadows:train -- [--minutes 10] [--size 1] [--from FILE] [--examples 60] [--out DIR] [--runtime tf.min.js]
 *
 * It starts from nothing: `--minutes 60` for an hour, `--minutes 1440` for a day (on a Mac put `caffeinate -i` before it, or the machine
 * falls asleep). `--size 2` is a network with four times the numbers, for long runs. As it gets better it writes `shadow-finder.json`,
 * and `shadow-finder.bin` for the game, so it may be stopped at any time (Ctrl+C). `--from` goes on from such a .json, of the same
 * size, and writes only what is better than it.
 *
 * To use a new one, measure it (`npm run shadows:check -- --finder FILE.bin`), copy it to apps/game/networks/shadow-finder.bin and give
 * the icons new names in `RECIPES` (apps/game/twin-store.js), so that pictures made with the old one are made again.
 *
 * How it knows what is right: each shadow was painted by a script, so the answer is known for every pixel. "test" is the share of
 * the pixels marked by either the network or the answer that both marked, on items it never learned from, one in eight; 1 is perfect.
 * No example is stored: each is made anew from its number, 16 for a step; `examples.png` has the first ones, with the shadow and without.
 * Real icons have no answers, so look at `shadow-finder.png`: hard ones as they are, by the rules, by the network, unchecked.
 */
// SPDX-License-Identifier: GPL-2.0-or-later
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { HARD, hardOnes } from "./check-shadow-finder.mjs";
import { openHarness, parseArgs } from "./chu-harness.mjs";
import { createExamples, readIcons, readPlain, SIDE, sheetOf } from "./shadow-examples.mjs";

/** Runs in the page: examples, network, training. All of `tf` is the runtime's. */
function lesson({ icons, spells, side, minutes, size, from, shown, hard }) {
	const tf = window.tf;
	const unpack = ({ data, mask, ...icon }) => ({
		...icon,
		rgba: Uint8Array.from(atob(data), (c) => c.charCodeAt(0)),
		mask: mask && Uint8Array.from(atob(mask), (c) => c.charCodeAt(0)),
	});
	const pool = icons.map(unpack);
	const { known, kept, example } = window.createExamples(pool, side, spells.map(unpack));
	const real = pool.filter(({ name, w, h }) => hard.includes(name) && w <= side && h <= side);
	const CHANNELS = 6;
	/** What the network sees: is it there, its colors with the dark ones spread out, and how many pixels beside it have exactly its color. */
	const look = (rgba, w, h, out, base, x0, y0) => {
		const word = new Uint32Array(rgba.buffer, rgba.byteOffset, w * h);
		for (let y = 0, i = 0; y < h; y++)
			for (let x = 0; x < w; x++, i++) {
				if (rgba[i * 4 + 3] < 128) continue;
				const o = base + ((y + y0) * side + x + x0) * CHANNELS;
				out[o] = 1;
				for (let c = 0; c < 3; c++) out[o + 1 + c] = Math.log2(1 + rgba[i * 4 + c]) / 8;
				out[o + 4] = (rgba[i * 4] + rgba[i * 4 + 1] + rgba[i * 4 + 2]) / 765;
				let same = 0;
				for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++)
					for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++)
						if (word[v * w + u] === word[i]) same++;
				out[o + 5] = same / 9;
			}
	};
	const batch = (from, first, count, painted) => {
		const [x, y] = [
			new Float32Array(count * side * side * CHANNELS),
			new Float32Array(count * side * side),
		];
		for (let n = 0; n < count; n++) {
			const { rgba, label } = example(from, first + n, painted);
			look(rgba, side, side, x, n * side * side * CHANNELS, 0, 0);
			y.set(label, n * side * side);
		}
		return [tf.tensor4d(x, [count, side, side, CHANNELS]), tf.tensor4d(y, [count, side, side, 1])];
	};
	// down three times and up again, with what was seen on the way down
	const conv = (filters, more = {}) =>
		tf.layers.conv2d({
			filters,
			kernelSize: 3,
			padding: "same",
			activation: "relu",
			kernelInitializer: "heNormal",
			...more,
		});
	const input = tf.input({ shape: [side, side, CHANNELS] });
	const widths = [12, 16, 24, 32].map((width) => width * size);
	const seen = [];
	let at = input;
	for (const [i, width] of widths.entries()) {
		at = conv(width, i ? { strides: 2 } : {}).apply(at);
		at = conv(width).apply(at);
		seen.push(at);
	}
	for (let i = widths.length - 2; i >= 0; i--) {
		at = tf.layers.upSampling2d({ size: [2, 2] }).apply(at);
		at = conv(widths[i]).apply(tf.layers.concatenate().apply([at, seen[i]]));
	}
	const answer = conv(1, { activation: "sigmoid", kernelInitializer: "glorotNormal" }).apply(at);
	const model = tf.model({ inputs: input, outputs: answer });
	if (from) model.setWeights(from.map(({ shape, values }) => tf.tensor(values, shape)));
	const optimizer = tf.train.adam(0.002);
	/** Only pixels that are there count. */
	const cost = (x, y) =>
		tf.tidy(() => {
			const p = model.apply(x, { training: true }).clipByValue(1e-5, 1 - 1e-5);
			const there = x.slice([0, 0, 0, 0], [-1, -1, -1, 1]);
			const miss = y
				.mul(p.log())
				.add(tf.scalar(1).sub(y).mul(tf.scalar(1).sub(p).log()))
				.neg();
			return miss.mul(there).sum().div(there.sum());
		});
	/** The share of the pixels marked by either that both marked, over new examples from items never learned from. */
	const score = async (count) => {
		const [x, y] = batch(kept, 0, count, true);
		const p = tf.tidy(() =>
			model
				.predict(x)
				.greater(0.5)
				.toFloat()
				.mul(x.slice([0, 0, 0, 0], [-1, -1, -1, 1])),
		);
		const [a, b] = [await p.data(), await y.data()];
		tf.dispose([x, y, p]);
		let [both, either] = [0, 0];
		for (let i = 0; i < a.length; i++) {
			if (a[i] && b[i]) both++;
			if (a[i] || b[i]) either++;
		}
		return both / either;
	};
	/** Its answers for the hard real icons, its numbers, and a few of the examples. */
	const marked = async () => {
		const examples = Array.from({ length: shown }, (_, n) => example(known, n)).map(
			({ rgba, label }) => [rgba, label].map((one) => btoa(String.fromCharCode(...one))),
		);
		const masks = [];
		for (const { rgba, w, h } of real) {
			const x = new Float32Array(side * side * CHANNELS);
			look(rgba, w, h, x, 0, 0, 0);
			const p = tf.tidy(() => model.predict(tf.tensor4d(x, [1, side, side, CHANNELS])));
			const all = await p.data();
			p.dispose();
			const mask = new Uint8Array(w * h);
			for (let i = 0; i < w * h; i++)
				mask[i] = rgba[i * 4 + 3] >= 128 && all[((i / w) | 0) * side + (i % w)] > 0.5 ? 1 : 0;
			masks.push(btoa(String.fromCharCode(...mask)));
		}
		const numbers = [];
		for (const one of model.getWeights())
			numbers.push({ shape: one.shape, values: Array.from(await one.data()) });
		return { names: real.map(({ name }) => name), masks, numbers, examples };
	};
	return (async () => {
		await tf.ready();
		console.log(
			`${tf.getBackend()}: ${pool.length} icons, ${known.length} to learn from, ${kept.length} to test, ${model.countParams()} numbers`,
		);
		const until = performance.now() + minutes * 60_000;
		const start = from ? Date.now() % 1e9 : 0; // going on, it gets new examples
		// going on, only what is better than the start is written
		let [step, best] = [0, from ? await score(128) : 0];
		// bound: the clock
		for (let last = performance.now(); performance.now() < until; step++) {
			const left = (until - performance.now()) / minutes / 60_000;
			optimizer.learningRate = 0.0001 + (from ? 0.0008 : 0.0025) * left;
			const [x, y] = batch(known, start + step * 16, 16);
			const loss = optimizer.minimize(() => cost(x, y), true);
			if (performance.now() - last > 30_000) {
				last = performance.now();
				const minute = Math.round((until - last) / 60_000);
				const good = await score(128);
				console.log(
					`step ${step}: loss ${(await loss.data())[0].toFixed(4)}, test ${good.toFixed(3)}, ${minute} minutes to go`,
				);
				if (good > best) {
					best = good;
					await window.save(await marked());
				}
			}
			tf.dispose([x, y, loss]);
			if (step % 10 === 0) await tf.nextFrame();
		}
		console.log(`${step} steps, test ${(await score(256)).toFixed(4)}`);
		// a long run may end worse than it once was, and what was best is written already
		return (await score(128)) >= best ? marked() : null;
	})();
}

const bytesOf = (text) => Buffer.from(text, "base64");
const examplesOf = ({ examples }) =>
	sheetOf(
		examples.map(([rgba, label]) => ({
			rgba: bytesOf(rgba),
			w: SIDE,
			h: SIDE,
			masks: [null, bytesOf(label)],
		})),
		6,
	);

async function main() {
	const args = parseArgs(process.argv.slice(2), {
		minutes: "10",
		size: "1",
		examples: "60",
		out: "grb-tmp/shadow-finder",
		runtime: "grb-tmp/tfjs/node_modules/@tensorflow/tfjs/dist/tf.min.js",
	});
	const runtime = await readFile(args.runtime, "utf8").catch(() => {
		throw new Error(`${args.runtime} is missing: see "npm install" at the top of this file`);
	});
	const from = args.from ? JSON.parse(await readFile(args.from, "utf8")).numbers : null;
	const { engine } = await openHarness();
	const base64 = (bytes) => Buffer.from(bytes).toString("base64");
	const pictures = readIcons(engine);
	const packed = ({ name, rgba, w, h, mask }) => ({
		name,
		w,
		h,
		data: base64(rgba),
		mask: mask && base64(mask),
	});
	const [icons, spells] = [pictures, readPlain(engine)].map((list) => list.map(packed));
	const browser = await chromium.launch({ channel: "chromium", args: ["--use-angle=metal"] });
	try {
		const page = await browser.newPage();
		page.on("console", (message) => console.log(message.text()));
		await page.addScriptTag({ content: runtime });
		await page.addScriptTag({ content: `window.createExamples = ${createExamples}` });
		await mkdir(args.out, { recursive: true });
		const save = async (made) => {
			// first beside the old one, so that a stop in between leaves no half of a file
			const write = async (name, content) => {
				const path = resolve(args.out, name);
				await writeFile(`${path}.new`, content);
				await rename(`${path}.new`, path);
			};
			await write("shadow-finder.json", JSON.stringify(made));
			const half = globalThis.Float16Array.from(made.numbers.flatMap(({ values }) => values));
			await write("shadow-finder.bin", new Uint8Array(half.buffer));
			console.log("written: the best so far");
			const by = new Map(made.names.map((name, i) => [name, bytesOf(made.masks[i])]));
			await writeFile(
				resolve(args.out, "shadow-finder.png"),
				hardOnes(pictures, ({ name }) => by.get(name)),
			);
			await writeFile(resolve(args.out, "examples.png"), examplesOf(made));
		};
		await page.exposeFunction("save", save);
		const minutes = Number(args.minutes);
		const last = await page.evaluate(lesson, {
			icons,
			spells,
			side: SIDE,
			minutes,
			size: Number(args.size),
			from,
			shown: Number(args.examples),
			hard: HARD.map((ref) => `${ref}#0`),
		});
		if (last) await save(last);
		console.log(`in ${resolve(args.out)}`);
	} finally {
		await browser.close();
	}
	process.exit(0);
}
if (import.meta.main) await main();
