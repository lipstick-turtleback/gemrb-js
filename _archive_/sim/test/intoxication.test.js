// RefreshPCStats intoxication (Actor.cpp:3035–3055): recover 1 point per
// RECOVERY_RATE seconds (intoxcon by CON); intoxmod gives luck/morale offsets;
// the luck tail adds difficultyLuckMod + intoxLuck to Modified[LUCK].
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { refreshActorEffects, STAT, StatTable } from "@grb/sim";

function pc(intox, con = 10) {
	const a = { isPC: true, hp: 10, hpMax: 10 };
	a.stats = new StatTable();
	a.stats.setBase(STAT.INTOXICATION, intox);
	a.stats.setBase(STAT.CON, con);
	a.stats.setBase(STAT.LUCK, 0);
	return a;
}
const game = (gameTime, extra = {}) => ({
	gameTime,
	time: { ticksPerSec: 15, hourSize: 4500 },
	...extra,
});

test("intoxication recovers 1 point on the RECOVERY_RATE cadence", () => {
	const a = pc(5);
	const g = game(15, { intoxCon: { 10: { RECOVERY_RATE: 1 } } }); // 15 % (15*1) == 0
	refreshActorEffects(a, g);
	assert.equal(a.stats.getBase(STAT.INTOXICATION), 4);
});

test("intoxication unchanged off the recovery cadence", () => {
	const a = pc(5);
	const g = game(7, { intoxCon: { 10: { RECOVERY_RATE: 1 } } }); // 7 % 15 != 0
	refreshActorEffects(a, g);
	assert.equal(a.stats.getBase(STAT.INTOXICATION), 5);
});

test("intoxmod luck offset applies to Modified[LUCK]", () => {
	const a = pc(5);
	const g = game(1, { intoxMod: { 5: { LUCK: -2, MORALE: 0 } } });
	refreshActorEffects(a, g);
	assert.equal(a.stats.getStat(STAT.LUCK) | 0, -2); // signed luck
});

test("difficulty luck mod adds to luck", () => {
	const a = pc(0);
	const g = game(1, { difficultyLuckMod: 3 });
	refreshActorEffects(a, g);
	assert.equal(a.stats.getStat(STAT.LUCK), 3);
});

test("sober (intoxication 0) gets no recovery or intox modifier", () => {
	const a = pc(0);
	const g = game(15, { intoxCon: { 10: { RECOVERY_RATE: 1 } }, intoxMod: { 0: { LUCK: -5 } } });
	refreshActorEffects(a, g);
	assert.equal(a.stats.getBase(STAT.INTOXICATION), 0);
	assert.equal(a.stats.getStat(STAT.LUCK), 0);
});
