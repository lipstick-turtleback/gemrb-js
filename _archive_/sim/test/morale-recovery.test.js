// RefreshPCStats morale recovery (Actor.cpp:3066–3080): every
// MORALERECOVERYTIME ticks morale drifts toward 10; no recovery time pins it 10.
// ShouldModifyMorale is true on BG2; intoxication offset unported (0).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { refreshActorEffects, STAT, StatTable } from "@grb/sim";

function pc(morale, mrec) {
	const a = { isPC: true, hp: 10, hpMax: 10 };
	a.stats = new StatTable();
	a.stats.setBase(STAT.MORALE, morale);
	a.stats.setBase(STAT.MORALERECOVERYTIME, mrec);
	return a;
}
const game = (gameTime) => ({ gameTime, time: { ticksPerSec: 15 } });

test("morale below 10 recovers +1 on a recovery tick", () => {
	const a = pc(5, 10);
	refreshActorEffects(a, game(10)); // 10 % 10 == 0
	assert.equal(a.stats.getBase(STAT.MORALE), 6);
});

test("morale above 10 decays -1 on a recovery tick", () => {
	const a = pc(15, 10);
	refreshActorEffects(a, game(10));
	assert.equal(a.stats.getBase(STAT.MORALE), 14);
});

test("morale unchanged off the recovery cadence", () => {
	const a = pc(5, 10);
	refreshActorEffects(a, game(5)); // 5 % 10 != 0
	assert.equal(a.stats.getBase(STAT.MORALE), 5);
});

test("no recovery time pins morale at 10", () => {
	const a = pc(3, 0);
	refreshActorEffects(a, game(1));
	assert.equal(a.stats.getBase(STAT.MORALE), 10);
});

test("morale already at 10 stays", () => {
	const a = pc(10, 10);
	refreshActorEffects(a, game(10));
	assert.equal(a.stats.getBase(STAT.MORALE), 10);
});
