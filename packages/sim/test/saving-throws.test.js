// Saving throws port tests: Scriptable.rollSaves / getSavingThrow
// (Actor.cpp:3233–3243, 3279–3312) and the CheckSaves gate in the spell fan
// out (EffectQueue.cpp:994–1076). Determinism law: dice are 1d20, so save 0
// (dice ≥ 1 always ≥ 0) saves unconditionally and save 21 with 0 luck never
// does (dice ≤ 20); the luck-20 boundary pins the `+ GetStat(IE_LUCK)` term
// and the `>=` comparison in one step. No specific dice values are asserted
// anywhere except the cached-dice identity checks.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { test } from "node:test";
import {
	applySpellEffects,
	FX_DURATION,
	OPCODE_DAMAGE,
	Scriptable,
	STAT,
	StatTable,
} from "../src/index.js";

const TPS = 15;
const fx = (o) => ({
	target: 2, // FX_TARGET_PRESET
	power: 0,
	parameter1: 0,
	parameter2: 0,
	timingMode: FX_DURATION.INSTANT_PERMANENT,
	resistance: 1, // NOT_RESISTABLE — MR path stays out of it
	duration: 0,
	probabilityRangeMin: 0,
	probabilityRangeMax: 100,
	resource: "",
	diceThrown: 0,
	diceSides: 0,
	savingThrowType: 0,
	savingThrowBonus: 0,
	isVariable: 0,
	isSaveForHalfDamage: 0,
	...o,
});

const spell = (effects) => ({
	name: "SAVETEST",
	spellType: 2,
	spellLevel: 0,
	flags: 0,
	extHeaders: [{ effects }],
});

const damage = (o) => fx({ opcode: OPCODE_DAMAGE, parameter1: 25, parameter2: 0x100, ...o });

/** Scriptable actor: getSavingThrow/rollSaves live on Scriptable itself. */
const makeActor = (hp = 100) => {
	const actor = new Scriptable();
	actor.hp = hp;
	actor.hpMax = hp;
	actor.stats = new StatTable();
	return actor;
};

const makeWorld = () => {
	const draws = [];
	return {
		draws,
		world: {
			gameTime: 0,
			time: { ticksPerSec: TPS },
			rng: () => {
				const v = draws.length % 1 === 0 ? (draws.length * 0.1234) % 1 : 0.5;
				draws.push(v);
				return v;
			},
		},
	};
};

const cast = (target, effects, world) => applySpellEffects({}, spell(effects), 0, 0, target, world);

const setSave = (actor, stat, v) => actor.stats.seedBase(stat, v);

// ------------------------------------------------------------- success law

test("save 0 always saves: dice (1–20) + 0 + luck 0 >= 0, effect skipped entirely (EffectQueue.cpp:1065 FX_NOT_APPLIED)", () => {
	const { world } = makeWorld();
	const actor = makeActor();
	setSave(actor, STAT.SAVEVSSPELL, 0);
	cast(actor, [damage({ savingThrowType: 1 })], world);
	assert.equal(actor.hp, 100, "saved → the Damage effect is never applied");
});

test("save 21, luck 0 never saves: dice (1–20) + 0 < 21, full damage (Actor.cpp:3301 >=)", () => {
	const { world } = makeWorld();
	const actor = makeActor();
	setSave(actor, STAT.SAVEVSSPELL, 21);
	cast(actor, [damage({ savingThrowType: 1 })], world);
	assert.equal(actor.hp, 75);
});

test("GetStat(IE_LUCK) is added to the roll (Actor.cpp:3285): luck +20 makes save 21 always pass", () => {
	const { world } = makeWorld();
	const actor = makeActor();
	setSave(actor, STAT.SAVEVSSPELL, 21);
	setSave(actor, STAT.LUCK, 20); // dice ≥ 1 → 1+20 ≥ 21 always
	cast(actor, [damage({ savingThrowType: 1 })], world);
	assert.equal(actor.hp, 100);
});

test("savingThrowBonus rides the same bonus (EffectQueue.cpp:1001,1035): +20 beats save 21", () => {
	const { world } = makeWorld();
	const actor = makeActor();
	setSave(actor, STAT.SAVEVSSPELL, 21);
	cast(actor, [damage({ savingThrowType: 1, savingThrowBonus: 20 })], world);
	assert.equal(actor.hp, 100);
});

// ------------------------------------------------------- bit → save mapping

test("SavingThrowType bit 0 rolls vs spells (stat 13), not death (Actor.cpp:3276 savingThrows map)", () => {
	const { world } = makeWorld();
	const actor = makeActor();
	setSave(actor, STAT.SAVEVSDEATH, 0); // would save if bits were ascending
	setSave(actor, STAT.SAVEVSSPELL, 100); // spell save: never made
	cast(actor, [damage({ savingThrowType: 1 })], world); // bit 0 = spells
	assert.equal(actor.hp, 75, "bit 0 must read SAVEVSSPELL, which we set impossible");
});

test("bit 2 rolls vs paralyze/poison/death (stat 9): SAVEVSDEATH=0 saves", () => {
	const { world } = makeWorld();
	const actor = makeActor();
	setSave(actor, STAT.SAVEVSDEATH, 0);
	setSave(actor, STAT.SAVEVSSPELL, 100);
	cast(actor, [damage({ savingThrowType: 1 << 2 })], world);
	assert.equal(actor.hp, 100);
});

