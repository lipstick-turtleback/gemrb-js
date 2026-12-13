// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { MT19937_64, RNG } from "../../../packages/engine/src/core/RNG.js";
import { mechanics, runExample } from "../chapters.js";

test("raw RNG words match the chapter through 10,000 draws across twist boundaries", () => {
	const chapter = readFileSync(new URL("runtime/random-draws.md", mechanics), "utf8");
	const table = chapter.split("### Raw checkpoints")[1].split("## Interval")[0];
	const expected = new Map(
		Array.from(table.matchAll(/^\|\s*(\d+)\s*\|\s*(\d+)\s*\|/gm), (m) => [
			Number(m[1]),
			BigInt(m[2]),
		]),
	);
	assert.deepEqual([...expected.keys()], [1, 2, 3, 4, 5, 312, 313, 10000]);
	const reference = runExample("runtime/random-draws").stream(5489);
	const engine = new MT19937_64(5489n);
	for (let i = 1; i <= 10000; i++) {
		const actual = engine.next();
		assert.equal(actual, reference(), `word ${i}`);
		if (expected.has(i)) assert.equal(actual, expected.get(i));
	}
});

test("d20 uses the port interval mapping for the published seed", () => {
	const rng = new RNG(5489);
	assert.deepEqual(
		Array.from({ length: 5 }, () => rng.rand(1, 20)),
		[16, 6, 15, 19, 1],
	);
});
