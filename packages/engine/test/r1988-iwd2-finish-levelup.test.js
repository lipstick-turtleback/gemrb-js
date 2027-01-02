// SPDX-License-Identifier: GPL-2.0-or-later
// r1988 — iwd2/GUIREC.py:1428–1489, FinishLevelUp: the end of the level-up chain.

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import {
	getCommonTables,
	loadCommonTables,
	resetCommonTables,
} from "../src/GUIScripts/CommonTables.js";
import { finishLevelUp } from "../src/GUIScripts/iwd2/GUIREC.js";
import { LEVELS } from "../src/GUIScripts/iwd2/IDLUCommon.js";

/* ---------------------------------------------------------------- fixtures */

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push({ level: m.level, message: m.message ?? "" });
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
		return lines;
	} finally {
		setMainLogLevel(previous);
	}
}

function table(columns, rowsByName) {
	const names = Object.keys(rowsByName);
	const stub = {
		columns,
		getRowCount: () => names.length,
		getColumnCount: () => columns.length,
		getRowName: (i) => names[i] ?? null,
		getRowIndex: (name) => names.indexOf(String(name)),
		getColumnIndex: (name) => columns.indexOf(String(name)),
		queryField: (row, col) => {
			const key = typeof row === "number" ? names[row] : String(row);
			const values = rowsByName[key];
			if (!values) return "";
			const name = typeof col === "number" ? columns[col] : String(col);
			const value = values[name];
			return value === undefined ? "" : String(value);
		},
		queryFieldSigned: (row, col) => Number(stub.queryField(row, col)) || 0,
		queryFieldUnsigned: (row, col) => Number(stub.queryField(row, col)) >>> 0,
		findTableValue: (col, value, start = 0) => {
			for (let i = start; i < names.length; i++) {
				if (String(rowsByName[names[i]][col]) === String(value)) return i;
			}
			return -1;
		},
	};
	return stub;
}

const PRIMARIES = [
	"BARBARIAN",
	"BARD",
	"CLERIC",
	"DRUID",
	"FIGHTER",
	"MONK",
	"PALADIN",
	"RANGER",
	"ROGUE",
	"SORCERER",
	"WIZARD",
];

/** classes.2da with a BAB table name per class (TOHIT) — everything else at zero. */
function classesTable({ tohit = "babs" } = {}) {
	const rows = {};
	PRIMARIES.forEach((name, i) => {
		rows[name] = {
			CLASS: 7,
			CLASSID: i,
			LOWER: 900 + i,
			DESCSTR: 950 + i,
			SAVE: "saves",
			TOHIT: tohit,
		};
	});
	rows["PALADINKIT"] = { CLASS: 6, CLASSID: 4, LOWER: 700, DESCSTR: 750 };
	return table(["CLASS", "CLASSID", "LOWER", "DESCSTR", "SAVE", "TOHIT"], rows);
}

function installTables({ tohit = "babs" } = {}) {
	resetCommonTables();
	loadCommonTables({
		gameType: "iwd2",
		hasResource: () => false,
		loadTable: (name) => {
			if (name === "classes") return classesTable({ tohit });
			if (name === "racetext") {
				return table(["ID", "LOWER", "ECL", "FAVORED_CLASS"], {
					HUMAN: { ID: 5, LOWER: 800, ECL: 0, FAVORED_CLASS: -1 },
				});
			}
			if (name === "xplevel") {
				const rows = {};
				for (const c of PRIMARIES) rows[c] = { 1: 0, 2: 2000, 3: 4000, 4: 8000 };
				return table(["0", "1", "2", "3", "4"], rows);
			}
			return table(["X"], { ROW: { X: 0 } });
		},
	});
	return getCommonTables();
}

const STR = {};

/**
 * The GemRB facade. `stats` are the read-back values, `base` the `GetPlayerStat(…, 1)` values;
 * every write lands in `writes` so the assertions can read the arithmetic.
 */
