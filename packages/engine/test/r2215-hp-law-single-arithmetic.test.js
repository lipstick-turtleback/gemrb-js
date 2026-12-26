// SPDX-License-Identifier: GPL-2.0-or-later
// r2215 — one arithmetic for SetupHP (R21-HP-01) and IWD2's divisor of 1 (R21-HP-02).
//
// `core/CharGen.js hpTableGain` is now the only implementation of LUCommon.py:408–452: the
// per-class level range, the hpclass→hp-table hop, the dice, the CON minimum roll, the
// multiclass division (half up, at least 1 HP per level) and IWD2's `divisor = 1`
// (`:390–394`). `core/CharGen.js setupHP` (the LevelUp facade) and `GUIScripts/LUCommon.js
// setupHP` (the authored chargen/level-up pages) both hand it their resolved class rows.
//
// The first suite pins the arithmetic itself with fakes (no game data); the second pins the
// two callers' placement of the pieces they still own — the divisor — because that is where
// the copies had drifted: the facade divided IWD2 HP by the class count, upstream divides by 1.
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { seedInstance } from "@gemrb-js/formats/core/RNG.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { hpTableGain, setupHP } from "../src/core/CharGen.js";
import { Actor } from "../src/core/Scriptable/Actor.js";

/** Capture the engine log while `fn` runs (rule 12: refusals must be visible). */
function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({ writeLogMessage: (m) => lines.push(`${m.level}: ${m.message}`), flush() {} });
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
		return lines;
	} finally {
		setMainLogLevel(previous);
		toggleLogging(false, true);
	}
}

/** An hp table stub: one row per level, `[sides, rolls, bonus]` (LUCommon.py:426–428). */
function hpTable(rows) {
	return {
		getRowCount: () => rows.length,
		queryFieldSigned: (row, col) => rows[row]?.[col] ?? 0,
	};
}

/** hpclass.2da: class row name → the hp table's resource name. */
function hpclass(byClass) {
	return { queryField: (row, col) => (col === "TABLE" ? (byClass[row] ?? "") : "") };
}

const gain = (opts) => hpTableGain({ owner: "test", loadHpTable: () => null, ...opts });

test("hpTableGain: the max-HP branch adds rolls*sides+bonus per gained level", () => {
	const table = hpTable([
		[10, 1, 0],
		[10, 1, 0],
		[10, 1, 2],
		[10, 1, 0],
	]);
	const gained = gain({
		hpclass: hpclass({ FIGHTER: "hp_fighter" }),
		loadHpTable: () => table,
		rows: [{ row: "FIGHTER", level: 3, diff: 3 }],
		minRoll: 1,
		difficulty: 1, // below core: never rolls
		maximumHP: false,
		divisor: 1,
	});
	assert.equal(gained, 10 + 10 + 12);
});

test("hpTableGain: the level range clamps to the table and never walks past it", () => {
	const table = hpTable([
		[10, 1, 0],
		[10, 1, 0],
	]);
	// level 99 with a diff of 99 → Low clamps to 0, Hi to MaxLevel (rowCount-1 = 1)
	const atTableEnd = gain({
		hpclass: hpclass({ FIGHTER: "hp_fighter" }),
		loadHpTable: () => table,
		rows: [{ row: "FIGHTER", level: 99, diff: 99 }],
		minRoll: 0,
		difficulty: 1,
		maximumHP: false,
		divisor: 1,
	});
	assert.equal(atTableEnd, 10, "only row 0 was read");
	// a negative diff asks for a non-advancing range: nothing is gained (and it terminates)
	assert.equal(
		gain({
			hpclass: hpclass({ FIGHTER: "hp_fighter" }),
			loadHpTable: () => table,
			rows: [{ row: "FIGHTER", level: 2, diff: -5 }],
			minRoll: 0,
			difficulty: 1,
			maximumHP: false,
			divisor: 1,
		}),
		0,
	);
});

