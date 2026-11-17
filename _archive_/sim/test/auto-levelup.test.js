// Automatic level-up (gap review P2): grantXP → checkLevelUp advances the level
// while XP meets the XPLEVEL threshold, recalcing THAC0 + max HP and firing
// onLevelUp. The demo ships no XPLEVEL, so this is synthetic-table proven.
// LUCommon.py / LevelUp.py; XPLEVEL rows = class, columns = level thresholds.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { parse2da } from "@grb/core";
import { Game, Scriptable, STAT, StatTable } from "../src/index.js";

const T = {
	xplevel: parse2da(
		`2DA V1.0
0
        1     2     3
MAGE    0     2500  5000
FIGHTER 0     2000  4000
`,
		"xplevel",
	),
	thac0: parse2da(
		`2DA V1.0
20
        1   2   3
MAGE    20  19  18
`,
		"thac0",
	),
	hpclass: parse2da(
		`2DA V1.0
*
        TABLE
MAGE    HPWIZ
`,
		"hpclass",
	),
	hpwiz: parse2da(
		`2DA V1.0
0
        SIDES ROLLS BONUS
0       4     1     0
1       4     1     0
2       4     1     0
`,
		"hpwiz",
	),
	clastext: parse2da(
		`2DA V1.0
*
        CLASSID
MAGE    1
`,
		"clastext",
	),
};

function setup() {
	const game = new Game({ rng: () => 0.5 });
	game.tableLoader = { peek: (r) => T[r] ?? null };
	const actor = new Scriptable({ type: 0, scriptName: "HERO" });
	actor.stats = new StatTable();
	actor.stats.setBase(STAT.LEVEL, 1);
	actor.stats.setBase(STAT.XP, 0);
	actor.classId = 1;
	actor.level = 1;
	actor.hp = 4;
	actor.hpMax = 4;
	actor.thac0 = 20;
	actor.xp = 0;
	return { game, actor };
}

test("crossing the XPLEVEL threshold advances level, THAC0 and max HP", () => {
	const { game, actor } = setup();
	let fired = 0;
	game.onLevelUp = () => fired++;
	game.addExperience(actor, 2500);
	assert.equal(actor.level, 2);
	assert.equal(actor.stats.getBase(STAT.LEVEL), 2);
	assert.equal(actor.thac0, 19);
	assert.equal(actor.hpMax, 8); // 2 levels × 4 HP
	assert.equal(actor.hp, 8);
	assert.equal(fired, 1);
	game.addExperience(actor, 2500);
	assert.equal(actor.level, 3);
	assert.equal(actor.thac0, 18);
	assert.equal(actor.hpMax, 12);
	assert.equal(fired, 2);
});

test("below the threshold nothing advances; no table is a no-op", () => {
	const { game, actor } = setup();
	game.addExperience(actor, 2499);
	assert.equal(actor.level, 1);
	const bare = new Game({ rng: () => 0.5 });
	bare.tableLoader = { peek: () => null };
	const a2 = new Scriptable({ type: 0 });
	a2.stats = new StatTable();
	a2.stats.setBase(STAT.LEVEL, 1);
	a2.classId = 1;
	a2.xp = 0;
	bare.addExperience(a2, 99999);
	assert.equal(a2.stats.getBase(STAT.LEVEL), 1, "no XPLEVEL → no advancement");
});
