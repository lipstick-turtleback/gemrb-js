// Round 295: the RefreshEffects charm-break (Actor.cpp:2780–2801) — a charmed
// target snaps out of a plain charm when its charmer hurts it. EA_CHARMED + a good
// attacker → ENEMY; EA_CHARMEDPC + an evil attacker → PC; the plain charm effect
// (Parameter2 1 / no-message twin 1001) is removed. AttackedBy (Actor.cpp:6633)
// records LastAttacker; damageActor wires it on the damage path.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	AreaMap,
	attackedBy,
	EA,
	ensureFxqueue,
	FX_DURATION,
	Game,
	OPCODE_CHARM,
	refreshActorEffects,
	Scriptable,
	STAT,
	StatTable,
} from "@grb/sim";

const makeActor = (ea) => {
	const a = new Scriptable({ scriptName: "A" });
	a.stats = new StatTable();
	a.stats.setBase(STAT.EA, ea);
	a.allegiance = ea;
	a.hp = a.hpMax = 20;
	return a;
};
const charmFx = (param2 = 1, diceSides = 0, diceThrown = 0) => ({
	opcode: OPCODE_CHARM,
	target: 2,
	parameter1: 0,
	parameter2: param2,
	timingMode: FX_DURATION.INSTANT_LIMITED,
	duration: 99999,
	resistance: 0,
	probabilityRangeMin: 0,
	probabilityRangeMax: 100,
	diceThrown, // casterenemy flag (re-apply reads it back)
	diceSides, // playercharmed flag (re-apply reads it back)
	savingThrowType: 0,
	savingThrowBonus: 0,
	isVariable: 0,
});
const setup = (targetEA, attackerEA, diceSides = 0, diceThrown = 0) => {
	const g = new Game({ rng: () => 0.5 });
	const map = new AreaMap({ id: "AR01" });
	g.addMap(map);
	const target = makeActor(targetEA);
	const attacker = makeActor(attackerEA);
	map.addActor(target, g);
	map.addActor(attacker, g);
	ensureFxqueue(target).addEffect(charmFx(1, diceSides, diceThrown));
	attackedBy(target, attacker, g); // records lastAttacker
	return { g, target, attacker };
};

test("a charmed actor hurt by a good attacker reverts to ENEMY", () => {
	const { g, target } = setup(EA.CHARMED, EA.PC); // good attacker
	refreshActorEffects(target, g);
	assert.equal(target.allegiance, EA.ENEMY);
	assert.equal(target.fxqueue.hasOpcodeWithParam(OPCODE_CHARM, 1), null, "charm removed");
});

test("a charmed PC hurt by an evil attacker reverts to PC", () => {
	const { g, target } = setup(EA.CHARMEDPC, EA.ENEMY, 1, 1); // playercharmed + casterenemy
	refreshActorEffects(target, g);
	assert.equal(target.allegiance, EA.PC);
	assert.equal(target.fxqueue.hasOpcodeWithParam(OPCODE_CHARM, 1), null);
});

test("a charmed actor hurt by an evil attacker stays charmed", () => {
	const { g, target } = setup(EA.CHARMED, EA.ENEMY); // evil attacker, not good
	refreshActorEffects(target, g);
	assert.equal(target.allegiance, EA.CHARMED);
	assert.ok(target.fxqueue.hasOpcodeWithParam(OPCODE_CHARM, 1), "charm kept");
});

test("the no-message charm twin (1001) is also removed", () => {
	const g = new Game({ rng: () => 0.5 });
	const map = new AreaMap({ id: "AR01" });
	g.addMap(map);
	const target = makeActor(EA.CHARMED);
	const attacker = makeActor(EA.PC);
	map.addActor(target, g);
	map.addActor(attacker, g);
	ensureFxqueue(target).addEffect(charmFx(1001));
	attackedBy(target, attacker, g);
	refreshActorEffects(target, g);
	assert.equal(target.allegiance, EA.ENEMY);
	assert.equal(target.fxqueue.hasOpcodeWithParam(OPCODE_CHARM, 1001), null);
});

test("no attacker recorded → no charm break", () => {
	const g = new Game({ rng: () => 0.5 });
	const target = makeActor(EA.CHARMED);
	ensureFxqueue(target).addEffect(charmFx());
	refreshActorEffects(target, g);
	assert.equal(target.allegiance, EA.CHARMED);
});

test("attackedBy records the attacker reference", () => {
	const g = new Game({ rng: () => 0.5 });
	const target = makeActor(EA.CHARMED);
	const attacker = makeActor(EA.PC);
	attackedBy(target, attacker, g);
	assert.equal(target.lastAttacker, attacker);
});
