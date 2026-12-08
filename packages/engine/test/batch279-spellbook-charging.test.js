// Round 656 (Batch 279): Spellbook charging / sorcerer memory.
// Faithful pins for ChargeSpell (both overloads, Spellbook.cpp:931–948),
// CreateSorcererMemory (Spellbook.cpp:840–851), ChargeAllSpells
// (Spellbook.cpp:853–869) and FindUnchargedSpell (Spellbook.cpp:815–837).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	CREKnownSpell,
	CREMemorizedSpell,
	IE_SPELL_TYPE_PRIEST,
	IE_SPELL_TYPE_WIZARD,
	Spellbook,
} from "../src/index.js";

const mkBook = () => new Spellbook();

// A wizard page with `n` memorized copies of SPWI112, each with the given flag.
function wizardPage(sb, n, usable) {
	const ks = new CREKnownSpell("SPWI112", 0, IE_SPELL_TYPE_WIZARD);
	sb.addKnownSpell(ks);
	const sm = sb.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 0);
	sm.SlotCountWithBonus = Math.max(n, 1);
	for (let i = 0; i < n; i++) sb.memorizeSpell(ks, usable);
	return sm;
}

test("ChargeSpell(record): marks usable and clears spellinfo (Spellbook.cpp:931–936)", () => {
	const sb = mkBook();
	const ms = new CREMemorizedSpell("SPWI112", 0);
	sb.spellinfo.push({ level: 0, type: 1, spellName: "x" });
	assert.equal(sb.chargeSpell(ms), true);
	assert.equal(ms.Flags, 1, "charged");
	assert.equal(sb.spellinfo.length, 0, "spellinfo cache cleared");
});

test("ChargeSpell(resref,type): first match per page only (Spellbook.cpp:938–948)", () => {
	const sb = mkBook();
	const sm = wizardPage(sb, 2, false);
	assert.equal(sm.memorizedSpells[0].Flags, 0);
	assert.equal(sm.memorizedSpells[1].Flags, 0);
	sb.chargeSpell("SPWI112", IE_SPELL_TYPE_WIZARD);
	assert.equal(sm.memorizedSpells[0].Flags, 1, "first match charged");
	assert.equal(sm.memorizedSpells[1].Flags, 0, "inner break leaves the rest");
	// unknown resref changes nothing
	sb.chargeSpell("NOPE", IE_SPELL_TYPE_WIZARD);
	assert.equal(sm.memorizedSpells[1].Flags, 0);
});

test("ChargeAllSpells: non-sorcerer charges every memorized spell (Spellbook.cpp:853–869)", () => {
	const sb = mkBook();
	const sm = wizardPage(sb, 2, false);
	sb.chargeAllSpells();
	assert.equal(sm.memorizedSpells[0].Flags, 1);
	assert.equal(sm.memorizedSpells[1].Flags, 1);
	assert.equal(sm.memorizedSpells.length, 2, "no rebuild for non-sorcerer");
});

test("CreateSorcererMemory: rebuilds page as knownSpells × SlotCountWithBonus (Spellbook.cpp:840–851)", () => {
	const sb = mkBook();
	sb.sorcerer = 1 << IE_SPELL_TYPE_WIZARD;
	const ks1 = new CREKnownSpell("SPWI112", 0, IE_SPELL_TYPE_WIZARD);
	const ks2 = new CREKnownSpell("SPWI110", 0, IE_SPELL_TYPE_WIZARD);
	sb.addKnownSpell(ks1);
	sb.addKnownSpell(ks2);
	const sm = sb.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 0);
	sm.SlotCountWithBonus = 2;
	sb.memorizeSpell(ks1, false); // one depleted copy to be cleared
	sb.createSorcererMemory(IE_SPELL_TYPE_WIZARD);
	assert.equal(sm.memorizedSpells.length, 4, "2 known × 2 slots");
	assert.ok(
		sm.memorizedSpells.every((m) => m.Flags === 1),
		"all usable",
	);
	assert.equal(sm.memorizedSpells.filter((m) => m.SpellResRef === "SPWI112").length, 2);
	assert.equal(sm.memorizedSpells.filter((m) => m.SpellResRef === "SPWI110").length, 2);
});

test("ChargeAllSpells: sorcerer page rebuilt via CreateSorcererMemory (Spellbook.cpp:840–851)", () => {
	const sb = mkBook();
	sb.sorcerer = 1 << IE_SPELL_TYPE_WIZARD;
	const sm = wizardPage(sb, 1, false);
	sm.SlotCountWithBonus = 3;
	sb.chargeAllSpells();
	assert.equal(sm.memorizedSpells.length, 3, "rebuilt to SlotCountWithBonus copies");
	assert.ok(sm.memorizedSpells.every((m) => m.Flags === 1));
});

test("FindUnchargedSpell: exclusion bitmask + 1-based level filter (Spellbook.cpp:815–837)", () => {
	const sb = mkBook();
	// priest(0): one depleted; wizard(1): one charged + one depleted
	const ksP = new CREKnownSpell("SPPR101", 0, IE_SPELL_TYPE_PRIEST);
	sb.addKnownSpell(ksP);
	const smP = sb.getSpellMemorization(IE_SPELL_TYPE_PRIEST, 0);
	smP.SlotCountWithBonus = 2;
	sb.memorizeSpell(ksP, false);
	const ksW = new CREKnownSpell("SPWI112", 0, IE_SPELL_TYPE_WIZARD);
	sb.addKnownSpell(ksW);
	const smW = sb.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 0);
	smW.SlotCountWithBonus = 3;
	sb.memorizeSpell(ksW, true); // charged
	sb.memorizeSpell(ksW, true); // charged
	sb.memorizeSpell(ksW, false); // depleted

	// no exclusion → first book type (priest) depleted spell
	assert.equal(sb.findUnchargedSpell(0, 0).SpellResRef, "SPPR101");
	// exclude priest (bit 0) → wizard depleted spell
	assert.equal(sb.findUnchargedSpell(1 << IE_SPELL_TYPE_PRIEST, 0).SpellResRef, "SPWI112");
	// level 1 (1-based) = page Level 0 → still finds priest
	assert.equal(sb.findUnchargedSpell(0, 1).SpellResRef, "SPPR101");
	// level 2 = page Level 1 → nothing there
	assert.equal(sb.findUnchargedSpell(0, 2), null);
	// exclude both priest and wizard → innate has nothing
	assert.equal(
		sb.findUnchargedSpell((1 << IE_SPELL_TYPE_PRIEST) | (1 << IE_SPELL_TYPE_WIZARD), 0),
		null,
	);
	// charge everything → no uncharged left
	sb.chargeAllSpells();
	assert.equal(sb.findUnchargedSpell(0, 0), null, "all charged");
	assert.ok(smW.memorizedSpells.every((m) => m.Flags === 1));
});
