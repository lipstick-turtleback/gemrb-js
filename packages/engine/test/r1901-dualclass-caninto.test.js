// r1901 — `CanDualInto` (DualClass.py:402–434): the three gates a target class must pass, in
// upstream order — the `dualclas` matrix, the `alignmnt` matrix through the `aligns`
// conversion, then the six `abdcdsrq` ability minimums. It was a closure over the module's
// `flow` globals, so nothing could reach it; `canDualIntoClass` takes the same state as an
// argument and the `CanDualInto` wrapper still reads the globals.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { canDualIntoClass } from "../src/GUIScripts/DualClass.js";

/** A 2DA stand-in answering both name and index lookups. */
function twoDa({ rowCount = 3, rows = {} } = {}) {
	return {
		getRowCount: () => rowCount,
		getRowIndex: (name) => (name in rows ? rows[name].index : -1),
		getColumnIndex: (name) => Number(name) || 0,
		getColumnName: (i) =>
			rows.__columns?.[i] ?? `MIN_${["STR", "DEX", "CON", "INT", "WIS", "CHA"][i]}`,
		queryField: (row, col) => {
			if (typeof row === "string") return rows[row]?.cells?.[col] ?? 0;
			return rows.__byIndex?.(row, col) ?? 0;
		},
		queryFieldSigned: (row, col) => {
			if (typeof row === "string") return rows[row]?.cells?.[col] ?? 0;
			return rows.__byIndex?.(row, col) ?? 0;
		},
	};
}

/**
 * `gameData` with the four tables the law reads. `allowed` drives the dualclas matrix,
 * `alignColumn` the alignmnt column `aligns` names, `minimums` the six stat minimums.
 */
function harness({
	allowed = true,
	alignColumn = "ALIGNMENT",
	minimums = [0, 0, 0, 0, 0, 0],
	stats = {},
} = {}) {
	const dualclas = twoDa({ rows: { KIT_A: { cells: { MAGE: allowed ? 1 : 0 } } } });
	const aligns = twoDa({
		rowCount: 2,
		rows: {
			1: { cells: { 3: "0x11", 4: alignColumn } },
			2: { cells: { 3: "0x44" } },
			__byIndex: (row, col) => {
				if (col === 3) return row === 0 ? Number("0x11") : Number("0x44");
				return row === 0 ? alignColumn : "-1";
			},
		},
	});
	const alignmnt = twoDa({ rows: { MAGE: { cells: { ALIGNMENT: 1 } } } });
	const abdcdsrq = twoDa({
		rows: {
			MAGE: { index: 0, cells: {} },
			__byIndex: (row, col) => (row === 0 ? minimums[col] : 0),
		},
	});
	const tables = { dualclas, aligns, alignmnt, abdcdsrq };
	const gameData = { loadTable: (name) => tables[name] ?? null };
	// The default alignment is the extended value `aligns` row 0 carries (0x11).
	const pc = {
		getStat: (stat) => (stat === IE.IE_ALIGNMENT ? Number("0x11") : (stats[stat] ?? 30)),
	};
	return { gameData, pc, tables };
}

const state = (h, over = {}) => ({
	classes: ["MAGE"],
	kitName: "KIT_A",
	pc: h.pc,
	gameData: h.gameData,
	...over,
});

test("a class the matrix allows, in a legal alignment, with the minimums met, is allowed", () => {
	const h = harness();
	assert.equal(canDualIntoClass(0, state(h)), true);
});

test("an out-of-range index is refused before any table is read (:407–409)", () => {
	const h = harness();
	const reads = [];
	h.gameData.loadTable = (name) => {
		reads.push(name);
		return null;
	};
	assert.equal(canDualIntoClass(-1, state(h)), false);
	assert.equal(canDualIntoClass(4, state(h)), false);
	assert.deepEqual(reads, [], "the range check comes first");
});

test("the dualclas matrix is the first gate (:411–413)", () => {
	const h = harness({ allowed: false });
	assert.equal(canDualIntoClass(0, state(h)), false);
});

test("the alignment is converted through aligns' third and fifth columns (:416–421)", () => {
	// The CRE stores the extended alignment (0x11); aligns maps it to a row whose column 4
	// names the alignmnt column. A row that answers "-1" means "no such alignment".
	const h = harness();
	h.pc.getStat = (stat) => (stat === IE.IE_ALIGNMENT ? Number("0x44") : 30);
	assert.equal(canDualIntoClass(0, state(h)), false, "0x44 maps to the -1 column");

	// An alignment that matches no aligns row is refused the same way.
	h.pc.getStat = () => Number("0x99");
	assert.equal(canDualIntoClass(0, state(h)), false);
});

test("the alignmnt matrix can still refuse a legal alignment (:422–423)", () => {
	const h = harness();
	h.tables.alignmnt.queryFieldSigned = () => 0;
	assert.equal(canDualIntoClass(0, state(h)), false);
});

test("each of the six ability minimums refuses on its own (:425–433)", () => {
	for (let i = 0; i < 6; i++) {
		const minimums = [0, 0, 0, 0, 0, 0];
		minimums[i] = 31; // the actor has 30
		const h = harness({ minimums });
		assert.equal(canDualIntoClass(0, state(h)), false, `minimum ${i} refuses`);
	}
	// Exactly at the minimum is allowed (`< minimum` refuses, not `<=`).
	const h = harness({ minimums: [30, 30, 30, 30, 30, 30] });
	assert.equal(canDualIntoClass(0, state(h)), true);
});

test("the MIN_* columns resolve to the matching IE_* stat (:429–431)", () => {
	// SafeStatEval("IE_" + "MIN_WIS".slice(4)) → IE_WIS; only that stat may refuse here.
	const minimums = [0, 0, 0, 0, 20, 0];
	const h = harness({ minimums, stats: { [IE.IE_WIS]: 19 } });
	assert.equal(canDualIntoClass(0, state(h)), false, "WIS 19 < the MIN_WIS minimum of 20");
	h.pc.getStat = (stat) =>
		stat === IE.IE_ALIGNMENT ? Number("0x11") : stat === IE.IE_WIS ? 20 : 30;
	assert.equal(canDualIntoClass(0, state(h)), true);
});

test("a missing abdcdsrq row skips the minimums rather than refusing (:426)", () => {
	const h = harness();
	h.tables.abdcdsrq.getRowIndex = () => -1;
	assert.equal(canDualIntoClass(0, state(h)), true);
});
