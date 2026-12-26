/**
 * Teaches a small network which pixels of an item's picture are its painted shadow. The rules in apps/game/icon-shadow.js
 * cannot tell a black thing from its black shadow. The examples it learns from are made by examples.mjs, which says how.
 *
 *   npm run setup      once: TensorFlow.js; the game does not need it
 *   npm run train -- [--minutes 10] [--from FILE|nothing] [--widths 24,32,48,64] [--examples 60] [--drawn 0.2] [--out DIR] [--runtime tf.min.js]
 *
 * All it reads and writes is in _data_/, which is not in git. It goes on from the network there, or else from
 * the one of the game, and writes each better one at once, so it may be stopped at any time (Ctrl+C) and started again.
 * `--minutes 60` is an hour, `--minutes 1440` a day (on a Mac put `caffeinate -i` before it, or the machine falls asleep).
 * What is scored and saved is the average of the numbers over the last 2,000 steps or so: it is better than any single step.
 * `--drawn` is the share of things drawn by the script.
 * `--from nothing` starts anew. `--widths` says how many values the network keeps for a pixel at the picture's own size, at half of it, at a
 * quarter and at an eighth. One that goes on may get wider: it grows (`grow`), and is at first as good as it was. The game knows the widths in
 * `SHAPES` (apps/game/shadow-network.js).
 *
 * To use a new one, measure it (`npm run check`), copy it to apps/game/networks/shadow-finder.bin and give
 * the icons new versions in `PICTURE_VERSIONS` (apps/game/twin-store.js), so that pictures made with the old one are made again.
 *
 * How it knows what is right: each shadow was painted by a script, so the answer is known for every pixel. "score" is the share of
 * the pixels marked by either the network or the answer that both marked, on items it never learned from, one in eight, on drawn
 * things and on shadows to the left; 1 is perfect. Compare it only within a run: what counts in it has changed.
 * No example is stored: each is made anew from its number, 16 for a step; `examples.png` has the first ones, with the shadow and without.
 * Real icons have no answers, so look at `shadow-finder.png`: hard ones as they are, by the rules, by the network, unchecked.
 */
// SPDX-License-Identifier: GPL-2.0-or-later
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { relative, resolve } from "node:path";
import { styleText } from "node:util";
import { chromium } from "playwright";
import { readFinder } from "../apps/game/shadow-network.js";
import { parseArgs } from "../tools/chu-harness.mjs";
import { HARD, hardOnes } from "./check.mjs";
import { createExamples, readGames, SIDE, sheetOf } from "./examples.mjs";
import { DATA, IN_GAME } from "./places.mjs";

/** Of a new network. */
const WIDTHS = [24, 32, 48, 64];

/**
 * How much the last `steps` count in the average of the numbers, which goes over 2,000 steps or so. A network that began at nothing
 * `after` steps ago was much worse then: only the last tenth of them counts. The page gets this as text, so it uses nothing from outside.
 */
export function shareOf(steps, after) {
	return Math.min(1, Math.max(1 - (1 - 1 / 2000) ** steps, (10 * steps) / (after + steps)));
}

