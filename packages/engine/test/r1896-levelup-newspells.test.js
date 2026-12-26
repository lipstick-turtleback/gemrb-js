// r1896 — `GetNewSpells` (LevelUp.py:603–665), the level-up slot scan. It decides the two
// numbers the level-up screen advertises (5373/5374 blocks) and the two the Done press
// commits, so its branch order is the law:
//
//   mage (its own arm, even when the class also casts priest spells)
//   → cleric
//   → druid, but only while no cleric has been seen (`HaveCleric`, :646–649)
//
// Specialist mages add one slot per level **only where the table already grants one**, and
// every divine class contributes its class flag for the later re-learn pass.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, toggleLogging } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { getNewSpells } from "../src/GUIScripts/LevelUp.js";

const lines = [];
addLogWriter({
	writeLogMessage(msg) {
		if (msg.owner === "LevelUp") lines.push([msg.level, msg.message]);
	},
	flush() {},
});
toggleLogging(true);
const taken = () => lines.splice(0, lines.length);

/** A spell table: `rows[levelName][spellLevelName]` = slot count. */
function spellTable(rows) {
	return {
		// GetColumnCount() is the table WIDTH: the highest column name, not the number of
		// cells a row happens to spell out (sparse rows are normal in a 2DA).
		getColumnCount: () =>
			Math.max(0, ...Object.values(rows).flatMap((r) => Object.keys(r).map(Number))),
		queryFieldSigned: (row, col) => rows[String(row)]?.[String(col)] ?? 0,
	};
}

/**
 * Install CommonTables with `classSkills` rows and a `kitlist` whose column 7 marks the
 * specialist kits (KitList.cs: `KitList.GetValue(Kit, 7) == 1`, :635).
 */
function install({ classSkills, kitlist = { ALL: { 7: 0 } } } = {}) {
	resetCommonTables();
	const tables = {
		clskills: {
			queryField: (row, col) => classSkills[row]?.[col] ?? "*",
		},
		kitlist: {
			queryFieldSigned: (row, col) => kitlist[row]?.[col] ?? 0,
			findTableValue: () => 0,
		},
	};
	loadCommonTables({
		gameType: "bg2ee",
		hasResource: () => true,
		loadTable: (name) => tables[name] ?? { queryField: () => "*", queryFieldSigned: () => 0 },
	});
	return tables;
}

function harness({ tables = {}, kit = 0, hasResource = false } = {}) {
	const loads = [];
	const services = {
		hasResource: () => hasResource,
		gameData: {
			loadTable: (name) => {
				loads.push(name);
				return tables[name] ?? null;
			},
		},
	};
	const pc = { getStat: (stat) => (stat === IE.IE_KIT ? kit : 0) };
	return { pc, services, loads };
}

test("a plain mage reads both levels and reports the difference (:627–645)", () => {
	install({ classSkills: { MAGE: { MAGESPELL: "mxspwm" } } });
	const table = spellTable({ 3: { 1: 2, 2: 1 }, 4: { 1: 3, 2: 1, 3: 1 } });
	const h = harness({ tables: { mxspwm: table } });
	const out = getNewSpells(h.pc, [{ name: "MAGE", level: 3, newLevel: 4 }], h.services);
	assert.deepEqual(out.newW.slice(0, 3), [3, 1, 1]);
	assert.deepEqual(out.oldW.slice(0, 3), [2, 1, 0]);
	assert.equal(out.deltaW, 2, "one more level-1 and one new level-3 slot");
	assert.equal(out.deltaD, 0);
	assert.deepEqual(out.casterFlags, [], "a mage is not a divine caster");
});

test("a specialist kit adds one slot per level that already grants one (:637–641)", () => {
	install({
		classSkills: { MAGE: { MAGESPELL: "mxspwm" } },
		// getKitIndex maps IE_KIT 0x4001 → row index 1; row 1 is a specialist.
		kitlist: { 1: { 7: 1 } },
	});
	const table = spellTable({ 1: { 1: 1, 2: 0 }, 2: { 1: 1, 3: 1 } });
	const h = harness({ tables: { mxspwm: table }, kit: 0x4001 });
	const out = getNewSpells(h.pc, [{ name: "MAGE", level: 1, newLevel: 2 }], h.services);
	// Level 1: 1 (+1 specialist) both times. Level 2: 0 → stays 0; level 3: 1 (+1).
	assert.deepEqual(out.newW.slice(0, 3), [2, 0, 2]);
	assert.deepEqual(out.oldW.slice(0, 3), [2, 0, 0]);
	assert.equal(out.deltaW, 2, "the zero level never gains a specialist slot");
});

