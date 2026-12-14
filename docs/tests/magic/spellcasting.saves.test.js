// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/spellcasting.md §"Saving throws, probability, and resistance":
// the 2E save arithmetic and the branch the page used to flatten.
//   if (!third) {                       // classic BG2 — Actor.cpp:3287–3310
//     ret = cached d20 + modifier + GetStat(IE_LUCK);
//     if (fx && sfx) ret = AdjustSaveVsSchool(ret, fx.PrimaryType, sfx);   // Parameter2 1/2/else
//     success = ret >= GetStat(savingThrows[type]);                        // "reaches" it
//   } else { ... }                      // 3E/IWD2: roll + save + modifier vs 10+level+bonus
// The school record, the Luck term and the comparison against the table are all inside the
// `!third` arm: a RULES_3ED game never applies them. `adjustSaveVsSchool` is module-private, so
// this file reaches it the only way a caller does — through `getSavingThrow` with a live
// SaveVsSchoolModifier record.
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "../../../packages/engine/src/core/globals.js";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { IE } from "../../../packages/engine/src/index.js";

const third = (f) => f === GFFlags.RULES_3ED;

/** The five save stats, in the order `getSavingThrow`'s type index uses (Actor.cpp:3276). */
const SAVE_STATS = [
	IE.IE_SAVEVSSPELL,
	IE.IE_SAVEVSBREATH,
	IE.IE_SAVEVSDEATH,
	IE.IE_SAVEVSWANDS,
	IE.IE_SAVEVSPOLY,
];

/**
 * A caster-side actor whose cached d20, stat table and school record are all literal. `stats`
 * is keyed by stat number; anything unlisted reads 0 like a fresh CRE.
 */
function defender({ stats = {}, thirdEdition = false, school = null } = {}) {
	const a = new Actor({ hasFeature: thirdEdition ? third : () => false });
	a.lastSave.savingThrow = [10, 10, 10, 10, 10];
	a.getStat = (stat) => stats[stat] ?? 0;
	a.fxqueue = { hasEffect: () => school };
	return a;
}

/** A `SaveVsSchoolModifier` record; `IsVariable` is the school it targets. */
const schoolRecord = (school, parameter1, parameter2) => ({
	IsVariable: school,
	Parameter1: parameter1,
	Parameter2: parameter2,
});

const effect = (primaryType) => ({
	PrimaryType: primaryType,
	Opcode: 0,
	SourceRef: "SPWI001",
	SpellLevel: 3,
});

test("the 2E save is d20 + modifier + Luck, and it succeeds on reaching the stat", () => {
	const stats = { [SAVE_STATS[0]]: 12 };
	const near = defender({ stats });
	assert.equal(near.getSavingThrow(0, 0, effect(0)), false, "10 < 12");
	const exact = defender({ stats });
	assert.equal(exact.getSavingThrow(0, 2, effect(0)), true, "10 + 2 = 12 reaches it");
	const luck = defender({ stats: { ...stats, [IE.IE_LUCK]: 3 } });
	assert.equal(luck.getSavingThrow(0, -1, effect(0)), true, "10 - 1 + 3 = 12, Luck counts");
	// A dead defender never saves, whatever the roll.
	const dead = defender({ stats });
	dead.Modified[IE.IE_STATE_ID] = IE.STATE_DEAD;
	assert.equal(dead.getSavingThrow(0, 50, effect(0)), false);
});

test("AdjustSaveVsSchool: Parameter2 1 replaces, 2 scales by percent, anything else adds", () => {
	const stats = { [SAVE_STATS[0]]: 12 };
	// replace: the sum becomes Parameter1 outright
	const replace = defender({ stats, school: schoolRecord(3, 20, 1) });
	assert.equal(replace.getSavingThrow(0, -2, effect(3)), true, "8 -> 20");
	const zero = defender({ stats, school: schoolRecord(3, 4, 1) });
	assert.equal(zero.getSavingThrow(0, -2, effect(3)), false, "8 -> 4, below 12");
	// percent: trunc(8 * 50 / 100) = 4
	const half = defender({ stats, school: schoolRecord(3, 50, 2) });
	assert.equal(half.getSavingThrow(0, -2, effect(3)), false);
	const eighty = defender({ stats, school: schoolRecord(3, 200, 2) });
	assert.equal(eighty.getSavingThrow(0, -2, effect(3)), true, "trunc(8 * 200 / 100) = 16");
	// add: every other mode
	const add = defender({ stats, school: schoolRecord(3, 4, 0) });
	assert.equal(add.getSavingThrow(0, -2, effect(3)), true, "8 + 4 = 12");
	// the record only applies to its own school
	const other = defender({ stats, school: schoolRecord(4, 20, 1) });
	assert.equal(
		other.getSavingThrow(0, -2, effect(3)),
		false,
		"school 4 does not rewrite a school-3 save",
	);
});

test("3E rules drop Luck and the table; the stat becomes a bonus against 10 + level + save bonus", () => {
	const stats = { [SAVE_STATS[0]]: 2, [IE.IE_LUCK]: 3 };
	const three = defender({ stats, thirdEdition: true });
	// roll 10 + save 2 + modifier 0 = 12 vs DC 10 + SpellLevel 3 + SavingThrowBonus 0 = 13.
	assert.equal(three.getSavingThrow(0, 0, effect(3)), false, "12 < 13");
	assert.equal(three.getSavingThrow(0, 1, effect(3)), true, "13 >= 13");
	// Luck is not part of this arm: the same +3 changes nothing (it would in 2E).
	const lucky = defender({ stats: { ...stats, [IE.IE_LUCK]: 300 }, thirdEdition: true });
	assert.equal(lucky.getSavingThrow(0, 0, effect(3)), false);
	// The category stat is a bonus, never the limit: with a DC of 10 the roll passes even
	// though it is far below the stat.
	const lowDC = defender({ stats, thirdEdition: true });
	assert.equal(lowDC.getSavingThrow(0, 0, { ...effect(3), SpellLevel: 0 }), true, "12 >= 10");
});

test("the school rewrite is the one term that survives into 3E (Actor.cpp:3367)", () => {
	const stats = { [SAVE_STATS[0]]: 2 };
	const plain = defender({ stats, thirdEdition: true });
	assert.equal(plain.getSavingThrow(0, 0, effect(3)), false, "12 < 13 without a record");
	const rewritten = defender({ stats, thirdEdition: true, school: schoolRecord(3, 20, 1) });
	assert.equal(
		rewritten.getSavingThrow(0, 0, effect(3)),
		true,
		"the replace mode sets the sum to 20",
	);
	const otherSchool = defender({ stats, thirdEdition: true, school: schoolRecord(4, 20, 1) });
	assert.equal(
		otherSchool.getSavingThrow(0, 0, effect(3)),
		false,
		"and it still targets one school",
	);
});
