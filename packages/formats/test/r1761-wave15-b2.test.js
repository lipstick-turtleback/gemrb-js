// SPDX-License-Identifier: GPL-2.0-or-later
// Wave-15 batch B2 pin (W15-06): the cache budget must describe the bytes the directory
// actually holds after `Interface.cpp:305–312` empties it. (The W15-05 speech-read pins went
// with the duplicate boot-side speech limb they guarded — wave-16 W16-S1-02.)

import assert from "node:assert/strict";
import test from "node:test";

import {
	CACHE_BYTE_BUDGET,
	CacheFileStream,
	cacheByteCount,
	cacheDirectory,
} from "../src/core/Streams/FileCache.js";

test("W15-06 clearing the cache directory resets the byte counter (Interface.cpp:305–312)", () => {
	cacheDirectory.clear();
	assert.equal(cacheByteCount(), 0);
	for (const name of ["A.CACHE", "B.CACHE"]) {
		const stream = new CacheFileStream(name);
		stream.write(new Uint8Array(4096));
		stream.close();
	}
	assert.equal(cacheByteCount(), 8192, "two 4 KiB entries are counted");
	assert.ok(cacheByteCount() < CACHE_BYTE_BUDGET);

	cacheDirectory.clear(); // what bootEngine does on every reboot (boot/fonts.js:29)
	assert.equal(cacheDirectory.size, 0);
	assert.equal(
		cacheByteCount(),
		0,
		"a stale total would exceed the budget after a reboot and evict every live file",
	);
});

test("W15-06 the counter follows replacement and eviction, not just addition", () => {
	cacheDirectory.clear();
	const first = new CacheFileStream("REPL.CACHE");
	first.write(new Uint8Array(1024));
	first.close();
	const again = new CacheFileStream("repl.cache");
	again.write(new Uint8Array(512));
	again.close();
	assert.equal(cacheDirectory.size, 1, "a differently cased name replaces the same cache file");
	assert.equal(cacheByteCount(), 512, "the replaced entry's bytes leave the counter");
	cacheDirectory.clear();
});