test("a cleric fills the divine arrays and contributes its class flag (:647–652)", () => {
	install({ classSkills: { CLERIC: { CLERICSPELL: "mxspcr" } } });
	const table = spellTable({ 5: { 1: 3 }, 6: { 1: 4 } });
	const h = harness({ tables: { mxspcr: table } });
	const out = getNewSpells(h.pc, [{ name: "CLERIC", level: 5, newLevel: 6 }], h.services);
	assert.deepEqual(out.newD.slice(0, 2), [4, 0]);
	assert.deepEqual(out.oldD.slice(0, 2), [3, 0]);
	assert.equal(out.deltaD, 1);
	assert.deepEqual(out.casterFlags, [0], "MXSPLCR gets no special mask");
});

test("a druid profile goes through GetPriestSpellTable only while no cleric was seen", () => {
	install({
		classSkills: {
			RANGER: { DRUIDSPELL: "MXSPLDRU" },
			CLERIC: { CLERICSPELL: "MXSPLPRS" },
		},
	});
	const druid = spellTable({ 2: { 1: 2 }, 3: { 1: 3 } });
	const cleric = spellTable({ 5: { 1: 3 }, 6: { 1: 4 } });
	const h = harness({ tables: { MXSPLDRU: druid, MXSPLPRS: cleric }, hasResource: true });
	// Ranger first (druid, no cleric yet → read), then the cleric (its own arm).
	const out = getNewSpells(
		h.pc,
		[
			{ name: "RANGER", level: 2, newLevel: 3 },
			{ name: "CLERIC", level: 5, newLevel: 6 },
		],
		h.services,
	);
	assert.ok(h.loads.includes("MXSPLDRU"), "the druid table is read while HaveCleric is 0");
	assert.deepEqual(out.casterFlags, [0x8000, 0x4000], "the druid mask, then the cleric's");

	// And a druid AFTER the cleric is skipped entirely (HaveCleric is 1 by then).
	const h2 = harness({ tables: { MXSPLDRU: druid, MXSPLPRS: cleric }, hasResource: true });
	taken();
	getNewSpells(
		h2.pc,
		[
			{ name: "CLERIC", level: 5, newLevel: 6 },
			{ name: "RANGER", level: 2, newLevel: 3 },
		],
		h2.services,
	);
	assert.deepEqual(h2.loads, ["MXSPLPRS"], "the druid table is never opened");
	assert.deepEqual(taken(), [], "and nothing is logged for it (upstream is silent here)");
});

test("a mage/cleric multi takes the mage arm, and still flags its divine side (:627)", () => {
	install({ classSkills: { MULTI: { MAGESPELL: "mxspwm", CLERICSPELL: "mxspcr" } } });
	const mage = spellTable({ 4: { 1: 2 }, 5: { 1: 3 } });
	const h = harness({ tables: { mxspwm: mage, mxspcr: spellTable({}) } });
	const out = getNewSpells(h.pc, [{ name: "MULTI", level: 4, newLevel: 5 }], h.services);
	assert.equal(out.deltaW, 1, "the mage arm decides the slots");
	assert.equal(out.deltaD, 0, "the cleric table is never read");
	assert.deepEqual(h.loads, ["mxspwm"]);
	assert.deepEqual(out.casterFlags, [0], "…but SaveNewSpells still learns priest spells");
});

test("a missing table is logged and skipped, not fatal (rule 12)", () => {
	install({ classSkills: { MAGE: { MAGESPELL: "mxspwm" }, CLERIC: { CLERICSPELL: "mxspcr" } } });
	taken();
	const h = harness({ tables: { mxspcr: spellTable({ 1: { 1: 2 }, 2: { 1: 4 } }) } });
	const out = getNewSpells(
		h.pc,
		[
			{ name: "MAGE", level: 1, newLevel: 2 },
			{ name: "CLERIC", level: 1, newLevel: 2 },
		],
		h.services,
	);
	const warning = taken().find(([, text]) => /mage spell table mxspwm missing/.test(text));
	assert.ok(warning, "the missing mage table is reported");
	assert.equal(warning[0], LogLevel.WARNING);
	assert.equal(out.deltaD, 2, "the next class is still processed");
});

test("the loop stops at the first class without a name, like `if Classes[i] == 0` (:620)", () => {
	install({ classSkills: { MAGE: { MAGESPELL: "mxspwm" } } });
	const table = spellTable({ 2: { 1: 5 } });
	const h = harness({ tables: { mxspwm: table } });
	const out = getNewSpells(
		h.pc,
		[
			{ name: "", level: 1, newLevel: 2 },
			{ name: "MAGE", level: 1, newLevel: 2 },
		],
		h.services,
	);
	assert.equal(out.deltaW, 0);
	assert.deepEqual(h.loads, [], "nothing is read after the sentinel");
	resetCommonTables();
});
