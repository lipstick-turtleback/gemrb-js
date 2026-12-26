// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { examples, runExample } from "./chapters.js";

for (const chapter of examples) {
	test(`Markdown example · ${chapter}`, () => {
		const example = runExample(chapter);
		if (chapter !== "world/rest-encounters") return;
		// A roll exactly at the threshold misses. A hit with a missing creature
		// advances one hour on classic IWD, or retries each hour in the BG path.
		for (const [classicIwd, roll, elapsed, probes] of [
			[false, 30, 8, 0],
			[true, 30, 8, 0],
			[false, 29, 8, 8],
			[true, 29, 1, 1],
		]) {
			let hours = 0,
				attempts = 0;
			const remaining = example.checkRest(
				{
					enabled: true,
					maximum: 1,
					creatureNum: 1,
					creatureRefs: ["absent"],
					dayChance: 30,
					difficulty: 1,
				},
				8,
				true,
				{
					classicIwd,
					level: 2,
					draw: (_, hi) => (hi === 99 ? roll : 0),
					advance: (n) => {
						hours += n;
					},
					probe: () => {
						attempts++;
						return false;
					},
				},
			);
			assert.deepEqual([remaining, hours, attempts], [0, elapsed, probes]);
		}
	});
}
