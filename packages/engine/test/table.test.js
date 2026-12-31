// Wave-1 faithful port pins: core/TableMgr.h (Table query API over core's
// 2DA parser) + the resource-loader contracts (round 318).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	ActorMgr,
	AnimationMgr,
	EffectMgr,
	ImporterBase,
	ItemMgr,
	SpellMgr,
	StoreMgr,
	TABLE_NPOS,
	Table,
	WorldMapMgr,
} from "../src/index.js";

const SAMPLE = `2DA V1.0
0
        VALUE   NAME
ROW1    10      Alpha
ROW2    -5      Beta
ROW3    *       Gamma
`;

test("Table shape queries (2DAImporter.cpp:88–105)", () => {
	const t = new Table(SAMPLE);
	assert.equal(t.getRowCount(), 3);
	assert.equal(t.getColNamesCount(), 2);
	assert.equal(t.getColumnCount(0), 2);
	assert.equal(t.getColumnCount(99), 0);
	assert.equal(t.queryDefault(), "0");
});

test("Table queryField numeric + named + wildcard/default (2DAImporter.cpp:107–118)", () => {
	const t = new Table(SAMPLE);
	assert.equal(t.queryField(0, 0), "10");
	assert.equal(t.queryField(1, 0), "-5");
	assert.equal(t.queryField(2, 0), "0", "* → default");
	assert.equal(t.queryField(99, 0), "0", "out-of-range row → default");
	assert.equal(t.queryField(0, 99), "0", "out-of-range col → default");
	assert.equal(t.queryField("ROW2", "VALUE"), "-5", "named overload");
	assert.equal(t.queryField("row1", "name"), "Alpha", "case-insensitive");
});

test("Table index/name lookups (2DAImporter.cpp:120–157)", () => {
	const t = new Table(SAMPLE);
	assert.equal(t.getRowIndex("ROW2"), 1);
	assert.equal(t.getRowIndex("row2"), 1, "case-insensitive");
	assert.equal(t.getRowIndex("NOPE"), TABLE_NPOS);
	assert.equal(t.getColumnIndex("NAME"), 1);
	assert.equal(t.getColumnIndex("nope"), TABLE_NPOS);
	assert.equal(t.getRowName(0), "ROW1");
	assert.equal(t.getRowName(99), "");
	assert.equal(t.getColumnName(1), "NAME");
	assert.equal(t.getColumnName(99), "");
});

test("Table findTableValue numeric + string (2DAImporter.cpp:159–183)", () => {
	const t = new Table(SAMPLE);
	assert.equal(t.findTableValue(0, -5), 1);
	assert.equal(t.findTableValue("VALUE", 10), 0);
	assert.equal(t.findTableValue("NAME", "beta"), 1, "case-insensitive string");
	assert.equal(t.findTableValue(0, 999), TABLE_NPOS);
	assert.equal(t.findTableValue("NOPE", 1), TABLE_NPOS);
	assert.equal(t.findTableValue(0, 10, 1), TABLE_NPOS, "start past the match");
});

test("Table typed queries via strto (TableMgr.h:60–77)", () => {
	const t = new Table(SAMPLE);
	assert.equal(t.queryFieldUnsigned(0, 0), 10);
	assert.equal(t.queryFieldSigned(1, 0), -5);
	assert.equal(t.queryFieldAsStrRef(0, 0), 10);
	assert.equal(t.queryFieldUnsigned("ROW1", "VALUE"), 10);
	// clamping: a big value clamps to int16
	const big = new Table("2DA V1.0\n0\n  V\nR  40000\n");
	assert.equal(big.queryFieldSigned(0, 0, 16), 32767);
	assert.equal(big.queryFieldUnsigned(0, 0, 16), 40000);
});

test("Resource loader contracts: ItemMgr tables + abstract methods", () => {
	const loaded = [];
	const mgr = new ItemMgr({
		loadTable: (name) => {
			loaded.push(name);
			return { name };
		},
	});
	assert.deepEqual(loaded, ["tooltip", "itemexcl", "itemdial"]);
	assert.equal(mgr.tooltipTable.name, "tooltip");
	assert.throws(() => mgr.getItem(), /abstract/);
	assert.ok(mgr instanceof ImporterBase);
	// concrete override works
	class MyItemMgr extends ItemMgr {
		getItem(s) {
			return { resref: s };
		}
	}
	assert.deepEqual(new MyItemMgr().getItem("SW1H01"), { resref: "SW1H01" });
	// the other loaders expose their abstract contract
	assert.throws(() => new SpellMgr().getSpell(), /abstract/);
	assert.throws(() => new StoreMgr().putStore(), /abstract/);
	assert.throws(() => new EffectMgr().getEffectV20(), /abstract/);
	assert.throws(() => new ActorMgr().putActor(), /abstract/);
	assert.throws(() => new AnimationMgr().getCycleCount(), /abstract/);
	assert.throws(() => new WorldMapMgr().getWorldMapArray(), /abstract/);
});

test("profile aliases apply only on misses, on their own axis, and never rename the source", () => {
	const source = new Table(SAMPLE);
	const table = new Table(source.t, "sample", {
		rows: { LEGACY: "ROW2", ROW1: "ROW2", LOOP: "LOOP" },
		columns: { LABEL: "NAME", NAME: "VALUE" },
	});
	assert.equal(table.queryField("legacy", "label"), "Beta");
	assert.equal(table.queryField("row1", "NAME"), "Alpha");
	assert.equal(table.findTableValue("label", "beta"), 1);
	assert.equal(table.getColumnIndex("legacy"), TABLE_NPOS);
	assert.equal(table.getRowIndex("label"), TABLE_NPOS);
	assert.equal(table.getRowIndex("loop"), TABLE_NPOS);
	assert.equal(source.getRowIndex("legacy"), TABLE_NPOS);
	assert.equal(source.getColumnIndex("label"), TABLE_NPOS);
	assert.equal(table.getRowName(1), "ROW2");
});
