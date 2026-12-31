// SPDX-License-Identifier: GPL-2.0-or-later
// How the shadow finder is trained (packages/shadow-finder-training/docs/how-it-learns.md).
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { stripVTControlCharacters } from "node:util";
import { markShadow, readFinder, SIZES } from "@gemrb-js/shadow-finder/network";
import { shareOf } from "../learning/average.js";
import { growNetwork } from "../learning/grow-network.js";
import {
	backUp,
	chooseStart,
	packNetwork,
	readNetwork,
	writeWhole,
} from "../learning/network-file.js";
import { countRounds, minutesOf, resumeRounds, stepSize } from "../learning/pace.js";
import { duration, endLines, scoreLine, startLines } from "../learning/progress.js";
import { IN_GAME } from "../settings.js";

const near = (value, wanted) => assert.ok(Math.abs(value - wanted) < 1e-9, `${value}, ${wanted}`);

test("training goes on from its own network, or else from the game's, and a new one never replaces another", () => {
	const [there, missing] = [() => true, () => false];
	for (const size of ["mini", "small"]) {
		assert.equal(chooseStart("own.bin", false, { size, exists: missing }), null);
		assert.equal(chooseStart("own.bin", false, { size, exists: there }), "own.bin");
		assert.throws(() => chooseStart("own.bin", true, { size, exists: there }), /would replace/);
	}
	assert.equal(chooseStart("own.bin", false, { size: "large", exists: missing }), IN_GAME);
	assert.equal(chooseStart("own.bin", false, { only: "generated", exists: missing }), null);
	assert.equal(chooseStart("own.bin", false, { exists: there }), "own.bin");
	assert.equal(chooseStart("own.bin", false, { exists: missing }), IN_GAME);
	assert.equal(chooseStart("own.bin", true, { exists: missing }), null);
	assert.throws(() => chooseStart("own.bin", true, { exists: there }), /would replace .*own\.bin/);
});

test("the network from before a training is kept, named by when it was saved and by its score", async () => {
	const folder = await mkdtemp(join(tmpdir(), "shadow-"));
	try {
		const path = join(folder, "shadow-finder.bin");
		assert.equal(await backUp(path, 0), null, "there is none yet");
		for (const [byte, score] of [
			[1, 0.93114],
			[2, 0.95],
		]) {
			await writeWhole(path, new Uint8Array([byte]));
			const saved = new Date(2026, 11, 26, 7, 35);
			await utimes(path, saved, saved);
			await backUp(path, score);
		}
		await writeWhole(path, new Uint8Array([9]));
		const names = (await readdir(join(folder, "backup"))).sort();
		assert.deepEqual(names, [
			"2026-12-26_07-35_score-0.9311.bin",
			"2026-12-26_07-35_score-0.9500.bin",
		]);
		const kept = await Promise.all(names.map((name) => readFile(join(folder, "backup", name))));
		assert.deepEqual(
			kept.map(([byte]) => byte),
			[1, 2],
		);
	} finally {
		await rm(folder, { recursive: true });
	}
});

test("a network is written as it was read", async () => {
	const network = await readNetwork(IN_GAME);
	assert.deepEqual(network.widths, SIZES.normal);
	const bytes = packNetwork(network);
	assert.deepEqual(Buffer.from(bytes), await readFile(IN_GAME));
	const folder = await mkdtemp(join(process.env.TMPDIR ?? "/tmp", "network-"));
	try {
		const path = join(folder, "a", "shadow-finder.bin");
		await writeWhole(path, bytes);
		assert.deepEqual(await readdir(join(folder, "a")), ["shadow-finder.bin"]);
		assert.deepEqual(await readFile(path), Buffer.from(bytes));
	} finally {
		await rm(folder, { recursive: true });
	}
});

test("a network that grows gives the same answers at first, and the game can read it", async () => {
	const small = await readNetwork(IN_GAME);
	const large = readFinder(packNetwork(growNetwork(small, SIZES.large)).buffer);
	assert.deepEqual(large.widths, SIZES.large);
	// a bright box with its black shadow
	const w = 32;
	const rgba = new Uint8Array(w * w * 4);
	for (let i = 0; i < w * w; i++) {
		const [x, y] = [i % w, Math.floor(i / w)];
		const inside = (from) => x >= from && x < from + 14 && y >= from && y < from + 14;
		if (inside(4) || inside(9)) rgba.set(inside(4) ? [210, 160, 90, 255] : [0, 0, 0, 255], i * 4);
	}
	const mask = markShadow(small, rgba, w, w);
	assert.ok(mask.includes(1));
	assert.deepEqual(markShadow(large, rgba, w, w), mask);
	assert.deepEqual(growNetwork(small, SIZES.normal).layers[3].weights, small.layers[3].weights);
	assert.throws(() => growNetwork(large, SIZES.normal), /cannot shrink/);
});

