// Round 278: Actor::ResetCommentTime (Actor.cpp:11359–11368) — the last
// AdvanceTime >= 1h limb. Resets the per-actor banter comment timer
// (Timers.nextComment); with no Bored Timeout config it also zeroes the
// CheckBored counter. Called per PC by AdvanceTime (Game.cpp:1462) before the
// fast-forward heal. The UpdateComment audible-range consumer is unported.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AreaMap, Game, resetCommentTime, Scriptable, StatTable } from "@grb/sim";

const makePC = () => {
	const a = new Scriptable({ scriptName: "PC" });
	a.stats = new StatTable();
	a.hp = 10;
	a.hpMax = 20;
	a.isPC = true;
	return a;
};
const setup = (rng = () => 0) => {
	const game = new Game({ rng });
	const map = new AreaMap({ id: "TEST" });
	game.addMap(map);
	return { game, map };
};

test("resetCommentTime with Bored Timeout: nextComment = gameTime + Roll(5,1000,timeout/2)", () => {
	const { game } = setup(); // default Bored Timeout 3000
	game.gameTime = 1000;
	const pc = makePC();
	resetCommentTime(pc, game);
	// Roll(5,1000,1500) with rng 0 → 1500 + 5×1 = 1505.
	assert.equal(pc.nextComment, 1000 + 1505);
});

test("resetCommentTime honours a custom Bored Timeout", () => {
	const { game } = setup();
	game.vars = { "Bored Timeout": 1000 };
	game.gameTime = 0;
	const pc = makePC();
	resetCommentTime(pc, game);
	// Roll(5,1000,500) rng 0 → 500 + 5 = 505.
	assert.equal(pc.nextComment, 505);
});

test("resetCommentTime with Bored Timeout 0 zeroes nextBored + Roll(10,500,150)", () => {
	const { game } = setup();
	game.vars = { "Bored Timeout": 0 };
	game.gameTime = 1000;
	game.nextBored = 50;
	const pc = makePC();
	resetCommentTime(pc, game);
	assert.equal(game.nextBored, 0);
	// Roll(10,500,150) rng 0 → 150 + 10×1 = 160.
	assert.equal(pc.nextComment, 1000 + 160);
});

test("advanceTime >= 1h resets comment time for every PC (including dead)", () => {
	const { game, map } = setup();
	const alive = makePC();
	const dead = makePC();
	dead.hp = 0; // the heal loop skips dead PCs, but ResetCommentTime does not
	for (const pc of [alive, dead]) {
		map.addActor(pc, game);
		game.party.push(pc);
	}
	game.advanceTime(game.time.hourSize);
	assert.ok(alive.nextComment > 0, "living PC comment timer reset");
	assert.ok(dead.nextComment > 0, "dead PC comment timer reset too (Game.cpp:1462 loop)");
});

test("a below-1h skip does not reset comment time", () => {
	const { game, map } = setup();
	const pc = makePC();
	map.addActor(pc, game);
	game.party.push(pc);
	game.advanceTime(game.time.hourSize - 1);
	assert.equal(pc.nextComment, undefined);
});
