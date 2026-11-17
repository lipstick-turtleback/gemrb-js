// Pass-1 recheck follow-up (round 272): AdvanceTime >= 1h rest fast-forward heal
// (Game.cpp:1459-1476). A time skip of at least an hour heals the party: a regeneration
// effect heals-to-full (Heal(0), Actor.cpp:8162), else CON regen heals ticks/rate HP
// (GetConHealAmount, Actor.cpp:3158). ResetCommentTime / AutoLockDoors / MoveFamiliars
// are unported; dead PCs are skipped (applyConRegen convention).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	AreaMap,
	CON_HP_REGEN_COLUMN,
	ensureFxqueue,
	FX_DURATION,
	Game,
	OPCODE_REGENERATION,
	Scriptable,
	STAT,
	StatTable,
} from "@grb/sim";

const makePC = (con) => {
	const a = new Scriptable({ scriptName: "PC" });
	a.stats = new StatTable();
	a.stats.setBase(STAT.CON, con);
	a.hp = 10;
	a.hpMax = 20;
	a.isPC = true;
	return a;
};
const setup = () => {
	const game = new Game({ rng: () => 0.5 });
	const map = new AreaMap({ id: "TEST" });
	game.addMap(map);
	return { game, map };
};
const regenFx = () => ({
	opcode: OPCODE_REGENERATION,
	timingMode: FX_DURATION.ABSOLUTE,
	duration: 999999,
	parameter1: 1,
	parameter2: 0,
});
const conTable = (con, seconds) => {
	const t = new Array(4 * 26).fill(0);
	t[CON_HP_REGEN_COLUMN * 26 + con] = seconds;
	return t;
};

test("a >= 1h skip heals a PC with a regeneration effect to full", () => {
	const { game, map } = setup();
	const pc = makePC(10);
	map.addActor(pc, game);
	game.party.push(pc);
	ensureFxqueue(pc).addEffect(regenFx());
	game.advanceTime(game.time.hourSize);
	assert.equal(pc.hp, 20, "regen effect → Heal(0) heal-to-full");
});

test("a >= 1h skip heals via the CON regen rate (ticks/rate, clamped)", () => {
	const { game, map } = setup();
	game.hpConMod = conTable(16, 2); // 2s per HP
	const pc = makePC(16);
	map.addActor(pc, game);
	game.party.push(pc);
	game.advanceTime(game.time.hourSize); // hourSec/2 = 150 HP, clamped to hpMax
	assert.equal(pc.hp, 20, "CON regen heals ticks/rate, clamped to hpMax");
});

test("a slow CON regen heals proportionally (not clamped)", () => {
	const { game, map } = setup();
	game.hpConMod = conTable(16, 60); // 60s per HP → rate = 60*tps
	const pc = makePC(16);
	pc.hp = 1;
	map.addActor(pc, game);
	game.party.push(pc);
	game.advanceTime(game.time.hourSize); // hourSec/60 = 5 HP
	assert.equal(pc.hp, 6, "heals floor(ticks/rate) HP, not clamped");
});

test("a below-1h skip does not heal", () => {
	const { game, map } = setup();
	game.hpConMod = conTable(16, 2);
	const pc = makePC(16);
	map.addActor(pc, game);
	game.party.push(pc);
	game.advanceTime(game.time.hourSize - 1);
	assert.equal(pc.hp, 10, "below the hour threshold, no fast-forward heal");
});

test("a dead PC is not healed by the time skip", () => {
	const { game, map } = setup();
	const pc = makePC(16);
	pc.hp = 0;
	map.addActor(pc, game);
	game.party.push(pc);
	ensureFxqueue(pc).addEffect(regenFx());
	game.advanceTime(game.time.hourSize);
	assert.equal(pc.hp, 0, "dead PC skipped (rest revival is separate)");
});
