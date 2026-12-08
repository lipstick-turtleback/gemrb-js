// r1457 — Spellbook::AddKnownSpell ORDERED_KNOWN_SPELLS descending-name insert
// (Spellbook.cpp:527–541, a bg2/ees feature — GFFlags 90) and GUIScript Table_GetValue
// GTV_STAT through the ported TranslateStat (GUIScript.cpp:659).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { CREKnownSpell, GFFlags, IE_SPELL_TYPE_WIZARD, Spellbook } from "../src/index.js";
import { GTV, tableGetValue } from "../src/plugins/GUIScript/GUIScript.js";

const SPELL_NAMES = { SPWI101: "Burning Hands", SPWI102: "Armor", SPWI103: "Chromatic Orb" };

test("r1457 AddKnownSpell inserts descending by spell name under ORDERED_KNOWN_SPELLS (Spellbook.cpp:527–541)", () => {
	const sb = new Spellbook({
		hasFeature: (f) => f === GFFlags.ORDERED_KNOWN_SPELLS,
		getSpell: (ref) => ({ SpellName: { SPWI101: 101, SPWI102: 102, SPWI103: 103 }[ref] }),
		getString: (ref) => ({ 101: "Burning Hands", 102: "Armor", 103: "Chromatic Orb" })[ref] ?? "",
	});
	for (const ref of ["SPWI101", "SPWI103", "SPWI102"]) {
		sb.addKnownSpell(new CREKnownSpell(ref, 1, IE_SPELL_TYPE_WIZARD));
	}
	const names = sb.spells[IE_SPELL_TYPE_WIZARD][1].knownSpells.map((k) => k.SpellResRef);
	// descending: Chromatic Orb > Burning Hands > Armor
	assert.deepEqual(names, ["SPWI103", "SPWI101", "SPWI102"]);
});

test("r1457 AddKnownSpell appends without the feature (Spellbook.cpp:542–544)", () => {
	const sb = new Spellbook({ hasFeature: () => false });
	for (const ref of ["SPWI101", "SPWI103", "SPWI102"]) {
		sb.addKnownSpell(new CREKnownSpell(ref, 1, IE_SPELL_TYPE_WIZARD));
	}
	assert.deepEqual(
		sb.spells[IE_SPELL_TYPE_WIZARD][1].knownSpells.map((k) => k.SpellResRef),
		["SPWI101", "SPWI103", "SPWI102"],
	);
});

test("r1457 Table_GetValue GTV_STAT resolves via TranslateStat; unknown → -1 (GUIScript.cpp:653)", () => {
	const table = {
		getRowIndex: (k) => (k === "STR" ? 0 : -1),
		getColumnIndex: () => 0,
		queryField: () => "STR",
	};
	const stat = tableGetValue(table, "STR", 0, GTV.STAT);
	assert.equal(stat, 36, "IE_STR = 36 (stats.ids name STR → TranslateStat)");
	const tableBad = { getRowIndex: () => 0, getColumnIndex: () => 0, queryField: () => "notastat" };
	assert.equal(tableGetValue(tableBad, 0, 0, GTV.STAT), -1, "~0 → -1 like PyLong_FromLong");
});
