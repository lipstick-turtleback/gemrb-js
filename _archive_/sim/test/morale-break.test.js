// Round 301: pcf_morale (Actor.cpp) — the morale-break / recovery mechanic. Base
// morale clamps to [0,20]; morale falling to/below MORALEBREAK panics (op-24 flee);
// a panicked actor whose morale rises back above the break recovers. ShouldModifyMorale
// is BG2-true; the first-run (oldValue 0) / cutscene / state-override suppress panic.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Game, pcfMorale, Scriptable, STAT, STATE, StatTable } from "@grb/sim";

const makeActor = ({ morale = 10, moraleBreak = 5 } = {}) => {
	const a = new Scriptable({ scriptName: "A" });
	a.stats = new StatTable();
	a.stats.setBase(STAT.MORALE, morale);
	a.stats.setBase(STAT.MORALEBREAK, moraleBreak);
	return a;
};
const isPanicked = (a) => (a.stats.getBase(STAT.STATE_ID) & STATE.PANIC) !== 0;

test("morale falling to the break point panics", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = makeActor({ morale: 5, moraleBreak: 5 });
	pcfMorale(a, 15, 5, g);
	assert.ok(isPanicked(a));
});

test("morale above the break point does not panic", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = makeActor({ morale: 10, moraleBreak: 5 });
	pcfMorale(a, 15, 10, g);
	assert.ok(!isPanicked(a));
});

test("an already-panicked actor does not re-panic", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = makeActor({ morale: 3, moraleBreak: 5 });
	a.stats.baseStateSet(STATE.PANIC);
	pcfMorale(a, 4, 3, g);
	assert.ok(isPanicked(a)); // still panicked, no crash
});

test("the first run (oldValue 0) suppresses panic", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = makeActor({ morale: 3, moraleBreak: 5 });
	pcfMorale(a, 0, 3, g);
	assert.ok(!isPanicked(a));
});

test("a panicked actor whose morale rises recovers", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = makeActor({ morale: 10, moraleBreak: 5 });
	a.stats.baseStateSet(STATE.PANIC);
	pcfMorale(a, 3, 10, g); // diff +7, morale 10 > break 5
	assert.ok(!isPanicked(a));
});

test("base morale below 0 clamps to 0", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = makeActor({ morale: -5, moraleBreak: 0 });
	pcfMorale(a, 0, -5, g);
	assert.equal(a.stats.getBase(STAT.MORALE), 0);
});

test("base morale above 20 clamps to 20", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = makeActor({ morale: 30, moraleBreak: 0 });
	pcfMorale(a, 25, 30, g);
	assert.equal(a.stats.getBase(STAT.MORALE), 20);
});

test("cutscene mode suppresses panic", () => {
	const g = new Game({ rng: () => 0.5 });
	g.cutSceneMode = true;
	const a = makeActor({ morale: 3, moraleBreak: 5 });
	pcfMorale(a, 15, 3, g);
	assert.ok(!isPanicked(a));
});
