// Batch 1 breadth-first foundations (round 377): the smallest dependency-light
// GemRB files, ported 1:1 into packages/engine. Pins the byte-swap utilities
// (System/swab), the TypeID tag, PolymorphCache record, TileObject tile arrays,
// the FactoryObject/Factory registry, and the ResourceDesc descriptor.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	Factory,
	FactoryObject,
	isBigEndian,
	PolymorphCache,
	ResourceDesc,
	SClassID,
	swabConst,
	swabs,
	TileObject,
	TypeID,
} from "../src/index.js";

// ── System/swab (swab.cpp) ──────────────────────────────────────────────────

test("swabConst swaps each byte pair (legacy cf82209b, swab.cpp lines 11–23)", () => {
	const from = Uint8Array.from([1, 2, 3, 4]);
	const to = new Uint8Array(4);
	swabConst(from, to, 4);
	assert.deepEqual([...to], [2, 1, 4, 3]);
});

test("swabConst rounds n down to even and drops the odd tail (legacy cf82209b, swab.cpp lines 11–23)", () => {
	const from = Uint8Array.from([1, 2, 3, 4, 5]);
	const to = new Uint8Array(5); // zero-filled
	swabConst(from, to, 5);
	assert.deepEqual([...to], [2, 1, 4, 3, 0], "tail byte untouched");
});

test("swabConst with n < 2 is a no-op", () => {
	const from = Uint8Array.from([9, 9]);
	const to = Uint8Array.from([7, 7]);
	swabConst(from, to, 1);
	assert.deepEqual([...to], [7, 7]);
});

test("swabs swaps in place, overlapping-safe (legacy cf82209b, swab.cpp lines 25–28)", () => {
	const buf = Uint8Array.from([10, 20, 30, 40, 50, 60]);
	swabs(buf, 6);
	assert.deepEqual([...buf], [20, 10, 40, 30, 60, 50]);
});

test("isBigEndian probes the host byte order (swab.cpp:10–16)", () => {
	// Every JS host today is little-endian; the probe mirrors the C++ uint16 test.
	assert.equal(isBigEndian(), false);
});

// ── TypeID (TypeID.h) ───────────────────────────────────────────────────────

test("TypeID carries a description (TypeID.h:12)", () => {
	const t = new TypeID("Item");
	assert.equal(t.description, "Item");
	assert.equal(new TypeID().description, "");
});

// ── PolymorphCache (PolymorphCache.h) ───────────────────────────────────────

test("PolymorphCache holds a resource and stat overrides (PolymorphCache.h:15–16)", () => {
	const p = new PolymorphCache("SPIN938", [44, 100]);
	assert.equal(p.Resource, "SPIN938");
	assert.deepEqual(p.stats, [44, 100]);
	const empty = new PolymorphCache();
	assert.equal(empty.Resource, "");
	assert.deepEqual(empty.stats, []);
});

// ── TileObject (TileObject.h + .cpp) ────────────────────────────────────────

test("TileObject defaults (TileObject.h:26–32)", () => {
	const t = new TileObject();
	assert.equal(t.name, "");
	assert.equal(t.tileset, "");
	assert.equal(t.flags, 0);
	assert.equal(t.openTiles, null);
	assert.equal(t.openCount, 0);
	assert.equal(t.closedTiles, null);
	assert.equal(t.closedCount, 0);
});

test("SetOpenTiles / SetClosedTiles replace the arrays and counts (TileObject.cpp:19–35)", () => {
	const t = new TileObject();
	t.setOpenTiles([1, 2, 3], 3);
	t.setClosedTiles([4, 5], 2);
	assert.deepEqual(t.openTiles, [1, 2, 3]);
	assert.equal(t.openCount, 3);
	assert.deepEqual(t.closedTiles, [4, 5]);
	assert.equal(t.closedCount, 2);
	// A second call replaces (GemRB free()s the old array; JS GCs it).
	t.setOpenTiles([9], 1);
	assert.deepEqual(t.openTiles, [9]);
	assert.equal(t.openCount, 1);
});

