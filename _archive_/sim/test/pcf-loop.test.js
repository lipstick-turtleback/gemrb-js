// Round 296: the RefreshEffects PCF post-change loop (Actor.cpp:2858–2864) — after
// ALL modifiers, dispatch the post-change function for each stat whose Modified
// value changed from the pre-recompute snapshot. game.pcfRegistry (Map stat →
// handler) stands in for the post_change_functions table.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	ensureFxqueue,
	FX_DURATION,
	Game,
	refreshActorEffects,
	Scriptable,
	STAT,
	StatTable,
} from "@grb/sim";

const makeActor = () => {
	const a = new Scriptable({ scriptName: "A" });
	a.stats = new StatTable();
	a.stats.setBase(STAT.STR, 10);
	a.stats.setBase(STAT.DEX, 12);
	a.isPC = true;
	return a;
};
const strModFx = (bonus) => ({
	opcode: 44, // StrengthModifier
	target: 2,
	parameter1: bonus,
	parameter2: 0, // MOD_ADDITIVE
	timingMode: FX_DURATION.INSTANT_LIMITED,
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

test("a registered PCF fires when the stat changes during the recompute", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = makeActor();
	ensureFxqueue(a).addEffect(strModFx(5));
	const calls = [];
	g.pcfRegistry = new Map([[STAT.STR, (_a, oldV, newV) => calls.push([oldV, newV])]]);
	refreshActorEffects(a, g);
	assert.deepEqual(calls, [[10, 15]]);
});

test("a registered PCF does not fire when the stat is unchanged", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = makeActor();
	const calls = [];
	g.pcfRegistry = new Map([[STAT.STR, () => calls.push(1)]]);
	refreshActorEffects(a, g);
	assert.equal(calls.length, 0);
});

test("multiple PCFs fire for their own changed stats only", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = makeActor();
	ensureFxqueue(a).addEffect(strModFx(5)); // only STR changes
	const strCalls = [];
	const dexCalls = [];
	g.pcfRegistry = new Map([
		[STAT.STR, (_a, o, n) => strCalls.push([o, n])],
		[STAT.DEX, () => dexCalls.push(1)],
	]);
	refreshActorEffects(a, g);
	assert.deepEqual(strCalls, [[10, 15]]);
	assert.equal(dexCalls.length, 0);
});

test("no registry → no PCF dispatch (no crash)", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = makeActor();
	ensureFxqueue(a).addEffect(strModFx(5));
	refreshActorEffects(a, g);
	assert.equal(a.stats.getStat(STAT.STR), 15);
});

test("the PCF sees the post-RefreshPCStats value (runs after all modifiers)", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = makeActor();
	ensureFxqueue(a).addEffect(strModFx(3));
	let seen = null;
	g.pcfRegistry = new Map([[STAT.STR, (_a, _o, n) => (seen = n)]]);
	refreshActorEffects(a, g);
	assert.equal(seen, 13);
});