/** Runs in the page: examples, network, training. All of `tf` is the runtime's. */
function lesson({ icons, plain, drawn, side, minutes, widths, from, shown, hard }) {
	const tf = window.tf;
	const unpack = ({ data, mask, ...icon }) => ({
		...icon,
		rgba: Uint8Array.from(atob(data), (c) => c.charCodeAt(0)),
		mask: mask && Uint8Array.from(atob(mask), (c) => c.charCodeAt(0)),
	});
	const pool = icons.map(unpack);
	const { known, kept, example } = window.createExamples(pool, side, plain.map(unpack), drawn);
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
	const batch = (from, first, count, only) => {
		const [x, y] = [
			new Float32Array(count * side * side * CHANNELS),
			new Float32Array(count * side * side),
		];
		for (let n = 0; n < count; n++) {
			const { rgba, label } = example(from, first + n, only);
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
	const build = () => {
		const input = tf.input({ shape: [side, side, CHANNELS] });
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
		return tf.model({ inputs: input, outputs: answer });
	};
	const model = build();
	if (from) model.setWeights(from.map(({ shape, values }) => tf.tensor(values, shape)));
	// what is learned swings from one step to the next: the average of its latest numbers is better, and is what is scored and saved
	const steady = build();
	steady.setWeights(model.getWeights());
	const follow = (steps, after) =>
		tf.tidy(() => {
			const share = window.shareOf(steps, from ? Infinity : after);
			const latest = model.getWeights();
			steady.setWeights(
				steady.getWeights().map((mean, i) => mean.add(latest[i].sub(mean).mul(share))),
			);
		});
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
	/** How many pixels both marked, and how many either, over examples from items never learned from. */
	const overlap = async (count, only) => {
		const [x, y] = batch(kept, 0, count, only);
		const p = tf.tidy(() =>
			steady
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
		return { both, either };
	};
	/** The share of them that both marked, also on drawn things when it learns those, and on shadows to the left: else what it learns of them would not be saved. */
	const score = async (count) => {
		const all = [await overlap(count, "painted")];
		if (drawn) all.push(await overlap(count / 4, "drawn"));
		all.push(await overlap(count / 8, "left"));
		const sum = (what) => all.reduce((total, one) => total + one[what], 0);
		return sum("both") / sum("either");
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
			const p = tf.tidy(() => steady.predict(tf.tensor4d(x, [1, side, side, CHANNELS])));
			const all = await p.data();
			p.dispose();
			const mask = new Uint8Array(w * h);
			for (let i = 0; i < w * h; i++)
				mask[i] = rgba[i * 4 + 3] >= 128 && all[((i / w) | 0) * side + (i % w)] > 0.5 ? 1 : 0;
			masks.push(btoa(String.fromCharCode(...mask)));
		}
		const numbers = [];
		for (const one of steady.getWeights())
			numbers.push({ shape: one.shape, values: Array.from(await one.data()) });
		return { names: real.map(({ name }) => name), masks, numbers, examples };
	};
	return (async () => {
		await tf.ready();
		const until = performance.now() + minutes * 60_000;
		const start = from ? Date.now() % 1e9 : 0; // going on, it gets new examples
		// going on, only what is better than the start is written
		let [step, best] = [0, from ? await score(128) : 0];
		await window.tell({
			on: tf.getBackend(),
			numbers: model.countParams(),
			widths,
			learns: known.length,
			tests: kept.length,
			best,
			minutes,
		});
		const begun = performance.now();
		// bound: the clock
		for (let last = performance.now(); performance.now() < until; step++) {
			const left = (until - performance.now()) / minutes / 60_000;
			optimizer.learningRate = 0.0001 + (from ? 0.0008 : 0.0025) * left;
			const [x, y] = batch(known, start + step * 16, 16);
			const loss = optimizer.minimize(() => cost(x, y), true);
			if (step % 10 === 9) follow(10, step);
			if (performance.now() - last > 30_000) {
				last = performance.now();
				const good = await score(128);
				const line = { step, loss: (await loss.data())[0], score: good, before: best };
				if (good > best) {
					best = good;
					await window.save(await marked());
				}
				await window.tell({ ...line, took: last - begun, left: until - last });
			}
			tf.dispose([x, y, loss]);
			if (step % 10 === 0) await tf.nextFrame();
		}
		// a long run may end worse than it once was, and what was best is written already
		const end = await score(128);
		if (end >= best) await window.save(await marked());
		await window.tell({ steps: step, end, best: Math.max(best, end) });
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

/** The numbers of a network to go on from, layer by layer, and its size. The .json has them exactly, the .bin rounded. */
export async function numbersOf(path) {
	if (path.endsWith(".json")) {
		const { numbers } = JSON.parse(await readFile(path, "utf8"));
		// the second layer of each size keeps as many values as it gets
		return { widths: [0, 4, 8, 12].map((i) => numbers[i].shape[3]), numbers };
	}
	const file = new Uint8Array(await readFile(path));
	const { widths, layers } = readFinder(file.buffer);
	const numbers = layers.flatMap(({ into, out, weights, bias }) => [
		{ shape: [3, 3, into, out], values: [...weights] },
		{ shape: [out], values: [...bias] },
	]);
	return { widths, numbers };
}

/** What each layer gets, from below and from the way down apart, and what it gives. */
function layersOf(widths) {
	const down = widths.flatMap((width, i) => [
		{ gets: [i ? widths[i - 1] : 6], gives: width },
		{ gets: [width], gives: width },
	]);
	const up = widths
		.slice(0, -1)
		.map((width, i) => ({ gets: [widths[i + 1], width], gives: width }))
		.reverse();
	return [...down, ...up, { gets: [widths[0]], gives: 1 }];
}

/**
 * The same network with more values in its layers. It gives the same answers at first: what was there does not listen to what is new.
 * The new ones start by chance, as in a new network, and so have something to learn from.
 */
export function grow({ widths, numbers }, wider, chance = Math.random) {
	if (widths.some((width, i) => width > wider[i]))
		throw new Error(`a network of ${widths} cannot shrink to ${wider}`);
	const [before, after] = [widths, wider].map(layersOf);
	const sum = (list) => list.reduce((a, b) => a + b, 0);
	const grown = after.flatMap(({ gets, gives }, n) => {
		const into = sum(gets);
		const old = before[n];
		// where each value it got before is now
		const place = old.gets.flatMap((count, part) =>
			Array.from({ length: count }, (_, i) => sum(gets.slice(0, part)) + i),
		);
		const weights = new Float32Array(9 * into * gives);
		const spread = Math.sqrt(2 / (9 * into));
		const normal = () =>
			spread * Math.sqrt(-2 * Math.log(1 - chance())) * Math.cos(2 * Math.PI * chance());
		for (let at = 0; at < 9; at++) {
			for (let i = 0; i < into; i++)
				for (let o = old.gives; o < gives; o++) weights[(at * into + i) * gives + o] = normal();
			for (const [i, now] of place.entries())
				for (let o = 0; o < old.gives; o++)
					weights[(at * into + now) * gives + o] =
						numbers[2 * n].values[(at * place.length + i) * old.gives + o];
		}
		const bias = new Float32Array(gives);
		bias.set(numbers[2 * n + 1].values);
		return [
			{ shape: [3, 3, into, gives], values: [...weights] },
			{ shape: [gives], values: [...bias] },
		];
	});
	return { widths: wider, numbers: grown };
}

/** In color on a terminal, plain in a file. */
const paint = (style, text) => styleText(style, text, { stream: process.stdout });
const near = (path) => {
	const short = relative(process.cwd(), path);
	return !short || short.startsWith("..") ? path : short;
};
const row = (name, text) => `  ${paint("dim", name.padEnd(12))} ${text}`;
const count = (number) => number.toLocaleString("en-US");
/** 5 h 59 min, 12 min, 40 s. */
export function clock(ms) {
	const seconds = Math.max(0, Math.round(ms / 1000));
	if (seconds < 60) return `${seconds} s`;
	const minutes = Math.round(seconds / 60);
	return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/** What the page tells, for people: the start, a line every half minute, or the end. */
export function linesOf(news, out) {
	const { best } = news;
	if (news.learns)
		return [
			row("network", `${count(news.numbers)} numbers, ${news.widths.join("-")}, on ${news.on}`),
			row(
				"icons",
				`learns from ${count(news.learns)}, tested on ${news.tests} it never learns from`,
			),
			row("score", best ? `${best.toFixed(4)} to beat; 1 is perfect` : "none yet; 1 is perfect"),
			row("time", `${clock(news.minutes * 60_000)}; Ctrl+C stops it, the best is always saved`),
			"",
			paint("dim", "       time        left     steps    loss   score    than best"),
		].join("\n");
	if (news.steps !== undefined)
		return [
			"",
			paint("bold", `Done: best score ${best.toFixed(4)}, ${count(news.steps)} steps`),
			row("saved in", near(resolve(out))),
			row("measure it", "npm run check"),
			row("go on", "the same command again"),
			"",
		].join("\n");
	const { step, loss, score, before, took, left } = news;
	const change = score - before;
	const columns = [
		clock(took).padStart(11),
		clock(left).padStart(12),
		count(step).padStart(10),
		loss.toFixed(3).padStart(8),
	].join("");
	const than = `${change < 0 ? "-" : "+"}${Math.abs(change).toFixed(4)}`.padStart(13);
	return change > 0
		? `${paint("dim", columns)}${paint(["bold", "green"], `${score.toFixed(4).padStart(8)}${than}  ✔ saved`)}`
		: `${paint("dim", columns)}${score.toFixed(4).padStart(8)}${paint("dim", than)}`;
}

/**
 * What to go on from: `from`, or else the network in the folder, or else the one of the game. null for "nothing". A network in the folder is
 * written over only by one that goes on from it.
 */
export function startOf(from, out, exists = existsSync) {
	const own = ["json", "bin"].map((type) => resolve(out, `shadow-finder.${type}`));
	const last = own.find((path) => exists(path));
	if (!from) return last ?? IN_GAME;
	const start = from === "nothing" ? null : resolve(from);
	if (last && !own.includes(start))
		throw new Error(`${last} would be lost: move it away, or give another folder with --out`);
	return start;
}

async function main() {
	const args = parseArgs(process.argv.slice(2), {
		minutes: "10",
		examples: "60",
		drawn: "0.2",
		out: DATA,
		runtime: `${DATA}/tfjs/node_modules/@tensorflow/tfjs/dist/tf.min.js`,
	});
	const start = startOf(args.from, args.out);
	console.log(paint("bold", "\nTraining the shadow finder"));
	console.log(row("starts from", start ? near(start) : "nothing"));
	const runtime = await readFile(args.runtime, "utf8").catch(() => {
		throw new Error(`${args.runtime} is missing: run "npm run setup" first`);
	});
	const asked = args.widths?.split(",").map(Number);
	const last = start ? await numbersOf(start) : null;
	const from = last && asked ? grow(last, asked) : last;
	const base64 = (bytes) => Buffer.from(bytes).toString("base64");
	const games = await readGames((line) => console.log(row("games", line)));
	const packed = ({ name, rgba, w, h, mask, more }) => ({
		name,
		more,
		w,
		h,
		data: base64(rgba),
		mask: mask && base64(mask),
	});
	const [icons, plain] = [games.icons, games.plain].map((list) => list.map(packed));
	const browser = await chromium.launch({ channel: "chromium", args: ["--use-angle=metal"] });
	try {
		const page = await browser.newPage();
		page.on("console", (message) => console.log(message.text()));
		await page.addScriptTag({ content: runtime });
		await page.addScriptTag({
			content: `window.createExamples = ${createExamples}; window.shareOf = ${shareOf}`,
		});
		await mkdir(args.out, { recursive: true });
		const save = async (made) => {
			// first beside the old one, so that a stop in between leaves no half of a file
			const write = async (name, content) => {
				const path = resolve(args.out, name);
				await writeFile(`${path}.new`, content);
				await rename(`${path}.new`, path);
			};
			const half = globalThis.Float16Array.from(made.numbers.flatMap(({ values }) => values));
			await write("shadow-finder.json", JSON.stringify(made));
			await write("shadow-finder.bin", new Uint8Array(half.buffer));
			const by = new Map(made.names.map((name, i) => [name, bytesOf(made.masks[i])]));
			await writeFile(
				resolve(args.out, "shadow-finder.png"),
				hardOnes(games.icons, ({ name }) => by.get(name)),
			);
			await writeFile(resolve(args.out, "examples.png"), examplesOf(made));
		};
		await page.exposeFunction("save", save);
		await page.exposeFunction("tell", (news) => console.log(linesOf(news, args.out)));
		const minutes = Number(args.minutes);
		await page.evaluate(lesson, {
			icons,
			plain,
			drawn: Number(args.drawn),
			side: SIDE,
			minutes,
			widths: from?.widths ?? asked ?? WIDTHS,
			from: from?.numbers ?? null,
			shown: Number(args.examples),
			hard: HARD.map((ref) => `${ref}#0`),
		});
	} finally {
		await browser.close();
	}
	process.exit(0);
}
if (import.meta.main)
	await main().catch((error) => {
		console.error(
			`\n${styleText("red", "Stopped:", { stream: process.stderr })} ${error.message}\n`,
		);
		process.exit(1);
	});
