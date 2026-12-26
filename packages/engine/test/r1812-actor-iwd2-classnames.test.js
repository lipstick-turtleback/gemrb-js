// SPDX-License-Identifier: GPL-2.0-or-later
// Phase-1 item 1.1 (Actor.cpp audit, row A8): the `isclassnames` swap that
// InitActorTables performs for iwd2 — ISTHIEF becomes "ROGUE" and ISMAGE
// "WIZARD" (Actor.cpp:1664–1668), and IsClassFromName (`:1561–1568`) reads the
// mutated table. Before r1812 the port always resolved the BG2 names, so an
// iwd2 `classes.2da` row named ROGUE/WIZARD fell through `classis < 0` and its
// level slot was never filled.
//
// fx-pin: n/a (census row A8, Actor.cpp audit)

import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ISCLASS, initActorTables } from "../src/core/CharGen.js";
import { Table } from "../src/core/Table.js";

const table = (text) => new Table(text);

/**
 * Minimal gameData: `classes`/`clastext` carry one ROGUE and one WIZARD row (the
 * iwd2 spellings), everything else is absent. CLASSID decides the slot the row
 * lands in; `MULTI` 0 makes both single-class rows.
 */
function gameData({ iwd2 }) {
	const tables = {
		// four rows (with clskills' four) so the CLASSID-indexed slots (2 and 3 → indexes 1 and 2) exist
		classes: table("2DA V1.0\n*\nMULTI CONBONLVL\nROGUE 0 0\nWIZARD 0 0\nFILL1 0 0\nFILL2 0 0"),
		clastext: table("2DA V1.0\n*\nCLASSID\nROGUE 3\nWIZARD 2\nFILL1 0\nFILL2 0"),
		xpcap: table("2DA V1.0\n*\nVALUE\nROGUE 8000000\nWIZARD 8000000"),
		// classcount is clskills.2da's row count (Actor.cpp:1683, r2184 PRG-1)
		clskills: table("2DA V1.0\n*\nDRUIDSPELL\nR1 *\nR2 *\nR3 *\nR4 *"),
	};
	const hasFeature = (flag) => iwd2 && flag === GFFlags.LEVELSLOT_PER_CLASS;
	return {
		loadTable: (name) => tables[name] ?? null,
		hasFeature,
		// the numwslot pass reads the feature through the service cache (`:550`)
		svc: () => ({ hasFeature }),
	};
}

test("InitActorTables resolves the iwd2 class names ROGUE/WIZARD (Actor.cpp:1664–1668)", () => {
	const tables = initActorTables(gameData({ iwd2: true }));
	// ROGUE has CLASSID 3 → levelStats row 2, and ISCLASS.THIEF is slot 2
	assert.equal(tables.levelStats[2][ISCLASS.THIEF], IE.IE_LEVEL, "ROGUE fills the thief slot");
	assert.equal(tables.levelStats[1][ISCLASS.MAGE], IE.IE_LEVEL, "WIZARD fills the mage slot");
	assert.equal(tables.classesiwd2[ISCLASS.THIEF], 3);
	assert.equal(tables.classesiwd2[ISCLASS.MAGE], 2);
	// the untouched slots stay empty
	assert.equal(tables.levelStats[2][ISCLASS.MAGE], 0);
});

test("without LEVELSLOT_PER_CLASS the BG2 names are used and ROGUE/WIZARD miss (the pre-r1812 bug)", () => {
	const tables = initActorTables(gameData({ iwd2: false }));
	assert.equal(tables.levelStats[2][ISCLASS.THIEF], 0);
	assert.equal(tables.levelStats[1][ISCLASS.MAGE], 0);
	assert.equal(tables.classesiwd2[ISCLASS.THIEF], 0);
});
