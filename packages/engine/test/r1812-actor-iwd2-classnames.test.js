// SPDX-License-Identifier: GPL-2.0-or-later
// Phase-1 item 1.1 (Actor.cpp audit, row A8): the `isclassnames` swap that
// InitActorTables performs for iwd2 — ISTHIEF becomes "ROGUE" and ISMAGE
// "WIZARD" (Actor.cpp:1667–1671), and IsClassFromName (`:1561–1568`) reads the
// mutated table. Before r1812 the port always resolved the BG2 names, so an
// iwd2 `classes.2da` row named ROGUE/WIZARD fell through `classis < 0` and its
// level slot was never filled.
//
// fx-pin: n/a (census row A8, Actor.cpp audit)

import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { getIWD2KitIndex, ISCLASS, initActorTables } from "../src/core/CharGen.js";
import { Table } from "../src/core/Table.js";

const table = (text) => new Table(text);

// IWD2's own files: the classes and, after them, the kits in one table, and no clastext.2da
const IWD2_CLASSES = `2DA V1.0
*
CLASS CLASSID CLAB
BARBARIAN 0 1 CLABBB01
BARD 0 2 CLABBA01
CLERIC 0 3 CLABCL01
DRUID 0 4 CLABDR01
FIGHTER 0 5 CLABFI01
MONK 0 6 CLABMO01
PALADIN 0 7 CLABPA01
RANGER 0 8 CLABRN01
ROGUE 0 9 CLABTH01
SORCERER 0 10 CLABSR01
WIZARD 0 11 CLABMA01
PALADIN_ILMATER 7 0x00000001 CLABPA02
WIZARD_NECROMANCER 11 0x00001000 CLABMA02`;
const rows = (count, line) => Array.from({ length: count }, (_, i) => line(i)).join("\n");

function gameData({ iwd2 }) {
	const tables = {
		classes: iwd2
			? table(IWD2_CLASSES)
			: table("2DA V1.0\n*\nMULTI CONBONLVL\nROGUE 0 0\nWIZARD 0 0\nFILL1 0 0\nFILL2 0 0"),
		clastext: iwd2 ? null : table("2DA V1.0\n*\nCLASSID\nROGUE 3\nWIZARD 2\nFILL1 0\nFILL2 0"),
		xpcap: table("2DA V1.0\n*\nVALUE\nROGUE 8000000\nWIZARD 7000000"),
		// classcount is clskills.2da's row count (Actor.cpp:1686, r2184 PRG-1)
		clskills: table(`2DA V1.0\n*\nDRUIDSPELL\n${rows(iwd2 ? 11 : 4, (i) => `R${i} *`)}`),
	};
	const hasFeature = (flag) => iwd2 && flag === GFFlags.LEVELSLOT_PER_CLASS;
	// GameData itself has no `hasFeature`; the feature is asked of the services (IWD2CLASS-1)
	return { loadTable: (name) => tables[name] ?? null, svc: () => ({ hasFeature }) };
}

test("InitActorTables resolves the iwd2 class names ROGUE/WIZARD (Actor.cpp:1667–1671)", () => {
	const tables = initActorTables(gameData({ iwd2: true }));
	assert.equal(tables.classesiwd2[ISCLASS.THIEF], 9);
	assert.equal(tables.classesiwd2[ISCLASS.MAGE], 11);
	assert.equal(tables.classesiwd2[ISCLASS.FIGHTER], 5);
	assert.equal(tables.xpCap[ISCLASS.THIEF], 8000000);
	assert.equal(tables.xpCap[ISCLASS.MAGE], 7000000);
	assert.equal(tables.id2ClassName[9], "ROGUE");
	assert.equal(
		tables.id2ClassName[1],
		"BARBARIAN",
		"a kit with the number 1 does not take the name",
	);
});

test("iwd2's kits come from classes.2da, their numbers in hex (Actor.cpp:1914–1932; IWD2CLASS-1)", () => {
	const { class2kits } = initActorTables(gameData({ iwd2: true }));
	assert.equal(getIWD2KitIndex(class2kits, 0x1000, 11), 12, "the row of the necromancer");
	assert.equal(getIWD2KitIndex(class2kits, 1, 7), 11, "the row of Ilmater's paladin");
	assert.deepEqual(class2kits[11].kitNames, ["WIZARD_NECROMANCER"]);
	assert.equal(class2kits[7].clab, "CLABPA01");
	assert.deepEqual(class2kits[7].clabs, ["CLABPA02"]);
	assert.deepEqual(class2kits[5].ids, [], "a fighter has none");
});

test("without LEVELSLOT_PER_CLASS the BG2 names are used and ROGUE/WIZARD miss (the pre-r1812 bug)", () => {
	const tables = initActorTables(gameData({ iwd2: false }));
	assert.equal(tables.levelStats[2][ISCLASS.THIEF], 0);
	assert.equal(tables.levelStats[1][ISCLASS.MAGE], 0);
	assert.equal(tables.classesiwd2[ISCLASS.THIEF], 0);
});
