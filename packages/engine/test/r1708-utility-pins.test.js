// Pins for the small core utilities that had neither an audit nor a test before the
// r1708 coverage pass (docs/engine/archive/audits/audit-engine-validation-2026-12-04.md, "Coverage").
// Each test pins the upstream law of its header.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Compressor } from "@gemrb-js/formats/core/Compressor.js";
import { ImageFactory } from "@gemrb-js/formats/core/ImageFactory.js";
import { ResourceDesc } from "@gemrb-js/formats/core/ResourceDesc.js";
import { CaselessMap, StringMap } from "@gemrb-js/formats/core/Strings/StringMap.js";
import { StringView } from "@gemrb-js/formats/core/Strings/StringView.js";
import { utf8Stricmp } from "@gemrb-js/formats/core/Strings/UTF8Comparison.js";
import { isBigEndian, swabConst, swabs } from "@gemrb-js/formats/core/System/swab.js";
import { TypeID } from "@gemrb-js/formats/core/TypeID.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { ArchiveImporter } from "../src/core/ArchiveImporter.js";
import { CircularBuffer } from "../src/core/CircularBuffer.js";
import { EnumArray, EnumIterator, enumIndex } from "../src/core/EnumIndex.js";
import { getDictionary, getTokenDictionary } from "../src/core/Interface.js";
import { OccupancyBitmap } from "../src/core/OccupancyBitmap.js";
import { PalettedImageMgr } from "../src/core/PalettedImageMgr.js";

test("CircularBuffer: unique append moves to the back, overflow drops the front, Retrieve counts from the newest (CircularBuffer.h)", () => {
	const b = new CircularBuffer(3, "none");
	for (const x of ["a", "b", "c"]) b.append(x);
	b.append("a"); // unique: removed then re-appended
	assert.deepEqual([...b], ["b", "c", "a"]);
	b.append("d"); // full: pop_front
	assert.deepEqual([...b], ["c", "a", "d"]);
	assert.equal(b.retrieve(0), "d");
	assert.equal(b.retrieve(2), "c");
	assert.equal(b.retrieve(3), "none", "out of range → the static default");
	b.append("d", false);
	assert.deepEqual([...b], ["a", "d", "d"], "non-unique keeps duplicates");
});

test("OccupancyBitmap: NextSetFrom across words and levels; Reset clears upward (OccupancyBitmap.h)", () => {
	const bm = new OccupancyBitmap(208000);
	assert.equal(bm.nextSetFrom(0), 208000, "empty → SLOTS");
	for (const s of [5, 70, 4100, 207999]) bm.set(s);
	assert.equal(bm.nextSetFrom(0), 5);
	assert.equal(bm.nextSetFrom(6), 70);
	assert.equal(bm.nextSetFrom(71), 4100);
	assert.equal(bm.nextSetFrom(4101), 207999);
	bm.reset(70);
	assert.equal(bm.test(70), false);
	assert.equal(bm.nextSetFrom(6), 4100);
	bm.clearRange(0, 4200);
	assert.equal(bm.nextSetFrom(0), 208000, "ClearRange drops l3, as upstream documents");
});

test("swab: pairs swapped, odd tail ignored; swabs works in place (swab.cpp)", () => {
	const from = Uint8Array.of(1, 2, 3, 4, 5);
	const to = new Uint8Array(5);
	swabConst(from, to, 5);
	assert.deepEqual([...to], [2, 1, 4, 3, 0]);
	const buf = Uint8Array.of(9, 8, 7, 6);
	swabs(buf, 4);
	assert.deepEqual([...buf], [8, 9, 6, 7]);
	assert.equal(typeof isBigEndian(), "boolean");
});

