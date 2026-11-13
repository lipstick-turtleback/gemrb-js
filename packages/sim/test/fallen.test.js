// Round 300: pcf_reputation fallen ranger/paladin (Actor.cpp:905–931) +
// RemovePaladinHood/RemoveRangerHood (Actions.cpp:4076/4091). A reputation drop to
// the fall cutoff (60 = 10×miscrule 6) makes a ranger/paladin fall: MC_FALLEN flag +
// disable buttons (op 144) + ApplyKit seam; the fallen-table FALLEN==0 exempts a kit.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	ACT_CAST,
	ACT_STEALTH,
	ACT_TURN,
	Game,
	MC_FALLEN_PALADIN,
	MC_FALLEN_RANGER,
	pcfReputation,
	removePaladinHood,
	removeRangerHood,
	Scriptable,
	STAT,
	StatTable,
} from "@grb/sim";

const makeActor = ({ rangerLevel = 0, paladinLevel = 0, kitName = "" } = {}) => {
	const a = new Scriptable({ scriptName: "A" });
	a.stats = new StatTable();
	a.isPC = true;
	a.rangerLevel = rangerLevel;
	a.paladinLevel = paladinLevel;
	a.kitName = kitName;
	a.ticks = 10;
	return a;
};
const buttonDisabled = (a, button) =>
	((a.stats.getStat(STAT.DISABLEDBUTTON) ?? 0) & (1 << button)) !== 0;

test("removePaladinHood sets the fallen flag and disables turn/cast", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = makeActor({ paladinLevel: 5 });
	removePaladinHood(a, g);
	assert.ok(a.mcFlags & MC_FALLEN_PALADIN);
	assert.ok(buttonDisabled(a, ACT_TURN));
	assert.ok(buttonDisabled(a, ACT_CAST));
});

test("removeRangerHood sets the fallen flag and disables stealth/cast", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = makeActor({ rangerLevel: 5 });
	removeRangerHood(a, g);
	assert.ok(a.mcFlags & MC_FALLEN_RANGER);
	assert.ok(buttonDisabled(a, ACT_STEALTH));
	assert.ok(buttonDisabled(a, ACT_CAST));
});

test("a paladin falls when reputation drops to the cutoff", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = makeActor({ paladinLevel: 5 });
	pcfReputation(a, 100, 60, g);
	assert.ok(a.mcFlags & MC_FALLEN_PALADIN);
});

test("a ranger falls when reputation drops below the cutoff", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = makeActor({ rangerLevel: 5 });
	pcfReputation(a, 100, 50, g);
	assert.ok(a.mcFlags & MC_FALLEN_RANGER);
});

test("a non-ranger/paladin does not fall", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = makeActor();
	pcfReputation(a, 100, 50, g);
	assert.equal(a.mcFlags ?? 0, 0);
});

test("the fallen-table FALLEN==0 exempts a kit", () => {
	const g = new Game({ rng: () => 0.5 });
	g.fallenTable = { EXEMPT_KIT: 0 };
	const a = makeActor({ paladinLevel: 5, kitName: "EXEMPT_KIT" });
	pcfReputation(a, 100, 50, g);
	assert.equal(a.mcFlags ?? 0, 0);
});

test("no reputation change is a no-op", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = makeActor({ paladinLevel: 5 });
	pcfReputation(a, 50, 50, g);
	assert.equal(a.mcFlags ?? 0, 0);
});

test("reputation above the cutoff does not fall", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = makeActor({ paladinLevel: 5 });
	pcfReputation(a, 100, 61, g);
	assert.equal(a.mcFlags ?? 0, 0);
});