test("hpTableGain: a level with no die (rolls 0) still grants at least 1 hp", () => {
	const gained = gain({
		hpclass: hpclass({ FIGHTER: "hp_fighter" }),
		loadHpTable: () =>
			hpTable([
				[0, 0, 0],
				[0, 0, 0],
			]),
		rows: [{ row: "FIGHTER", level: 1, diff: 1 }],
		minRoll: 0,
		difficulty: 1,
		maximumHP: false,
		divisor: 1,
	});
	assert.equal(gained, 1, "LUCommon.py:449 — ensure at least 1 hp");
});

test("hpTableGain: the divisor is upstream's NumClasses, and 1 on IWD2 (:390–394)", () => {
	const twoClasses = [
		{ row: "FIGHTER", level: 1, diff: 1 },
		{ row: "CLERIC", level: 1, diff: 1 },
	];
	const shared = {
		hpclass: hpclass({ FIGHTER: "hp_fighter", CLERIC: "hp_cleric" }),
		loadHpTable: () =>
			hpTable([
				[10, 1, 0],
				[10, 1, 0],
			]),
		rows: twoClasses,
		minRoll: 0,
		difficulty: 1,
		maximumHP: false,
	};
	assert.equal(gain({ ...shared, divisor: 2 }), 10, "10/2 + 10/2");
	assert.equal(gain({ ...shared, divisor: 1 }), 20, "IWD2 keeps every class's own die");
});

test("hpTableGain: a zero or missing class count is reported and treated as one", () => {
	const lines = captureLogs(() =>
		gain({
			hpclass: hpclass({ FIGHTER: "hp_fighter" }),
			loadHpTable: () =>
				hpTable([
					[10, 1, 0],
					[10, 1, 0],
				]),
			rows: [{ row: "FIGHTER", level: 1, diff: 1 }],
			minRoll: 0,
			difficulty: 1,
			maximumHP: false,
			divisor: 0,
		}),
	);
	assert.ok(
		lines.some((l) => l.includes("divisor 0 is not a class count")),
		"rule 12: the refusal names the divisor",
	);
	assert.ok(Number.isFinite(lines.length));
});

test("hpTableGain: a missing hpclass or hp table is logged and skipped, not thrown", () => {
	const noHpclass = captureLogs(() =>
		gain({ hpclass: null, loadHpTable: () => null, rows: [{ row: "X", level: 1, diff: 1 }] }),
	);
	assert.ok(noHpclass.some((l) => l.includes("hpclass is unavailable")));

	// one class' table is missing, the other still contributes
	const partial = captureLogs(() => {
		const gained = gain({
			hpclass: hpclass({ FIGHTER: "hp_fighter", CLERIC: "hp_cleric" }),
			loadHpTable: (name) =>
				name === "hp_fighter"
					? hpTable([
							[10, 1, 0],
							[10, 1, 0],
						])
					: null,
			rows: [
				{ row: "CLERIC", level: 1, diff: 1 },
				{ row: "FIGHTER", level: 1, diff: 1 },
			],
			minRoll: 0,
			difficulty: 1,
			maximumHP: false,
			divisor: 1,
		});
		assert.equal(gained, 10);
	});
	assert.ok(partial.some((l) => l.includes("table hp_cleric is unavailable")));
});

test("hpTableGain: difficulty 3 without Maximum HP rolls, and CON sets the floor", () => {
	const roll = () => {
		seedInstance(1234);
		return gain({
			hpclass: hpclass({ FIGHTER: "hp_fighter" }),
			loadHpTable: () =>
				hpTable([
					[10, 1, 0],
					[10, 1, 0],
					[10, 1, 0],
					[10, 1, 0],
					[10, 1, 0],
				]),
			rows: [{ row: "FIGHTER", level: 5, diff: 4 }],
			minRoll: 8, // a constitution minimum above the low end of the die
			difficulty: 3,
			maximumHP: false,
			divisor: 1,
		});
	};
	const rolled = roll();
	// three gained levels (range(1, 4) — Hi is exclusive), each a d10 lifted to at least the
	// CON 8 floor → 24..30; a bare d10 can never reach 24 (its max is 10 per level)
	assert.ok(rolled >= 24 && rolled <= 30, `CON 8 floor held over three levels, rolled ${rolled}`);
	// BG1 chargen (LowLevel 0) never rolls (:435–436)
	assert.equal(
		gain({
			hpclass: hpclass({ FIGHTER: "hp_fighter" }),
			loadHpTable: () =>
				hpTable([
					[10, 1, 0],
					[10, 1, 0],
				]),
			rows: [{ row: "FIGHTER", level: 1, diff: 1 }],
			minRoll: 0,
			difficulty: 3,
			maximumHP: false,
			isBG1: true,
			divisor: 1,
		}),
		10,
	);
});

