// SPDX-License-Identifier: GPL-2.0-or-later
// More of GemRB's own test suite replayed on the port (round 1504): MurmurHash
// (:cites core/MurmurHash.cpp), Palette (core/Palette.cpp), Orientation
// (core/Orientation.h) and BucketPriorityQueue (core/BucketPriorityQueue.h), all
// from tests/core/. Ported laws, not re-derived ones: the two MurmurHash values
// are upstream's literal expectations, and the queue cases are the invariants
// upstream's comment block names (exact cheapest-first pops, one entry per cell).
import assert from "node:assert/strict";
import test from "node:test";
import { MurmurHash3_32 } from "@gemrb-js/formats/core/MurmurHash.js";
import { getMathyOrientation, getOrient, Orient } from "@gemrb-js/formats/core/Orientation.js";
import { Palette } from "@gemrb-js/formats/core/Palette.js";
import { BucketPriorityQueue } from "../src/core/BucketPriorityQueue.js";
import { Color, Point, SearchmapPoint } from "../src/index.js";

const asRGBA = (c) => [c.r, c.g, c.b, c.a];
const versionOf = (palette) => (palette.getVersion()?.value ?? palette.getVersion()) >>> 0;

test("tests/core/Test_MurmurHash.cpp — the incremental hash matches upstream's literal expectations", () => {
	const hasher = new MurmurHash3_32();
	assert.equal(hasher.getHash().value, 0);

	hasher.feed(0x34333231);
	assert.equal(hasher.getHash().value, 0x721c5dc3);

	hasher.feed(0x38373635);
	assert.equal(hasher.getHash().value, 0x91b313ce);
});

test("tests/core/Test_Palette.cpp — SetColor/CopyColors store colours and the version tracks the contents", () => {
	// Constructor
	assert.equal(new Palette().isNamed(), false);

	// SetColor (Palette.cpp:56–60)
	const c = new Color(0x12, 0x34, 0x56, 0);
	const direct = new Palette();
	direct.setColor(17, c);
	assert.deepEqual(asRGBA(direct.getColorAt(17)), [0x12, 0x34, 0x56, 0]);

	// CopyColors (Palette.h:57–64) — offset 1, the rest of the palette
	const buffer = Array.from({ length: 256 }, (_, i) => new Color(i, 1, 2, 3));
	const copied = new Palette();
	copied.copyColors(1, buffer.slice(1));
	assert.deepEqual(asRGBA(copied.getColorAt(0)), [0, 0, 0, 0], "index 0 is untouched");
	for (let i = 1; i < 256; i++) {
		assert.deepEqual(asRGBA(copied.getColorAt(i)), [i, 1, 2, 3], `index ${i}`);
	}
});

test("tests/core/Test_Palette.cpp — the version changes only when a colour actually changes", () => {
	// updateVersion() is a MurmurHash of every Packed() word (Palette.cpp:93–104),
	// so an identical write is a no-op for the version — the cache key stays valid.
	const c = new Color(1, 0, 0, 255);
	const unit = new Palette();
	const v1 = versionOf(unit);
	unit.setColor(0, c);
	const v2a = versionOf(unit);
	assert.notEqual(v2a, v1);

	unit.setColor(0, c);
	assert.equal(versionOf(unit), v2a, "re-writing the same colour must not invalidate");

	c.a = 123;
	unit.setColor(1, c);
	const v3 = versionOf(unit);
	assert.notEqual(v3, v2a);

	unit.setColor(0, c); // index 0 still holds (1,0,0,255); index 1 changed
	const v4 = versionOf(unit);
	assert.notEqual(v4, v3);

	// CopyColorsVersion — a second, different copy bumps it again
	const copy = new Palette();
	copy.copyColors(
		1,
		Array.from({ length: 255 }, (_, i) => new Color(i + 1, 1, 2, 3)),
	);
	const cv1 = versionOf(copy);
	copy.copyColors(
		1,
		Array.from({ length: 255 }, (_, i) => new Color(i + 1, 2, 3, 4)),
	);
	const cv2 = versionOf(copy);
	assert.notEqual(cv2, cv1);
});

test("tests/core/Test_Orient.cpp — every 16-orientation segment centre maps back to its own direction", () => {
	const start = new Point(1000, 1000);
	assert.equal(getOrient(start, start), Orient.S, "a point faces S to itself");

	const distance = 100;
	for (let i = 0; i < 16; i++) {
		// C++: `float angle = i * M_PI / 8.0F`, then truncating float→int (Test_Orient.cpp).
		const angle = Math.fround((Math.fround(i) * Math.fround(Math.PI)) / Math.fround(8));
		const dx = Math.trunc(Math.fround(Math.cos(angle)) * distance);
		const dy = Math.trunc(Math.fround(Math.sin(angle)) * distance);
		const target = new Point(start.x + dx, start.y - dy);
		assert.equal(
			getOrient(start, target),
			getMathyOrientation(i),
			`segment ${i} at (${target.x},${target.y})`,
		);
	}
});

// --- tests/core/Test_BucketPriorityQueue.cpp ---------------------------------
// Upstream drives these with std::mt19937 fixed seeds; a defect shows the same
// way whatever the stream, and the property under test is the ordering law, so
// this port uses a small deterministic PRNG instead of reproducing mt19937.

const TEST_CELLS = 65536;
const pointForCell = (cell) => new SearchmapPoint(cell, 0);

