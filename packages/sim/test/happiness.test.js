// Round 299: UpdateHappiness (Actor.cpp:870–902) — the companion-approval mechanic.
// A party member's happiness tracks the party reputation via the happy table
// (GetHappiness r291); a change plays a verbal constant and at the −300 breaking
// point the companion leaves (the protagonist never does). Verbal/LeaveParty ride
// host seams; the startup Ticks guard reads actor.ticks.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Game, Scriptable, STAT, StatTable, updateHappiness } from "@grb/sim";

// happy[rep/10−1][alignment−1]; rep 100 → row 9, good alignment(1) → col 0.
const happyTable = (value) => {
	const t = Array.from({ length: 20 }, () => [0, 0, 0]);
	t[9][0] = value;
	return t;
};
const makeActor = ({ isPC = true, ticks = 10 } = {}) => {
	const a = new Scriptable({ scriptName: "COMPANION" });
	a.stats = new StatTable();
	a.stats.setBase(STAT.ALIGNMENT, 1); // good
	a.isPC = isPC;
	a.ticks = ticks;
	return a;
};
const setup = (value, opts) => {
	const g = new Game({ rng: () => 0.5 });
	g.reputation = 100;
	g.happy = happyTable(value);
	const a = makeActor(opts);
	g.party = [a];
	const events = [];
	g.onVerbal = (e) => events.push(e.verbal);
	g.onLeaveParty = (actor) => events.push(`leave:${actor.scriptName}`);
	return { g, a, events };
};

test("happiness tracks the happy table and fires the unhappy verbal at -80", () => {
	const { g, a, events } = setup(-80);
	updateHappiness(a, g);
	assert.equal(a.happiness, -80);
	assert.deepEqual(events, ["unhappy"]);
});

test("no happiness change → no verbal", () => {
	const { g, a, events } = setup(-80);
	a.happiness = -80; // already at the table value
	updateHappiness(a, g);
	assert.deepEqual(events, []);
});

test("the -300 breaking point makes a non-protagonist leave", () => {
	const { g, a, events } = setup(-300);
	g.party = [makeActor(), a]; // a is not PC(0)
	updateHappiness(a, g);
	assert.deepEqual(events, ["breakingPoint", "leave:COMPANION"]);
});

test("the protagonist never leaves at the breaking point", () => {
	const { g, a, events } = setup(-300);
	g.party = [a]; // a is PC(0)
	updateHappiness(a, g);
	assert.deepEqual(events, ["breakingPoint"]);
});

test("the +80 happy verbal fires", () => {
	const { g, a, events } = setup(80);
	updateHappiness(a, g);
	assert.deepEqual(events, ["happy"]);
});

test("startup (ticks 0) updates happiness but skips feedback", () => {
	const { g, a, events } = setup(-80, { ticks: 0 });
	updateHappiness(a, g);
	assert.equal(a.happiness, -80);
	assert.deepEqual(events, []);
});

test("a non-party actor is a no-op", () => {
	const { g, a, events } = setup(-80, { isPC: false });
	updateHappiness(a, g);
	assert.equal(a.happiness, undefined);
	assert.deepEqual(events, []);
});
