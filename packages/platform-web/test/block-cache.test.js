// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { BlobRandomAccessFile } from "../src/blob-sync.js";
import { BLOCK_SIZE, blockCache } from "../src/block-cache.js";
import { HttpFilesystem } from "../src/http-filesystem.js";
import { mockBlob } from "./helpers-blob-xhr.js";

test("many small engine reads of one original file cost one fetch per block", () => {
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
	assert.equal(new Set(fetches.map(([a]) => a)).size, fetches.length, "nothing is fetched twice");
	assert.equal(
		fetches.reduce((sum, [a, b]) => sum + b - a, 0),
		size,
	);
	const count = fetches.length;
	assert.equal(blockCache.stats.reads - before.reads, 1002);
	// another open of the same original file shares the blocks
	blockCache.read("bif", size, 10, 10, fetch);
	assert.equal(fetches.length, count);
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

test("READBLOCK-1: scattered reads stay small, one large read is one request, reads in order reach ahead", () => {
	blockCache.clear();
	const size = 40 * BLOCK_SIZE;
	const fetches = [];
	const fetch = (a, b) => {
		fetches.push([a / BLOCK_SIZE, b / BLOCK_SIZE]);
		return new Uint8Array(b - a);
	};
	const at = (block, length = 1) =>
		blockCache.read("sounds", size, block * BLOCK_SIZE, length, fetch);
	for (const block of [30, 3, 20]) at(block);
	assert.deepEqual(fetches.splice(0), [
		[30, 31],
		[3, 4],
		[20, 21],
	]);
	assert.equal(at(5, 18 * BLOCK_SIZE).length, 18 * BLOCK_SIZE);
	assert.deepEqual(
		fetches.splice(0),
		[
			[5, 20],
			[21, 23],
		],
		"only what is missing, in as few requests as that takes",
	);
	blockCache.clear();
	for (let block = 0; block < 40; block++) at(block);
	assert.deepEqual(fetches, [
		[0, 1],
		[1, 3],
		[3, 7],
		[7, 15],
		[15, 23],
		[23, 31],
		[31, 39],
		[39, 40],
	]);
});

/** A file whose background reads wait until they are let through. */
function slowFile(size) {
	const file = new Uint8Array(size).map((_, i) => (i * 7) & 0xff);
	const asked = [];
	const fetchRange = (from, to) =>
		new Promise((resolve, reject) => {
			asked.push({ from, to, reject, send: (cut = 0) => resolve(file.slice(from, to - cut)) });
		});
	return {
		file,
		asked,
		fetchRange,
		fill: (at, n) => blockCache.fill("slow", size, at, n, fetchRange),
	};
}
const never = () => assert.fail("it is in memory already");

test("READAHEAD-1: a range comes in the background, no block is asked for twice, and then reads need no request", async () => {
	blockCache.clear();
	const size = 6 * BLOCK_SIZE + 5;
	const { file, asked, fill } = slowFile(size);
	const first = fill(BLOCK_SIZE + 9, 10);
	const both = fill(0, 3 * BLOCK_SIZE);
	assert.deepEqual(
		asked.map(({ from, to }) => [from, to]),
		[
			[BLOCK_SIZE, 2 * BLOCK_SIZE],
			[0, BLOCK_SIZE],
			[2 * BLOCK_SIZE, 3 * BLOCK_SIZE],
		],
		"two at once, around the one that is on its way",
	);
	let ready = false;
	both.then(() => {
		ready = true;
	});
	asked[1].send();
	asked[2].send();
	await new Promise(setImmediate);
	assert.equal(ready, false, "it waits for the block somebody else asked for");
	asked[0].send();
	await Promise.all([first, both]);
	assert.equal(blockCache.coming.size, 0);
	assert.equal(fill(0, 3 * BLOCK_SIZE), null);
	assert.deepEqual(
		[...blockCache.read("slow", size, BLOCK_SIZE - 2, 4, never)],
		[...file.slice(BLOCK_SIZE - 2, BLOCK_SIZE + 2)],
	);
	assert.equal(fill(size, 4), null, "nothing after the end");
	const tail = fill(size - 3, 100);
	asked.at(-1).send();
	await tail;
	assert.deepEqual(
		[...blockCache.read("slow", size, size - 3, 3, never)],
		[...file.slice(size - 3)],
	);
});

test("READAHEAD-1: a synchronous read does not wait for the background, and its block is counted once", async () => {
	blockCache.clear();
	const size = 2 * BLOCK_SIZE;
	const { file, asked, fill } = slowFile(size);
	const coming = fill(0, size);
	assert.deepEqual(
		[...blockCache.read("slow", size, 4, 2, (a, b) => file.slice(a, b))],
		[...file.slice(4, 6)],
	);
	const own = blockCache.blocks.get("slow:0");
	asked[0].send();
	await coming;
	assert.equal(blockCache.blocks.get("slow:0"), own);
	assert.equal(blockCache.bytes, size);
});

test("READAHEAD-1: a short or failed background read is refused, keeps nothing and can be tried again", async () => {
	blockCache.clear();
	const size = 2 * BLOCK_SIZE;
	const { asked, fill } = slowFile(size);
	const short = fill(0, size);
	asked[0].send(3);
	await assert.rejects(short, /short read on slow/);
	const failed = fill(0, size);
	asked[1].reject(new Error("no connection"));
	await assert.rejects(failed, /no connection/);
	assert.deepEqual([blockCache.blocks.size, blockCache.coming.size, blockCache.bytes], [0, 0, 0]);
	const again = fill(0, size);
	asked[2].send();
	await again;
	assert.equal(blockCache.blocks.size, 2);
});

test("READAHEAD-1: what comes in the background stays within the budget", async () => {
	blockCache.clear();
	const saved = blockCache.budget;
	blockCache.budget = 2 * BLOCK_SIZE;
	try {
		const { asked, fill } = slowFile(5 * BLOCK_SIZE);
		const all = fill(0, 5 * BLOCK_SIZE);
		asked[0].send();
		await all;
		assert.ok(blockCache.bytes <= 2 * BLOCK_SIZE);
	} finally {
		blockCache.budget = saved;
		blockCache.clear();
	}
});

test("READAHEAD-1: a picked or cached file brings its range into the same memory", async () => {
	blockCache.clear();
	const bytes = new Uint8Array(BLOCK_SIZE + 50).map((_, i) => i & 0xff);
	const file = new BlobRandomAccessFile(mockBlob(bytes), "a.bif");
	await file.willNeed(BLOCK_SIZE - 1, 3);
	assert.equal(blockCache.blocks.size, 2);
	assert.equal(file.willNeed(0, bytes.length), null);
	// no XMLHttpRequest exists here, so this read can only come from memory
	assert.deepEqual(
		[...file.readSync(BLOCK_SIZE - 1, 3)],
		[...bytes.slice(BLOCK_SIZE - 1, BLOCK_SIZE + 2)],
	);
	blockCache.clear();
});

test("READAHEAD-1: over HTTP the hint is a ranged request past the browser's cache", async (t) => {
	blockCache.clear();
	const saved = { fetch: globalThis.fetch, XHR: globalThis.XMLHttpRequest };
	t.after(() => {
		globalThis.fetch = saved.fetch;
		globalThis.XMLHttpRequest = saved.XHR;
		blockCache.clear();
	});
	const bytes = new Uint8Array(2 * BLOCK_SIZE + 9).map((_, i) => i & 0xff);
	globalThis.XMLHttpRequest = class {
		open(_method, url) {
			assert.match(url, /\/-\/ls/, "only the listing is read synchronously");
		}
		send() {
			this.status = 200;
			this.responseText = JSON.stringify([{ name: "Big.bif", dir: false, size: bytes.length }]);
		}
	};
	const asked = [];
	let status = 206;
	globalThis.fetch = async (url, { headers, cache }) => {
		const [, from, to] = /^bytes=(\d+)-(\d+)$/.exec(headers.Range);
		asked.push([url, +from, +to, cache]);
		return { status, arrayBuffer: async () => bytes.slice(+from, +to + 1).buffer };
	};
	const file = new HttpFilesystem("/game").openSync("big.bif");
	await file.willNeed(BLOCK_SIZE + 1, BLOCK_SIZE);
	assert.deepEqual(asked, [["/game/Big.bif", BLOCK_SIZE, bytes.length - 1, "no-store"]]);
	assert.deepEqual(
		[...file.readSync(BLOCK_SIZE + 1, 4)],
		[...bytes.slice(BLOCK_SIZE + 1, BLOCK_SIZE + 5)],
	);
	status = 503;
	await assert.rejects(file.willNeed(0, 4), /HTTP 503 for Big\.bif/);
});
