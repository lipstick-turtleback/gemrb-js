// The integer-law gate's own law (r2086): the ratchets only fall, and a new site
// in a file that has none is a failure. Pinned without spawning the gate.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { violations } from "./check-ie-numbers.mjs";

const empty = new Map();

test("a file with no ratchet may not hold a stat write or a hand-rolled pair", () => {
	const errors = violations({
		statWrites: new Map([["packages/engine/src/core/Foo.js", 1]]),
		pointPairs: new Map([["packages/engine/src/plugins/FooImporter/Foo.js", 1]]),
	});
	assert.equal(errors.length, 2);
	assert.match(errors[0], /raw stat write/);
	assert.match(errors[1], /hand-rolled point\/size/);
});

test("staying at or below the ratchet passes, and the owner files are exempt", () => {
	assert.deepEqual(
		violations({
			// Actor.js/CombatInfo.js are filtered out by measure(); the map is already clean
			statWrites: empty,
			pointPairs: empty,
		}),
		[],
	);
	const ratchets = {
		STAT_WRITE_RATCHET: new Map([["a.js", 2]]),
		POINT_PAIR_RATCHET: new Map([["b.js", 1]]),
	};
	assert.deepEqual(
		violations(
			{ statWrites: new Map([["a.js", 2]]), pointPairs: new Map([["b.js", 1]]) },
			ratchets,
		),
		[],
	);
	assert.equal(
		violations({ statWrites: new Map([["a.js", 3]]), pointPairs: empty }, ratchets).length,
		1,
	);
});

test("a ratchet that has no sites yet is the goal state, not a failure", () => {
	const ratchets = { STAT_WRITE_RATCHET: new Map([["gone.js", 4]]), POINT_PAIR_RATCHET: empty };
	assert.deepEqual(violations({ statWrites: empty, pointPairs: empty }, ratchets), []);
});
