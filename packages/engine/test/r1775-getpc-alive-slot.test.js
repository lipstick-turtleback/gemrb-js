// r1775 — Game::GetPC(slot, onlyAlive) (Game.cpp:222–237). The subtle part is that
// `onlyAlive` does NOT compact the roster: upstream decrements its counter on every
// pass (`if (IsAlive(pc) && !slot) return pc; --slot;`), so a dead member still
// consumes its slot and the answer is `pcs[slot]` when that member is alive, null
// otherwise. This pin exists because the r1775 read first wrote the "slot-th living
// member" reading, which the oracle disproved before it landed.
//
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { test } from "node:test";
import { Game } from "../src/core/Game.js";
import { IE } from "../src/includes/ie_stats.js";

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

test("a dead member still consumes its slot — onlyAlive filters, it does not compact", () => {
	const dead = actor("dead", true);
	const a = actor("a");
	const b = actor("b");
	const game = gameWith([dead, a, b]);

	assert.equal(game.getPC(0, true), null, "index 0 is dead, so the answer is null");
	assert.equal(game.getPC(1, true), a, "index 1 is alive — the slot is NOT shifted down");
	assert.equal(game.getPC(2, true), b);
	// without the flag the array index is the slot too
	assert.equal(game.getPC(0), dead);
	assert.equal(game.getPC(1), a);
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
