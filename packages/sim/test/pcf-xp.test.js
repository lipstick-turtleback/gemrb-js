// Round 302: pcf_xp level-up feedback (Actor.cpp:1258–1275). When a party member's
// XP changes and they can level up (game.canLevelUp seam) and have not already had
// the feedback, display "Level Up" once (gotLUFeedback). The actual advancement is
// game.checkLevelUp; the feedback rides the onDisplayString host seam.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Game, pcfXp, Scriptable, StatTable } from "@grb/sim";

const makeActor = ({ isPC = true } = {}) => {
	const a = new Scriptable({ scriptName: "A" });
	a.stats = new StatTable();
	a.isPC = isPC;
	return a;
};
const setup = ({ canLevel = true, isPC = true } = {}) => {
	const g = new Game({ rng: () => 0.5 });
	g.canLevelUp = () => canLevel;
	const a = makeActor({ isPC });
	const events = [];
	g.onDisplayString = (e) => events.push(e.kind);
	return { g, a, events };
};

test("pcfXp fires the level-up feedback when canLevelUp", () => {
	const { g, a, events } = setup();
	pcfXp(a, 0, 1000, g);
	assert.deepEqual(events, ["levelUp"]);
	assert.equal(a.gotLUFeedback, true);
});

test("pcfXp does not repeat the feedback (gotLUFeedback)", () => {
	const { g, a, events } = setup();
	pcfXp(a, 0, 1000, g);
	pcfXp(a, 1000, 2000, g);
	assert.deepEqual(events, ["levelUp"]);
});

test("pcfXp skips a non-party actor", () => {
	const { g, a, events } = setup({ isPC: false });
	pcfXp(a, 0, 1000, g);
	assert.deepEqual(events, []);
});

test("pcfXp does not fire when canLevelUp is false", () => {
	const { g, a, events } = setup({ canLevel: false });
	pcfXp(a, 0, 1000, g);
	assert.deepEqual(events, []);
	assert.equal(a.gotLUFeedback, undefined);
});

test("pcfXp without a canLevelUp seam does not fire", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = makeActor();
	const events = [];
	g.onDisplayString = (e) => events.push(e.kind);
	pcfXp(a, 0, 1000, g);
	assert.deepEqual(events, []);
});
