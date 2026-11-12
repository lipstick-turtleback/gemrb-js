// UpdateFatigue (Actor.cpp:3174–3210): fatigue accrues every 4 in-game hours
// since last rest, then the CON fatigue bonus (conmod column 4) reduces it.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { CON_FATIGUE_COLUMN, refreshActorEffects, STAT, StatTable } from "@grb/sim";

const HOUR = 4500; // hourSize at 15 ticks/s
function pc(fatigue, con = 10) {
	const a = { isPC: true, hp: 10, hpMax: 10 };
	a.stats = new StatTable();
	a.stats.setBase(STAT.FATIGUE, fatigue);
	a.stats.setBase(STAT.CON, con);
	a.timers = { lastRested: 0, lastFatigueCheck: 0 };
	return a;
}
const game = (gameTime, hpConMod = null) => ({
	gameTime,
	time: { ticksPerSec: 15, hourSize: HOUR },
	hpConMod,
	maximumAbility: 25,
});

test("fatigue accrues +1 per 4 hours since last rest", () => {
	const a = pc(0);
	a.timers = { lastRested: HOUR, lastFatigueCheck: HOUR }; // non-zero = rested
	refreshActorEffects(a, game(5 * HOUR)); // one 4-hour block elapsed
	assert.equal(a.stats.getBase(STAT.FATIGUE), 1);
});

test("no fatigue accrual within the same 4-hour block", () => {
	const a = pc(0);
	a.timers = { lastRested: HOUR, lastFatigueCheck: HOUR };
	refreshActorEffects(a, game(2 * HOUR)); // < 4 hours since rest
	assert.equal(a.stats.getBase(STAT.FATIGUE), 0);
});

test("CON fatigue bonus reduces fatigue (conmod column 4)", () => {
	const max = 25;
	const conmod = new Array(5 * (max + 1)).fill(0);
	conmod[CON_FATIGUE_COLUMN * (max + 1) + 10] = 2; // CON 10 → bonus 2
	const a = pc(5, 10);
	refreshActorEffects(a, game(1, conmod)); // no accrual, bonus 2
	assert.equal(a.stats.getBase(STAT.FATIGUE), 3);
});

test("fatigue clamps to 0 when the CON bonus exceeds it", () => {
	const max = 25;
	const conmod = new Array(5 * (max + 1)).fill(0);
	conmod[CON_FATIGUE_COLUMN * (max + 1) + 10] = 5;
	const a = pc(1, 10);
	refreshActorEffects(a, game(1, conmod));
	assert.equal(a.stats.getBase(STAT.FATIGUE), 0);
});
