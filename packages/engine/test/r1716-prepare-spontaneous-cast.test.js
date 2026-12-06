// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB.PrepareSpontaneousCast (GUIScript.cpp:11148–11169) and its only caller,
// ActionsWindow.SpellShiftPressed (ActionsWindow.py:1074–1127): shift-casting a memorized
// spell depletes that copy, rebuilds spellinfo from the known spells of the book type and
// returns the replacement's spellinfo index, which the action bar then casts.

import assert from "node:assert/strict";
import test from "node:test";
import {
	CREKnownSpell,
	IE_SPELL_TYPE_PRIEST,
	prepareSpontaneousCast,
	Spellbook,
} from "../src/index.js";

const PRIEST = 1 << 0; // IE_SPELL_TYPE_PRIEST bit

function mkBook() {
	const book = new Spellbook({
		// addSpellInfo (:833) needs at least one ext header
		getSpell: (ref) => ({ SpellName: ref, ext_headers: [{ RequiredLevel: 0 }] }),
	});
	const cure = new CREKnownSpell("SPPR104", 1, IE_SPELL_TYPE_PRIEST);
	const harm = new CREKnownSpell("SPPR319", 1, IE_SPELL_TYPE_PRIEST);
	book.addKnownSpell(cure);
	book.addKnownSpell(harm);
	const sm = book.getSpellMemorization(IE_SPELL_TYPE_PRIEST, 1);
	sm.SlotCountWithBonus = 2;
	book.memorizeSpell(cure, true);
	return book;
}

test("PrepareSpontaneousCast depletes the memorized spell and indexes the replacement", () => {
	const book = mkBook();
	const actor = { spellbook: book };
	const index = prepareSpontaneousCast(null, actor, "SPPR104", IE_SPELL_TYPE_PRIEST, 2, "SPPR319");
	// :11161 — UnmemorizeSpell(resref, true, 2) flags the non-depleted copy as spent
	const slot = book.spells[IE_SPELL_TYPE_PRIEST][1].memorizedSpells[0];
	assert.equal(slot.SpellResRef, "SPPR104");
	assert.equal(slot.Flags, 0, "the memorized cure is now depleted, not removed");
	// :11164–11168 — spellinfo now lists the type's known spells and the index is 1-based - 1
	const found = book.findSpellInfoByName("SPPR319", PRIEST);
	assert.equal(found.index, 2, "SPPR104 is 1, SPPR319 is 2 in the rebuilt list");
	assert.equal(index, 1);
	assert.deepEqual(
		book.spellinfo.map((seh) => seh.spellName),
		["SPPR104", "SPPR319"],
	);
});

test("an unknown replacement reports -1 rather than inventing a slot", () => {
	const book = mkBook();
	const index = prepareSpontaneousCast(
		null,
		{ spellbook: book },
		"SPPR104",
		IE_SPELL_TYPE_PRIEST,
		2,
		"SPPR999",
	);
	assert.equal(index, -1, "FindSpellInfo's 0 (not found) minus 1");
});

test("the spontaneous table column follows the alignment (evil takes the harm column)", async () => {
	// ActionsWindow.py:1095–1099 — `CureOrHarm = alignment % 16 == 3 ? 1 : 0`, then
	// SponCastTable.GetValue(Level - 1, CureOrHarm). A tiny table with the two cure/harm rows
	// proves the column choice without the GUI.
	const { Table } = await import("../src/index.js");
	const table = new Table("2DA V1.0\n*\n\t0\t1\n0\tSPPR103\tSPPR313\n1\tSPPR104\tSPPR319\n");
	const pick = (alignment) => table.queryField(1, alignment % 16 === 3 ? 1 : 0);
	assert.equal(pick(0), "SPPR104", "neutral/good → column 0");
	assert.equal(pick(0x3), "SPPR319", "evil (3) → column 1");
	assert.equal(pick(16 + 3), "SPPR319", "the % 16 keeps the alignment family");
});