function freshQueue() {
	const queue = new BucketPriorityQueue();
	queue.reserve(TEST_CELLS);
	return queue;
}

function mulberry32(seed) {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0;
		t = (t ^ (t + Math.imul(t ^ (t >>> 7), t | 61))) >>> 0;
		return (t ^ (t >>> 14)) >>> 0;
	};
}

function popAll(queue, limit) {
	const popped = [];
	while (!queue.isEmpty() && popped.length < limit) popped.push(queue.pop().x);
	return popped;
}

test("tests/core/Test_BucketPriorityQueue.cpp:38/65 — many same-cost pushes all come back out", () => {
	for (const [count, cost] of [
		[300, 5],
		[3000, 42],
	]) {
		const queue = freshQueue();
		const pushed = new Set();
		for (let i = 0; i < count; i++) {
			queue.push(pointForCell(i), i, cost);
			pushed.add(i);
		}
		const popped = popAll(queue, 4 * count);
		assert.equal(popped.length, count, `exactly ${count} pops (cost ${cost})`);
		assert.deepEqual(new Set(popped), pushed, "every pushed point came back intact");
	}
});

test("tests/core/Test_BucketPriorityQueue.cpp:90 — an overfull bucket does not disturb its neighbour", () => {
	const queue = freshQueue();
	const pushed = new Set();
	for (let i = 0; i < 400; i++) {
		queue.push(pointForCell(i), i, 0);
		pushed.add(i);
	}
	for (let i = 0; i < 10; i++) {
		queue.push(pointForCell(1000 + i), 1000 + i, 1024);
		pushed.add(1000 + i);
	}
	const popped = popAll(queue, 4 * 410);
	assert.equal(popped.length, 410);
	assert.deepEqual(new Set(popped), pushed);
	// and the cheap bucket really did come out first
	assert.deepEqual(
		popped.slice(0, 400).every((x) => x < 400),
		true,
	);
});

test("tests/core/Test_BucketPriorityQueue.cpp:121/153 — Pop() returns the exact cheapest entry every time", () => {
	for (const [count, seed, spread] of [
		[20000, 20260317, 400000],
		[8000, 20260318, 4095],
	]) {
		const queue = freshQueue();
		const random = mulberry32(seed);
		const pushedCosts = new Uint32Array(count);
		for (let i = 0; i < count; i++) {
			pushedCosts[i] = random() % (spread + 1);
			queue.push(pointForCell(i), i, pushedCosts[i]);
		}
		const expected = Array.from(pushedCosts).sort((a, b) => a - b);
		const popped = [];
		while (!queue.isEmpty()) {
			const x = queue.pop().x;
			assert.ok(x >= 0 && x < count, "popped a point that was never pushed");
			popped.push(pushedCosts[x]);
		}
		assert.equal(popped.length, count);
		assert.deepEqual(popped, expected, "cost order broke");
		for (let i = 1; i < popped.length; i++) {
			assert.ok(popped[i] >= popped[i - 1], `cost fell at ${i}`);
		}
	}
});

test("tests/core/Test_BucketPriorityQueue.cpp:182 — a second push moves an entry instead of duplicating it", () => {
	const queue = freshQueue();
	queue.push(pointForCell(1), 1, 5000);
	queue.push(pointForCell(2), 2, 6000);
	queue.push(pointForCell(3), 3, 7000);

	queue.push(pointForCell(3), 3, 100); // to a different, much lower bucket
	queue.push(pointForCell(1), 1, 4999); // within the same bucket

	const order = [];
	while (!queue.isEmpty()) order.push(queue.pop().x);
	assert.deepEqual(order, [3, 1, 2], "a re-pushed cell comes back once, at its newest cost");
});

test("tests/core/Test_BucketPriorityQueue.cpp:203 — repeated decrease-keys never consume storage", () => {
	const queue = freshQueue();
	const cellCount = 50;
	for (let cell = 0; cell < cellCount; cell++) queue.push(pointForCell(cell), cell, 1000000);
	for (let round = 0; round < 4000; round++) {
		for (let cell = 0; cell < cellCount; cell++) {
			// strictly decreasing, as FindPath()'s only pushes are improvements
			queue.push(pointForCell(cell), cell, 1000000 - round * 100 - cell);
		}
	}
	const seen = new Set();
	let pops = 0;
	while (!queue.isEmpty()) {
		seen.add(queue.pop().x);
		pops++;
		assert.ok(pops <= cellCount, "the queue held more entries than it had cells");
	}
	assert.equal(pops, cellCount);
	assert.equal(seen.size, cellCount);
});

test("tests/core/Test_BucketPriorityQueue.cpp:232 — Clear() fully resets, so a queue survives many searches", () => {
	const queue = freshQueue();
	const costOf = (x) => (x % 97) * 512;
	for (let round = 0; round < 5; round++) {
		queue.clear();
		const count = 2000;
		for (let i = 0; i < count; i++) queue.push(pointForCell(i), i, costOf(i));
		// leave a third of them queued, so the next Clear() has live chunks to reclaim
		let pops = 0;
		let last = 0;
		const third = Math.floor(count / 3);
		while (!queue.isEmpty() && pops < third) {
			const cost = costOf(queue.pop().x);
			assert.ok(cost >= last, `order broke in round ${round}`);
			last = cost;
			pops++;
		}
		assert.equal(pops, third);
	}
});
