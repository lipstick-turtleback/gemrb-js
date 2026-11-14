// Batch 5 breadth-first strings + source contracts (round 381): ResourceSource
// (+ the TypeExt table), SoundMgr (sample-duration math), StringMap (case-
// insensitive map), and UTF8_stricmp. Pins the TypeExt mapping + BIOGRAPHY_RES
// branch, the SoundMgr integer-division GetLengthMs, StringMap CI semantics,
// and the UTF8 comparison including the upstream getCodepoint OR-mask quirk.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	Plugin,
	Resource,
	ResourceSource,
	SClassID,
	SoundMgr,
	StringMap,
	typeExt,
	utf8Stricmp,
} from "../src/index.js";

const throwsAbstract = (fn) => assert.throws(fn, /abstract/);

// ── ResourceSource + TypeExt ────────────────────────────────────────────────

test("typeExt maps class IDs to extensions (ResourceManager.cpp:19–60)", () => {
	assert.equal(typeExt(SClassID.IE_2DA_CLASS_ID), "2da");
	assert.equal(typeExt(SClassID.IE_ARE_CLASS_ID), "are");
	assert.equal(typeExt(SClassID.IE_SPL_CLASS_ID), "spl");
	assert.equal(typeExt(SClassID.IE_CRE_CLASS_ID), "cre");
	assert.equal(typeExt(SClassID.IE_WMP_CLASS_ID), "wmp");
});

test("typeExt unknown class ID returns empty (ResourceManager.cpp:64–68)", () => {
	assert.equal(typeExt(0xdeadbeef), "");
});

test("typeExt BIO branch follows BIOGRAPHY_RES (ResourceManager.cpp:61)", () => {
	assert.equal(typeExt(SClassID.IE_BIO_CLASS_ID), "bio");
	assert.equal(typeExt(SClassID.IE_BIO_CLASS_ID, true), "res");
});

test("ResourceSource extends Plugin; abstract methods + no-op merge (ResourceSource.h:22–34)", () => {
	const s = new ResourceSource();
	assert.ok(s instanceof Plugin);
	throwsAbstract(() => s.open("f", "d"));
	throwsAbstract(() => s.hasResource("x", SClassID.IE_ITM_CLASS_ID));
	throwsAbstract(() => s.getResource("x", SClassID.IE_ITM_CLASS_ID));
	assert.equal(s.mergeBifsFromPath("p"), undefined, "default no-op");
	s.description = "a source";
	assert.equal(s.getDescription(), "a source");
});

// ── SoundMgr (SoundMgr.h + .cpp) ────────────────────────────────────────────

test("SoundMgr extends Resource; ID tag + abstract sample reads (SoundMgr.cpp:9, .h:27–28)", () => {
	const s = new SoundMgr();
	assert.ok(s instanceof Resource);
	assert.equal(SoundMgr.ID.description, "SoundMgr");
	throwsAbstract(() => s.readSamples([], 0));
	throwsAbstract(() => s.readSamplesIntoChannels([], [], 0));
});

test("SoundMgr.GetLengthMs guards zero channels/rate (SoundMgr.h:31)", () => {
	const s = new SoundMgr();
	assert.equal(s.getLengthMs(), 0, "no channels/rate → 0");
	s.samples = 1000;
	s.channels = 0;
	s.sampleRate = 100;
	assert.equal(s.getLengthMs(), 0);
});

test("SoundMgr.GetLengthMs uses integer division (SoundMgr.h:34)", () => {
	const s = new SoundMgr();
	s.samples = 44100;
	s.channels = 2;
	s.sampleRate = 22050;
	assert.equal(s.getLengthMs(), 1000);
	// floor(floor(100/3)*1000/10) = floor(33*1000/10) = 3300
	s.samples = 100;
	s.channels = 3;
	s.sampleRate = 10;
	assert.equal(s.getLengthMs(), 3300);
	assert.equal(s.getChannels(), 3);
	assert.equal(s.getSampleRate(), 10);
	assert.equal(s.getNumSamples(), 100);
});

// ── StringMap (StringMap.h + .cpp) ──────────────────────────────────────────

test("StringMap is case-insensitive; Get returns null when absent (StringMap.h:48–92)", () => {
	const m = new StringMap();
	m.set("Alpha", 1);
	assert.equal(m.get("alpha"), 1);
	assert.equal(m.get("ALPHA"), 1);
	assert.equal(m.get("missing"), null);
	assert.equal(m.contains("ALPHA"), true);
	assert.equal(m.size, 1);
});

test("StringMap Set keeps the first key on update (StringMap.h:51–58)", () => {
	const m = new StringMap();
	m.set("Alpha", 1);
	m.set("ALPHA", 2);
	assert.equal(m.get("alpha"), 2);
	assert.equal(m.size, 1);
	assert.deepEqual([...m][0], ["Alpha", 2], "original key preserved");
});

test("StringMap getOr fallback + erase (StringMap.h:74–102)", () => {
	const m = new StringMap();
	m.set("k", 5);
	assert.equal(m.getOr("K", 9), 5);
	assert.equal(m.getOr("absent", 9), 9);
	m.erase("K");
	assert.equal(m.contains("k"), false);
});

test("StringMap Merge inserts only absent keys (StringMap.h:68–72)", () => {
	const a = new StringMap();
	a.set("x", 1);
	const b = new StringMap();
	b.set("X", 99);
	b.set("y", 2);
	a.merge(b);
	assert.equal(a.get("x"), 1, "existing key not overwritten");
	assert.equal(a.get("y"), 2);
	assert.equal(a.size, 2);
});

// ── UTF8_stricmp (UTF8Comparison.cpp) ───────────────────────────────────────

test("utf8Stricmp ASCII case-insensitive + length guards (UTF8Comparison.cpp:42–90)", () => {
	assert.equal(utf8Stricmp("ABC", "abc"), true);
	assert.equal(utf8Stricmp("abc", "abd"), false);
	assert.equal(utf8Stricmp("abc", "abcd"), false, "b longer");
	assert.equal(utf8Stricmp("abcd", "abc"), false, "a longer");
	assert.equal(utf8Stricmp("", ""), true);
});

test("utf8Stricmp null guard (UTF8Comparison.cpp:24–26)", () => {
	assert.equal(utf8Stricmp(null, null), true);
	assert.equal(utf8Stricmp(null, "a"), false);
	assert.equal(utf8Stricmp("a", null), false);
});

test("utf8Stricmp equal multibyte strings match (UTF8Comparison.cpp:52–84)", () => {
	assert.equal(utf8Stricmp("café", "café"), true);
	assert.equal(utf8Stricmp("αβγ", "αβγ"), true);
});

test("utf8Stricmp keeps the getCodepoint OR-mask quirk (UTF8Comparison.cpp:62–71)", () => {
	// The upstream masks OR the continuation bytes (0x3F | b), so every 2-byte
	// sequence collapses to 0xDFBF — distinct 2-byte codepoints compare equal.
	assert.equal(utf8Stricmp("é", "ê"), true, "2-byte continuation masked away");
	assert.equal(utf8Stricmp("é", "Ā"), true, "2-byte lead masked away");
	// A multibyte vs ASCII byte still differs.
	assert.equal(utf8Stricmp("é", "e"), false);
});
