// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/scripting/banter.md §"Script blocking has two tests" and §"Boredom" —
// the BANT-1 / BANT-2 pins.
import assert from "node:assert/strict";
import test from "node:test";
import { Game } from "../../../packages/engine/src/core/Game.js";
import * as Links from "../../../packages/engine/src/core/GameScript/ActionLinks.js";

const all = () =>
	Object.values(Links)
		.filter(Array.isArray)
		.flat()
		.filter((entry) => Array.isArray(entry) && typeof entry[0] === "string");
const handler = (name) => all().find(([n]) => n === name)?.[1];

/** The scheduler gate only, over a fake `this` — no table, no draw. */
const gate = (blockTime, gameTime = 600) =>
	Game.prototype.checkPartyBanter.call({
		pcs: [{}, {}],
		services: {
			rand: () => {
				throw new Error("the block gate must not draw");
			},
		},
		banterBlockFlag: 0,
		banterBlockTime: blockTime,
		gameTime,
		combatCounter: 0,
		getCurrentArea: () => null,
	});

test("BANT-1: a negative BanterBlockTime is the unsigned word that blocks forever", () => {
	// Game.h:242 `ieDword BanterBlockTime`; Actions.cpp:7706–7709 assigns int0Parameter,
	// so -1 lands as 0xFFFFFFFF and Game.cpp:2503's unsigned compare blocks at any GameTime.
	const game = { banterBlockTime: 0 };
	handler("banterblocktime")({}, { int0Parameter: -1 }, { matching: { game } });
	assert.equal(game.banterBlockTime, 0xffffffff, "stored as the native ieDword");
	assert.equal(gate(game.banterBlockTime), false, "and the scheduler rejects at tick 600");
	// the positive arms stay as they were
	const positive = { banterBlockTime: 0 };
	handler("banterblocktime")({}, { int0Parameter: 601 }, { matching: { game: positive } });
	assert.equal(positive.banterBlockTime, 601);
	assert.equal(gate(601), false);
	assert.equal(gate(600), false, "the equality case passes the block gate (it stops at the table)");
});

test("BANT-2: odd Bored Timeout divides as an int and is read once", () => {
	// Game.cpp:2467 `static int boredTimeout = Get(...)` read once; :2473 `nextBored < boredTimeout / 2`
	// with C++ int division, so 5 → 2 and the complaint fires on the second increment.
	let reads = 0;
	const spoken = [];
	const game = new Game({
		getDictionary: () => {
			reads++;
			return 5;
		},
		rand: () => 1,
		inCutSceneMode: () => false,
		gameData: { getVBData: () => 3 },
	});
	game.pcs = [0, 1].map((id) => ({
		id,
		validTarget: () => true,
		verbalConstant: (slot) => spoken.push([id, slot]),
	}));
	game.time.round_size = 90;
	game.checkBored();
	assert.deepEqual(spoken, [], "increment 1 is below 5/2 = 2");
	game.checkBored();
	assert.deepEqual(spoken, [[1, 8]], "increment 2 fires, like the native int division");
	assert.equal(reads, 1, "the setting is cached on first use (Game.cpp:2467 statics)");
	game.nextBored = 500;
	game.checkBored();
	assert.equal(reads, 1, "later calls do not re-read the dictionary");
});
