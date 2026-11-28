// SPDX-License-Identifier: GPL-2.0-or-later
// Pins Spellbook::dump (Spellbook.cpp:1126–1154): header, per-page known/memorized
// sections, fmt " {:2d}: {} L: {} T: {}" and " {:2d}: {} {:#x}", DEBUG log when printing.

import assert from "node:assert/strict";
import test from "node:test";
import { CREKnownSpell, IE_SPELL_TYPE_WIZARD, Spellbook } from "../src/index.js";

test("Spellbook dump: upstream text layout for known and memorized spells", () => {
	const sb = new Spellbook();
	assert.equal(sb.dump(false), "SPELLBOOK:\n", "an empty book prints only the header");

	const ks = new CREKnownSpell("SPWI112", 0, IE_SPELL_TYPE_WIZARD);
	sb.addKnownSpell(ks);
	const sm = sb.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 0);
	sm.SlotCountWithBonus = 2;
	sb.memorizeSpell(ks, true);
	sb.memorizeSpell(ks, false);
	assert.equal(
		sb.dump(false),
		"SPELLBOOK:\n" +
			" Known spells:\n" +
			`  0: SPWI112 L: 0 T: ${IE_SPELL_TYPE_WIZARD}\n` +
			" Memorized spells:\n" +
			"  0: SPWI112 0x1\n" +
			"  1: SPWI112 0x0\n",
	);
});

test("Spellbook dump: null entries are skipped without advancing the index", () => {
	const sb = new Spellbook();
	const ks = new CREKnownSpell("SPWI112", 0, IE_SPELL_TYPE_WIZARD);
	sb.addKnownSpell(ks);
	const sm = sb.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 0);
	sm.knownSpells.unshift(null);
	assert.match(sb.dump(false), / {2}0: SPWI112 L: 0/);
});