function fakeSvc({ stats = {}, base = {}, tables = {}, vars = {}, pc = null } = {}) {
	const writes = [];
	const varMap = new Map(Object.entries(vars));
	// setupHP reads the actor's own stats, base and modified
	const actor = pc ?? {
		Tag: "PC",
		getStat: (stat) => stats[stat] ?? 0,
		getBase: (stat) => base[stat] ?? 0,
		// SetupHP writes through setCreatureStat, which needs the actor's write path
		setBase: (stat, value) => {
			base[stat] = value;
		},
		setBaseNoPCF: (stat, value) => {
			base[stat] = value;
		},
		createDerivedStats: () => {},
		applyExtraSettings: () => {},
		hasVisibleHP: () => true,
		AC: { SetNatural: () => {} },
		ToHit: { SetBase: () => {} },
	};
	const svc = {
		pc: actor,
		writes,
		varMap,
		GetVar: (name) => varMap.get(name) ?? null,
		SetVar: (name, value) => varMap.set(name, value),
		GetString: (ref) => STR[ref] ?? `str${ref}`,
		GetPlayerStat: (who, stat, b = 0) => (b ? (base[stat] ?? 0) : (stats[stat] ?? 0)),
		getPlayerStat: (who, stat, b = 0) => (b ? (base[stat] ?? 0) : (stats[stat] ?? 0)),
		SetPlayerStat: (who, stat, value) => {
			writes.push([stat, value]);
		},
		GameGetSelectedPCSingle: () => actor,
		LoadTable: (name) => tables[name] ?? null,
		loadTable: (name) => tables[name] ?? null,
	};
	return svc;
}

/** One level-up: PALADIN (classes row 6, CLASSID 6), one level, a HUMAN behind it. */
function levelUpSvc(over = {}) {
	const vars = {
		LUKit: 0,
		LUClass: 6,
		LevelDiff: 1,
		...over.vars,
	};
	return fakeSvc({
		vars,
		stats: { [IE.IE_RACE]: 5, [IE.IE_SUBRACE]: 0, ...over.stats },
		base: over.base ?? {},
		tables: {
			raceflag: table(["MAGICRES"], { HUMAN: { MAGICRES: 2 } }),
			babs: table(["BASE_ATTACK"], {
				0: { BASE_ATTACK: 0 },
				1: { BASE_ATTACK: 1 },
				2: { BASE_ATTACK: 2 },
				3: { BASE_ATTACK: 3 },
				4: { BASE_ATTACK: 4 },
			}),
			saves: table(["0", "1", "2"], {
				0: { 0: 0, 1: 0, 2: 0 },
				1: { 0: 1, 1: 0, 2: 0 },
				2: { 0: 1, 1: 1, 2: 0 },
				3: { 0: 2, 1: 1, 2: 1 },
			}),
			clssrsmd: table(["FIRE"], { PALADIN: { FIRE: 5 } }),
			...over.tables,
		},
	});
}

/* ----------------------------------------------------------- FinishLevelUp */

test("GUIREC.py:1449–1454 — racial spell resistance grows with the level difference", () => {
	installTables();
	const svc = levelUpSvc({
		base: { [IE.IE_RESISTMAGIC]: 10 },
		stats: { [IE.IE_CLASSLEVELSUM]: 6 },
	});
	finishLevelUp(svc);
	const write = svc.writes.find(([stat]) => stat === IE.IE_RESISTMAGIC);
	assert.deepEqual(write, [IE.IE_RESISTMAGIC, 10 + 1 * 2], "base 10 + LevelDiff 1 × MAGICRES 2");
});

test("GUIREC.py:1467–1477 — the base attack is moved by the table delta and the class level raised", () => {
	installTables();
	const levelStat = LEVELS[6]; // PALADIN
	const svc = levelUpSvc({
		stats: { [IE.IE_CLASSLEVELSUM]: 6 },
		base: {
			[levelStat]: 2, // old level 2
			[IE.IE_TOHIT]: 1, // current BAB
		},
	});
	finishLevelUp(svc);
	const tohit = svc.writes.find(([stat]) => stat === IE.IE_TOHIT);
	assert.deepEqual(tohit, [IE.IE_TOHIT, 1 + 3 - 2], "current + new(3) − old(2)");
	const level = svc.writes.find(([stat]) => stat === levelStat);
	assert.deepEqual(level, [levelStat, 3], "old 2 + LevelDiff 1");
});

test("LUFRESH-1 — the hero is counted anew once, after the new level is written", () => {
	installTables();
	const svc = levelUpSvc({ stats: { [IE.IE_CLASSLEVELSUM]: 6 } });
	const written = [];
	svc.pc.refreshEffects = () => written.push(svc.writes.some(([stat]) => stat === LEVELS[6]));
	captureLogs(() => finishLevelUp(svc)); // no record window here, which is reported
	assert.deepEqual(written, [true]);
});

