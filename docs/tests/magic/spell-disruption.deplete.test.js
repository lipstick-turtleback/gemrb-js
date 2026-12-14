// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/spell-disruption.md §"Does a disrupted cast consume the slot?":
// the page's most load-bearing claim — a disrupted cast has already spent its memorized slot.
// Oracle spans:
//  - `Actor::HandleCastingStance` Actor.cpp:4201–4213 runs **at cast start** (called from
//    `Scriptable::CastSpell`, Scriptable.cpp:1306) and calls
//    `spellbook.HaveSpell(resref, HS_DEPLETE)`; the ResRef overload
//    `Spellbook::HaveSpell(const ResRef&, ieDword)` Spellbook.cpp:281–301 depletes the first
//    matching memorized record as a *side effect* of that flag (`DepleteSpell(ms.get())`,
//    `:950–958`; plus `DepleteLevel` for a sorcerer book, `:294`).
//  - the interrupt is decided later, in the action loop: `SpellCore` casts at GSUtils.cpp:2368 and
//    only then asks `InterruptSpellcasting` (:2380 / :2386); that function (`:2191–2233`) prints
//    HCStrings::SpellDisrupted / SpellFailed, plays the verbal, and returns — it never touches the
//    book. The caller then only calls `ReleaseCurrentAction` (Scriptable.cpp:494–504), which drops
//    the action pointer and nothing else, so `CastSpellEnd` is never reached (:2394).
// This file pins the two halves a headless fixture can own: the depletion at stance time (with a
// no-deplete control and the third-edition exception) and the interrupt path's silence on the book.
import assert from "node:assert/strict";
import test from "node:test";
import { interruptSpellcasting } from "../../../packages/engine/src/core/GameScript/GSUtils.js";
import { Point } from "../../../packages/engine/src/core/Region.js";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import {
	CREKnownSpell,
	HS_DEPLETE,
	Spellbook,
} from "../../../packages/engine/src/core/Spellbook.js";

const HS_DEPLETE_LITERAL = 1; // Spellbook.h:30
const WIZARD = 1; // the wizard book index (Spellbook.h book order)

/** A real book with `refs` memorized at wizard level 0 (the slots a mxspl.2da row would grant). */
function bookWith(refs) {
	const book = new Spellbook({ hasFeature: () => false });
	if (refs.length === 0) return book;
	for (const ref of refs) book.addKnownSpell(new CREKnownSpell(ref, 0, WIZARD));
	const slots = book.spells[WIZARD][0];
	slots.SlotCount = refs.length;
	slots.SlotCountWithBonus = refs.length;
	for (const known of slots.knownSpells) book.memorizeSpell(known, true);
	return book;
}

const memorizedFlags = (book) =>
	book.spells[WIZARD][0].memorizedSpells.map((ms) => [ms.SpellResRef, ms.Flags]);

test("HS_DEPLETE is 1 and depletes the memorized record at stance time", () => {
	assert.equal(HS_DEPLETE, HS_DEPLETE_LITERAL);
	const book = bookWith(["SPWI304"]);
	const actor = new Actor({ hasFeature: () => false });
	actor.spellbook = book;
	assert.deepEqual(memorizedFlags(book), [["SPWI304", 1]], "one slot, unspent");
	// Actor.cpp:4201–4211 — deplete=true, instant=false: the stance is set and the slot is gone.
	assert.equal(actor.handleCastingStance("SPWI304", true, false), false, "the cast is allowed");
	assert.deepEqual(memorizedFlags(book), [["SPWI304", 0]], "the slot was spent before the window");
	assert.equal(book.haveSpell("SPWI304"), false, "and cannot be found again");
});

test("deplete=false leaves the slot alone; a missing spell is refused only when depleting", () => {
	const book = bookWith(["SPWI304"]);
	const actor = new Actor({ hasFeature: () => false });
	actor.spellbook = book;
	assert.equal(actor.handleCastingStance("SPWI304", false, false), false);
	assert.deepEqual(memorizedFlags(book), [["SPWI304", 1]], "scripted casts do not spend a slot");
	// HandleCastingStance's guard: deplete && !HaveSpell && !third → the cast is refused outright.
	assert.equal(actor.handleCastingStance("SPWI999", true, false), true, "unknown spell, refused");
	assert.equal(
		actor.handleCastingStance("SPWI999", false, false),
		false,
		"but legal without deplete",
	);
	// The third-edition arm skips the guard (IWD2 casts spells you do not have).
	const third = new Actor({ hasFeature: () => false });
	third.third = true;
	third.spellbook = bookWith([]);
	assert.equal(third.handleCastingStance("SPWI999", true, false), false);
});

test("the interrupt path prints and releases; it never refunds the slot", () => {
	const book = bookWith(["SPWI304", "SPWI305"]);
	const actor = new Actor({ hasFeature: () => false });
	actor.spellbook = book;
	actor.InParty = true;
	actor.objects = { LastSpellTarget: 0, LastTargetPos: { x: -1, y: -1 } };
	// The cast already happened: this is the state the action loop is in when damage lands.
	actor.handleCastingStance("SPWI304", true, false);
	const afterCast = memorizedFlags(book);
	assert.deepEqual(afterCast, [
		["SPWI304", 0],
		["SPWI305", 1],
	]);
	const seen = [];
	actor.InterruptCasting = true; // Actor::GetHit sets this when CheckSpellDisruption says so
	const aborted = interruptSpellcasting(actor, {
		displaymsg: {
			displayConstantString: (msg) => seen.push(["disrupted", msg]),
			displayConstantStringName: (msg) => seen.push(["failed", msg]),
		},
		displayStringCoreVC: (who, verbal) => seen.push(["verbal", verbal]),
	});
	assert.equal(aborted, true, "the action is abandoned");
	assert.equal(seen.length, 2, "one message and one verbal");
	assert.deepEqual(memorizedFlags(book), afterCast, "the book is exactly as the cast left it");
	assert.equal(book.haveSpell("SPWI304"), false, "no refund, no re-memorization");
});

test("a point cast spends the slot after clearing the old target (Scriptable.cpp:1266–1284)", () => {
	const book = bookWith(["SPWI304"]);
	const actor = new Actor({
		game: { time: { round_size: 90, attack_round_size: 100 } },
		hasFeature: () => false,
	});
	actor.spellbook = book;
	actor.SpellResRef = "SPWI304";
	actor.objects.LastSpellTarget = 77; // a stale actor target from an earlier cast
	actor.objects.LastTargetPos = new Point(9, 9);
	actor.canCast = () => true;
	actor.checkWildSurge = () => 0;
	actor.spellCast = () => 0;
	let atStance = null;
	const stance = actor.handleCastingStance.bind(actor);
	actor.handleCastingStance = (ref, deplete, instant) => {
		atStance = {
			slotStillThere: book.haveSpell(ref),
			lastTarget: actor.objects.LastSpellTarget,
			pointCleared: actor.objects.LastTargetPos.isInvalid(),
		};
		return stance(ref, deplete, instant);
	};
	assert.equal(actor.castSpellPoint(new Point(3, 4), true, false, false, 0), 0);
	assert.deepEqual(
		atStance,
		{ slotStillThere: true, lastTarget: 0, pointCleared: true },
		"the depleting lookup runs after :1266–1267 cleared the old target, before :1284 records the new one",
	);
	assert.deepEqual(memorizedFlags(book), [["SPWI304", 0]], "the point cast spent the slot");
	assert.deepEqual(
		[actor.objects.LastTargetPos.x, actor.objects.LastTargetPos.y],
		[3, 4],
		"and only then is the requested point stored",
	);
});
