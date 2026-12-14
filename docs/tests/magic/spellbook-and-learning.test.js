// SPDX-License-Identifier: GPL-2.0-or-later
// The learning laws of docs/engine/mechanics/magic/spellbook-and-learning.md, driven through the
// real `fxLearnSpell` (op 147) and `Actor.learnSpell`:
//  - the LS_* flag values and LSR_* result codes are the page's numbers (Spellbook.h:33–43);
//  - op 147 calls `LearnSpell(fx.Resource, fx.Parameter1 ^ LS_STATS)` (FXOpcodes.cpp:4794), so the
//    chance-to-learn roll is **on** by default and Parameter1 toggles it;
//  - the actor side: a memorized-only copy is refused (`HaveSpell(resref, 0)` walks
//    `memorizedSpells`, Spellbook.cpp:281–301), innate auto-memo, invalid resref, the difficulty gate,
//    the Intelligence threshold, the specialist ±15 (BG2 only), the book-mask lookup, the
//    message choice and the XP guard (Actor.cpp:6405–6477).
import assert from "node:assert/strict";
import test from "node:test";
import { Actor, Difficulty } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { IE_SPL } from "../../../packages/engine/src/core/Spell.js";
import {
	LS_ADDXP,
	LS_LEARN,
	LS_MEMO,
	LS_NOXP,
	LS_STATS,
	LSR_FAILED,
	LSR_FULL,
	LSR_INVALID,
	LSR_KNOWN,
	LSR_LEVEL,
	LSR_OK,
	LSR_STAT,
} from "../../../packages/engine/src/core/Spellbook.js";
import { UNHARDCODED_BG2EE } from "../../../packages/engine/src/data/unhardcoded/bg2ee.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";
import { HCStrings } from "../../../packages/engine/src/includes/strrefs.js";
import { EFFECT_FLAGS, FX_RESULT, OpcodeRegistry } from "../../../packages/engine/src/index.js";
import { buildFxOpcodes } from "../../../packages/engine/src/plugins/FXOpcodes/handlers.js";
import { parseIds } from "../../../packages/engine/src/plugins/IDSImporter/IDSImporter.js";

/**
 * An actor with a book that records what it was asked to learn, and services that record the
 * release, the message and the XP. `spell` is what `GetSpell` returns (null = missing).
 */
function learner({
	spell = { SpellName: 3001, SpellType: IE_SPL.WIZARD, PrimaryType: 1 },
	known = false,
	difficulty = Difficulty.Normal,
	intBonus = 50,
	roll = 0,
	third = false,
	kit = 0,
	kitIndex = 0,
	explev = 3,
	bookMask = 0x21,
} = {}) {
	const seen = { learned: [], freed: [], messages: [], xp: [], masks: [] };
	const actor = new Actor({
		hasFeature: (flag) => (flag === 0x8 ? third : false), // GFFlags.RULES_3ED
		gameDifficulty: difficulty,
		gameData: {
			getSpell: (ref) => (spell ? { ...spell } : null),
			freeSpell: (spl, ref) => seen.freed.push(ref),
			getIntelligenceBonus: (modtype, stat) => intBonus,
			getXPBonus: (kind, level) => {
				seen.xp.push([kind, level]);
				return 250;
			},
		},
		game: { shareXP: (xp, mode) => seen.xp.push(["share", xp, mode]) },
		displaymsg: {
			displayConstantStringName: (msg) => seen.messages.push(msg),
		},
		getString: (ref) => `str${ref}`,
		getTokenDictionary: () => ({ set: () => {} }),
	});
	// `learnSpell` reads `svc().third`, so the IWD2 latch must sit on the services too
	actor.third = third;
	actor.services.third = third;
	actor.spellbook = {
		haveSpell: () => known,
		learnSpell: (spl, memo, mask, kitArg, level) => {
			seen.learned.push({ memo, mask, kit: kitArg, level });
			return explev;
		},
	};
	actor.getBookMask = () => bookMask;
	actor.getKitIndex = () => kitIndex;
	actor.luckyRoll = () => roll;
	actor.Modified[IE.IE_KIT] = kit;
	actor.Modified[IE.IE_INT] = 12;
	return { actor, seen };
}

