// Round 287: MaximumHPModifier (op 18, FXOpcodes.cpp:1645) + the checkHP
// delayed-HP hack (Actor.cpp:2822–2836, pcf_maxhitpoint :1177 / pcf_hitpoint
// :1145). The max-HP modes (additive/set/percent, with/without current-HP bonus)
// and the next-tick current-HP re-clamp after a max-HP change.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	ensureFxqueue,
	FX_DURATION,
	FX_RESULT,
	Game,
	refreshActorEffects,
	Scriptable,
	STAT,
	STATE,
	StatTable,
} from "@grb/sim";

const makeActor = ({ hp = 20, hpMax = 20 } = {}) => {
	const a = new Scriptable({ scriptName: "A" });
	a.stats = new StatTable();
	a.hp = hp;
	a.hpMax = hpMax;
	return a;
};
const fx = (o) => ({
	opcode: 18,
	target: 2,
	parameter1: 0,
	parameter2: 0,
	timingMode: FX_DURATION.INSTANT_PERMANENT,
	duration: 0,
	resistance: 0,
	probabilityRangeMin: 0,
	probabilityRangeMax: 100,
	diceThrown: 0,
	diceSides: 0,
	savingThrowType: 0,
	savingThrowBonus: 0,
	isVariable: 0,
	...o,
});
const apply = (a, o, g = new Game({ rng: () => 0.5 })) =>
	ensureFxqueue(a).applyEffectOnTarget(fx(o), a, g);

test("op 18 case 0: additive max HP + current HP", () => {
	const a = makeActor();
	assert.equal(apply(a, { parameter1: 5, parameter2: 0 }), FX_RESULT.PERMANENT);
	assert.equal(a.hpMax, 25);
	assert.equal(a.hp, 25);
});

test("op 18 case 3: additive max HP, no current HP", () => {
	const a = makeActor();
	apply(a, { parameter1: 5, parameter2: 3 });
	assert.equal(a.hpMax, 25);
	assert.equal(a.hp, 20);
});

test("op 18 case 1: set max HP + current HP bonus", () => {
	const a = makeActor();
	apply(a, { parameter1: 30, parameter2: 1 });
	assert.equal(a.hpMax, 30);
	assert.equal(a.hp, 50); // 20 + 30
});

test("op 18 case 4: set max HP, no current HP", () => {
	const a = makeActor();
	apply(a, { parameter1: 30, parameter2: 4 });
	assert.equal(a.hpMax, 30);
	assert.equal(a.hp, 20);
});

test("op 18 case 2: percent max HP + current HP", () => {
	const a = makeActor({ hp: 20, hpMax: 20 });
	apply(a, { parameter1: 150, parameter2: 2 });
	assert.equal(a.hpMax, 30);
	assert.equal(a.hp, 30);
});

test("op 18 case 5: percent max HP, no current HP", () => {
	const a = makeActor();
	apply(a, { parameter1: 50, parameter2: 5 });
	assert.equal(a.hpMax, 10);
	assert.equal(a.hp, 20);
});

test("op 18 refuses a dead actor", () => {
	const a = makeActor();
	a.stats.setBase(STAT.STATE_ID, STATE.DEAD);
	assert.equal(apply(a, { parameter1: 5, parameter2: 0 }), FX_RESULT.NOT_APPLIED);
	assert.equal(a.hpMax, 20);
});

test("op 18 refuses an actor at 0 HP", () => {
	const a = makeActor({ hp: 0 });
	assert.equal(apply(a, { parameter1: 5, parameter2: 0 }), FX_RESULT.NOT_APPLIED);
});

test("op 18 arms the checkHP timer", () => {
	const g = new Game({ rng: () => 0.5 });
	g.gameTime = 100;
	const a = makeActor();
	apply(a, { parameter1: 5, parameter2: 3 }, g);
	assert.equal(a.timers.checkHP, 1);
	assert.equal(a.timers.checkHPTime, 100);
});

test("checkHP re-clamps current HP to the new max on the next tick", () => {
	const g = new Game({ rng: () => 0.5 });
	g.gameTime = 100;
	const a = makeActor({ hp: 20, hpMax: 20 });
	// reduce max HP by 10 (case 3, no current-HP change): hpMax 20→10, hp stays 20.
	apply(a, { parameter1: -10, parameter2: 3 }, g);
	assert.equal(a.hp, 20);
	g.gameTime = 101; // next tick
	refreshActorEffects(a, g);
	assert.equal(a.hp, 10, "current HP re-clamped to the reduced max");
	assert.equal(a.timers.checkHP, 0);
});

test("checkHP does not re-clamp on the same tick it was armed", () => {
	const g = new Game({ rng: () => 0.5 });
	g.gameTime = 100;
	const a = makeActor({ hp: 20, hpMax: 20 });
	apply(a, { parameter1: -10, parameter2: 3 }, g);
	refreshActorEffects(a, g); // same tick (checkHPTime == gameTime)
	assert.equal(a.hp, 20, "no re-clamp on the arming tick");
	assert.equal(a.timers.checkHP, 1);
});

test("checkHP keeps the maxhp-0 survival quirk (ERWAN.CRE, :1151)", () => {
	const g = new Game({ rng: () => 0.5 });
	g.gameTime = 100;
	const a = makeActor({ hp: 5, hpMax: 20 });
	// set max HP to 0 (case 4): hpMax 0, hp stays 5.
	apply(a, { parameter1: 0, parameter2: 4 }, g);
	g.gameTime = 101;
	refreshActorEffects(a, g);
	// pcf_hitpoint skips the clamp when maxhp is 0 (`if (maxhp && hp > maxhp)`),
	// so a 0-max actor with positive HP survives — the ERWAN.CRE quirk.
	assert.equal(a.hp, 5);
	assert.ok(!a.dead, "0-max actor with positive HP survives");
});

test("checkHP kills the actor whose current HP is already 0", () => {
	const g = new Game({ rng: () => 0.5 });
	g.gameTime = 100;
	const a = makeActor({ hp: 5, hpMax: 20 });
	apply(a, { parameter1: -10, parameter2: 3 }, g); // arm checkHP (hpMax 20→10)
	a.hp = 0; // damaged to 0 before the next tick
	g.gameTime = 101;
	refreshActorEffects(a, g);
	assert.ok(a.dead || a.internalFlags & 0x1, "checkHP re-assert kills a 0-HP actor");
});
