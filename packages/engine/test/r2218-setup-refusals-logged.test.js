// r2218 — the Setup* family's refusals are logged (rule 12).
//
// `GUIScripts/LUCommon.js` ports `SetupSavingThrows`/`SetupThaco`/`SetupLore`/`SetupHP`, and each has
// early returns upstream takes silently: a class level array shorter than the class count, a missing
// thac0/lore/save table, levels and level diffs that disagree, a dual class that has not passed its
// old level. A player sees those as "level-up did nothing"; a bare `return;` left the dev console
// empty, which is the failure mode rule 12 exists for. Every one of them now names the reason and the
// numbers, marked as a port addition in the code.
//
// Fakes only — no game data — so the pin runs in the default suite.
// SPDX-License-Identifier: GPL-2.0-or-later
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
import { setupHP, setupLore, setupSavingThrows, setupThaco } from "../src/GUIScripts/LUCommon.js";

/** Run `fn` with the engine log captured (rule 12: every refusal must be visible). */
function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({ writeLogMessage: (m) => lines.push(String(m.message ?? "")), flush() {} });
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

/** A table stub in the shape the port's Table reads (rows by name, values by column name). */
function table(columns, rowsByName) {
	const names = Object.keys(rowsByName);
	const stub = {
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

/** The smallest common-tables set the Setup* family touches. */
function installTables({ withThaco = true } = {}) {
	resetCommonTables();
	const classes = table(["MULTI", "SAVE", "CLASSID", "SAVEBONUS"], {
		FIGHTER: { MULTI: 0, SAVE: "SAVEWAR", CLASSID: 2 },
	});
	const clskills = table(["SAVEBONUS", "ABILITIES"], { FIGHTER: { SAVEBONUS: 0, ABILITIES: "*" } });
	const racetext = table(["ID"], { HUMAN: { ID: 5 } });
	const racedata = table(["SAVE"], { HUMAN: { SAVE: "-1" } });
	const xplevel = table(["0", "1", "2"], { FIGHTER: { 1: 0, 2: 2000 } });
	const empty = table(["X"], { ROW: { X: 0 } });
	const tables = {
		classes,
		clskills,
		racetext,
		racedata,
		xplevel,
		strmod: empty,
		strmodex: empty,
		spldisp: empty,
		itemtype: empty,
		ability: empty,
		THAC0: withThaco ? table(["1", "2", "3", "4", "5", "6"], { FIGHTER: { 3: 16 } }) : null,
	};
	loadCommonTables({
		gameType: "bg2ee",
		hasResource: () => false,
		loadTable: (n) => tables[n] ?? null,
	});
	return tables;
}

/** A one-class actor; `getBase`/`getStat` share the store so a write is observable. */
function actor({ classId = 2, level = 5, kit = 0 } = {}) {
	const base = { [IE.IE_CLASS]: classId, [IE.IE_LEVEL]: level, [IE.IE_KIT]: kit, [IE.IE_CON]: 16 };
	const writes = [];
	return {
		writes,
		getStat: (s) => base[s] ?? 0,
		getBase: (s) => base[s] ?? 0,
		setBase: (s, v) => {
			base[s] = v;
			writes.push([s, v]);
		},
		setBaseNoPCF: (s, v) => {
			base[s] = v;
		},
	};
}

const svc = (vars = {}) => ({
	gameType: "bg2ee",
	getVar: (name) => vars[name] ?? 0,
	loadTable: (name) => getCommonTables()?.[name] ?? null,
	hasResource: () => false,
});

test("SetupThaco: a missing THAC0 table is reported, and nothing is written", () => {
	installTables({ withThaco: false });
	const pc = actor();
	const lines = captureLogs(() => setupThaco(pc, svc(), [6]));
	assert.ok(
		lines.some((l) => l.includes("SetupThaco") && l.includes("THAC0 table is unavailable")),
	);
	assert.equal(pc.writes.length, 0);
	resetCommonTables();
});

test("SetupLore: a missing lore table is reported, and nothing is written", () => {
	installTables();
	const pc = actor();
	const lines = captureLogs(() => setupLore(pc, svc(), [1]));
	assert.ok(lines.some((l) => l.includes("SetupLore") && l.includes("lore table is unavailable")));
	assert.equal(pc.writes.length, 0);
	resetCommonTables();
});

test("SetupSavingThrows: a missing class save table is reported, and nothing is written", () => {
	installTables();
	const pc = actor();
	const brokenSvc = { ...svc(), loadTable: (name) => (name === "SAVEWAR" ? null : null) };
	const lines = captureLogs(() => setupSavingThrows(pc, brokenSvc));
	assert.ok(
		lines.some((l) => l.includes("SetupSavingThrows") && l.includes("save table is unavailable")),
	);
	assert.equal(pc.writes.length, 0);
	resetCommonTables();
});

test("SetupHP: levels and level diffs that disagree are reported, and nothing is written", () => {
	installTables();
	const pc = actor();
	// two levels, one diff: upstream returns silently, the port says why
	const lines = captureLogs(() => setupHP(pc, svc(), [5, 5], [1]));
	assert.ok(lines.some((l) => l.includes("SetupHP") && l.includes("disagree")));
	assert.equal(pc.writes.length, 0);
	resetCommonTables();
});
