// Pass-3 parity recheck (round 268): State:Charmed (op 5). fx_set_charmed_state
// (FXOpcodes.cpp:1141): the target's EA flips to the caster's side for the duration.
// Parameter1 = GENERAL race gate; Parameter2 = charm flavor (0/1 charmed, 2/3 dire,
// 4 domination, 5 thrall; 1000+ no-message twins). FirstApply clears actions and records
// caster-enemy/player-charmed in DiceThrown/DiceSides. Only the newest charm applies.
// IE_EA via setStat (resetStats restores); actor.allegiance flipped + restored on expiry.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	EA,
	ensureFxqueue,
	FX_DURATION,
	Game,
	OPCODE_CHARM,
	Scriptable,
	STAT,
	STATE,
	StatTable,
} from "@grb/sim";

const makeActor = (allegiance) => {
	const a = new Scriptable({ scriptName: "TARGET" });
	a.stats = new StatTable();
	a.hp = a.hpMax = 20;
	a.allegiance = allegiance;
	return a;
};
const charmFx = (o) => ({
	opcode: OPCODE_CHARM,
	target: 2,
	parameter1: 0,
	parameter2: 0,
	timingMode: FX_DURATION.INSTANT_LIMITED,
	duration: 60,
	resistance: 1,
	probabilityRangeMin: 0,
	probabilityRangeMax: 100,
	diceThrown: 0,
	diceSides: 0,
	savingThrowType: 0,
	savingThrowBonus: 0,
	isVariable: 0,
	...o,
});
const game = () => new Game({ rng: () => 0.5 });

test("charm sets STATE_CHARMED and flips a non-party target to EA.CHARMED", () => {
	const g = game();
	const target = makeActor(EA.NEUTRAL);
	const caster = makeActor(EA.PC); // non-enemy caster
	ensureFxqueue(target).applyEffectOnTarget(charmFx({ caster }), target, g);
	assert.ok(target.stats.getStat(STAT.STATE_ID) & STATE.CHARMED, "STATE_CHARMED set");
	assert.equal(target.allegiance, EA.CHARMED, "non-enemy caster → CHARMED");
	assert.equal(target.stats.getStat(STAT.EA), EA.CHARMED, "IE_EA stat set");
});

test("an enemy caster charms a non-party target to EA.ENEMY", () => {
	const g = game();
	const target = makeActor(EA.NEUTRAL);
	const caster = makeActor(EA.ENEMY); // enemy caster
	ensureFxqueue(target).applyEffectOnTarget(charmFx({ caster }), target, g);
	assert.equal(target.allegiance, EA.ENEMY, "enemy caster → ENEMY");
});

test("a charmed PC gets EA.CHARMED (non-enemy) or EA.CHARMEDPC (enemy)", () => {
	const g = game();
	const pc = makeActor(EA.PC);
	pc.isPC = true;
	g.party.push(pc);
	ensureFxqueue(pc).applyEffectOnTarget(charmFx({ caster: makeActor(EA.PC) }), pc, g);
	assert.equal(pc.allegiance, EA.CHARMED, "player charmed, non-enemy → CHARMED");
	const pc2 = makeActor(EA.PC);
	pc2.isPC = true;
	ensureFxqueue(pc2).applyEffectOnTarget(charmFx({ caster: makeActor(EA.ENEMY) }), pc2, g);
	assert.equal(pc2.allegiance, EA.CHARMEDPC, "player charmed, enemy → CHARMEDPC");
});

test("the GENERAL race gate refuses a mismatched target", () => {
	const g = game();
	const target = makeActor(EA.NEUTRAL);
	target.stats.setBase(STAT.GENERAL, 1); // human
	ensureFxqueue(target).applyEffectOnTarget(
		charmFx({ caster: makeActor(EA.PC), parameter1: 2 }),
		target,
		g,
	);
	assert.equal(target.allegiance, EA.NEUTRAL, "GENERAL mismatch → not charmed");
	assert.equal(target.stats.getStat(STAT.STATE_ID) & STATE.CHARMED, 0);
});

test("only the newest charm effect applies", () => {
	const g = game();
	const target = makeActor(EA.NEUTRAL);
	const q = ensureFxqueue(target);
	q.applyEffectOnTarget(charmFx({ caster: makeActor(EA.PC) }), target, g);
	q.applyEffectOnTarget(charmFx({ caster: makeActor(EA.ENEMY) }), target, g);
	assert.equal(target.allegiance, EA.ENEMY, "newest (enemy caster) wins");
});

test("thrall (Parameter2=5) sets EA.ENEMY + THULLCHARM, no STATE_CHARMED", () => {
	const g = game();
	const target = makeActor(EA.NEUTRAL);
	ensureFxqueue(target).applyEffectOnTarget(
		charmFx({ caster: makeActor(EA.PC), parameter2: 5 }),
		target,
		g,
	);
	assert.equal(target.allegiance, EA.ENEMY);
	assert.equal(target.stats.getStat(STAT.THULLCHARM), 1);
	assert.equal(
		target.stats.getStat(STAT.STATE_ID) & STATE.CHARMED,
		0,
		"thrall has no CHARMED state",
	);
});

test("charm expiry restores the original allegiance", () => {
	const g = game();
	const target = makeActor(EA.NEUTRAL);
	const fx = charmFx({ caster: makeActor(EA.PC) });
	const q = ensureFxqueue(target);
	q.applyEffectOnTarget(fx, target, g);
	assert.equal(target.allegiance, EA.CHARMED);
	g.gameTime = fx.duration + 1; // past the prepared duration
	q.refresh(g);
	assert.equal(target.allegiance, EA.NEUTRAL, "restored on the expiry pass");
});
