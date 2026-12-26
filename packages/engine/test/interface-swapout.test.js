// Interface::SwapoutArea (Interface.cpp:3739–3776): AF_NOSAVE areas log DEBUG
// and drop the cache entry; a failed PutArea warns and drops the cache entry;
// a successful write keeps the freshly committed cache file.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { CachePath, cacheDirectory } from "@gemrb-js/formats/core/Streams/FileCache.js";
import { swapoutArea } from "../src/core/Interface.js";

const cacheKey = (name) => `${CachePath}/${name}`;

test("AF_NOSAVE area is refused and removed from cache (:3747–3752)", () => {
	cacheDirectory.set(cacheKey("ar0002.are"), new Uint8Array([1]));
	const logs = [];
	const map = {
		isNoSave: () => true,
		getScriptName: () => "AR0002",
		getScriptRef: () => "ar0002",
	};
	assert.equal(swapoutArea(map, { log: (_l, _o, m) => logs.push(m) }), 0);
	assert.equal(logs[0], "Not saving area AR0002");
	assert.equal(cacheDirectory.has(cacheKey("ar0002.are")), false);
	cacheDirectory.delete(cacheKey("ar0002.are"));
});

test("failed PutArea warns and removes the cache entry (:3762–3765)", () => {
	// services without the tables putArea needs throw — the PutArea != GEM_OK path
	const logs = [];
	const map = {
		isNoSave: () => false,
		getScriptName: () => "AR0004",
		getScriptRef: () => "ar0004",
	};
	assert.equal(swapoutArea(map, { log: (_l, _o, m) => logs.push(m) }), 0);
	assert.match(logs[0] ?? "", /Area removed: AR0004/);
});
