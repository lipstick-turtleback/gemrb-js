// Round 658 (Batch 281): Spellbook DepleteSpell(type) — the DrainSpells path.
// Faithful pin for DepleteSpell(int type) (Spellbook.cpp:873–892), merged with
// the record form (Spellbook.cpp:950–958). Caller: fx_drain_spells (op 0xf4).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { CREKnownSpell, CREMemorizedSpell, IE_SPELL_TYPE_WIZARD, Spellbook } from "../src/index.js";

const mkBook = () => new Spellbook();

// A charged wizard spell at the given level; returns its page.
function wizardSpell(sb, resref, level) {
	const ks = new CREKnownSpell(resref, level, IE_SPELL_TYPE_WIZARD);
	sb.addKnownSpell(ks);
	const sm = sb.getSpellMemorization(IE_SPELL_TYPE_WIZARD, level);
	sm.SlotCountWithBonus = Math.max(sm.SlotCountWithBonus, 1);
	sb.memorizeSpell(ks, true);
	return sm;
}

test("DepleteSpell(type): highest level first, then downward (Spellbook.cpp:873–892)", () => {
	const sb = mkBook();
	const sm0 = wizardSpell(sb, "SPWI112", 0);
	const sm1 = wizardSpell(sb, "SPWI212", 1);
	assert.equal(sb.depleteSpell(IE_SPELL_TYPE_WIZARD), true);
	assert.equal(sm1.memorizedSpells[0].Flags, 0, "level 1 depleted first");
	assert.equal(sm0.memorizedSpells[0].Flags, 1, "level 0 still charged");
	assert.equal(sb.depleteSpell(IE_SPELL_TYPE_WIZARD), true);
	assert.equal(sm0.memorizedSpells[0].Flags, 0, "then level 0");
	assert.equal(sb.depleteSpell(IE_SPELL_TYPE_WIZARD), false, "nothing left");
});

test("DepleteSpell(type): bad type / empty book → false (Spellbook.cpp:875–877)", () => {
	const sb = mkBook();
	assert.equal(sb.depleteSpell(99), false, "type >= NUM_BOOK_TYPES");
	assert.equal(sb.depleteSpell(IE_SPELL_TYPE_WIZARD), false, "no memorized spells");
});

test("DepleteSpell(type): skips depleted spells to find a charged one (Spellbook.cpp:882–884)", () => {
	const sb = mkBook();
	const ks = new CREKnownSpell("SPWI112", 0, IE_SPELL_TYPE_WIZARD);
	sb.addKnownSpell(ks);
	const sm = sb.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 0);
	sm.SlotCountWithBonus = 3;
	sb.memorizeSpell(ks, false); // depleted
	sb.memorizeSpell(ks, false); // depleted
	sb.memorizeSpell(ks, true); // charged
	assert.equal(sb.depleteSpell(IE_SPELL_TYPE_WIZARD), true);
	assert.equal(sm.memorizedSpells[2].Flags, 0, "the charged copy depleted");
	assert.equal(sm.memorizedSpells[0].Flags, 0);
	assert.equal(sb.depleteSpell(IE_SPELL_TYPE_WIZARD), false, "all depleted now");
});

test("DepleteSpell(type): sorcerer also runs DepleteLevel on the page (Spellbook.cpp:886–888)", () => {
	const sb = mkBook();
	sb.sorcerer = 1 << IE_SPELL_TYPE_WIZARD;
	const ksA = new CREKnownSpell("SPWI112", 0, IE_SPELL_TYPE_WIZARD);
	const ksB = new CREKnownSpell("SPWI110", 0, IE_SPELL_TYPE_WIZARD);
	sb.addKnownSpell(ksA);
	sb.addKnownSpell(ksB);
	const sm = sb.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 0);
	sm.SlotCountWithBonus = 2;
	sb.createSorcererMemory(IE_SPELL_TYPE_WIZARD); // [A,A,B,B] all charged
	assert.equal(sm.memorizedSpells.length, 4);
	assert.equal(sb.depleteSpell(IE_SPELL_TYPE_WIZARD), true);
	// depletes first A, then DepleteLevel depletes one B (the other resref)
	assert.equal(sm.memorizedSpells[0].Flags, 0, "first A depleted");
	assert.equal(sm.memorizedSpells[2].Flags, 0, "one B depleted via DepleteLevel");
	assert.equal(sm.memorizedSpells.filter((m) => m.Flags === 0).length, 2);
});

test("DrainSpells loop: repeated DepleteSpell(type) drains N spells (FXOpcodes.cpp:6989–6999)", () => {
	const sb = mkBook();
	const ks = new CREKnownSpell("SPWI112", 0, IE_SPELL_TYPE_WIZARD);
	sb.addKnownSpell(ks);
	const sm = sb.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 0);
	sm.SlotCountWithBonus = 3;
	for (let i = 0; i < 3; i++) sb.memorizeSpell(ks, true);
	// fx_drain_spells with Parameter1=2 → deplete until 2 done or none left
	let count = 2;
	let drained = 0;
	while (count--) {
		if (!sb.depleteSpell(IE_SPELL_TYPE_WIZARD)) break;
		drained++;
	}
	assert.equal(drained, 2);
	assert.equal(sm.memorizedSpells.filter((m) => m.Flags === 0).length, 2);
	assert.equal(sm.memorizedSpells.filter((m) => m.Flags === 1).length, 1);
});

test("DepleteSpell(record): still clears spellinfo (regression, Spellbook.cpp:950–958)", () => {
	const sb = mkBook();
	const ms = new CREMemorizedSpell("SPWI112", 1);
	sb.spellinfo.push({ level: 0, type: 1, spellName: "x" });
	assert.equal(sb.depleteSpell(ms), true);
	assert.equal(ms.Flags, 0);
	assert.equal(sb.spellinfo.length, 0);
	assert.equal(sb.depleteSpell(ms), false, "already depleted");
});
