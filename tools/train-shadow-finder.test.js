// SPDX-License-Identifier: GPL-2.0-or-later
// Where the training of the shadow finder goes on (docs/engine/mechanics/presentation/rendering.md § The shadow finder).
import assert from "node:assert/strict";
import { resolve } from "node:path";
import test from "node:test";
import { stripVTControlCharacters } from "node:util";
import { clock, linesOf, numbersOf, shareOf, startOf } from "./train-shadow-finder.mjs";

const IN_GIT = resolve(import.meta.dirname, "shadow-finder/size-2.bin");

test("training goes on from the network in its folder, or else from the one in git, and never writes over another", () => {
	const holds = (...names) => {
		const paths = names.map((name) => resolve("work", name));
		return (path) => paths.includes(path);
	};
	const both = holds("shadow-finder.json", "shadow-finder.bin");
	assert.equal(startOf(undefined, "work", both), resolve("work/shadow-finder.json"));
	assert.equal(
		startOf(undefined, "work", holds("shadow-finder.bin")),
		resolve("work/shadow-finder.bin"),
	);
	assert.equal(startOf(undefined, "work", holds()), IN_GIT);
	assert.equal(startOf("nothing", "work", holds()), null);
	assert.equal(startOf("other.bin", "work", holds()), resolve("other.bin"));
	assert.equal(startOf("work/shadow-finder.bin", "work", both), resolve("work/shadow-finder.bin"));
	assert.throws(() => startOf("nothing", "work", both), /shadow-finder\.json would be lost/);
	assert.throws(() => startOf("other.bin", "work", both), /would be lost/);
});

test("the networks in git can be trained on: their size, and the numbers in the order of the layers", async () => {
	for (const [path, size, count] of [
		[IN_GIT, 2, 205_857],
		[resolve(import.meta.dirname, "../apps/game/networks/shadow-finder.bin"), 2, 205_857],
	]) {
		const start = await numbersOf(path);
		assert.equal(start.size, size);
		assert.deepEqual(start.numbers[0].shape, [3, 3, 6, 12 * size]);
		assert.deepEqual(start.numbers.at(-1).shape, [1]);
		for (const { shape, values } of start.numbers)
			assert.equal(
				values.length,
				shape.reduce((a, b) => a * b),
			);
		assert.equal(
			start.numbers.reduce((sum, { values }) => sum + values.length, 0),
			count,
		);
	}
});

test("the log lines up, and says when a better one is saved", () => {
	assert.deepEqual([40e3, 60e3, 3570e3, 21_540e3].map(clock), [
		"40 s",
		"1 min",
		"1 h 0 min",
		"5 h 59 min",
	]);
	const line = { step: 134, loss: 0.0576, took: 30e3, left: 21_540e3, before: 0.91 };
	const [better, worse] = [0.918, 0.9].map((score) =>
		stripVTControlCharacters(linesOf({ ...line, score })),
	);
	assert.match(better, /^ +30 s +5 h 59 min +134 +0\.058 +0\.9180 +\+0\.0080 {2}✔ saved$/);
	assert.match(worse, /0\.9000 +-0\.0100$/);
	const start = { on: "webgl", numbers: 205_857, size: 2, learns: 1455, tests: 214, minutes: 360 };
	const head = stripVTControlCharacters(linesOf({ ...start, best: 0.91 }))
		.split("\n")
		.at(-1);
	for (const [name, end] of [
		["time", /30 s/],
		["left", /5 h 59 min/],
		["steps", /134/],
		["loss", /0\.058/],
		["score", /0\.9180/],
		["than best", /\+0\.0080/],
	]) {
		const { 0: found, index } = better.match(end);
		assert.equal(
			head.indexOf(name) + name.length,
			index + found.length,
			`${name} stands over its numbers`,
		);
	}
	assert.match(linesOf({ ...start, best: 0 }), /none yet/);
	assert.match(linesOf({ steps: 5000, best: 0.93 }, "work"), /0\.9300, 5,000 steps/);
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
