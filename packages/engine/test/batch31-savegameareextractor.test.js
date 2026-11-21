// Batch 31 SaveGameAREExtractor (round 407): SAV archive extraction. Pins the
// registry (registerLocation/isRunningSaveGame/updateSaveGame), copyRetainedAREs
// (SAV entry format + location tracking), extractARE and createCacheBlob.
// SaveGame.GetSave / CacheCompressedStream / cache-file creation are injected.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { GEM_OK, MemoryStream, SaveGameAREExtractor } from "../src/index.js";

const u32 = (arr, v) => arr.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff);

// Build a SAV stream: two entries (declen, complen, data).
const buildSav = () => {
	const bytes = [];
	u32(bytes, 100); // AR0100 declen
	u32(bytes, 4); // complen
	bytes.push(1, 2, 3, 4);
	u32(bytes, 200); // AR0200 declen
	u32(bytes, 3);
	bytes.push(5, 6, 7);
	return new MemoryStream("test.sav", Uint8Array.from(bytes), bytes.length);
};
const mockSaveGame = (sav, id = 1) => ({ getSave: () => sav, getSaveID: () => id });

test("registerLocation + isRunningSaveGame (SaveGameAREExtractor.cpp:129–138)", () => {
	const ex = new SaveGameAREExtractor(mockSaveGame(buildSav(), 5));
	ex.registerLocation("AR0100", 0);
	assert.equal(ex.areLocations.get("AR0100"), 0);
	assert.equal(ex.isRunningSaveGame({ getSaveID: () => 5 }), true);
	assert.equal(ex.isRunningSaveGame({ getSaveID: () => 6 }), false);
	assert.equal(new SaveGameAREExtractor().isRunningSaveGame({ getSaveID: () => 1 }), false);
});

test("updateSaveGame rebases the registry (SaveGameAREExtractor.cpp:139–148)", () => {
	const ex = new SaveGameAREExtractor(mockSaveGame(buildSav()));
	ex.registerNewLocation("AR0100", 10);
	ex.registerNewLocation("AR0200", 30);
	ex.updateSaveGame(5);
	assert.equal(ex.areLocations.get("AR0100"), 15);
	assert.equal(ex.areLocations.get("AR0200"), 35);
});

test("copyRetainedAREs rebuilds the SAV format (SaveGameAREExtractor.cpp:16–72)", () => {
	const ex = new SaveGameAREExtractor(mockSaveGame(buildSav()));
	ex.registerLocation("AR0100", 0);
	ex.registerLocation("AR0200", 12);
	const dest = new MemoryStream("dest", new Uint8Array(256), 256);
	const count = ex.copyRetainedAREs(dest, true);
	assert.equal(count, 2);
	dest.seek(0, 1); // GEM_STREAM_START
	assert.equal(dest.readDword(), 11, "nameLength = 6 + 4 + 1");
	assert.equal(dest.readRTrimString(6), "AR0100");
	assert.equal(dest.readRTrimString(5), ".are");
	assert.equal(dest.readDword(), 100, "declen");
	assert.equal(dest.readDword(), 4, "complen");
	assert.deepEqual([...dest.read(4)], [1, 2, 3, 4]);
	assert.equal(ex.newAreLocations.get("AR0100"), 15, "tracked offset");
});

test("copyRetainedAREs no save game → GEM_OK (SaveGameAREExtractor.cpp:18–20)", () => {
	const ex = new SaveGameAREExtractor();
	assert.equal(ex.copyRetainedAREs(new MemoryStream("d", new Uint8Array(8), 8)), GEM_OK);
});

test("extractARE decompresses via injected cache (SaveGameAREExtractor.cpp:88–127)", () => {
	let cached = null;
	const ex = new SaveGameAREExtractor(mockSaveGame(buildSav()), {
		cacheCompressedStream: (_stream, name, complen, overwrite, declen) => {
			cached = [name, complen, overwrite, declen];
			return {};
		},
	});
	ex.registerLocation("AR0100", 0);
	assert.equal(ex.extractARE("AR0100"), GEM_OK);
	assert.deepEqual(cached, ["AR0100.are", 4, true, 100]);
	assert.equal(ex.areLocations.has("AR0100"), false, "entry removed");
	assert.equal(ex.extractARE("MISSING"), GEM_OK, "absent key is OK");
});

test("createCacheBlob uses injected cache stream (SaveGameAREExtractor.cpp:74–86)", () => {
	const ex = new SaveGameAREExtractor(mockSaveGame(buildSav()), {
		createCacheStream: () => new MemoryStream("blob", new Uint8Array(256), 256),
	});
	assert.equal(ex.createCacheBlob(), 0, "empty registry → 0");
	ex.registerLocation("AR0100", 0);
	assert.equal(ex.createCacheBlob(), 1);
});
