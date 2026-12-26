// Wave-17 S1-05 (rule 21): the dialog.tlk string memo is bounded. Upstream caches nothing
// (TLKImporter.cpp:381–447 re-reads the entry per call), so every memo the port keeps is a
// convenience that must not grow with the number of strrefs a session shows.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { buildTlk, memoryRandomAccess } from "@gemrb-js/formats/testing/fixtures";
import { createTlkStringCache } from "../src/boot.js";

test("the TLK memo evicts past its limit and re-reads the evicted strref", () => {
	const bytes = buildTlk({
		strings: ["zero", "one", "two", "three", "four"].map((text) => ({ text })),
	});
	const cache = createTlkStringCache(
		{ openSync: (path) => memoryRandomAccess(path, bytes) },
		{ memoLimit: 2 },
	);
	assert.equal(cache.cacheSizes().limit, 2);
	for (let i = 0; i < 5; i++) assert.ok(cache.getString(i).length > 0);
	const sizes = cache.cacheSizes();
	assert.equal(sizes.strings, 2, "the text memo stays at the cap");
	assert.equal(sizes.soundRefs, 2);
	// an evicted strref is re-read from the table, not lost: same text, memo still at the cap
	assert.equal(cache.getString(0), "zero");
	assert.equal(cache.getString(0), "zero", "the second call is served from the memo");
	assert.ok(cache.cacheSizes().strings <= 2);
});

test("a default cache keeps the documented 4096-entry cap", () => {
	const bytes = buildTlk({ strings: [{ text: "zero" }] });
	const cache = createTlkStringCache({ openSync: (p) => memoryRandomAccess(p, bytes) });
	assert.equal(cache.cacheSizes().limit, 4096);
	assert.equal(cache.getString(0), "zero");
	assert.deepEqual(cache.cacheSizes(), {
		strings: 1,
		soundRefs: 1,
		entryFlags: 1,
		altStrings: 0,
		limit: 4096,
	});
});

test("a voice line without words is no missing text; an entry with neither is (VOICELOG-1)", () => {
	const bytes = buildTlk({
		strings: [{ text: "zero" }, { text: "", flags: 2, sound: "RUFFIA06" }, { text: "" }],
	});
	const said = [];
	const cache = createTlkStringCache(
		{ openSync: (path) => memoryRandomAccess(path, bytes) },
		{ logger: { warning: (_, line, strref) => said.push([line, strref]) } },
	);
	assert.deepEqual([1, 2].map(cache.getString), ["", ""]);
	assert.deepEqual(said, [["missing text strref {} (dialog.tlk)", 2]]);
});
