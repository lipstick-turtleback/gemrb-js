// Round 660 (Batch 283): GameData table-driven lookups.
// Faithful pins for ReadResRefTable (GameData.cpp:620–641), GetFist
// (GameData.cpp:791–818), GetAreaAlias (GameData.cpp:689–714) and
// ReadSpellProtTable / GetSpellProt (GameData.cpp:643–668).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { GameData, GFFlags, IE, Table } from "../src/index.js";

const gdWith = (tables, services = {}) =>
	new GameData({ loadTable: (name) => tables[name] ?? null, ...services });

const fistweap = new Table("2DA V1.0\n0\nL0 L1 L2\n2 FIST0 FIST1 FIST2\n20 MONK0 MONK1 MONK2");
const monkfist = new Table("2DA V1.0\n0\nRESREF\n1 MFIST1\n2 MFIST2");
const wmaplay = new Table("2DA V1.0\n0\nVALUE\nAR01 5\nAR02 7");
const splprot = new Table("2DA V1.0\n0\nSTAT VALUE RELATION\n0 44 5 1\n1 LEVEL 10 2");
// default "*" (as real resref tables use): a "*" cell resolves to the default,
// which ReadResRefTable then resets to "" via IsStar.
const resrefs = new Table("2DA V1.0\n*\nRESREF\n0 SPWI112\n1 *\n2 SPWI212");

test("ReadResRefTable: column-0 resrefs, * → empty, clears first (GameData.cpp:620–641)", () => {
	const gd = gdWith({ resrefs });
	const data = ["STALE"];
	assert.equal(gd.readResRefTable("resrefs", data), true);
	assert.deepEqual(data, ["SPWI112", "", "SPWI212"], "* reset to empty, stale cleared");
	const missing = [];
	assert.equal(gd.readResRefTable("nope", missing), false, "missing table → false");
	assert.deepEqual(missing, [], "data cleared even on failure");
});

test("GetFist: class row / level column, last level extended (GameData.cpp:791–818)", () => {
	const gd = gdWith({ fistweap });
	assert.equal(gd.getFist(2, 0), "FIST0");
	assert.equal(gd.getFist(2, 1), "FIST1");
	assert.equal(gd.getFist(20, 1), "MONK1");
	assert.equal(gd.getFist(2, 5), "FIST2", "level >= cols clamps to last");
	assert.equal(gd.getFist(2, 99), "FIST2");
});

test("GetFist: missing table → FIST + ignore latch (GameData.cpp:806–809)", () => {
	const gd = gdWith({});
	assert.equal(gd.getFist(2, 0), "FIST");
	gd.tables.set("fistweap", fistweap); // late arrival stays ignored
	assert.equal(gd.getFist(2, 0), "FIST", "static ignore latch");
});

test("GetFist: EE transposed monkfist table (GameData.cpp:798–803)", () => {
	const ee = { hasFeature: (f) => f === GFFlags.HAS_EE_EFFECTS };
	const gd = gdWith({ monkfist }, ee);
	assert.equal(gd.getFist(20, 1), "MFIST1", "monk (cls 20) uses monkfist by level row");
	assert.equal(gd.getFist(20, 2), "MFIST2");
	assert.equal(gd.getFist(2, 1), "FIST", "non-monk → default even with EE flag");
});

test("GetAreaAlias: wmaplay row-name → value, -1 when absent (GameData.cpp:689–714)", () => {
	const gd = gdWith({ wmaplay });
	assert.equal(gd.getAreaAlias("AR01"), 5);
	assert.equal(gd.getAreaAlias("AR02"), 7);
	assert.equal(gd.getAreaAlias("NOPE"), -1);
	const empty = gdWith({});
	assert.equal(empty.getAreaAlias("AR01"), -1, "no table → -1");
	empty.tables.set("wmaplay", wmaplay);
	assert.equal(empty.getAreaAlias("AR01"), -1, "ignore latch");
});

test("ReadSpellProtTable / GetSpellProt: stat/value/relation, lazy load (GameData.cpp:643–668)", () => {
	const gd = gdWith({ splprot });
	assert.deepEqual(gd.getSpellProt(0), { stat: 44, value: 5, relation: 1 }, "numeric stat");
	assert.deepEqual(
		gd.getSpellProt(1),
		{ stat: IE.IE_LEVEL, value: 10, relation: 2 },
		"LEVEL name → IE_LEVEL",
	);
	assert.equal(gd.spellProt.length, 2, "lazily loaded on first access");
});

test("GetSpellProt: out-of-range / negative → badEntry with stat=USHRT_MAX (GameData.h:43, :663–666)", () => {
	// IWDIDSEntry value-initializes stat to USHRT_MAX (0xffff), not 0 — checkIWDTargeting's
	// STI.INVALID guard relies on it (fixed r1626, w6-core2 W6-1).
	const gd = gdWith({ splprot });
	assert.deepEqual(gd.getSpellProt(2), { stat: 0xffff, value: 0, relation: 0 });
	assert.deepEqual(
		gd.getSpellProt(-1),
		{ stat: 0xffff, value: 0, relation: 0 },
		"unsigned idx misses",
	);
	assert.deepEqual(gd.getSpellProt(999), { stat: 0xffff, value: 0, relation: 0 });
	// missing table → empty spellProt, every index is the bad entry
	const empty = gdWith({});
	assert.deepEqual(empty.getSpellProt(0), { stat: 0xffff, value: 0, relation: 0 });
});

test("UE-RES-4: tables and EffectCache are ResRefMaps — one entry whatever the spelling (GameData.h:237,240)", () => {
	let tableReads = 0;
	let effectReads = 0;
	const gd = new GameData({
		loadTable: () => (tableReads++, new Table("2DA V1.0\n0\nVALUE\nA 1")),
		loadEffect: () => (effectReads++, { clone: () => ({}) }),
	});
	const first = gd.loadTable("wmaplay");
	assert.equal(gd.loadTable("WMAPLAY"), first, "a second spelling hits the cached table");
	assert.equal(gd.loadTable("WMapLay"), first);
	assert.equal(tableReads, 1, "the 2DA is read once");
	assert.equal(gd.tables.size, 1);
	gd.getEffect("spwi101");
	gd.getEffect("SPWI101");
	assert.equal(effectReads, 1, "the EFF is read once");
	assert.equal(gd.EffectCache.size, 1);
});

test("UE-RES-4: itemAnims and AreaAliasTable look up without case (GameData.h:244,254)", () => {
	const gd = gdWith({
		wmaplay: new Table("2DA V1.0\n0\nVALUE\nar0101 5\nAR0202 7"),
		itemanim: new Table("2DA V1.0\n0\nVALUE\nsw1h01 3"),
	});
	assert.equal(gd.getAreaAlias("AR0101"), 5, "a lowercase row answers an upper-case area");
	assert.equal(gd.getAreaAlias("ar0202"), 7);
	assert.equal(gd.getAreaAlias("AR9999"), -1);
	assert.equal(gd.getItemAnimation("SW1H01"), 3);
});
