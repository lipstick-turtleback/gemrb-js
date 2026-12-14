// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/spellbook-and-learning.md §"Actor::LearnSpell", step 1: the
// guard is `spellbook.HaveSpell(name, 0)`, and that overload is the **memorized** test — a
// merely known spell does not short-circuit the learn. The page used to gloss step 1 the
// other way round ("only a known copy counts"), which inverts the guard.
// Oracle spans:
//  - the guard: Actor.cpp:6405–6416 — `if (!(flags & LS_MEMO)) { if (spellbook.HaveSpell(spellname, 0)) return LSR_KNOWN; }`,
//    with the comment "don't fail if the spell is also memorized (for innates)".
//  - what HaveSpell(resref, flags) looks at: Spellbook.cpp:281–301 — it walks
//    `spells[i] -> memorizedSpells`, skips `!ms->Flags` (spent slots) and matches the resref;
//    `knownSpells` is never consulted. `flags & HS_DEPLETE` only decides whether the match is
//    spent on the way out.
//  - result codes: Spellbook.h:39–46 (LSR_OK 0, LSR_KNOWN 1).
// The consequence is visible: a known-but-unmemorized spell learns *again* (upstream adds a
// second known entry) instead of reporting LSR_KNOWN.
import assert from "node:assert/strict";
import test from "node:test";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import {
	LS_MEMO,
	LSR_KNOWN,
	LSR_OK,
	Spellbook,
} from "../../../packages/engine/src/core/Spellbook.js";

const REF = "SPWI304";
const WIZARD = 1; // spelltypes[IE_SPL_WIZARD], Spellbook.cpp:24
const PAGE = 2; // spell level 3 → page 2 (0-based)

/** A real book and an actor wired for `learnSpell`, with the spell record handed out fresh. */
function learner() {
	const record = () => ({
		Name: REF,
		SpellName: 1,
		SpellType: 1,
		SpellLevel: 3,
		PrimaryType: 1,
	});
	const book = new Spellbook({ hasFeature: () => false });
	const actor = new Actor({
		hasFeature: () => false,
		gameData: {
			getSpell: () => record(),
			freeSpell: () => {},
			getIntelligenceBonus: () => 0,
		},
	});
	actor.spellbook = book;
	actor.getBookMask = () => 1;
	actor.getStat = () => 0;
	return { actor, book };
}

/** Give the wizard page `count` slots so MemorizeSpell's cap check can pass. */
function armPage(book, count) {
	const page = book.spells[WIZARD][PAGE];
	page.SlotCount = count;
	page.SlotCountWithBonus = count;
	return page;
}

test("HaveSpell(resref, 0) is the memorized test, not the known test", () => {
	const { actor, book } = learner();
	assert.equal(book.haveSpell(REF, 0), false, "nothing known yet");
	assert.equal(actor.learnSpell(REF, 0), LSR_OK, "a fresh spell learns");
	assert.equal(book.knowSpell(REF, WIZARD, PAGE), true, "and it is a known spell now");
	assert.equal(book.haveSpell(REF, 0), false, "but a known spell is not a memorized one");
	// memorizing one copy flips the same query without touching the known list
	const page = armPage(book, 1);
	assert.equal(book.memorizeSpell(page.knownSpells[0], true), true, "one slot, one copy");
	assert.equal(book.haveSpell(REF, 0), true, "only the memorized copy answers true");
	// spending the slot (Flags → 0) flips it back — the query reads `Flags`, not existence
	book.depleteSpell(book.spells[WIZARD][PAGE].memorizedSpells[0]);
	assert.equal(book.haveSpell(REF, 0), false, "a spent copy does not count");
});

test("step 1 short-circuits only on a memorized copy; LS_MEMO bypasses it", () => {
	const { actor, book } = learner();
	// known, unmemorized: the guard does not fire, so the learn runs again (a second known entry)
	assert.equal(actor.learnSpell(REF, 0), LSR_OK);
	assert.equal(actor.learnSpell(REF, 0), LSR_OK, "still not LSR_KNOWN");
	assert.equal(book.spells[WIZARD][PAGE].knownSpells.length, 2, "upstream duplicates it");

	// memorized: now the guard fires
	armPage(book, 2);
	assert.equal(book.memorizeSpell(book.spells[WIZARD][PAGE].knownSpells[0], true), true);
	assert.equal(actor.learnSpell(REF, 0), LSR_KNOWN, "a memorized copy is LSR_KNOWN");

	// LS_MEMO is exactly the escape the oracle's comment describes (innates are added twice)
	assert.equal(actor.learnSpell(REF, LS_MEMO), LSR_OK, "LS_MEMO skips the guard");
	assert.equal(book.spells[WIZARD][PAGE].knownSpells.length, 3, "and adds its own copy");
	assert.equal(
		book.spells[WIZARD][PAGE].memorizedSpells.length,
		2,
		"LS_MEMO memorizes the new copy too",
	);
});
