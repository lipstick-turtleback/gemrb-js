// Round 291: reputation reactions — GetReaction (GSUtils.cpp:69–98) +
// GetHappiness (GSUtils.cpp:100–119). The base-10 reaction + rmodrep/rmodchr
// modifiers (PC uses party reputation, non-PC IE_REPUTATION), and the happy-table
// lookup by reputation row + good/evil alignment column. Tables are injectable
// seams (retail rmodrep/rmodchr/happy absent on the demo).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { EA, Game, getHappiness, getReaction, Scriptable, STAT, StatTable } from "@grb/sim";

const makeActor = ({ ea = EA.PC, rep = 100, chr = 10, alignment = 0 } = {}) => {
	const a = new Scriptable({ scriptName: "A" });
	a.stats = new StatTable();
	a.stats.setBase(STAT.EA, ea);
	a.stats.setBase(STAT.REPUTATION, rep);
	a.stats.setBase(STAT.CHR, chr);
	a.stats.setBase(STAT.ALIGNMENT, alignment);
	return a;
};
// rmodrep: 20 columns (rep 1..20 → index 0..19); index 9 (rep 10) = +5.
const rmodRep = [Array.from({ length: 20 }, (_, i) => (i === 9 ? 5 : 0))];
// rmodchr: 25 columns (CHR 1..25 → index 0..24); index 14 (CHR 15) = +3.
const rmodChr = [Array.from({ length: 25 }, (_, i) => (i === 14 ? 3 : 0))];
// happy: 20 rows (rep 10..200) × 3 cols (good/neutral/evil → alignment-1).
const happy = Array.from({ length: 20 }, (_, r) => [r, r + 100, r + 200]);

test("getReaction base 10 with no tables", () => {
	const g = new Game({ rng: () => 0.5 });
	assert.equal(getReaction(makeActor(), null, g), 10);
});

test("getReaction adds the rmodrep modifier for a PC (party reputation)", () => {
	const g = new Game({ rng: () => 0.5 });
	g.reputation = 100; // rep 10 → index 9
	g.rmodRep = rmodRep;
	assert.equal(getReaction(makeActor({ ea: EA.PC }), null, g), 15);
});

test("getReaction uses IE_REPUTATION for a non-PC target", () => {
	const g = new Game({ rng: () => 0.5 });
	g.reputation = 200; // ignored for non-PC
	g.rmodRep = rmodRep;
	const target = makeActor({ ea: EA.NEUTRAL, rep: 100 }); // rep 10 → index 9
	assert.equal(getReaction(target, null, g), 15);
});

test("getReaction adds the rmodchr charisma modifier", () => {
	const g = new Game({ rng: () => 0.5 });
	g.rmodChr = rmodChr;
	assert.equal(getReaction(makeActor({ chr: 15 }), null, g), 13); // 10 + 3
});

test("getReaction clamps the reputation index to the table columns", () => {
	const g = new Game({ rng: () => 0.5 });
	g.reputation = 200; // rep 20 → index 19 (last column)
	g.rmodRep = [[1, 2, 3]]; // only 3 columns → clamp to index 2
	assert.equal(getReaction(makeActor(), null, g), 13); // 10 + 3
});

test("getHappiness looks up by reputation row + alignment column", () => {
	const g = new Game({ rng: () => 0.5 });
	g.happy = happy;
	// rep 100 → row 9; alignment good (1) → column 0 → happy[9][0] = 9.
	assert.equal(getHappiness(makeActor({ alignment: 1 }), 100, g), 9);
	// alignment evil (3) → column 2 → happy[9][2] = 209.
	assert.equal(getHappiness(makeActor({ alignment: 3 }), 100, g), 209);
});

test("getHappiness unset alignment falls back to neutral", () => {
	const g = new Game({ rng: () => 0.5 });
	g.happy = happy;
	// alignment 0 → neutral (2) → column 1 → happy[9][1] = 109.
	assert.equal(getHappiness(makeActor({ alignment: 0 }), 100, g), 109);
});

test("getHappiness clamps reputation to [10,200]", () => {
	const g = new Game({ rng: () => 0.5 });
	g.happy = happy;
	// rep 5 → clamp 10 → row 0; good → happy[0][0] = 0.
	assert.equal(getHappiness(makeActor({ alignment: 1 }), 5, g), 0);
	// rep 250 → clamp 200 → row 19; good → happy[19][0] = 19.
	assert.equal(getHappiness(makeActor({ alignment: 1 }), 250, g), 19);
});

test("getHappiness returns 0 with no table or no stats", () => {
	const g = new Game({ rng: () => 0.5 });
	assert.equal(getHappiness(makeActor(), 100, g), 0); // no happy table
	assert.equal(getHappiness(null, 100, g), 0); // no sender
});