/* ------------------------------------------------ the two callers' divisor */

function makeGameData() {
	const table = hpTable([
		[10, 1, 0],
		[10, 1, 0],
	]);
	void table;
	return {
		loadTable: (name) => {
			if (name === "hpclass") return hpclass({ FIGHTER: "hp_fighter", CLERIC: "hp_cleric" });
			if (name === "hpconbon") return { queryFieldSigned: () => 1 };
			if (name === "classes") return null;
			if (name === "hp_fighter" || name === "hp_cleric") return table;
			return null;
		},
	};
}

test("setupHP: IWD2 keeps each class's own die, a multiclass divides (R21-HP-02)", () => {
	const actor = new Actor();
	const classes = [
		{ name: "FIGHTER", level: 1, diff: 1 },
		{ name: "CLERIC", level: 1, diff: 1 },
	];
	const opts = {
		getVar: () => 0,
		classes,
		difficulty: 1,
		maximumHP: true,
		isAnyEE: false,
		isBG1: false,
	};
	const bg2 = setupHP(new Actor(), makeGameData(), null, opts);
	const iwd2 = setupHP(actor, makeGameData(), null, { ...opts, isIWD2: true });
	assert.equal(bg2, 10, "BG2 multi: 10/2 + 10/2");
	assert.equal(iwd2, 20, "IWD2: divisor 1 (LUCommon.py:390–394)");
	assert.equal(actor.getBase(IE.IE_MAXHITPOINTS), 20, "the write follows the arithmetic");
});

test("setupHP: an EE kit resolves its hpclass row without the className2ID map", () => {
	// R21-HP-01 recorded `Cannot read properties of null (reading 'id2ClassName')` when a caller
	// omitted `tables`. The class id now falls back to classes.2da's CLASSID column, so the EE
	// kit arm (LUCommon.py:389–404) still picks the kit's own hp table.
	const kitIndex = 3;
	const actor = new Actor();
	actor.BaseStats[IE.IE_KIT] = 0x4000 | kitIndex;
	actor.Modified[IE.IE_KIT] = 0x4000 | kitIndex;

	const kitList = {
		findTableValue: () => kitIndex,
		getRowName: (i) => (i === kitIndex ? "DWARVEN_DEFENDER" : "NONE"),
		queryField: (_row, col) => (col === "ROWNAME" ? "DWARVEN_DEFENDER" : ""),
		queryFieldSigned: (_row, col) => (col === "CLASS" ? 2 : 0),
	};
	const classesTable = {
		getRowIndex: (name) => (name === "FIGHTER" ? 0 : -1),
		getRowName: (i) => (i === 0 ? "FIGHTER" : null),
		queryFieldSigned: (row, col) => ((row === 0 || row === "FIGHTER") && col === "CLASSID" ? 2 : 0),
	};
	const gameData = {
		loadTable: (name) => {
			if (name === "hpclass")
				return hpclass({ FIGHTER: "hp_fighter", DWARVEN_DEFENDER: "hp_barb" });
			if (name === "hpconbon") return { queryFieldSigned: () => 1 };
			if (name === "kitlist") return kitList;
			if (name === "classes") return classesTable;
			if (name === "hp_fighter")
				return hpTable([
					[10, 1, 0],
					[10, 1, 0],
				]);
			if (name === "hp_barb")
				return hpTable([
					[12, 1, 0],
					[12, 1, 0],
				]);
			return null;
		},
	};
	const gained = setupHP(actor, gameData, null, {
		getVar: () => 0,
		difficulty: 1,
		maximumHP: true,
		classes: [{ name: "FIGHTER", level: 1, diff: 1 }],
		isAnyEE: true,
	});
	assert.equal(gained, 12, "the kit's d12 row, not the fighter's d10");
});
