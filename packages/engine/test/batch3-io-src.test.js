// Batch 3 breadth-first I/O contracts + SRC tables (round 379): the abstract
// Compressor/ArchiveImporter/ImageWriter/MusicMgr plugins, the ImageFactory
// record, and SrcMgr/SrcVector (weighted string tables). Pins the contract
// throws, the ImageFactory class tag, the SRC reversed-fill parse quirk, the
// RandomRef weighted-choice algorithm, and SrcMgr caching.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	ArchiveImporter,
	Compressor,
	FactoryObject,
	ImageFactory,
	ImageWriter,
	MemoryStream,
	MusicMgr,
	Plugin,
	RAND,
	SClassID,
	SrcMgr,
	SrcVector,
	seedInstance,
} from "../src/index.js";

const throwsAbstract = (fn) => assert.throws(fn, /abstract/);

// ── abstract I/O contracts ──────────────────────────────────────────────────

test("Compressor extends Plugin; decompress/compress abstract (Compressor.h:14–20)", () => {
	const c = new Compressor();
	assert.ok(c instanceof Plugin);
	throwsAbstract(() => c.decompress({}, {}));
	throwsAbstract(() => c.compress({}, {}));
});

test("ArchiveImporter extends Plugin; its four methods abstract (ArchiveImporter.h:15–22)", () => {
	const a = new ArchiveImporter();
	assert.ok(a instanceof Plugin);
	throwsAbstract(() => a.createArchive({}));
	throwsAbstract(() => a.decompressSaveGame({}, {}));
	throwsAbstract(() => a.addToSaveGame({}, {}));
	throwsAbstract(() => a.addToSaveGameCompressed({}, {}));
});

test("ImageWriter extends Plugin; putImage abstract (ImageWriter.h:15–19)", () => {
	const w = new ImageWriter();
	assert.ok(w instanceof Plugin);
	throwsAbstract(() => w.putImage({}, {}));
});

test("MusicMgr extends Plugin; its nine methods abstract (MusicMgr.h:14–33)", () => {
	const m = new MusicMgr();
	assert.ok(m instanceof Plugin);
	for (const fn of [
		() => m.end(),
		() => m.hardEnd(),
		() => m.start(),
		() => m.init(),
		() => m.openPlaylist("x"),
		() => m.switchPlayList("x", true),
		() => m.playNext(),
		() => m.isPlaying(),
		() => m.isCurrentPlayList("x"),
	])
		throwsAbstract(fn);
});

test("ImageFactory tags IE_BMP_CLASS_ID and returns its bitmap (ImageFactory.cpp:9, .h:22)", () => {
	const bitmap = { pixels: 1 };
	const f = new ImageFactory("PORTRAIT", bitmap);
	assert.ok(f instanceof FactoryObject);
	assert.equal(f.SuperClassID, SClassID.IE_BMP_CLASS_ID);
	assert.equal(f.resRef, "PORTRAIT");
	assert.equal(f.getSprite2D(), bitmap);
});

// ── SrcVector / SrcMgr (SrcMgr.cpp) ─────────────────────────────────────────

const push32 = (bytes, v) =>
	bytes.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff);
const srcStream = (entries) => {
	const bytes = [];
	push32(bytes, entries.length);
	for (const [ref, weight] of entries) {
		push32(bytes, ref);
		push32(bytes, weight);
	}
	return new MemoryStream("test.src", Uint8Array.from(bytes));
};
const servicesFor = (stream) => ({ getResourceStream: () => stream });

test("SrcVector parses pairs in REVERSED stream order (SrcMgr.cpp:39–43)", () => {
	// Stream order: (100,1),(200,2),(300,3). The while(size--) fill puts the
	// first-read entry at the highest index.
	const sv = new SrcVector(
		"TEST",
		servicesFor(
			srcStream([
				[100, 1],
				[200, 2],
				[300, 3],
			]),
		),
	);
	assert.equal(sv.key, "TEST");
	assert.deepEqual(sv.strings, [
		{ ref: 300, weight: 3 },
		{ ref: 200, weight: 2 },
		{ ref: 100, weight: 1 },
	]);
	assert.equal(sv.totalWeight, 6);
	assert.equal(sv.isEmpty(), false);
});

test("SrcVector with no stream is empty (SrcMgr.cpp:29–31)", () => {
	const sv = new SrcVector("TEST", { getResourceStream: () => null });
	assert.equal(sv.isEmpty(), true);
	assert.equal(sv.totalWeight, 0);
});

test("SrcVector with a truncated stream is empty (SrcMgr.cpp:33–34)", () => {
	const sv = new SrcVector("TEST", servicesFor(new MemoryStream("t.src", Uint8Array.from([]))));
	assert.equal(sv.isEmpty(), true);
});

test("RandomRef uniform fast path indexes by the roll (SrcMgr.cpp:51–52)", () => {
	const sv = new SrcVector(
		"T",
		servicesFor(
			srcStream([
				[10, 1],
				[20, 1],
				[30, 1],
			]),
		),
	);
	assert.equal(sv.totalWeight, sv.strings.length, "uniform weights hit the fast path");
	seedInstance(7);
	const choice = RAND(0, sv.totalWeight - 1);
	seedInstance(7);
	assert.equal(sv.randomRef(), sv.strings[choice].ref);
});

test("RandomRef weighted path follows the before-add break algorithm (SrcMgr.cpp:55–62)", () => {
	const sv = new SrcVector(
		"T",
		servicesFor(
			srcStream([
				[10, 1],
				[20, 2],
				[30, 3],
			]),
		),
	);
	assert.notEqual(sv.totalWeight, sv.strings.length, "non-uniform weights take the weighted path");
	for (const seed of [1, 2, 3, 42, 99]) {
		seedInstance(seed);
		const choice = RAND(0, sv.totalWeight - 1);
		let sum = 0;
		let wc = 0;
		for (const p of sv.strings) {
			if (choice <= sum) break;
			sum += p.weight;
			wc++;
		}
		const expected = sv.strings[wc].ref;
		seedInstance(seed);
		assert.equal(sv.randomRef(), expected, `seed ${seed}, choice ${choice}`);
	}
});

test("SrcMgr.getSrc caches by case-insensitive ResRef (SrcMgr.cpp:15–22)", () => {
	const mgr = new SrcMgr(servicesFor(srcStream([[1, 1]])));
	const a = mgr.getSrc("hello");
	const b = mgr.getSrc("HELLO");
	assert.equal(a, b, "same cached vector");
	assert.equal(a.isEmpty(), false);
	const c = mgr.getSrc("other");
	assert.notEqual(c, a, "different resource → different vector");
});
