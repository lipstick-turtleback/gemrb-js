// Round 1781: Spellbook::RemoveSpell(int spellid, int type) — the id-keyed removal.
// Pins the two laws the port had drifted from (Spellbook.cpp:413–426): the
// memorized sweep is keyed by the *matched resref* (`RemoveMemorization`, :420),
// not by the parsed id, and the spellinfo cache is cleared on every removal
// (:421).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { CREKnownSpell, CREMemorizedSpell, IE_SPELL_TYPE_WIZARD, Spellbook } from "../src/index.js";

function bookWith(entries) {
	const sb = new Spellbook();
	const page = sb.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 2);
	page.SlotCountWithBonus = 8;
	for (const resref of entries) {
		const ks = new CREKnownSpell(resref, 2, IE_SPELL_TYPE_WIZARD);
		sb.addKnownSpell(ks);
		sb.memorizeSpell(ks, true);
	}
	return { sb, page };
}

test("RemoveSpell(id,type) drops the matched resref's memorized copies only (Spellbook.cpp:413–426)", () => {
	// The known-spell sweep is id-keyed (`atoi(resref + 4)`, `:417`), but the
	// memorization sweep is keyed by the *matched resref* (`RemoveMemorization`,
	// `:420`). A memorized spell that merely shares the number — `SPPR304` next
	// to `SPWI304` — must survive; an id-keyed sweep erased it.
	const { sb, page } = bookWith(["SPWI304"]);
	page.memorizedSpells.push(new CREMemorizedSpell("SPPR304", 1)); // not a known spell
	assert.deepEqual(page.memorizedSpells.map((ms) => ms.SpellResRef).sort(), ["SPPR304", "SPWI304"]);
	sb.removeSpellIdType(304, IE_SPELL_TYPE_WIZARD);
	assert.deepEqual(
		page.knownSpells.map((ks) => ks.SpellResRef),
		[],
		"the id-keyed known sweep takes SPWI304",
	);
	assert.deepEqual(
		page.memorizedSpells.map((ms) => ms.SpellResRef),
		["SPPR304"],
		"the resref-keyed memorization sweep leaves the same-numbered sibling alone",
	);
});

test("RemoveSpell(id,type) clears the spellinfo cache (Spellbook.cpp:421)", () => {
	const { sb } = bookWith(["SPWI304"]);
	// populate the cache the way FindSpellInfo/GetSpellInfoSize would
	sb.spellinfo.push({ spellName: "SPWI304", level: 2, type: IE_SPELL_TYPE_WIZARD, count: 1 });
	sb.removeSpellIdType(304, IE_SPELL_TYPE_WIZARD);
	assert.equal(sb.spellinfo.length, 0, "a removal invalidates the spellinfo vector");
});

test("RemoveSpell(id,type) follows C atoi: a resref shorter than 5 chars reads as id 0", () => {
	const { sb, page } = bookWith(["AB"]);
	sb.removeSpellIdType(0, IE_SPELL_TYPE_WIZARD);
	assert.equal(page.knownSpells.length, 0, 'atoi("") == 0');
	assert.equal(page.memorizedSpells.length, 0, "and its memorized copy goes with it");
});
