// r1515 — replay of GemRB's own core test suite for the pathfinder's open set
// (`gemrb/tests/core/Test_BucketPriorityQueue.cpp`, 8 cases). The queue is the
// reason a found path is the path it is: a defect shows up as a detour, not as a
// crash, so upstream tests it directly. Every case below mirrors one TEST() in
// that file, with the same counts and the same assertions.
//
// Upstream drives the two ordering cases with std::mt19937; the law under test is
// "Pop() returns the cheapest queued entry, every time", so a deterministic PRNG
// of our own is equivalent — the expectations are computed from the pushed costs,
// never from the engine.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { BucketPriorityQueue } from "../src/core/BucketPriorityQueue.js";
import { SearchmapPoint } from "../src/index.js";

// Each distinct point needs its own cell index; the queue deduplicates by cell
// (Test_BucketPriorityQueue.cpp:17).
const TEST_CELLS = 65536;

const freshQueue = () => {
	const queue = new BucketPriorityQueue();
	queue.reserve(TEST_CELLS);
	return queue;
};

// The queue returns only the point, so map each cell to a point whose x identifies it.
const pointForCell = (cell) => new SearchmapPoint(cell, 0);

// Deterministic 32-bit PRNG (xorshift32) standing in for std::mt19937.
const rng = (seed) => {
	let state = seed >>> 0 || 0x9e3779b9;
	return () => {
		state ^= state << 13;
		state >>>= 0;
		state ^= state >>> 17;
		state ^= state << 5;
		state >>>= 0;
		return state;
	};
};

// SurvivesManySameCostPushes — 300 entries at one cost, more than one chunk holds.
test("r1515: survives 300 same-cost pushes", () => {
	const queue = freshQueue();
	const N = 300;
	const cost = 5;
	const pushed = new Set();
	for (let i = 0; i < N; i++) {
		queue.push(pointForCell(i), i, cost);
		pushed.add(i);
	}

	const popped = new Set();
	let pops = 0;
	while (!queue.isEmpty() && pops < 4 * N) {
		popped.add(queue.pop().x);
		pops++;
	}

	assert.equal(pops, N, "IsEmpty() must go true after exactly N pops");
	assert.deepEqual(
		[...popped].sort((a, b) => a - b),
		[...pushed].sort((a, b) => a - b),
	);
});

// SurvivesManySameCostPushesAtScale — one bucket holding 3000 entries, a long chain.
test("r1515: survives 3000 same-cost pushes", () => {
	const queue = freshQueue();
	const N = 3000;
	const cost = 42;
	const pushed = new Set();
	for (let i = 0; i < N; i++) {
		queue.push(pointForCell(i), i, cost);
		pushed.add(i);
	}

	const popped = new Set();
	let pops = 0;
	while (!queue.isEmpty() && pops < 4 * N) {
		popped.add(queue.pop().x);
		pops++;
	}

	assert.equal(pops, N);
	assert.deepEqual(
		[...popped].sort((a, b) => a - b),
		[...pushed].sort((a, b) => a - b),
	);
});

// OverfullBucketDoesNotCorruptItsNeighbour — 400 at bucket 0 beside 10 at bucket 1024.
test("r1515: an overfull bucket does not corrupt its neighbour", () => {
	const queue = freshQueue();
	const overfull = 400;
	const neighbour = 10;
	const pushed = new Set();
	for (let i = 0; i < overfull; i++) {
		queue.push(pointForCell(i), i, 0);
		pushed.add(i);
	}
	for (let i = 0; i < neighbour; i++) {
		queue.push(pointForCell(1000 + i), 1000 + i, 1024);
		pushed.add(1000 + i);
	}

	const total = overfull + neighbour;
	const popped = new Set();
	let pops = 0;
	while (!queue.isEmpty() && pops < 4 * total) {
		popped.add(queue.pop().x);
		pops++;
	}

	assert.equal(pops, total);
	assert.deepEqual(
		[...popped].sort((a, b) => a - b),
		[...pushed].sort((a, b) => a - b),
	);
});

