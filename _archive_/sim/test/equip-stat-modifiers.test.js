// Round 308: the ITM-equip census stat modifiers — save-throw modifiers (ops 33–37,
// HandleBonus SUBTRACTION arms: BG2 ReverseToHit=1, gemrb.ini:146), StealthModifier
// (59) / HideInShadowsModifier (275) (STAT_MOD, no inversion), MovementRateModifier
// (126, cutscene-skipped). Surfaced by the ITM equip opcode census.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { ensureFxqueue, FX_DURATION, Game, Scriptable, STAT, StatTable } from "@grb/sim";

const makeActor = () => {
	const a = new Scriptable({ scriptName: "A" });
	a.stats = new StatTable();
	return a;
};
const fx = (opcode, p1, p2 = 0, timingMode = FX_DURATION.INSTANT_LIMITED) => ({
	opcode,
	target: 2,
	parameter1: p1,
	parameter2: p2,
	timingMode,
	duration: 99999,
	resistance: 0,
	probabilityRangeMin: 0,
	probabilityRangeMax: 100,
	diceThrown: 0,
	diceSides: 0,
	savingThrowType: 0,
	savingThrowBonus: 0,
	isVariable: 0,
});
const apply = (a, opcode, p1, p2, timingMode) => {
	const g = new Game({ rng: () => 0.5 });
	ensureFxqueue(a).applyEffectOnTarget(fx(opcode, p1, p2, timingMode), a, g);
	return g;
};

test("op 33 SaveVsDeathModifier subtracts (BG2 HandleBonus SUB arm)", () => {
	const a = makeActor();
	a.stats.setBase(STAT.SAVEVSDEATH, 10);
	apply(a, 33, 2);
	assert.equal(a.stats.getStat(STAT.SAVEVSDEATH), 8);
});

test("op 37 SaveVsSpellsModifier INSTANT_PERMANENT writes the base (negated)", () => {
	const a = makeActor();
	a.stats.setBase(STAT.SAVEVSSPELL, 12);
	apply(a, 37, -2, 0, FX_DURATION.INSTANT_PERMANENT);
	assert.equal(a.stats.getBase(STAT.SAVEVSSPELL), 14);
});

test("ops 34/35/36 target their own save stats (bonus-form: +1 improves)", () => {
	const a = makeActor();
	apply(a, 34, 1);
	apply(a, 35, 2);
	apply(a, 36, 3);
	assert.equal(a.stats.getSignedStat(STAT.SAVEVSWANDS), -1);
	assert.equal(a.stats.getSignedStat(STAT.SAVEVSPOLY), -2);
	assert.equal(a.stats.getSignedStat(STAT.SAVEVSBREATH), -3);
});

test("op 59 StealthModifier adds to STEALTH (STAT_MOD)", () => {
	const a = makeActor();
	a.stats.setBase(STAT.STEALTH, 40);
	apply(a, 59, 15);
	assert.equal(a.stats.getStat(STAT.STEALTH), 55);
});

test("op 275 HideInShadowsModifier adds to HIDEINSHADOWS", () => {
	const a = makeActor();
	a.stats.setBase(STAT.HIDEINSHADOWS, 30);
	apply(a, 275, 10);
	assert.equal(a.stats.getStat(STAT.HIDEINSHADOWS), 40);
});

test("op 126 MovementRateModifier modifies MOVEMENTRATE", () => {
	const a = makeActor();
	a.stats.setBase(STAT.MOVEMENTRATE, 9);
	apply(a, 126, 3);
	assert.equal(a.stats.getStat(STAT.MOVEMENTRATE), 12);
});

test("op 126 in a cutscene skips the modification", () => {
	const a = makeActor();
	a.stats.setBase(STAT.MOVEMENTRATE, 9);
	const g = new Game({ rng: () => 0.5 });
	g.cutSceneMode = true;
	ensureFxqueue(a).applyEffectOnTarget(fx(126, 3), a, g);
	assert.equal(a.stats.getStat(STAT.MOVEMENTRATE), 9);
});
