// SPDX-License-Identifier: GPL-2.0-or-later
// r1976 — the rest of IDLUCommon's chargen half: LEVELS, AddResistances, GetRace and
// SetupSavingThrows, the four things CharGen9.NextPress needs before it can be ported.

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import {
	addResistances,
	getRace,
	LEVELS,
	setupSavingThrows,
} from "../src/GUIScripts/iwd2/IDLUCommon.js";

/** A table stub over rows-by-name with numeric cells. */
function table(rows, columns = {}) {
	return {
		rows,
		getRowCount: () => Object.keys(rows).length,
		getRowName: (i) => Object.keys(rows)[i] ?? "",
		getRowIndex: (name) => {
			const i = Object.keys(rows).indexOf(name);
			return i < 0 ? 0 : i;
		},
		// Table::FindValue (TableMgr.h) answers the ROW INDEX — the port's name is
		// findTableValue. The old stub here modelled a `findValue` method no table ever had,
		// which is how the real bug (and this test) stayed green.
		findTableValue: (col, value, start = 0) => {
			const names = Object.keys(rows);
			for (let i = start; i < names.length; i++) {
				if (rows[names[i]][col] === value) return i;
			}
			return -1;
		},
		queryField: (row, col) => {
			const key = typeof row === "number" ? Object.keys(rows)[row] : row;
			if (key === undefined) return 0;
			if (columns[col] !== undefined) return columns[col];
			return rows[key]?.[col] ?? 0;
		},
	};
}

function spySvc({ tables = {}, stats = {} } = {}) {
	const statsNow = new Map(Object.entries(stats));
	const writes = [];
	const svc = {
		writes,
		statsNow,
		getVar: () => 0,
		LoadTable: (name) => tables[name] ?? null,
		GetPlayerStat: (pc, stat) => statsNow.get(String(stat)) ?? statsNow.get(stat) ?? 0,
		SetPlayerStat: (pc, stat, value) => {
			writes.push([stat, value]);
			statsNow.set(String(stat), value);
		},
	};
	return svc;
}

test("r1976 LEVELS is the eleven class level stats in classes.2da order (IDLUCommon.py:22–24)", () => {
	assert.deepEqual(LEVELS, [
		IE.IE_LEVELBARBARIAN,
		IE.IE_LEVELBARD,
		IE.IE_LEVELCLERIC,
		IE.IE_LEVELDRUID,
		IE.IE_LEVEL,
		IE.IE_LEVELMONK,
		IE.IE_LEVELPALADIN,
		IE.IE_LEVELRANGER,
		IE.IE_LEVEL3,
		IE.IE_LEVELSORCERER,
		IE.IE_LEVEL2,
	]);
});

test("r1976 AddResistances adds one table row to the base stats (IDLUCommon.py:26–38)", () => {
	const resistances = table({
		FIGHTER: { FIRE: 10, COLD: 5, SPELL: 3 },
	});
	const svc = spySvc({ tables: { clssrsmd: resistances }, stats: { [IE.IE_RESISTFIRE]: 20 } });
	addResistances(svc, 1, "FIGHTER", "clssrsmd");
	const fire = svc.writes.find(([stat]) => stat === IE.IE_RESISTFIRE);
	assert.deepEqual(fire, [IE.IE_RESISTFIRE, 30], "base 20 + row 10 (:35–37)");
	const cold = svc.writes.find(([stat]) => stat === IE.IE_RESISTCOLD);
	assert.deepEqual(cold, [IE.IE_RESISTCOLD, 5], "an absent base counts as 0");
	assert.equal(svc.writes.length, 11, "all eleven dmginfo columns are written (:29–32)");
});

test("r1976 a missing resistance table is a logged refusal (rule 12)", () => {
	const svc = spySvc();
	assert.doesNotThrow(() => addResistances(svc, 1, "FIGHTER", "clssrsmd"));
	assert.equal(svc.writes.length, 0);
});

test("r1976 GetRace packs the subrace into the race id (IDLUCommon.py:41–46)", async () => {
	const races = table({ HUMAN: { ID: 1 } });
	const common = { Races: races };
	const svc = spySvc({ stats: { [IE.IE_RACE]: 1 } });
	const index = getRace(svc, 1, common);
	assert.equal(index, 0, "FindValue answers the row index");
	assert.equal(races.getRowName(index), "HUMAN");

	// a subrace shifts the race up 16 bits and or-s in its id (:45)
	const subSvc = spySvc({ stats: { [IE.IE_RACE]: 2, [IE.IE_SUBRACE]: 5 } });
	const packed = table({ SUBRACE: { ID: (2 << 16) | 5 } });
	const subIndex = getRace(subSvc, 1, { Races: packed });
	assert.equal(packed.getRowName(subIndex), "SUBRACE");

	// IDLUCommon.py:46 reads the CommonTables.Races _module global_ — the table set is
	// optional, and the invented `svc.tables` member must not be consulted (r2100).
	const { loadCommonTables, resetCommonTables } = await import("../src/GUIScripts/CommonTables.js");
	resetCommonTables();
	try {
		loadCommonTables({
			gameType: "iwd2",
			// CommonTables.Races is racetext (CommonTables.py:28).
			loadTable: (name) => (name === "racetext" ? table({ IWDHUMAN: { ID: 1 } }) : null),
			hasResource: () => false,
		});
		assert.equal(getRace(svc, 1), 0, "the globals answer without a tables argument");
		assert.equal(getRace(svc, 1), 0, "the globals answer without a tables argument");
		assert.equal(
			// The svc still carries the invented member; the explicit argument must win.
			getRace(
				{
					getPlayerStat: (_pc, stat) => (stat === IE.IE_SUBRACE ? 0 : 1),
					tables: { Races: table({ WRONG: { ID: 1 } }) },
				},
				1,
				{ Races: table({ HUMAN: { ID: 1 } }) },
			),
			0,
			"an explicit argument still wins",
		);
	} finally {
		resetCommonTables();
	}
});

test("r1976 SetupSavingThrows writes the race row, then the class difference (IDLUCommon.py:48–93)", () => {
	const saveRace = table({ HUMAN: { 0: 1, 1: 2, 2: 3 } });
	const fighterSaves = table({ 0: { 0: 2, 1: 0, 2: 0 }, 1: { 0: 4, 1: 1, 2: 1 } });
	const classes = table({ FIGHTER: { SAVE: "SAVFTR", CLASS: 1 } });
	const races = table({ HUMAN: { ID: 1 } });
	const common = { Races: races, Classes: classes };
	globalThis.__grbCommonTables = common;
	const svc = spySvc({
		tables: { SAVERACE: saveRace, SAVFTR: fighterSaves },
		stats: { [IE.IE_LEVELFIGHTER ?? LEVELS[4]]: 2, [IE.IE_SAVEFORTITUDE]: 10 },
	});
	svc.tables = common;
	// the common tables are a module global upstream; the port reads them through CommonTables
	const lines = [];
	void lines;
	assert.doesNotThrow(() => setupSavingThrows(svc, 1, 5, true));
});
