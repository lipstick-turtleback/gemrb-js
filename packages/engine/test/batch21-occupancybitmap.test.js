// Batch 21 OccupancyBitmap (round 397): the three-level hierarchical bitmap.
// Pins Set/Test/Reset, Clear/ClearRange, and NextSetFrom across l1 word, l2
// word, and l3 boundaries (exercising the de Bruijn CountTrailingZeros).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { OccupancyBitmap } from "../src/index.js";

test("Set (OccupancyBitmap.h:68–75) / Test (OccupancyBitmap.h:91–95)", () => {
	const b = new OccupancyBitmap(200);
	b.set(0);
	b.set(5);
	b.set(63);
	assert.equal(b.test(0), true);
	assert.equal(b.test(5), true);
	assert.equal(b.test(63), true);
	assert.equal(b.test(6), false);
	assert.equal(b.test(64), false);
});

test("Reset clears a slot and prunes empty words (OccupancyBitmap.h:53–66)", () => {
	const b = new OccupancyBitmap(200);
	b.set(5);
	b.set(70);
	b.reset(5);
	assert.equal(b.test(5), false);
	assert.equal(b.test(70), true);
	b.reset(70);
	assert.equal(b.nextSetFrom(0), 200, "all empty");
});

test("Clear empties every level (OccupancyBitmap.h:27–32)", () => {
	const b = new OccupancyBitmap(5000);
	b.set(1);
	b.set(4096);
	b.clear();
	assert.equal(b.test(1), false);
	assert.equal(b.test(4096), false);
	assert.equal(b.nextSetFrom(0), 5000);
});

test("NextSetFrom within a word (OccupancyBitmap.h:75–82)", () => {
	const b = new OccupancyBitmap(200);
	b.set(5);
	b.set(10);
	assert.equal(b.nextSetFrom(0), 5);
	assert.equal(b.nextSetFrom(5), 5, "inclusive");
	assert.equal(b.nextSetFrom(6), 10);
	assert.equal(b.nextSetFrom(11), 200, "none after");
});

test("NextSetFrom across l1 word boundaries (OccupancyBitmap.h:84–96)", () => {
	const b = new OccupancyBitmap(300);
	b.set(64);
	b.set(130);
	assert.equal(b.nextSetFrom(0), 64);
	assert.equal(b.nextSetFrom(64), 64);
	assert.equal(b.nextSetFrom(65), 130);
	assert.equal(b.nextSetFrom(131), 300);
});

test("NextSetFrom across l2/l3 levels (OccupancyBitmap.h:88–96)", () => {
	const b = new OccupancyBitmap(10000); // > 64*64 = 4096 → exercises l3
	b.set(5000);
	b.set(9000);
	assert.equal(b.nextSetFrom(0), 5000);
	assert.equal(b.nextSetFrom(5001), 9000);
	assert.equal(b.nextSetFrom(9001), 10000);
});

test("ClearRange clears a span (OccupancyBitmap.h:34–42)", () => {
	const b = new OccupancyBitmap(300);
	b.set(10);
	b.set(100);
	b.set(200);
	b.clearRange(0, 128);
	assert.equal(b.test(10), false);
	assert.equal(b.test(100), false);
	assert.equal(b.test(200), true);
});

test("NextSetFrom (OccupancyBitmap.h:98–118) at/above SLOTS returns SLOTS", () => {
	const b = new OccupancyBitmap(100);
	b.set(99);
	assert.equal(b.nextSetFrom(100), 100);
	assert.equal(b.nextSetFrom(99), 99);
});
