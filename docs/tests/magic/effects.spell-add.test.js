// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/effects.md §5 "Eight opcodes derived from the shipped data" (the
// `Spell:Add` row, second batch): op 0xab copies a spell into the caster's book as an innate.
// Oracle spans:
//  - `fx_add_innate` FXOpcodes.cpp:5245–5256 — `bookType = 1 << IE_SPELL_TYPE_INNATE`, or
//    `1 << IE_IWD2_SPELL_INNATE | 1 << IE_IWD2_SPELL_SHAPE` on an IWD spellbook (it "forces a
//    lookup"), then `LearnSpell(fx->Resource, fx->Parameter2 | LS_MEMO, bookType)`; the comment
//    above the function says the Parameter2 handling is a GemRB extension. Returns FX_NOT_APPLIED
//    ("this is an instant, so it shouldn't stick").
//  - the actor side: `Actor::LearnSpell` Actor.cpp:6405–6421 — the resref is looked up, an innate
//    is memoized regardless of flags, and `LS_MEMO` is what skips the have-spell early out.
//  - the book side: `Spellbook::AddKnownSpell` Spellbook.cpp:525–544 — an innate bumps SlotCount
//    and SlotCountWithBonus by one (ieWord), which is the observable change a test can see.
// Numbers are literals: LS_MEMO 8, IE_SPELL_TYPE_INNATE 2, IE_IWD2_SPELL_INNATE 8,
// IE_IWD2_SPELL_SHAPE 10 (Spellbook.h:33–43, Spellbook.h spell-type block).
import assert from "node:assert/strict";
import test from "node:test";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { IE_SPL } from "../../../packages/engine/src/core/Spell.js";
import {
	IE_IWD2_SPELL_INNATE,
	IE_IWD2_SPELL_SHAPE,
	IE_SPELL_TYPE_INNATE,
	LS_MEMO,
	LS_STATS,
	LSR_KNOWN,
	LSR_OK,
	Spellbook,
} from "../../../packages/engine/src/core/Spellbook.js";
import { buildFxOpcodes, FX_RESULT } from "../../../packages/engine/src/index.js";

const LS_MEMO_LITERAL = 8; // Spellbook.h:36
const INNATE_TYPE = 2; // IE_SPELL_TYPE_INNATE
const INNATE_BOOK_BIT = 1 << INNATE_TYPE; // 4

const handler = () => new Map(buildFxOpcodes().map((d) => [d.name, d.fn])).get("Spell:Add");

/** A target whose `learnSpell` records what the handler asked for. */
function recorder({ iwd = false } = {}) {
	const calls = [];
	return {
		calls,
		spellbook: { isIWDSpellBook: () => iwd },
		learnSpell: (resref, flags, mask) => calls.push([resref, flags, mask]),
	};
}

test("Spell:Add asks the book for an innate, memorized, and never sticks", () => {
	const h = handler();
	const plain = recorder();
	assert.equal(
		h(null, plain, { Resource: "SPIN101", Parameter2: 0 }),
		FX_RESULT.NOT_APPLIED,
		"an instant: FX_NOT_APPLIED (FXOpcodes.cpp:5254)",
	);
	assert.deepEqual(plain.calls, [["SPIN101", LS_MEMO_LITERAL, INNATE_BOOK_BIT]]);
	// Parameter2 is OR'd into the learn flags, not replaced.
	const stats = recorder();
	h(null, stats, { Resource: "SPIN102", Parameter2: LS_STATS });
	assert.deepEqual(stats.calls, [["SPIN102", LS_STATS | LS_MEMO_LITERAL, INNATE_BOOK_BIT]]);
	// An IWD book swaps the mask for innate|shape so FindSpellType resolves the type.
	const iwd = recorder({ iwd: true });
	h(null, iwd, { Resource: "SPIN103", Parameter2: 0 });
	assert.deepEqual(iwd.calls, [
		["SPIN103", LS_MEMO_LITERAL, (1 << IE_IWD2_SPELL_INNATE) | (1 << IE_IWD2_SPELL_SHAPE)],
	]);
	assert.equal(
		(1 << IE_IWD2_SPELL_INNATE) | (1 << IE_IWD2_SPELL_SHAPE),
		1280,
		"1 << 8 | 1 << 10 — a mask with two bits set, so LearnSpell cannot take the single-bit short path",
	);
});

test("the spell really lands in the book as an innate, with a slot", () => {
	const seen = { freed: [] };
	const innate = { Name: "SPIN101", SpellType: IE_SPL.INNATE, SpellLevel: 1, SpellName: 4001 };
	const actor = new Actor({
		hasFeature: () => false, // bg2 book layout: three books, no ORDERED_KNOWN_SPELLS
		gameDifficulty: 1,
		gameData: {
			getSpell: (ref) => (ref === "SPIN101" ? { ...innate } : null),
			freeSpell: (spl, ref) => seen.freed.push(ref),
			getIntelligenceBonus: () => 100,
		},
		game: { shareXP: () => {} },
	});
	const book = new Spellbook({});
	actor.spellbook = book;
	assert.equal(
		handler()(null, actor, { Resource: "SPIN101", Parameter2: 0 }),
		FX_RESULT.NOT_APPLIED,
	);
	// The observable: one known innate, and the innate slot counter moved (Spellbook.cpp:543–544).
	const innateBook = book.spells[INNATE_TYPE];
	assert.equal(innateBook[0].knownSpells.length, 1, "the innate book gained one spell");
	assert.equal(innateBook[0].knownSpells[0].SpellResRef, "SPIN101");
	assert.equal(innateBook[0].SlotCount, 1);
	assert.equal(innateBook[0].SlotCountWithBonus, 1);
	assert.deepEqual(seen.freed, ["SPIN101"], "the lookup is released");
});

test("LS_MEMO is what makes a second copy legal; without it the actor reports known", () => {
	const innate = { Name: "SPIN101", SpellType: IE_SPL.INNATE, SpellLevel: 1, SpellName: 4001 };
	const make = () => {
		const actor = new Actor({
			hasFeature: () => false,
			gameDifficulty: 1,
			gameData: {
				getSpell: () => ({ ...innate }),
				freeSpell: () => {},
				getIntelligenceBonus: () => 100,
			},
			game: { shareXP: () => {} },
		});
		actor.spellbook = new Spellbook({});
		return actor;
	};
	const actor = make();
	handler()(null, actor, { Resource: "SPIN101", Parameter2: 0 });
	assert.equal(actor.learnSpell("SPIN101", 0), LSR_KNOWN, "flags without LS_MEMO short-circuit");
	assert.equal(actor.learnSpell("SPIN101", LS_MEMO), LSR_OK, "the handler's flags always memo");
	assert.equal(
		actor.spellbook.spells[INNATE_TYPE][0].knownSpells.length,
		2,
		"the handler added one, the bare call added none, the LS_MEMO call added one",
	);
});
