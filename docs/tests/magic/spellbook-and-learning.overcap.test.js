// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/spellbook-and-learning.md §"Charging and sorcerer memory" — the
// over-cap rule, the one law on that page no test held (wave 24). Oracle:
//   Spellbook.cpp:746–762  MemorizeSpell: refuse when `SlotCountWithBonus <= memorizedSpells.size()`
//                          **unless** the book type is innate (`innate & (1 << spellType)`) **or**
//                          the page is sorcerer-style (`sorcerer & (1 << spellType)`)
//   Spellbook.cpp:446–449  SetBookType OR-accumulates the sorcerer bitmask
//   Spellbook.cpp:543–544  AddKnownSpell bumps SlotCount/SlotCountWithBonus for innate/song types,
//                          which is why an innate page can afford the extra copy
// The page's sentence — "the sorcerer bit lets MemorizeSpell exceed the normal slot cap" — is what
// the second and third cases below measure; the first case is the refusal it is an exception to.
import assert from "node:assert/strict";
import test from "node:test";
import { Spellbook } from "../../../packages/engine/src/core/Spellbook.js";

const WIZARD = 1; // IE_SPELL_TYPE_WIZARD (Spellbook.h:44)
const INNATE = 2; // IE_SPELL_TYPE_INNATE (Spellbook.h:52)

const spell = (resref, type) => ({ SpellResRef: resref, Type: type, Level: 0 });

function book() {
	// classic rules: innate mask 1 << IE_SPELL_TYPE_INNATE, no IWD2 book layout
	return new Spellbook({ hasFeature: () => false });
}

test("a full page refuses the next copy (Spellbook.cpp:750)", () => {
	const b = book();
	b.setMemorizableSpellsCount(2, WIZARD, 0);
	const sp = spell("spwi101", WIZARD);
	assert.equal(b.memorizeSpell(sp, false), true, "copy 1 of 2");
	assert.equal(b.memorizeSpell(sp, false), true, "copy 2 of 2");
	assert.equal(b.memorizeSpell(sp, false), false, "SlotCountWithBonus <= size → refuse");
	assert.equal(b.getMemorizedSpellsCount(WIZARD, 0), 2, "the refusal did not append");
});

test("the sorcerer bit lets the page exceed its cap (Spellbook.cpp:446–449, :751–754)", () => {
	const b = book();
	b.setMemorizableSpellsCount(1, WIZARD, 0);
	const sp = spell("spwi101", WIZARD);
	assert.equal(b.memorizeSpell(sp, false), true);
	assert.equal(b.memorizeSpell(sp, false), false, "capped before the bit");
	b.setBookType(1 << WIZARD);
	assert.equal(b.memorizeSpell(sp, false), true, "sorcerer page: no cap");
	assert.equal(b.getMemorizedSpellsCount(WIZARD, 0), 2);
	// SetBookType OR-accumulates, so a second call does not clear the wizard bit
	b.setBookType(1 << INNATE);
	assert.equal(b.memorizeSpell(sp, false), true, "the earlier bit survives");
});

test("an innate page never needs the sorcerer bit (Spellbook.cpp:750, :543–544)", () => {
	const b = book();
	b.setMemorizableSpellsCount(1, INNATE, 0);
	const sp = spell("spin101", INNATE);
	assert.equal(b.memorizeSpell(sp, false), true);
	assert.equal(b.memorizeSpell(sp, false), true, "innate & (1 << type) → no cap");
	assert.equal(b.getMemorizedSpellsCount(INNATE, 0), 2);
});