test("the average forgets what a new network was at first, and later goes over 2,000 steps", () => {
	/** The average of the numbers 0, 10, 20, … taken in every ten steps, so it says which step it stands for. */
	const averageAt = (end, goesOn) => {
		let mean = 0;
		for (let step = 0; step < end; step += 10)
			mean += (step - mean) * shareOf(10, goesOn ? Infinity : step);
		return mean;
	};
	assert.equal(shareOf(10, 0), 1, "nothing is left of the random start");
	const early = averageAt(1000);
	assert.ok(early > 880 && early < 920, `a tenth behind: ${early}`);
	const late = averageAt(60_000);
	assert.ok(late > 57_900 && late < 58_100, `2,000 behind: ${late}`);
	assert.ok(averageAt(200, true) < 20, "going on, it stays near the good start");
});

test("only the first cosine cycle from random weights uses the higher rate", () => {
	assert.deepEqual([2, 20, 60, 480].map(countRounds), [1, 1, 1, 4]);
	near(stepSize(0, 480, true), 0.0009);
	near(stepSize(60, 480, true), 0.0004525);
	near(stepSize(120, 480, true), 0.00015);
	near(stepSize(0, 480, false), 0.00015);
	near(stepSize(480, 480, true), 0.000005);
	near(stepSize(500, 480, false), 0.000005);
	near(stepSize(1, 1, true), 0.000005);
});

test("the time is eight hours, or what --minutes or --hours say", () => {
	assert.equal(minutesOf({}), 480);
	assert.equal(minutesOf({ minutes: "2" }), 2);
	assert.equal(minutesOf({ hours: "1.5" }), 90);
	assert.throws(() => minutesOf({ minutes: "2", hours: "1" }), /not both/);
	assert.throws(() => minutesOf({ minutes: "0" }), /not 0/);
	assert.throws(() => minutesOf({ hours: "long" }), /not long/);
});

test("the log lines up, and says when a better network is saved", () => {
	assert.deepEqual([40e3, 60e3, 3570e3, 21_540e3].map(duration), [
		"40 s",
		"1 min",
		"1 h 0 min",
		"5 h 59 min",
	]);
	const news = { step: 134, fresh: 2131, loss: 0.0576, took: 30e3, left: 21_540e3, before: 0.91 };
	const [better, worse] = [0.918, 0.9].map((score) =>
		stripVTControlCharacters(scoreLine({ ...news, score })),
	);
	assert.match(better, /^ +30 s +5 h 59 min +134 +2,131 +0\.058 +0\.9180 +\+0\.0080 {2}✔ saved$/);
	assert.match(worse, /0\.9000 +-0\.0100$/);
	const start = {
		device: "webgl",
		numbers: 205_857,
		learnsFrom: 1455,
		testedOn: 214,
		distinct: 2202,
		heldPlain: 245,
		best: 0.91,
	};
	const lines = stripVTControlCharacters(startLines(start, 480));
	assert.match(lines, /3,657 sources/);
	assert.match(lines, /214 items \+ 245 shadow-free pictures/);
	assert.match(lines, /0\.9100 to beat/);
	assert.match(lines, /8 h 0 min in 4 cosine cycles/);
	assert.doesNotMatch(startLines(start, 2), /rounds/);
	const head = lines.split("\n").at(-1);
	for (const [name, end] of [
		["time", /30 s/],
		["left", /5 h 59 min/],
		["steps", /134/],
		["fresh", /2,131/],
		["loss", /0\.058/],
		["score", /0\.9180/],
		["than best", /\+0\.0080/],
	]) {
		const { 0: found, index } = better.match(end);
		const isOver = head.indexOf(name) + name.length === index + found.length;
		assert.ok(isOver, `${name} stands over its numbers`);
	}
	assert.match(startLines({ ...start, best: 0 }, 480), /none yet/);
});

test("the end says what to do next, and never that something was saved when nothing was", () => {
	const end = { how: "Stopped.", best: 0.9731, options: "--size large" };
	const [saved, nothing] = [true, false].map((isSaved) => endLines({ ...end, isSaved }));
	assert.match(saved, /better network is saved, with 0\.9731/);
	assert.match(saved, /npm run measure -- --size large/);
	assert.match(nothing, /nothing: none was better/);
	assert.doesNotMatch(nothing, /measure/);
	assert.match(endLines({ ...end, isSaved: true, options: "" }), /npm run measure\n/);
});

test("resuming cools for about an hour and restarts at the fine-tuning rate", () => {
	const rounds = resumeRounds(480);
	assert.equal(rounds, 8);
	assert.equal(resumeRounds(2), 1);
	near(stepSize(30, 480, false, rounds), 0.0000775);
	near(stepSize(60, 480, false, rounds), 0.00015);
	near(stepSize(480, 480, false, rounds), 0.000005);
	assert.match(
		startLines({ device: "webgl", numbers: 1, best: 0.91 }, 480, rounds),
		/8 cosine cycles, restarting from best/,
	);
});
