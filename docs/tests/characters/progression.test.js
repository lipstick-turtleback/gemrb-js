// SPDX-License-Identifier: GPL-2.0-or-later
// Pins characters/progression.md: ShareXP division and the living-only loop
// (Game.cpp:1228–1270), the moncrate challenge-rating lookup (Game.cpp:1190–1226),
// SetReputation's clamp (Game.cpp:1391–1406) and IncrementChapter (Game.cpp:1378–1388).
import assert from "node:assert/strict";
import test from "node:test";
import { Game, SX } from "../../../packages/engine/src/core/Game.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

/** Only the seams these four methods read; the arithmetic itself is the real one. */
function fixture(overrides = {}) {
	const calls = [];
	const game = {
		calls,
		reputation: 0,
		pcs: [],
		crtable: null,
		locals: {
			incrementOrCreate: (name, delta, noNew) => calls.push(["increment", name, delta, noNew]),
		},
		services: {},
		svc: () => ({ hasFeedback: () => false, hasFeature: () => false }),
		getPartySize: () => 0,
		getTotalPartyLevel: () => 0,
		...overrides,
	};
	return game;
}

const member = (dead = false) => {
	const xp = [];
	return {
		xp,
		getStat: (stat) => (dead && stat === IE.IE_STATE_ID ? IE.STATE_DEAD : 0),
		addExperience: (amount, combat) => xp.push([amount, combat]),
		setBase: (stat, value) => xp.push([stat, value]),
	};
};

test("a divided award truncates per living member and drops the remainder", () => {
	const alive = [member(), member(), member()];
	const dead = member(true);
	const game = fixture({ pcs: [...alive, dead], getPartySize: () => 3 });
	Game.prototype.shareXP.call(game, 1001, SX.DIVIDE);
	assert.deepEqual(
		alive.map((pc) => pc.xp),
		[[[333, 0]], [[333, 0]], [[333, 0]]],
	);
	assert.deepEqual(dead.xp, []); // a dead member is not in the divisor or the loop
	// A negative award truncates toward zero, like C++ integer division.
	for (const pc of alive) pc.xp.length = 0;
	Game.prototype.shareXP.call(game, -1001, SX.DIVIDE);
	assert.deepEqual(
		alive.map((pc) => pc.xp[0][0]),
		[-333, -333, -333],
	);
});

test("an undivided award goes to everyone whole, and an empty party takes nothing", () => {
	const one = member();
	const game = fixture({ pcs: [one], getPartySize: () => 1 });
	Game.prototype.shareXP.call(game, 1001, 0);
	assert.deepEqual(one.xp, [[1001, 0]]);
	const empty = fixture({ pcs: [], getPartySize: () => 0 });
	Game.prototype.shareXP.call(empty, 1001, SX.DIVIDE);
	assert.deepEqual(empty.calls, []);
});

test("challenge-rating XP averages the party level, clamps the rating and halves", () => {
	const game = fixture({
		crtable: [
			[100, 200],
			[300, 400],
		],
		getPartySize: () => 2,
		getTotalPartyLevel: () => 5, // 5 / 2 = 2, row 1
	});
	assert.equal(Game.prototype.getXPFromCR.call(game, 1), 150); // 300 / 2
	assert.equal(Game.prototype.getXPFromCR.call(game, 2), 200); // 400 / 2
	// The rating is clamped to 1..MAX_CRLEVEL(32), so 0 reads column 0 and 99 the last.
	assert.equal(Game.prototype.getXPFromCR.call(game, 0), 150);
	assert.equal(Game.prototype.getXPFromCR.call(game, 99), 200);
	assert.equal(Game.prototype.getXPFromCR.call(fixture({ getPartySize: () => 1 }), 3), 0); // no table
	assert.equal(
		Game.prototype.getXPFromCR.call(fixture({ crtable: [[100]], getPartySize: () => 0 }), 3),
		0, // no party
	);
});

test("reputation clamps to the requested minimum and 200 and syncs every party actor", () => {
	const pcs = [member(), member()];
	const game = fixture({ pcs, reputation: 100 });
	Game.prototype.setReputation.call(game, 135, 10);
	assert.equal(game.reputation, 135); // 13.5 stored, compared as 13 by the triggers
	assert.deepEqual(
		pcs.map((pc) => pc.xp),
		[[[IE.IE_REPUTATION, 135]], [[IE.IE_REPUTATION, 135]]],
	);
	Game.prototype.setReputation.call(game, 5, 10);
	assert.equal(game.reputation, 10); // the floor is the requested minimum
	Game.prototype.setReputation.call(game, 500, 10);
	assert.equal(game.reputation, 200); // and the ceiling is 200
});

test("incrementing the chapter bumps CHAPTER by one and clears each PC's chapter kills", () => {
	const cleared = [];
	const game = fixture({
		pcs: [{ PCStats: { incrementChapter: () => cleared.push(1) } }, { PCStats: null }],
	});
	Game.prototype.incrementChapter.call(game);
	assert.deepEqual(game.calls, [["increment", "CHAPTER", 1, false]]);
	assert.equal(cleared.length, 1);
});