test("the LS_* flags and LSR_* codes are the page's numbers", () => {
	assert.deepEqual([LS_ADDXP, LS_LEARN, LS_STATS, LS_MEMO, LS_NOXP], [1, 2, 4, 8, 16]);
	assert.deepEqual(
		[LSR_OK, LSR_KNOWN, LSR_INVALID, LSR_FAILED, LSR_STAT, LSR_LEVEL, LSR_FULL],
		[0, 1, 2, 3, 4, 5, 6],
	);
});

test("op 147 passes Parameter1 ^ LS_STATS and returns instant (FXOpcodes.cpp:4787–4796)", () => {
	const ids = parseIds(UNHARDCODED_BG2EE["effects.ids"], "effects.ids");
	assert.equal(ids.valueOf("Spell:Learn"), 147, "0x93");
	const reg = new OpcodeRegistry();
	reg.registerOpcodes(buildFxOpcodes());
	reg.init({ 147: "Spell:Learn" });
	const desc = reg.getOpcodeDesc(147);
	assert.equal(desc.flags & EFFECT_FLAGS.NO_ACTOR, 0, "op 147 acts on an actor target");
	// the page's law, as a literal vector: Parameter1 is XORed with LS_STATS
	for (const [parameter1, flags] of [
		[0, LS_STATS],
		[LS_STATS, 0],
		[LS_ADDXP, LS_ADDXP | LS_STATS],
		[LS_MEMO, LS_MEMO | LS_STATS],
		[LS_ADDXP | LS_LEARN | LS_NOXP, LS_ADDXP | LS_LEARN | LS_NOXP | LS_STATS],
	]) {
		const calls = [];
		const target = { learnSpell: (name, f) => calls.push([name, f]) };
		const fx = { Resource: "SPWI304", Parameter1: parameter1 };
		assert.equal(desc.fn(null, target, fx), FX_RESULT.NOT_APPLIED, "always FX_NOT_APPLIED");
		assert.deepEqual(calls, [["SPWI304", flags]], `Parameter1 ${parameter1}`);
	}
});

test("known spell, missing resref and innate auto-memo (Actor.cpp:6407–6421)", () => {
	// LSR_KNOWN before any spell lookup
	const known = learner({ known: true });
	assert.equal(known.actor.learnSpell("SPWI304", 0), LSR_KNOWN);
	assert.deepEqual(known.seen.learned, [], "nothing is learned twice");
	// …unless LS_MEMO is set, which skips the check (the innate path)
	const memo = learner({ known: true });
	assert.equal(memo.actor.learnSpell("SPWI304", LS_MEMO), LSR_OK);
	assert.equal(memo.seen.learned.length, 1);
	// a missing spell is invalid, and nothing was borrowed, so nothing to release
	const missing = learner({ spell: null });
	assert.equal(missing.actor.learnSpell("SPWI999", 0), LSR_INVALID);
	assert.deepEqual(missing.seen.freed, []);
	assert.deepEqual(missing.seen.learned, []);
	// an innate is memorized even when the caller did not ask
	const innate = learner({ spell: { SpellName: 1, SpellType: IE_SPL.INNATE } });
	assert.equal(innate.actor.learnSpell("SPIN101", 0), LSR_OK);
	assert.equal(innate.seen.learned[0].memo, LS_MEMO, "flags |= LS_MEMO");
});

