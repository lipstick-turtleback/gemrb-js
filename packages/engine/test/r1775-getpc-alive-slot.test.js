// Game::GetPC(slot, onlyAlive) (Game.cpp:222–237, as of upstream b005405cc): with `onlyAlive` the slot
// counts the living only. Upstream counted the dead too when r1775 was written, which this file pinned.
//
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { test } from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Game } from "../src/core/Game.js";

// Game's isAlive (Game.cpp:145–151) reads the STATE_DEAD bit, not the hit points.
function actor(name, dead = false) {
	return {
		name,
		getStat: (id) => (id === IE.IE_STATE_ID && dead ? IE.STATE_DEAD : 0),
		getBase: () => 0,
	};
}

function gameWith(party) {
	const game = new Game({});
	game.pcs = party;
	return game;
}

test("LIVING-1: onlyAlive counts the living, so a loop up to GetPartySize(true) meets them all", () => {
	const dead = actor("dead", true);
	const a = actor("a");
	const b = actor("b");
	for (const party of [
		[dead, a, b],
		[a, dead, b],
		[a, b, dead],
	]) {
		const game = gameWith(party);
		assert.equal(game.getPartySize(true), 2);
		assert.equal(game.getPC(0, true), a);
		assert.equal(game.getPC(1, true), b);
		assert.equal(game.getPC(2, true), null, "there is no third living member");
		for (let i = 0; i < 3; i++)
			assert.equal(game.getPC(i), party[i], "every member keeps its place");
	}
});

test("the upstream bounds check still runs first", () => {
	const game = gameWith([actor("a")]);
	assert.equal(game.getPC(1, true), null, "slot >= size answers null before the scan");
	assert.equal(game.getPC(-1, true), null);
	assert.equal(game.getPC(-1), null);
});

test("a party that is entirely dead yields null for every slot", () => {
	const game = gameWith([actor("dead1", true), actor("dead2", true)]);
	assert.equal(game.getPC(0, true), null);
	assert.equal(game.getPC(1, true), null);
	assert.equal(game.getNPC(0), null);
	assert.equal(game.getPartySize(true), 0, "GetPartySize DOES count the living");
});
