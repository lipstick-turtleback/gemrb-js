// Pass-3 parity recheck (round 269): Charm snap-out (Actor.cpp:2781-2799). A charmed
// actor hurt by its charmer snaps out: EA_CHARMED hit by a good attacker (EA<=GOODCUTOFF)
// reverts to ENEMY; EA_CHARMEDPC hit by an evil attacker (EA>=EVILCUTOFF) reverts to PC.
// Only the plain charm effect (Parameter2 1/1001) is removed — dire charm stays. The sim
// runs the attackedby-trigger limb from damageActor with the hitter.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	damageActor,
	EA,
	ensureFxqueue,
	FX_DURATION,
	Game,
	OPCODE_CHARM,
	Scriptable,
	StatTable,
} from "@grb/sim";

const makeActor = (allegiance) => {
	const a = new Scriptable({ scriptName: "ACTOR" });
	a.stats = new StatTable();
	a.hp = a.hpMax = 20;
	a.allegiance = allegiance;
	return a;
};
const charmFx = (o) => ({
	opcode: OPCODE_CHARM,
	target: 2,
	parameter1: 0,
	parameter2: 1,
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
const charm = (target, caster, parameter2 = 1) =>
	ensureFxqueue(target).applyEffectOnTarget(charmFx({ caster, parameter2 }), target, game());

test("EA_CHARMED hit by a good attacker snaps out to ENEMY", () => {
	const g = game();
	const target = makeActor(EA.NEUTRAL);
	charm(target, makeActor(EA.PC)); // good charmer → CHARMED
	assert.equal(target.allegiance, EA.CHARMED);
	damageActor(target, 3, 1, makeActor(EA.PC), 0, g); // good attacker
	assert.equal(target.allegiance, EA.ENEMY, "reverted to ENEMY");
	assert.equal(target.fxqueue.countEffects(OPCODE_CHARM), 0, "plain charm removed");
});

test("EA_CHARMEDPC hit by an evil attacker snaps out to PC", () => {
	const g = game();
	const pc = makeActor(EA.PC);
	pc.isPC = true;
	charm(pc, makeActor(EA.ENEMY)); // evil charmer → CHARMEDPC
	assert.equal(pc.allegiance, EA.CHARMEDPC);
	damageActor(pc, 3, 1, makeActor(EA.ENEMY), 0, g); // evil attacker
	assert.equal(pc.allegiance, EA.PC, "reverted to PC");
	assert.equal(pc.fxqueue.countEffects(OPCODE_CHARM), 0, "plain charm removed");
});

test("EA_CHARMED hit by an evil attacker does not snap out", () => {
	const g = game();
	const target = makeActor(EA.NEUTRAL);
	charm(target, makeActor(EA.PC));
	damageActor(target, 3, 1, makeActor(EA.ENEMY), 0, g); // evil attacker, not the charmer
	assert.equal(target.allegiance, EA.CHARMED, "stays charmed");
	assert.equal(target.fxqueue.countEffects(OPCODE_CHARM), 1);
});

test("dire charm (Parameter2=3) is not removed by snap-out", () => {
	const g = game();
	const target = makeActor(EA.NEUTRAL);
	charm(target, makeActor(EA.PC), 3); // dire charm
	assert.equal(target.allegiance, EA.CHARMED);
	damageActor(target, 3, 1, makeActor(EA.PC), 0, g);
	assert.equal(target.allegiance, EA.CHARMED, "dire charm stays");
	assert.equal(target.fxqueue.countEffects(OPCODE_CHARM), 1, "dire charm not removed");
});

test("the 1001 no-message twin is also removed", () => {
	const g = game();
	const target = makeActor(EA.NEUTRAL);
	charm(target, makeActor(EA.PC), 1001);
	assert.equal(target.allegiance, EA.CHARMED);
	damageActor(target, 3, 1, makeActor(EA.PC), 0, g);
	assert.equal(target.allegiance, EA.ENEMY);
	assert.equal(target.fxqueue.countEffects(OPCODE_CHARM), 0, "1001 twin removed");
});
