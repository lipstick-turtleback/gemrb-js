// Round 657 (Batch 280): Spellbook book type / memorization cleanup + deplete fix.
// Faithful pins for SetBookType (Spellbook.cpp:446–449), RemoveMemorization
// (Spellbook.cpp:362–371), ReleaseMemory (Spellbook.cpp:57–60) and the
// DepleteSpell(record) ClearSpellInfo fix (Spellbook.cpp:950–958).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { IE_IWD2_SPELL_INNATE } from "../src/core/Spellbook.js";
import {
	CREKnownSpell,
	CREMemorizedSpell,
	GFFlags,
	IE_SPELL_TYPE_PRIEST,
	IE_SPELL_TYPE_WIZARD,
	NUM_IWD2_SPELLTYPES,
	NUM_SPELLTYPES,
	Spellbook,
} from "../src/index.js";

const mkBook = () => new Spellbook();

test("SetBookType: OR-accumulates the sorcerer bitmask (Spellbook.cpp:446–449)", () => {
	const sb = mkBook();
	assert.equal(sb.sorcerer, 0);
	sb.setBookType(1 << IE_SPELL_TYPE_WIZARD);
	assert.equal(sb.sorcerer, 1 << IE_SPELL_TYPE_WIZARD);
	sb.setBookType(1 << IE_SPELL_TYPE_PRIEST);
	assert.equal(sb.sorcerer, (1 << IE_SPELL_TYPE_WIZARD) | (1 << IE_SPELL_TYPE_PRIEST));
	sb.setBookType(1 << IE_SPELL_TYPE_WIZARD); // idempotent
	assert.equal(sb.sorcerer, (1 << IE_SPELL_TYPE_WIZARD) | (1 << IE_SPELL_TYPE_PRIEST));
});

test("RemoveMemorization: erases all copies of a resref, keeps known spells (Spellbook.cpp:362–371)", () => {
	const sb = mkBook();
	const ks = new CREKnownSpell("SPWI112", 0, IE_SPELL_TYPE_WIZARD);
	const ks2 = new CREKnownSpell("SPWI110", 0, IE_SPELL_TYPE_WIZARD);
	sb.addKnownSpell(ks);
	sb.addKnownSpell(ks2);
	const sm = sb.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 0);
	sm.SlotCountWithBonus = 3;
	sb.memorizeSpell(ks, true);
	sb.memorizeSpell(ks, false);
	sb.memorizeSpell(ks2, true);
	assert.equal(sm.memorizedSpells.length, 3);
	sb.removeMemorization(sm, "SPWI112");
	assert.equal(sm.memorizedSpells.length, 1, "both SPWI112 copies removed");
	assert.equal(sm.memorizedSpells[0].SpellResRef, "SPWI110");
	assert.equal(sm.knownSpells.length, 2, "known spells untouched");
	sb.removeMemorization(sm, "NOPE"); // no-op
	assert.equal(sm.memorizedSpells.length, 1);
});

test("DepleteSpell(record): clears spellinfo on deplete (Spellbook.cpp:950–958)", () => {
	const sb = mkBook();
	const ms = new CREMemorizedSpell("SPWI112", 1); // charged
	sb.spellinfo.push({ level: 0, type: 1, spellName: "x" });
	assert.equal(sb.depleteSpell(ms), true);
	assert.equal(ms.Flags, 0, "depleted");
	assert.equal(sb.spellinfo.length, 0, "spellinfo cache cleared");
	// already depleted → false, no clear
	sb.spellinfo.push({ level: 0, type: 1, spellName: "y" });
	assert.equal(sb.depleteSpell(ms), false);
	assert.equal(sb.spellinfo.length, 1, "no clear when nothing depleted");
});

test("ReleaseMemory: resets the init latch so InitializeSpellbook re-runs (Spellbook.cpp:57–60)", () => {
	// default initialization → NUM_SPELLTYPES book types
	Spellbook.releaseMemory();
	Spellbook.initializeSpellbook();
	assert.equal(mkBook().getTypes(), NUM_SPELLTYPES);
	// after release, re-init with the IWD2 spell list changes the count
	Spellbook.releaseMemory();
	Spellbook.initializeSpellbook((f) => f === GFFlags.HAS_SPELLLIST);
	const book = mkBook();
	assert.equal(book.getTypes(), NUM_IWD2_SPELLTYPES);
	book.addKnownSpell(new CREKnownSpell("SPIN101", 0, IE_IWD2_SPELL_INNATE), 1);
	assert.equal(book.haveSpell("SPIN101"), true);
	// without release the latch would block re-init; restore default for later tests
	Spellbook.releaseMemory();
	Spellbook.initializeSpellbook();
	assert.equal(mkBook().getTypes(), NUM_SPELLTYPES);
});
