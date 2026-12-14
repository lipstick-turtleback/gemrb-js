// SPDX-License-Identifier: GPL-2.0-or-later
// The second half of characters/character-creation.md: starting XP and its campaign
// branches (GUICG2.py:140–172), the XPLEVEL level law (LUCommon.py:250–260), THAC0
// (:262–295), lore (:297–327), HP (hpclass rows, :331–455) and starting gold
// (CharGenEnd.py:56–71). Vectors are computed by hand from the cells below.
import assert from "node:assert/strict";
import test from "node:test";
import {
	getLevelFromExp,
	getStartingXP,
	hpTableGain,
	setupLore,
	setupThaco,
	startingGold,
} from "../../../packages/engine/src/core/CharGen.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

/** A 2DA-shaped table over a literal matrix; an unknown row or column reads 0. */
function table(rowNames, columnNames, values) {
	const cell = (row, column) => {
		const r = typeof row === "number" ? row : rowNames.indexOf(row);
		const c = typeof column === "number" ? column : columnNames.indexOf(column);
		if (r < 0 || r >= rowNames.length || c < 0 || c >= columnNames.length) return 0;
		return values[r][c];
	};
	return {
		getRowCount: () => rowNames.length,
		getColumnCount: () => columnNames.length,
		getRowIndex: (name) => rowNames.indexOf(name),
		getRowName: (row) => rowNames[row],
		queryField: cell,
		queryFieldSigned: cell,
	};
}

const cols = (count) => Array.from({ length: count }, (_, i) => String(i));
const data = (tables) => ({
	loadTable: (ref, optional) => {
		const found = tables[ref.toLowerCase()];
		if (!found && !optional) throw new Error(`missing table ${ref}`);
		return found ?? null;
	},
});

const actor = (base = {}) => {
	const stats = { [IE.IE_TOHIT]: 20, [IE.IE_LORE]: 0, ...base };
	const writes = [];
	return {
		stats,
		writes,
		getBase: (id) => stats[id] ?? 0,
		getStat: (id) => stats[id] ?? 0,
		setBase: (id, value) => {
			writes.push([id, value]);
			stats[id] = value;
		},
		ToHit: {
			SetBase: (value) => {
				writes.push([IE.IE_TOHIT, value]);
				stats[IE.IE_TOHIT] = value;
			},
		},
	};
};

test("a class level is the first XPLEVEL threshold above the XP, capped by the table", () => {
	const xplevel = data({
		xplevel: table(["FIGHTER"], cols(4), [[0, 2000, 4000, 8000]]),
	});
	assert.equal(getLevelFromExp(xplevel, "FIGHTER", 0), 1);
	assert.equal(getLevelFromExp(xplevel, "FIGHTER", 1999), 1);
	assert.equal(getLevelFromExp(xplevel, "FIGHTER", 2000), 2); // equality reaches the next level
	assert.equal(getLevelFromExp(xplevel, "FIGHTER", 3999), 2);
	assert.equal(getLevelFromExp(xplevel, "FIGHTER", 4000), 3);
	assert.equal(getLevelFromExp(xplevel, "FIGHTER", 8000), 4);
	assert.equal(getLevelFromExp(xplevel, "FIGHTER", 10 ** 9), 4); // the table cap
	assert.equal(getLevelFromExp(xplevel, "MAGE", 0), 4); // unknown row: the cap, LUCommon.py:250–260
});

test("starting XP follows the campaign branch, with barbarians reading the fighter row", () => {
	const clskills = data({
		clskills: table(
			["FIGHTER", "BARBARIAN", "MAGE"],
			["STARTXP", "STARTXP2"],
			[
				[89000, 250000],
				[1, 2],
				[0, 0],
			],
		),
	});
	assert.equal(getStartingXP(clskills, "FIGHTER"), 89000);
	assert.equal(getStartingXP(clskills, "FIGHTER", { isTOB: true }), 250000);
	assert.equal(getStartingXP(clskills, "FIGHTER", { isBGT: true }), 0);
	assert.equal(getStartingXP(clskills, "FIGHTER", { hasCA: true }), 100);
	assert.equal(getStartingXP(clskills, "FIGHTER", { isTOB: true, isBGT: true }), 250000);
	assert.equal(getStartingXP(clskills, "BARBARIAN"), 89000); // GUICG2.py:141–142
	assert.throws(() => getStartingXP(clskills, "MONK"), /Unknown class in clskills/);
});