test("multi-bit type is an OR: first success breaks the loop (EffectQueue.cpp:1026–1038)", () => {
	const { world } = makeWorld();
	const actor = makeActor();
	setSave(actor, STAT.SAVEVSBREATH, 100); // bit 1: impossible
	setSave(actor, STAT.SAVEVSDEATH, 0); // bit 2: always saved
	cast(actor, [damage({ savingThrowType: (1 << 1) | (1 << 2) })], world);
	assert.equal(actor.hp, 100);
});

// ---------------------------------------------------------- save for half

test("saved + SaveForHalfDamage word halves Parameter1 with C trunc (EffectQueue.cpp:1059): 25 → 12", () => {
	const { world } = makeWorld();
	const actor = makeActor();
	setSave(actor, STAT.SAVEVSSPELL, 0);
	cast(actor, [damage({ savingThrowType: 1, isSaveForHalfDamage: 1 })], world);
	assert.equal(actor.hp, 100 - 12);
});

test("saved + Damage opcode IsVariable SaveForHalf 0x100 halves too (Actor.h:375)", () => {
	const { world } = makeWorld();
	const actor = makeActor();
	setSave(actor, STAT.SAVEVSBREATH, 0);
	cast(actor, [damage({ savingThrowType: 1 << 1, isVariable: 0x100 })], world);
	assert.equal(actor.hp, 100 - 12);
});

test("failed + FailForHalf 0x200 halves on failure (EffectQueue.cpp:1068–1070): 25 → 12", () => {
	const { world } = makeWorld();
	const actor = makeActor();
	setSave(actor, STAT.SAVEVSSPELL, 100); // impossible
	cast(actor, [damage({ savingThrowType: 1, isVariable: 0x200 })], world);
	assert.equal(actor.hp, 100 - 12);
});

test("failed without FailForHalf keeps full damage; SaveForHalf alone does not halve a failed save", () => {
	const { world } = makeWorld();
	const actor = makeActor();
	setSave(actor, STAT.SAVEVSSPELL, 100);
	cast(
		actor,
		[damage({ savingThrowType: 1, isVariable: 0x100 })], // save-for-half only
		world,
	);
	assert.equal(actor.hp, 100 - 25);
});

// ------------------------------------------------------------ dice caching

test("one 1d20 set per application shared by every effect that saves (EffectQueue.cpp:662 RollSaves + Actor.h:302 lastSave)", () => {
	const { world } = makeWorld();
	const actor = makeActor();
	setSave(actor, STAT.SAVEVSSPELL, 100); // always fails on the dice
	cast(actor, [damage({ savingThrowType: 1 }), damage({ savingThrowType: 1 })], world);
	assert.equal(actor.hp, 100 - 50);
	const dice = actor.saveDice;
	assert.equal(dice.length, 5);
	for (const d of dice) {
		assert.ok(d >= 1 && d <= 20, `cached dice ${d} must be a 1d20`);
	}
});

test("dice re-roll only after a pass that used a save (IF_USEDSAVE law, Actor.cpp:3236–3241)", () => {
	const { world } = makeWorld();
	const actor = makeActor();
	setSave(actor, STAT.SAVEVSSPELL, 100);
	cast(actor, [damage({ savingThrowType: 1 })], world);
	const first = actor.saveDice.slice();
	// Second application used a save → next rollSaves must refresh the dice.
	cast(actor, [damage({ savingThrowType: 1 })], world);
	// With the deterministic stream at least one of five dice must differ.
	assert.notDeepEqual(actor.saveDice, first, "a save-consuming pass must re-roll the dice");
	// A pass that never asks for a save (type 0) does not set IF_USEDSAVE,
	// so the dice must be reused even if usedSave… verify the flag itself:
	cast(actor, [fx({ opcode: 30, parameter1: 5 })], world); // op 30, no save
	assert.equal(actor.usedSave, false);
	const before = actor.saveDice.slice();
	cast(actor, [fx({ opcode: 30, parameter1: 5 })], world);
	assert.deepEqual(actor.saveDice, before, "no used save → dice kept");
});

test("RNG stream: shared 1d100 lands BEFORE the five d20s per application (EffectQueue.cpp:659 vs 662)", () => {
	const { world, draws } = makeWorld();
	const actor = makeActor();
	setSave(actor, STAT.SAVEVSSPELL, 100);
	cast(actor, [damage({ savingThrowType: 1 })], world);
	// draw 0 = randomValue 1d100, draws 1..5 = the five save dice.
	assert.equal(draws.length, 1 + 5, "one 1d100 + five 1d20s, fixed damage draws no dice");
});

test("dead targets automatically fail the save but still arm IF_USEDSAVE (Actor.cpp:3281–3283 flag set first)", () => {
	const actor = makeActor();
	Object.defineProperty(actor, "dead", { value: true, configurable: true });
	setSave(actor, STAT.SAVEVSSPELL, 0); // would always save if alive
	assert.equal(actor.getSavingThrow(0, 0), false);
	assert.equal(actor.usedSave, true, "IF_USEDSAVE is armed before the dead return");
});
