// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { BLOCK_SIZE, blockCache } from "../src/block-cache.js";

test("many small engine reads of one original file cost one fetch per 1 MiB block", () => {
	blockCache.clear();
	const size = 3 * BLOCK_SIZE + 100;
	const file = new Uint8Array(size).map((_, i) => i & 0xff);
	const fetches = [];
	const fetch = (a, b) => {
		fetches.push([a, b]);
		return file.slice(a, b);
	};
	const before = { ...blockCache.stats };
	for (let i = 0; i < 1000; i++) {
		const off = (i * 4099) % (size - 8);
		assert.deepEqual(
			[...blockCache.read("bif", size, off, 4, fetch)],
			[...file.slice(off, off + 4)],
		);
	}
	// a read spanning a block boundary is stitched from both blocks
	const span = blockCache.read("bif", size, BLOCK_SIZE - 2, 4, fetch);
	assert.deepEqual([...span], [...file.slice(BLOCK_SIZE - 2, BLOCK_SIZE + 2)]);
	assert.deepEqual(
		[...blockCache.read("bif", size, size - 4, 4, fetch)],
		[...file.slice(size - 4)],
	);
	assert.equal(fetches.length, 4, "four blocks (the last one short), each fetched once");
	assert.equal(blockCache.stats.reads - before.reads, 1002);
	// another open of the same original file shares the blocks
	blockCache.read("bif", size, 10, 10, fetch);
	assert.equal(fetches.length, 4);
});

test("HOST-2: a read running past EOF returns the tail instead of looping forever", () => {
	// r2089 HOST-2 — with `pos` at EOF the stitched path saw `n = 0`, so `done`
	// never advanced and the while loop spun (rule 21). The callers bound their
	// reads, so this only pins the defensive guard.
	blockCache.clear();
	const size = BLOCK_SIZE + 10;
	const file = new Uint8Array(size).map((_, i) => i & 0xff);
	const fetch = (a, b) => file.slice(a, b);
	const out = blockCache.read("eof", size, BLOCK_SIZE - 5, 20, fetch);
	assert.equal(
		out.length,
		size - (BLOCK_SIZE - 5),
		"a short tail, never padded with invented bytes (rule 12)",
	);
	assert.deepEqual([...out], [...file.slice(BLOCK_SIZE - 5)]);
	// the single-block path clamps the same way
	const tail = blockCache.read("eof", size, size - 4, 8, fetch);
	assert.deepEqual([...tail], [...file.slice(size - 4)]);
});

test("the cache stays within its byte budget (LRU)", () => {
	blockCache.clear();
	const saved = blockCache.budget;
	blockCache.budget = 2 * BLOCK_SIZE;
	try {
		const big = new Uint8Array(5 * BLOCK_SIZE);
		for (let b = 0; b < 5; b++)
			blockCache.read("big", big.length, b * BLOCK_SIZE, 1, (a, e) => big.slice(a, e));
		assert.ok(blockCache.bytes <= 2 * BLOCK_SIZE);
	} finally {
		blockCache.budget = saved;
		blockCache.clear();
	}
});

test("r1698 F1: a short range read fails loudly instead of caching a short block (no spin)", () => {
	blockCache.clear();
	const size = 2 * BLOCK_SIZE + 10;
	const short = (a, b) => new Uint8Array(Math.max(0, b - a - 3)); // a server that drops bytes
	assert.throws(
		() => blockCache.read("shortbif", size, BLOCK_SIZE - 2, 8, short),
		/short read on shortbif/,
	);
	assert.equal(blockCache.blocks.size, 0, "nothing short was cached");
});
