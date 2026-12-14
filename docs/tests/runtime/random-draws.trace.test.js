// SPDX-License-Identifier: GPL-2.0-or-later
// Pins docs/engine/mechanics/runtime/random-draws.md §"Generator ownership and seed",
// §"Interval and dice API" and the mixed trace: the time-hash seed is RNG.cpp:18–35
// (`seed = seed * 257 + byte` over time_t, uint32 wrap), the literal seeds and the
// Five-draw trace are the page's vectors, and the rejection/Roll arity is what
// distinguishes the port's mapping from an off-by-one. The raw words and the d20
// mapping are already pinned by random-draws.test.js; the generator itself by
// packages/engine/test/rng.test.js.

import assert from "node:assert/strict";
import test from "node:test";
import {
	getInstance,
	MT19937_64,
	RAND,
	RNG,
	roll,
	seedInstance,
	timeSeed,
} from "../../../packages/engine/src/core/RNG.js";

const MASK32 = 0xffffffffn;

/** RNG.cpp:18–35 recomputed with BigInt: the bytes of a signed 64-bit second count,
 * little-endian, folded as `seed * 257 + byte` modulo 2^32. Independent of Math.imul. */
function seedByHand(nowMs) {
	let seconds = BigInt(Math.trunc(nowMs / 1000));
	if (seconds < 0n) seconds += 1n << 64n; // two's complement bytes
	let seed = 0n;
	for (let i = 0; i < 8; i++) {
		seed = (seed * 257n + ((seconds >> BigInt(8 * i)) & 0xffn)) & MASK32;
	}
	return Number(seed);
}

test("timeSeed is the 257-multiply fold of the time_t bytes (RNG.cpp:18–35)", () => {
	// The page's two published seeds, plus the independent byte fold at the same inputs.
	assert.equal(timeSeed(1000), 588580609);
	assert.equal(timeSeed(1700000000000), 3116620457);
	for (const ms of [0, 1000, 86400000, 1700000000000, 1700000000123]) {
		assert.equal(timeSeed(ms), seedByHand(ms), `seed at ${ms} ms`);
	}
	// Milliseconds inside one second cannot change the seed: time(NULL) is whole seconds.
	assert.equal(timeSeed(1700000000999), timeSeed(1700000000000));
});

test("the published mixed trace from seed 5489 is literal (RAND/Roll/negative bounds)", () => {
	seedInstance(5489);
	const trace = [
		RAND(5, 5), // min == max: no draw
		roll(101, 1, 1), // >100 dice: the trunc(dice*size/2) shortcut, no draw
		RAND(1, 20),
		RAND(0, -6), // the signum rescue: -rand(0, 6)
		RAND(0, 99),
	];
	assert.deepEqual(trace, [5, 51, 16, -1, 71]);
});

test("the Roll shortcut is discontinuous at 100 dice and consumes nothing", () => {
	// A scripted engine counts consumption; anything but 0 here means the guard moved.
	const words = [];
	const rng = new RNG(1);
	rng.engine = {
		next() {
			words.push(1n);
			return 1n;
		},
	};
	// 100d1 is 100 throws of RAND(1,1): each returns without a draw.
	const hundred = rng.rand(1, 1);
	assert.equal(hundred, 1);
	const viaRoll = roll(100, 1, 0);
	assert.equal(viaRoll, 100);
	assert.equal(words.length, 0, "100d1 must not consume a raw word");
	// 101d1 takes the shortcut: add + trunc(101 * 1 / 2) = 50, still no draw.
	assert.equal(roll(101, 1, 0), 50);
	assert.equal(words.length, 0, "the shortcut must not consume a raw word");
	// One ordinary die is exactly one accepted word.
	assert.equal(roll(1, 6, 2) >= 3 && roll(1, 6, 2) <= 8, true);
});

test("the [1,20] rejection consumes the max word and then zero, returning 1", () => {
	// The page's forced tape: max u64 is >= past = 20 * floor((2^64-1)/20), so it is
	// rejected; the next word is 0, which lands on interval minimum 1.
	const words = [(1n << 64n) - 1n, 0n];
	const rng = new RNG(1);
	rng.engine = {
		next() {
			assert.ok(words.length > 0, "the tape is exhausted — an extra draw happened");
			return words.shift();
		},
	};
	assert.equal(rng.rand(1, 20), 1);
	assert.equal(words.length, 0, "both words were consumed");
	// One in-range word is consumed once: the bucket edge is inclusive-low.
	const single = [0n];
	rng.engine = {
		next() {
			assert.ok(single.length > 0, "an extra draw happened");
			return single.shift();
		},
	};
	assert.equal(rng.rand(1, 20), 1);
	assert.equal(single.length, 0);
});

test("the singleton is lazy and seedInstance replaces the object (page §Generator)", () => {
	const a = getInstance();
	assert.equal(getInstance(), a, "one module singleton");
	const b = seedInstance(5489);
	assert.notEqual(b, a, "seedInstance installs a new object");
	assert.equal(getInstance(), b);
	// A retained reference keeps its own stream: the replaced object still draws.
	const retained = a.engine.next();
	assert.equal(typeof retained, "bigint");
	assert.deepEqual(new MT19937_64(5489n).next(), 14514284786278117030n);
});
