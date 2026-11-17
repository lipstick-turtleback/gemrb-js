// Round 294: thieving-skill dex/race bonuses — GetSkillBonus (Actor.cpp) + the
// RefreshPCStats skill adjustment (Actor.cpp:3128–3143). skillrac[race][col] +
// skilldex[dex][col]; the tiefling (race 153) +20 pickpocket. Tables are injectable
// seams (retail skillrac/skilldex absent on the demo). Columns: 1 pickpocket,
// 2 open locks, 3 find traps, 4 move silently, 5 hide in shadows, 6 detect
// illusion, 7 set traps.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Game, getSkillBonus, refreshActorEffects, Scriptable, STAT, StatTable } from "@grb/sim";

const makeActor = ({ race = 1, dex = 15, isPC = true } = {}) => {
	const a = new Scriptable({ scriptName: "A" });
	a.stats = new StatTable();
	a.stats.setBase(STAT.RACE, race);
	a.stats.setBase(STAT.DEX, dex);
	a.isPC = isPC;
	return a;
};
// rows: [key, pp, ol, ft, ms, his, di, st]
const skillRac = [
	[1, 0, 0, 0, 0, 0, 0, 0], // human
	[2, 5, 0, 0, 5, 5, 0, 0], // elf
	[153, 0, 0, 0, 0, 0, 0, 0], // tiefling
];
const skillDex = [
	[15, 0, 0, 0, 0, 0, 0, 0],
	[18, 5, 5, 5, 5, 5, 5, 5],
];

test("getSkillBonus returns 0 with no skilldex", () => {
	const g = new Game({ rng: () => 0.5 });
	g.skillRac = skillRac;
	assert.equal(getSkillBonus(makeActor({ race: 2 }), 1, g), 0);
});

test("getSkillBonus reads the race row", () => {
	const g = new Game({ rng: () => 0.5 });
	g.skillRac = skillRac;
	g.skillDex = skillDex;
	assert.equal(getSkillBonus(makeActor({ race: 2, dex: 15 }), 1, g), 5); // elf pp +5
});

test("getSkillBonus adds the dex row to the race row", () => {
	const g = new Game({ rng: () => 0.5 });
	g.skillRac = skillRac;
	g.skillDex = skillDex;
	assert.equal(getSkillBonus(makeActor({ race: 2, dex: 18 }), 1, g), 10); // elf 5 + dex18 5
});

test("getSkillBonus unknown race/dex rows contribute 0", () => {
	const g = new Game({ rng: () => 0.5 });
	g.skillRac = skillRac;
	g.skillDex = skillDex;
	assert.equal(getSkillBonus(makeActor({ race: 99, dex: 10 }), 1, g), 0);
});

test("refreshActorEffects applies the skill bonuses to a PC", () => {
	const g = new Game({ rng: () => 0.5 });
	g.skillRac = skillRac;
	g.skillDex = skillDex;
	const a = makeActor({ race: 2, dex: 18 });
	refreshActorEffects(a, g);
	assert.equal(a.stats.getStat(STAT.PICKPOCKET), 10); // elf 5 + dex18 5
	assert.equal(a.stats.getStat(STAT.STEALTH), 10); // col 4
	assert.equal(a.stats.getStat(STAT.DETECTILLUSIONS), 5); // col 6 (dex18 only)
});

test("refreshActorEffects skips the skill bonuses for a non-PC", () => {
	const g = new Game({ rng: () => 0.5 });
	g.skillRac = skillRac;
	g.skillDex = skillDex;
	const a = makeActor({ race: 2, dex: 18, isPC: false });
	refreshActorEffects(a, g);
	assert.equal(a.stats.getStat(STAT.PICKPOCKET), 0);
});

test("tieflings get +20 pickpocket on top of the skill bonus", () => {
	const g = new Game({ rng: () => 0.5 });
	g.skillRac = skillRac;
	g.skillDex = skillDex;
	const a = makeActor({ race: 153, dex: 18 });
	refreshActorEffects(a, g);
	assert.equal(a.stats.getStat(STAT.PICKPOCKET), 25); // dex18 5 + tiefling 20
});