test("THAC0 keeps the lowest class value at level-1 columns, capped to the table", () => {
	const thac0 = data({
		thac0: table(
			["FIGHTER", "MAGE"],
			["1", "2", "3"],
			[
				[20, 19, 18],
				[20, 20, 20],
			],
		),
	});
	const best = actor();
	setupThaco(best, thac0, {}, [
		{ name: "MAGE", level: 2, diff: 0 },
		{ name: "FIGHTER", level: 2, diff: 0 },
	]);
	assert.deepEqual(best.writes, [[IE.IE_TOHIT, 19]]);
	const capped = actor();
	setupThaco(capped, thac0, {}, [{ name: "FIGHTER", level: 9, diff: 0 }]);
	assert.deepEqual(capped.writes, [[IE.IE_TOHIT, 18]]);
	const worse = actor({ [IE.IE_TOHIT]: 10 });
	setupThaco(worse, thac0, {}, [{ name: "FIGHTER", level: 3, diff: 0 }]);
	assert.deepEqual(worse.writes, []); // 18 is not better than 10, so nothing is written
});

test("lore is RATE times gained levels, summed, with the sorcerer and monk rows swapped", () => {
	const lore = data({
		lore: table(["FIGHTER", "MAGE", "CLERIC"], ["RATE"], [[1], [3], [2]]),
	});
	const multi = actor({ [IE.IE_LORE]: 5 });
	setupLore(multi, lore, {}, [
		{ name: "FIGHTER", level: 3, diff: 3 },
		{ name: "MAGE", level: 2, diff: 2 },
	]);
	assert.equal(multi.stats[IE.IE_LORE], 5 + 3 * 1 + 2 * 3);
	const sorcerer = actor();
	setupLore(sorcerer, lore, {}, [{ name: "SORCERER", level: 2, diff: 2 }]);
	assert.equal(sorcerer.stats[IE.IE_LORE], 6);
	const monk = actor();
	setupLore(monk, lore, {}, [{ name: "MONK", level: 4, diff: 4 }]);
	assert.equal(monk.stats[IE.IE_LORE], 8);
});

test("starting gold is a class roll times its multiplier, with monk and sorcerer substituted", () => {
	const gold = data({
		strtgold: table(
			["FIGHTER", "MONK", "SORCERER", "MAGE"],
			["ROLLS", "SIDES", "MODIFIER", "MULTIPLIER"],
			[
				[2, 1, 5, 10], // 2d1 + 5 = 7, times 10
				[0, 0, 0, 0],
				[0, 0, 0, 0],
				[0, 0, 4, 5], // 0 dice + 4, times 5
			],
		),
	});
	const tables = { id2ClassName: { 0: "FIGHTER", 7: "MONK", 10: "SORCERER" } };
	assert.equal(startingGold(actor({ [IE.IE_CLASS]: 0 }), gold, tables), 70);
	assert.equal(startingGold(actor({ [IE.IE_CLASS]: 7 }), gold, tables), 70); // monk → fighter
	assert.equal(startingGold(actor({ [IE.IE_CLASS]: 10 }), gold, tables), 20); // sorcerer → mage
	assert.equal(startingGold(actor({ [IE.IE_CLASS]: 0 }), data({}), tables), 0);
});

test("HP gain uses the maximum branch, divides by the class count and keeps 1 per level", () => {
	const hpclass = table(["FIGHTER", "MAGE"], ["TABLE"], [["HPWAR"], ["HPWIZ"]]);
	// hpclass rows are level-1, so a level-N character reads rows 0..N-1.
	const rows = (sides) => table([0, 1, 2, 3], cols(3), Array(4).fill([sides, 1, 0]));
	const gain = (width, divisor, rowsOf = rows(10)) =>
		hpTableGain({
			hpclass,
			loadHpTable: (name) => (name === "HPWIZ" ? rows(4) : rowsOf),
			rows: Array.from({ length: width }, (_, i) => ({
				row: i ? "MAGE" : "FIGHTER",
				level: 3,
				diff: 3,
			})),
			divisor,
		});
	assert.equal(gain(1, 1), 30); // 3 x (1x10 + 0), the maximum-HP branch
	assert.equal(gain(2, 2), 21); // 3 x 5 + 3 x 2, each divided and rounded half up
	// Past the last table row the table wins: a level-9 character still gains 3 x 10.
	assert.equal(
		hpTableGain({
			hpclass,
			loadHpTable: () => rows(10),
			rows: [{ row: "FIGHTER", level: 9, diff: 9 }],
		}),
		30,
	);
	assert.equal(gain(1, 2, rows(9)), 15); // 3 x trunc(9 / 2 + 0.5)
	assert.equal(gain(1, 1, rows(0)), 3); // never less than one point per level, LUCommon.py:449
});
