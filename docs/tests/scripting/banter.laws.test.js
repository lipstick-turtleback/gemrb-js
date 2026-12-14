// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/scripting/banter.md §"Party selection" and §"Boredom" — the laws
// banter.test.js leaves open: the gate ladder's promise of *no* random draw, the target scan's
// order and skips (map, ValidTarget(GA_SELECT), the originator herself), the accepted
// SPECIALPROBABILITY repeat, and the boredom ladder at a timeout where truncation and division
// agree. The oracle is Game.cpp:2465–2576; the port core/Game.js checkPartyBanter/checkBored.
import assert from "node:assert/strict";
import test from "node:test";
import { UNHARDCODED_SHARED } from "../../../packages/engine/src/data/unhardcoded/shared.js";
import { GA, Game, IE, Table } from "../../../packages/engine/src/index.js";

/**
 * Four members on one map with the shared banttimg table. `randoms` is the complete expected
 * draw sequence: any draw the engine makes past the end fails the scene instead of silently
 * returning a bound, which is how the "no random call precedes these checks" law is pinned.
 */
function scene(randoms, services = {}) {
	const draws = [],
		asked = [],
		masks = [],
		spoken = [];
	const tables = {
		banttimg: new Table(UNHARDCODED_SHARED["banttimg.2da"]),
		comment: new Table(UNHARDCODED_SHARED["comment.2da"]),
	};
	let game;
	game = new Game({
		loadTable: (name) => tables[name],
		rand: (lo, hi) => {
			const word = randoms[draws.length];
			assert.notEqual(word, undefined, `unexpected draw ${JSON.stringify([lo, hi])}`);
			assert.ok(word >= lo && word <= hi, JSON.stringify({ word, lo, hi }));
			draws.push([lo, hi]);
			return word;
		},
		inCutSceneMode: () => game.cutScene,
		...services,
	});
	const area = { AreaType: 0x02 };
	game.cutScene = false;
	game.getCurrentArea = () => area;
	game.gameTime = 600;
	game.pcs = [0, 1, 2, 3].map((id) => ({
		id,
		getBase: () => 0,
		getCurrentArea: () => area,
		validTarget: (mask) => {
			masks.push([id, mask]);
			return true;
		},
		getPartyComment: (target) => {
			asked.push([id, target.id]);
			return false;
		},
		verbalConstant: (vc) => spoken.push([id, vc]),
	}));
	return { game, area, draws, asked, masks, spoken };
}

test("every party gate rejects without a random draw", () => {
	const gates = [
		["a lone member", (game) => game.pcs.splice(1)],
		["the block flag", (game) => (game.banterBlockFlag = 1)],
		["a block time past the clock", (game) => (game.banterBlockTime = 601)],
		["cutscene mode", (game) => (game.cutScene = true)],
		["a live combat counter", (game) => (game.combatCounter = 3)],
		["an off-frequency tick", (game) => (game.gameTime = 601)],
	];
	for (const [name, setup] of gates) {
		const { game, draws } = scene([]); // an empty sequence: any draw fails the scene
		setup(game);
		assert.equal(game.checkPartyBanter(), false, name);
		assert.deepEqual(draws, [], name);
	}
});

test("the block time is compared before the clock, not after", () => {
	// Game.cpp:2500 — `BanterBlockTime > GameTime`, strictly greater, and the field decrements in
	// the script pass, so 601 blocks at 600 while 600 lets the scheduler through.
	const blocked = scene([]);
	blocked.game.banterBlockTime = 601;
	assert.equal(blocked.game.checkPartyBanter(), false);
	const equal = scene([10, 1]);
	equal.game.banterBlockTime = 600;
	assert.equal(equal.game.checkPartyBanter(), false);
	assert.equal(equal.game.banterBlockTime, 600);
	assert.deepEqual(equal.draws[0], [1, 100], "the equality case reaches the probability draw");
});

test("the target scan starts after the originator, wraps and stops at the first eligible pair", () => {
	// Draws: PROBABILITY 10, offset 1 -> originator pcs[0]. The scan walks pcs[1], pcs[2], pcs[3],
	// pcs[0] (skipped as the originator).
	const first = scene([10, 1]);
	first.game.pcs[1].getCurrentArea = () => ({ AreaType: 0x02 }); // not around
	first.game.pcs[2].validTarget = () => false; // immobile
	assert.equal(first.game.checkPartyBanter(), false);
	assert.deepEqual(first.asked, [[0, 3]], "off-map and unselectable members are skipped");
	assert.ok(
		first.masks.every(([, mask]) => mask === GA.SELECT),
		"the scan asks ValidTarget(GA_SELECT)",
	);
	assert.equal(first.game._prevBanterPC, first.game.pcs[0], "the originator commits first");
	// Draws: PROBABILITY 10, offset 3 -> originator pcs[2]; the scan wraps to pcs[0] because the
	// exportable pcs[3] is skipped before the wrap.
	const wrapped = scene([10, 3]);
	wrapped.game.pcs[3].getBase = () => IE.MC_EXPORTABLE;
	assert.equal(wrapped.game.checkPartyBanter(), false);
	assert.deepEqual(wrapped.asked, [[2, 0]], "the scan wraps past the originator");
});

test("a repeated originator must clear SPECIALPROBABILITY before the scan", () => {
	// Game.cpp:2521–2523 — the second draw happens only when the originator is the previous one,
	// and 25 is the shared SPECIALPROBABILITY: a 25 passes, a 26 is rejected (banter.test.js).
	const { game, draws, asked } = scene([10, 2, 10, 2, 25]);
	assert.equal(game.checkPartyBanter(), false);
	game.gameTime = 1200;
	assert.equal(game.checkPartyBanter(), false);
	assert.deepEqual(draws, [
		[1, 100],
		[1, 4],
		[1, 100],
		[1, 4],
		[1, 100],
	]);
	assert.deepEqual(asked, [
		[1, 2],
		[1, 2],
	]);
});

test("boredom truncates half the timeout, ignores combat and returns before a zero increment", () => {
	// Game.cpp:2470–2472 — `nextBored++` then `nextBored < boredTimeout / 2`; at 4 the division and
	// truncation agree, so this pins the ladder without pretending to pin BANT-2's odd timeout.
	const { game, spoken } = scene([1, 1], { getDictionary: () => 4 });
	game.combatCounter = 9; // Combat is absent from CheckBored's checks
	game.checkBored();
	assert.deepEqual(spoken, [], "increment 1 is below the half timeout");
	assert.equal(game.nextBored, 1);
	game.checkBored();
	assert.deepEqual(spoken, [[1, 8]], "increment 2 asks member 1 for Bored slot 8");
	assert.equal(game.nextBored, 0);
	for (const pc of game.pcs) pc.validTarget = () => false;
	game.nextBored = 1;
	game.checkBored();
	assert.equal(game.nextBored, 2 - game.time.round_size, "the retry arm can go negative");
	const zero = scene([], { getDictionary: () => 0 });
	zero.game.checkBored();
	assert.equal(zero.game.nextBored, 0, "a zero timeout returns before the increment");
	const shown = scene([], { getDictionary: () => 4 });
	shown.game.cutScene = true;
	shown.game.checkBored();
	assert.equal(shown.game.nextBored, 0, "cutscene mode suspends the check");
});
