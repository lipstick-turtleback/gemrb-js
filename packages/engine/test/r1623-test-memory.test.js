// r1623 memory pins: the leaks that made real-data test processes reach 3–5 GB RSS.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { deflateSync } from "node:zlib";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { CacheFileStream, cacheDirectory } from "@gemrb-js/formats/core/Streams/FileCache.js";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { bootEngine } from "../src/boot.js";
import { ScriptEngine } from "../src/core/ScriptEngine.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };

test("a fresh boot starts with an empty ScriptEngine::GUIDict (ScriptEngine.cpp:9, View.cpp:920–932)", async () => {
	const stale = { Id: 77, scriptingGroup: () => "GAMEWIN_STALE" };
	assert.ok(ScriptEngine.registerScriptingRef(stale));
	await bootEngine({
		filesystem: new MemoryFilesystem().addFile(
			"override/fonts.2da",
			"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
		),
		logger: quiet,
	});
	// The previous Interface's refs are gone, so they cannot retain its Game graph
	// or refuse the new boot's registrations.
	assert.equal(ScriptEngine.getScriptingRef("GAMEWIN_STALE", 77), null);
});

test("inflateSyncInfo reports consumed input exactly with one inflate (ZLibManager.cpp seek-back)", () => {
	const payload = new Uint8Array(50000).fill(9);
	const deflated = deflateSync(payload);
	for (const pad of [0, 1, 4096]) {
		const input = new Uint8Array(deflated.length + pad);
		input.set(deflated);
		input.fill(0xaa, deflated.length);
		const { out, consumed } = nodeCompression.inflateSyncInfo(input);
		assert.equal(out.length, payload.length);
		assert.equal(consumed, deflated.length, `pad ${pad}`);
	}
});

test("CacheFileStream.reserve pre-sizes and close() commits without a copy", () => {
	const out = new CacheFileStream("Cache/r1623-reserve.bif");
	out.reserve(8);
	const backing = out.data;
	out.write(new Uint8Array([1, 2, 3, 4]));
	out.write(new Uint8Array([5, 6, 7, 8]));
	assert.equal(out.data, backing, "no regrowth when the size was reserved");
	const committed = out.close();
	assert.equal(committed, backing, "exact-size buffer committed as-is");
	assert.deepEqual([...cacheDirectory.get("Cache/r1623-reserve.bif")], [1, 2, 3, 4, 5, 6, 7, 8]);
	cacheDirectory.delete("Cache/r1623-reserve.bif");
	// Unreserved writes still grow and close() trims to the written size.
	const grow = new CacheFileStream("Cache/r1623-grow.bif");
	grow.write(new Uint8Array(20).fill(3));
	assert.equal(grow.close().length, 20);
	cacheDirectory.delete("Cache/r1623-grow.bif");
});
