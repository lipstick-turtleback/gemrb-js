// r1903 — DCProfsDonePress's spell limb (DualClass.py:511–534), hoisted to
// `dualClassSpellPicks`. Two laws: a mage table that is not "*" opens the picker and grants the
// row-0 wizard slots; a priest table is the *first* of (cleric, druid) that is not "*", and when
// that first table's row 0 is not "1" the mask stays 0 — the `break` means the second table is
// never consulted (paladins and rangers cast only later).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { IE_SPELL_TYPE_WIZARD } from "../src/core/Spellbook.js";
import { dualClassSpellPicks } from "../src/GUIScripts/DualClass.js";

/** A `clskills`-shaped table: per className, a column → table-name map. */
function classSkills(rows) {
	return { queryField: (row, col) => rows[row]?.[col] ?? "*" };
}

/** A spell-slot table: `queryFieldSigned(0, 0)` is the pick count, `getRowName(0)` the gate. */
function spellTable({ count = 0, row0 = "1" } = {}) {
	return {
		queryFieldSigned: (row, col) => {
			assert.deepEqual([row, col], [0, 0], "the wizard count is read from (0, 0) only");
			return count;
		},
		getRowName: (row) => {
			assert.equal(row, 0, "the priest gate is read from row 0 only");
			return row0;
		},
	};
}

function fixture({ tables = {}, hasResource = () => false } = {}) {
	const loaded = [];
	const svc = {
		gameData: {
			loadTable: (name) => {
				loaded.push(name);
				return tables[name] ?? null;
			},
		},
		hasResource,
	};
	const pc = {
		memorized: [],
		spellbook: {
			setMemorizableSpellsCount(count, type, level) {
				pc.memorized.push({ count, type, level });
			},
		},
	};
	return { svc, pc, loaded };
}

test("a mage table opens the picker and grants the row-0 wizard slots (:515–519)", () => {
	const { svc, pc } = fixture({ tables: { MXSPLWIZ: spellTable({ count: 3 }) } });
	const opened = [];
	const picks = dualClassSpellPicks({
		className: "MAGE",
		clskills: classSkills({ MAGE: { MAGESPELL: "MXSPLWIZ" } }),
		pc,
		svc,
		openSpells: (...args) => opened.push(args),
	});

	assert.deepEqual(opened, [[pc, "MXSPLWIZ", 1, 1, 0, svc]], "picker: level 1, diff 1, kit 0");
	assert.deepEqual(pc.memorized, [{ count: 3, type: IE_SPELL_TYPE_WIZARD, level: 0 }]);
	assert.equal(picks.newMageSpells, 1);
	assert.equal(picks.newPriestMask, 0, "no priest table ⇒ the mask is untouched");
});

test("three stars open nothing (a fighter's dual class) (:511–521)", () => {
	const { svc, pc } = fixture();
	let opened = 0;
	const picks = dualClassSpellPicks({
		className: "FIGHTER",
		clskills: classSkills({ FIGHTER: { MAGESPELL: "*", CLERICSPELL: "*", DRUIDSPELL: "*" } }),
		pc,
		svc,
		openSpells: () => opened++,
	});

	assert.equal(opened, 0, "no mage table ⇒ no picker");
	assert.deepEqual(pc.memorized, [], "no wizard slots are written");
	assert.deepEqual(picks, { newMageSpells: 0, newPriestMask: 0 });
});

test("a castable priest table sets the class flag; the druid table is never consulted", () => {
	const { svc, loaded } = fixture({
		tables: {
			MXSPLPRS: spellTable({ row0: "1" }),
			MXSPLDRU: spellTable({ row0: "1" }),
		},
	});
	const picks = dualClassSpellPicks({
		className: "CLERIC",
		clskills: classSkills({
			CLERIC: { MAGESPELL: "*", CLERICSPELL: "MXSPLPRS", DRUIDSPELL: "MXSPLDRU" },
		}),
		pc: {},
		svc,
	});

	assert.equal(picks.newPriestMask, 0x4000, "cleric ⇒ 0x4000, from the cleric table's own row 0");
	assert.deepEqual(loaded, ["MXSPLPRS"], "the `break` keeps the druid table unread");
});

test("the break is the paladin/ranger law: a non-castable cleric table hides the druid one", () => {
	const { svc, loaded } = fixture({
		tables: {
			MXSPLPAL: spellTable({ row0: "2" }),
			MXSPLDRU: spellTable({ row0: "1" }),
		},
	});
	const picks = dualClassSpellPicks({
		className: "PALADIN",
		clskills: classSkills({
			PALADIN: { MAGESPELL: "*", CLERICSPELL: "MXSPLPAL", DRUIDSPELL: "MXSPLDRU" },
		}),
		pc: {},
		svc,
	});

	assert.equal(picks.newPriestMask, 0, 'row 0 is not "1" ⇒ no divine casting yet');
	assert.deepEqual(loaded, ["MXSPLPAL"], "the second table is not even looked at");
});

test("a lone druid table is resolved through GetPriestSpellTable (Spellbook.py:627–633)", () => {
	const tables = { MXSPLPRS: spellTable({ row0: "1" }), MXSPLDRU: spellTable({ row0: "1" }) };
	const clskills = classSkills({
		DRUID: { MAGESPELL: "*", CLERICSPELL: "*", DRUIDSPELL: "MXSPLDRU" },
	});

	// EE ships no MXSPLDRU: the lookup falls back to MXSPLPRS, but the flag is the druid's.
	const missing = fixture({ tables, hasResource: () => false });
	const fallback = dualClassSpellPicks({
		className: "DRUID",
		clskills,
		pc: {},
		svc: missing.svc,
	});
	assert.deepEqual(missing.loaded, ["MXSPLPRS"], "missing MXSPLDRU ⇒ MXSPLPRS is read");
	assert.equal(fallback.newPriestMask, 0x8000, "…while the mask still says druid");

	const present = fixture({ tables, hasResource: () => true });
	const direct = dualClassSpellPicks({ className: "DRUID", clskills, pc: {}, svc: present.svc });
	assert.deepEqual(present.loaded, ["MXSPLDRU"], "a real MXSPLDRU is read as-is");
	assert.equal(direct.newPriestMask, 0x8000);
});

test("a mage/cleric dual class sets both picks (:515–534)", () => {
	const { svc, pc } = fixture({
		tables: { MXSPLWIZ: spellTable({ count: 2 }), MXSPLPRS: spellTable({ row0: "1" }) },
	});
	const picks = dualClassSpellPicks({
		className: "CLERIC_MAGE",
		clskills: classSkills({
			CLERIC_MAGE: { MAGESPELL: "MXSPLWIZ", CLERICSPELL: "MXSPLPRS", DRUIDSPELL: "*" },
		}),
		pc,
		svc,
		openSpells: () => {},
	});

	assert.deepEqual(picks, { newMageSpells: 1, newPriestMask: 0x4000 });
	assert.deepEqual(pc.memorized, [{ count: 2, type: IE_SPELL_TYPE_WIZARD, level: 0 }]);
});