test("GUIREC.py:1456–1465 — a new class also gets its clssrsmd resistances", () => {
	installTables();
	const svc = levelUpSvc({
		stats: { [IE.IE_CLASSLEVELSUM]: 0 },
		base: { [LEVELS[6]]: 0 }, // the class is new to the actor
	});
	finishLevelUp(svc);
	// AddResistances reads the kit/class row out of clssrsmd and adds it to the base stat
	assert.ok(
		svc.writes.some(([stat, value]) => stat === IE.IE_RESISTFIRE && value === 5),
		`the class's fire resistance was applied: ${JSON.stringify(svc.writes)}`,
	);
});

test("GUIREC.py:1456–1465 — an existing class level skips the resistances", () => {
	installTables();
	const svc = levelUpSvc({
		stats: { [IE.IE_CLASSLEVELSUM]: 6 },
		base: { [LEVELS[6]]: 4 },
	});
	finishLevelUp(svc);
	assert.equal(
		svc.writes.some(([stat]) => stat === IE.IE_RESISTFIRE),
		false,
		"no new class, no clssrsmd row",
	);
});

test("GUIREC.py:1480–1482 — the chain's flags go home and the record repaints", () => {
	installTables();
	const svc = levelUpSvc({ stats: { [IE.IE_CLASSLEVELSUM]: 6 } });
	// no record window in this stub: the repaint is reported, not silently skipped
	const lines = captureLogs(() => finishLevelUp(svc));
	assert.equal(svc.varMap.get("LevelDiff"), 0, ":1480");
	assert.equal(svc.varMap.get("LUClass"), null, ":1481");
	assert.equal(svc.varMap.get("LUKit"), 0, ":1482");
	assert.ok(
		lines.some((l) => l.message.includes("no record window to repaint")),
		`got ${JSON.stringify(lines.map((l) => l.message))}`,
	);
});

test("GUIREC.py:1432–1434 — no selected PC and a missing raceflag are reported", () => {
	installTables();
	const noPc = levelUpSvc({ stats: { [IE.IE_CLASSLEVELSUM]: 6 } });
	noPc.GameGetSelectedPCSingle = () => null;
	const lines = captureLogs(() => finishLevelUp(noPc));
	assert.ok(
		lines.some((l) => l.message.includes("FinishLevelUp: no selected PC")),
		`got ${JSON.stringify(lines.map((l) => l.message))}`,
	);
	assert.equal(noPc.writes.length, 0, "nothing was written without an actor");

	const noRaceflag = levelUpSvc({
		stats: { [IE.IE_CLASSLEVELSUM]: 6 },
		tables: { raceflag: null, clssrsmd: table(["FIRE"], { PALADIN: { FIRE: 5 } }) },
	});
	const raceLines = captureLogs(() => finishLevelUp(noRaceflag));
	assert.ok(
		raceLines.some((l) => l.message.includes("FinishLevelUp: raceflag is missing")),
		`got ${JSON.stringify(raceLines.map((l) => l.message))}`,
	);
});

test("GUIREC.py:1467–1484 — a missing BAB table is reported and the class level still lands", () => {
	installTables({ tohit: "nothere" });
	const svc = levelUpSvc({
		stats: { [IE.IE_CLASSLEVELSUM]: 6 },
		base: { [LEVELS[6]]: 2 },
	});
	const lines = captureLogs(() => finishLevelUp(svc));
	assert.ok(
		lines.some((l) => l.message.includes("the BAB table (nothere) is missing")),
		`got ${JSON.stringify(lines.map((l) => l.message))}`,
	);
	// W18-S6-09: upstream hoists `newLevel` and writes the class level outside the BAB
	// `else` arm (iwd2/GUIREC.py:1473–1482), so a missing TOHIT table loses only the
	// THAC0 write — the level itself still lands. The old pin asserted the opposite
	// (the pre-fix nesting), which is exactly what the row reported.
	assert.equal(
		svc.writes.some(([stat]) => stat === LEVELS[6]),
		true,
		"the class level is written even when the BAB table is missing",
	);
});