test("the chance-to-learn roll: difficulty gate, Int threshold, specialist ±15", () => {
	// at Normal or below, LS_STATS rolls nothing at all
	let draws = 0;
	const normal = learner({ difficulty: Difficulty.Normal, roll: 100 });
	const realRoll = normal.actor.luckyRoll.bind(normal.actor);
	normal.actor.luckyRoll = (...args) => {
		draws++;
		return realRoll(...args);
	};
	assert.equal(normal.actor.learnSpell("SPWI304", LS_STATS), LSR_OK);
	assert.equal(draws, 0, "no roll at Normal difficulty");

	// above Normal: roll > Intelligence bonus fails, and the borrow is released
	const fail = learner({ difficulty: Difficulty.Core, intBonus: 40, roll: 41 });
	assert.equal(fail.actor.learnSpell("SPWI304", LS_STATS), LSR_FAILED);
	assert.deepEqual(
		fail.seen.freed,
		["SPWI304"],
		"the port releases on failure (Actor.cpp:6438–6440)",
	);
	assert.deepEqual(fail.seen.learned, [], "and does not learn");
	// roll == bonus is not a failure (`roll > bonus`)
	const edge = learner({ difficulty: Difficulty.Core, intBonus: 41, roll: 41 });
	assert.equal(edge.actor.learnSpell("SPWI304", LS_STATS), LSR_OK);

	// specialist: kit == 1 << (PrimaryType + 5) → +15, any other kit → -15 (BG2 only)
	// PrimaryType 1 → 1 << 6 = 64
	const school = learner({
		difficulty: Difficulty.Core,
		intBonus: 55,
		roll: 40,
		kit: 64,
		kitIndex: 1,
	});
	assert.equal(school.actor.learnSpell("SPWI304", LS_STATS), LSR_OK, "40 + 15 = 55 ≤ 55");
	// any other kit of a specialist school: 40 - 15 = 25, which beats a 24 bonus
	const other = learner({
		difficulty: Difficulty.Core,
		intBonus: 24,
		roll: 40,
		kit: 128,
		kitIndex: 1,
	});
	assert.equal(other.actor.learnSpell("SPWI304", LS_STATS), LSR_FAILED, "25 > 24");
	// and 25 = 25 passes (the comparison is strict)
	const same = learner({
		difficulty: Difficulty.Core,
		intBonus: 25,
		roll: 40,
		kit: 128,
		kitIndex: 1,
	});
	assert.equal(same.actor.learnSpell("SPWI304", LS_STATS), LSR_OK, "25 is not > 25");

	// IWD2 (third) turns the specialist adjustment off entirely
	const third = learner({
		difficulty: Difficulty.Core,
		intBonus: 40,
		roll: 40,
		kit: 64,
		kitIndex: 1,
		third: true,
	});
	assert.equal(third.actor.learnSpell("SPWI304", LS_STATS), LSR_OK, "no ±15 under RULES_3ED");
	// and without LS_STATS nothing is rolled, however high the difficulty
	const noStats = learner({ difficulty: Difficulty.Insane, roll: 100, intBonus: 0 });
	assert.equal(noStats.actor.learnSpell("SPWI304", 0), LSR_OK);
});

test("the book mask: -1 means the actor's own GetBookMask, and a zero level is invalid", () => {
	const own = learner({ bookMask: 0x21 });
	own.actor.learnSpell("SPWI304", 0);
	assert.equal(own.seen.learned[0].mask, 0x21, "bookmask -1 → GetBookMask()");
	const passed = learner();
	passed.actor.learnSpell("SPWI304", 0, 0x0f);
	assert.equal(passed.seen.learned[0].mask, 0x0f, "an explicit mask is used as given");
	// explev 0: the spell is released first, then LSR_INVALID
	const zero = learner({ explev: 0 });
	assert.equal(zero.actor.learnSpell("SPWI304", 0), LSR_INVALID);
	assert.deepEqual(zero.seen.freed, ["SPWI304"]);
	// a successful learn releases the borrow too
	const ok = learner();
	assert.equal(ok.actor.learnSpell("SPWI304", 0), LSR_OK);
	assert.deepEqual(ok.seen.freed, ["SPWI304"]);
});

test("feedback by spell type and the XP guard (Actor.cpp:6448–6476)", () => {
	// LS_LEARN: GotSpell / GotAbility / GotSong by SpellType
	for (const [type, message] of [
		[IE_SPL.WIZARD, HCStrings.GotSpell],
		[IE_SPL.INNATE, HCStrings.GotAbility],
		[IE_SPL.SONG, HCStrings.GotSong],
	]) {
		const { actor, seen } = learner({ spell: { SpellName: 9, SpellType: type } });
		actor.learnSpell("SPWI304", LS_LEARN);
		assert.deepEqual(seen.messages, [message], `SpellType ${type}`);
	}
	// without LS_LEARN there is no message
	const quiet = learner();
	quiet.actor.learnSpell("SPWI304", 0);
	assert.deepEqual(quiet.seen.messages, []);
	// LS_ADDXP shares XP once; LS_NOXP cancels it
	const addxp = learner();
	addxp.actor.learnSpell("SPWI304", LS_ADDXP);
	assert.deepEqual(
		addxp.seen.xp,
		[
			[2, 3],
			["share", 250, 1],
		],
		"GetXPBonus(XP_LEARNSPELL=2, explev) then ShareXP(…, SX_DIVIDE=1)",
	);
	const noxp = learner();
	noxp.actor.learnSpell("SPWI304", LS_ADDXP | LS_NOXP);
	assert.deepEqual(noxp.seen.xp, [], "LS_NOXP overrides LS_ADDXP");
});