// ── FactoryObject + Factory (FactoryObject.h, Factory.cpp) ──────────────────

test("FactoryObject stores name + SuperClassID (FactoryObject.h:18–21)", () => {
	const o = new FactoryObject("SPWI112", SClassID.IE_SPL_CLASS_ID);
	assert.equal(o.resRef, "SPWI112");
	assert.equal(o.SuperClassID, SClassID.IE_SPL_CLASS_ID);
});

test("Factory add + get by position (Factory.cpp:9–12,30–33)", () => {
	const f = new Factory();
	const a = new FactoryObject("A", SClassID.IE_ITM_CLASS_ID);
	const b = new FactoryObject("B", SClassID.IE_SPL_CLASS_ID);
	f.addFactoryObject(a);
	f.addFactoryObject(b);
	assert.equal(f.getFactoryObject(0), a);
	assert.equal(f.getFactoryObject(1), b);
});

test("IsLoaded matches type + case-insensitive resRef (Factory.cpp:14–28)", () => {
	const f = new Factory();
	f.addFactoryObject(new FactoryObject("SPWI112", SClassID.IE_SPL_CLASS_ID));
	assert.equal(f.isLoaded("spwi112", SClassID.IE_SPL_CLASS_ID), 0, "case-insensitive ResRef ==");
	assert.equal(f.isLoaded("SPWI112", SClassID.IE_SPL_CLASS_ID), 0);
});

test("IsLoaded returns -1 for empty ref, wrong type, or unknown ref (Factory.cpp:16–27)", () => {
	const f = new Factory();
	f.addFactoryObject(new FactoryObject("SPWI112", SClassID.IE_SPL_CLASS_ID));
	assert.equal(f.isLoaded("", SClassID.IE_SPL_CLASS_ID), -1, "empty ResRef short-circuits");
	assert.equal(f.isLoaded("SPWI112", SClassID.IE_ITM_CLASS_ID), -1, "type mismatch");
	assert.equal(f.isLoaded("SPWI999", SClassID.IE_SPL_CLASS_ID), -1, "unknown ref");
});

test("IsLoaded returns the first matching index (Factory.cpp:20–25)", () => {
	const f = new Factory();
	f.addFactoryObject(new FactoryObject("OTHER", SClassID.IE_SPL_CLASS_ID));
	f.addFactoryObject(new FactoryObject("SPWI112", SClassID.IE_SPL_CLASS_ID));
	f.addFactoryObject(new FactoryObject("SPWI112", SClassID.IE_SPL_CLASS_ID));
	assert.equal(f.isLoaded("SPWI112", SClassID.IE_SPL_CLASS_ID), 1);
});

// ── ResourceDesc (ResourceDesc.h + .cpp) ────────────────────────────────────

test("ResourceDesc getters + default keyType (ResourceDesc.cpp:14–27)", () => {
	const type = new TypeID("Spell");
	const d = new ResourceDesc(type, () => null, "spl");
	assert.equal(d.getExt(), "spl");
	assert.equal(d.getType(), type);
	assert.equal(d.getKeyType(), 0, "keyType defaults to 0");
	const d2 = new ResourceDesc(type, () => null, "itm", SClassID.IE_ITM_CLASS_ID);
	assert.equal(d2.getKeyType(), SClassID.IE_ITM_CLASS_ID);
});

test("ResourceDesc.Create dispatches to the factory function (ResourceDesc.cpp:29–32)", () => {
	const stream = { marker: 42 };
	let seen = null;
	const d = new ResourceDesc(
		new TypeID("Spell"),
		(s) => {
			seen = s;
			return { built: true };
		},
		"spl",
	);
	const result = d.create(stream);
	assert.equal(seen, stream, "the stream is passed through");
	assert.deepEqual(result, { built: true });
});