test("UTF8_stricmp: ASCII case-folds, multibyte compares lowered code points, lengths must match (UTF8Comparison.cpp)", () => {
	assert.equal(utf8Stricmp("Imoen", "IMOEN"), true);
	assert.equal(utf8Stricmp("Ärger", "ärger"), true);
	assert.equal(utf8Stricmp("abc", "abcd"), false, "b longer");
	assert.equal(utf8Stricmp("abcd", "abc"), false, "a longer");
	assert.equal(utf8Stricmp("a", "ä"), false, "ASCII vs multibyte");
	assert.equal(utf8Stricmp(null, null), true);
	assert.equal(utf8Stricmp(null, "a"), false);
});

test("EnumIndex clamps into [0, count]; EnumIterator walks [begin, end); EnumArray keys (EnumIndex.h)", () => {
	assert.equal(enumIndex(-3, 5), 0);
	assert.equal(enumIndex(9, 5), 5);
	assert.deepEqual([...new EnumIterator(1, 4)], [1, 2, 3]);
	const arr = new EnumArray(3, 7);
	arr.set(1, 9);
	assert.deepEqual([...arr], [7, 9, 7]);
	assert.deepEqual([...arr.keyIterator()], [0, 1, 2]);
});

test("StringMap: case-insensitive keys keep the first spelling (StringMap.h)", () => {
	const m = new StringMap();
	m.set("Detail", 1);
	m.set("DETAIL", 2);
	assert.equal(m.get("detail"), 2);
	assert.equal(m.size, 1);
	assert.equal(m.contains("DeTaIl"), true);
	assert.equal(m.get("missing"), null);
	assert.equal(m.getOr("missing", 5), 5);
	m.erase("detail");
	assert.equal(m.contains("Detail"), false);
});

test("StringView: a window over the source; erase truncates the view only (StringView.h)", () => {
	const v = new StringView("Baldur's Gate", 9);
	assert.equal(v.cStr(), "Gate");
	assert.equal(v.length, 4);
	assert.equal(v.equals("Gate"), true);
	v.erase(2);
	assert.equal(v.cStr(), "Ga");
	v.clear();
	assert.equal(v.empty(), true);
});

test("TypeID / ResourceDesc / ImageFactory carry their header fields (TypeID.h, ResourceDesc.cpp, ImageFactory.cpp)", () => {
	assert.equal(new TypeID("X").description, "X");
	const desc = new ResourceDesc(new TypeID("BAM"), (s) => ({ from: s }), "bam", 1000);
	assert.equal(desc.getExt(), "bam");
	assert.equal(desc.getKeyType(), 1000);
	assert.deepEqual(desc.create("stream"), { from: "stream" });
	const bmp = { w: 1 };
	const f = new ImageFactory("PORT1", bmp);
	assert.equal(f.getSprite2D(), bmp);
	assert.equal(
		f.SuperClassID,
		SClassID.IE_BMP_CLASS_ID,
		"ImageFactory.cpp:9 — a BMP-class factory",
	);
});

test("abstract interfaces refuse unimplemented calls (ArchiveImporter.h, Compressor.h, PalettedImageMgr.h pure virtuals)", () => {
	assert.throws(() => new ArchiveImporter().createArchive(null), /abstract/);
	assert.throws(() => new Compressor().decompress(null, null), /abstract/);
	assert.throws(() => new PalettedImageMgr().getSprite2D(0, null), /abstract/);
});

test("INFRAOPT-1: the options and tokens are found in any spelling, as upstream's are", () => {
	const vars = getDictionary();
	assert.ok(vars instanceof CaselessMap);
	assert.ok(getTokenDictionary() instanceof CaselessMap);
	const map = new CaselessMap();
	map.set("Infravision", 1);
	assert.equal(map.get("infravision"), 1);
	map.set("INFRAVISION", 2);
	assert.deepEqual([...map], [["Infravision", 2]], "one entry, in its first spelling");
	assert.equal(map.has("infraVision"), true);
	assert.equal(map.get("Darkvision"), undefined);
	assert.equal(map.delete("infravision"), true);
	assert.deepEqual([map.size, map.has("Infravision")], [0, false]);
	map.set("infravision", 3);
	assert.deepEqual([...map.keys()], ["infravision"]);
	map.clear();
	assert.equal(map.get("infravision"), undefined);
});
