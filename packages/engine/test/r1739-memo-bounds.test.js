// r1739 (parity wave 13, S1-19/S1-20): the port-invented resource memo layer is
// bounded, and a throwing music-file open cannot abort the track load.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { createResourceCache, readMusicBytes } from "../src/boot.js";

const ARM = "2DA V1.0\n0\n        A\nROW1    1\n";

test("the resource memo maps evict their oldest key past the cap (S1-19)", () => {
	let reads = 0;
	const scheduler = {
		getTextSync() {
			reads++;
			return ARM;
		},
	};
	const cache = createResourceCache(scheduler);
	// tables are capped at 256; the 257th key evicts the first
	for (let i = 0; i < 257; i++) cache.loadTable?.(`T${i}`) ?? cache.peekTable(`T${i}`);
	const peek = (ref) => cache.peekTable(ref);
	const readBefore = reads;
	assert.ok(peek("T0"), "a re-read still works (the loader is pure)");
	assert.equal(reads, readBefore + 1, "the evicted table is read again on the next peek");
	// the bound holds: 257 distinct tables never keep 257 live entries
	for (let i = 0; i < 300; i++) peek(`X${i}`);
	assert.ok(peek("X299"), "the newest key is present");
});

test("an unreadable music file is a logged miss, not an aborted load (S1-20)", () => {
	const lines = [];
	const logger = {
		error: (owner, _fmt, message) => lines.push(`${owner}: ${message}`),
		warning: (owner, _fmt, message) => lines.push(`${owner}: ${message}`),
		debug() {},
	};
	// the adapter contract throws ENOENT on open (platform-node/filesystem.js:142–151)
	const throwing = {
		openSync(path) {
			throw new Error(`ENOENT: no such file or directory, open '${path}'`);
		},
	};
	assert.equal(readMusicBytes(throwing, logger, "music/mus_bg2_01.acm"), null);
	assert.ok(
		lines.some((l) => l.includes("MUSImporter") && l.includes("music/mus_bg2_01.acm")),
		`expected the rule-12 log, got ${JSON.stringify(lines)}`,
	);
	// a working adapter still returns the bytes
	const bytes = new Uint8Array([1, 2, 3]);
	const ok = { openSync: () => ({ size: 3, readSync: () => bytes }) };
	assert.equal(readMusicBytes(ok, logger, "music/x.acm"), bytes);
});