// PopsInExactCostOrder — 20000 entries over ~390 buckets, pushed uncorrelated with cost.
test("r1515: pops in exact cost order", () => {
	const queue = freshQueue();
	const N = 20000;
	const next = rng(20260317);
	const costs = new Uint32Array(N);
	for (let i = 0; i < N; i++) {
		costs[i] = next() % 400001; // ~390 buckets at 64 units each
		queue.push(pointForCell(i), i, costs[i]);
	}

	const expected = Array.from(costs).sort((a, b) => a - b);
	const popped = [];
	while (!queue.isEmpty()) {
		const p = queue.pop();
		assert.ok(p.x >= 0 && p.x < N);
		popped.push(costs[p.x]);
	}

	assert.equal(popped.length, N);
	assert.deepEqual(popped, expected, "Pop() did not return the cheapest queued entry every time");
});

// PopsInExactCostOrderUnderHeavyCollision — 8000 entries packed into a few buckets.
test("r1515: pops in exact cost order under heavy collision", () => {
	const queue = freshQueue();
	const N = 8000;
	const next = rng(20260318);
	const costs = new Uint32Array(N);
	for (let i = 0; i < N; i++) {
		costs[i] = next() % 4096; // four buckets, 2000 entries each
		queue.push(pointForCell(i), i, costs[i]);
	}

	const expected = Array.from(costs).sort((a, b) => a - b);
	const popped = [];
	while (!queue.isEmpty()) popped.push(costs[queue.pop().x]);

	assert.deepEqual(popped, expected);
});

// SecondPushForACellMovesItRatherThanDuplicating — same bucket, and a lower bucket.
test("r1515: a second push moves its cell instead of duplicating it", () => {
	const queue = freshQueue();

	queue.push(pointForCell(1), 1, 5000);
	queue.push(pointForCell(2), 2, 6000);
	queue.push(pointForCell(3), 3, 7000);

	queue.push(pointForCell(3), 3, 100); // to a different, much lower bucket
	queue.push(pointForCell(1), 1, 4999); // within the same bucket

	// Port addition: upstream asserts the move only through the pop order, but that loop is gated by
	// count, so a leaked entry hides behind it. The invariant upstream states in this very test name —
	// "moves it rather than duplicating" — is storage, so read the occupied buckets before draining:
	// after both moves exactly the three live buckets may still be occupied. Without the detach the
	// abandoned bucket keeps its chunk and reads as occupied (verified by removing it).
	const occupied = [];
	for (let b = queue.occupancy.nextSetFrom(0); b < 208000; b = queue.occupancy.nextSetFrom(b + 1)) {
		occupied.push(b);
		if (occupied.length > 4) break;
	}
	assert.deepEqual(
		occupied,
		[100 >>> 6, 4999 >>> 6, 6000 >>> 6],
		"a moved cell must leave its old bucket empty",
	);

	const order = [];
	while (!queue.isEmpty()) order.push(queue.pop().x);

	assert.deepEqual(order, [3, 1, 2], "a re-pushed cell comes back once, at its newest cost");
});

// RepeatedDecreaseKeysDoNotConsumeStorage — the pool is bounded at one entry per cell.
test("r1515: repeated decrease-keys do not consume storage", () => {
	const queue = freshQueue();
	const cellCount = 50;
	const rounds = 4000;
	for (let cell = 0; cell < cellCount; cell++) queue.push(pointForCell(cell), cell, 1000000);
	for (let round = 0; round < rounds; round++) {
		for (let cell = 0; cell < cellCount; cell++) {
			// Strictly decreasing, as FindPath()'s only pushes are improvements.
			queue.push(pointForCell(cell), cell, 1000000 - round * 100 - cell);
		}
	}

	let pops = 0;
	const seen = new Set();
	while (!queue.isEmpty()) {
		seen.add(queue.pop().x);
		pops++;
		assert.ok(pops <= cellCount, "the queue held more entries than it had cells");
	}
	assert.equal(pops, cellCount);
	assert.equal(seen.size, cellCount);
});

// ClearFullyResetsAcrossSearches — Clear() returns chunks and unqueues every cell.
test("r1515: Clear fully resets across searches", () => {
	const queue = freshQueue();
	for (let round = 0; round < 5; round++) {
		queue.clear();
		const N = 2000;
		for (let i = 0; i < N; i++) queue.push(pointForCell(i), i, (i % 97) * 512);
		// Leave a third queued, so the next Clear() has live chunks to reclaim.
		const third = Math.trunc(N / 3); // C++ integer division
		let pops = 0;
		let last = 0;
		while (!queue.isEmpty() && pops < third) {
			const cost = (queue.pop().x % 97) * 512;
			assert.ok(cost >= last, `order broke in round ${round}`);
			last = cost;
			pops++;
		}
		assert.equal(pops, third);
	}
});
