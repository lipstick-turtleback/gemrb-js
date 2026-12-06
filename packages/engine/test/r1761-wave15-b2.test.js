// SPDX-License-Identifier: GPL-2.0-or-later
// Wave-15 batch B2 pins (W15-05, W15-06). Both laws are about state that outlives one call:
// a rejected resource read must not read as "absent" (rule 12), and the cache budget must
// describe the bytes the directory actually holds after `Interface.cpp:305–312` empties it.

import assert from "node:assert/strict";
import test from "node:test";

import { readSpeechBytes } from "../src/boot.js";
import {
	CACHE_BYTE_BUDGET,
	CacheFileStream,
	cacheByteCount,
	cacheDirectory,
} from "../src/core/Streams/FileCache.js";

/** A logTo-shaped logger double: records `owner fmt args…` per call. */
function captureLogger() {
	const lines = [];
	const push =
		(level) =>
		(owner, fmt, ...args) =>
			lines.push({ level, owner, text: args[0] ?? fmt });
	return { lines, warning: push("warning"), error: push("error"), debug: push("debug") };
}

test("W15-05 a rejected speech read is logged, not folded into 'no such sound' (rule 12)", async () => {
	const logger = captureLogger();
	const scheduler = {
		getBytes: async () => {
			throw new Error("EIO reading cache entry");
		},
	};
	const bytes = await readSpeechBytes(scheduler, "SPK1A", logger);
	assert.equal(bytes, null, "the caller still gets null so the silence path is unchanged");
	assert.equal(logger.lines.length, 1, "exactly one line — a rule-12 report, not a flood");
	const line = logger.lines[0];
	assert.equal(line.level, "warning");
	assert.match(line.text, /speech sound SPK1A/, "the line names the resref");
	assert.match(line.text, /EIO reading cache entry/, "and the reason");
});

test("W15-05 an absent speech sound stays silent (upstream logs only a failed read)", async () => {
	const logger = captureLogger();
	const bytes = await readSpeechBytes({ getBytes: async () => null }, "SPK2B", logger);
	assert.equal(bytes, null);
	assert.deepEqual(logger.lines, [], "absence is normal, not a failure");
});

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

	cacheDirectory.clear(); // what bootEngine does on every reboot (boot.js:2111)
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
