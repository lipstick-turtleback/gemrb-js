// SPDX-License-Identifier: GPL-2.0-or-later
// `GemRB_GetGameTime` divides the tick clock by the game's own ticks per second
// (GUIScript.cpp:4793–4799). The host used to carry `|| 15` — BG2's number — so any other game's
// game time came out wrong (rule 5, HOSTGAME-3).

import assert from "node:assert/strict";
import test from "node:test";
import { ticksPerSecond } from "../src/windows.js";

test("the engine's own TimeStruct is the only source of ticks per second", () => {
	assert.equal(ticksPerSecond({ game: { time: { defaultTicksPerSec: 15 } } }), 15);
	// A game whose clock is not BG2's must come back as itself, never as 15.
	assert.equal(ticksPerSecond({ game: { time: { defaultTicksPerSec: 30 } } }), 30);
	// The services bag answers too, for a host path that holds it before there is a game.
	assert.equal(ticksPerSecond({ time: { defaultTicksPerSec: 20 } }), 20);
	// The game's own struct wins over a stale copy in the bag.
	assert.equal(
		ticksPerSecond({
			game: { time: { defaultTicksPerSec: 30 } },
			time: { defaultTicksPerSec: 15 },
		}),
		30,
	);
});

test("with no clock at all the host says so instead of inventing BG2's", () => {
	assert.equal(ticksPerSecond({}), 0, "no number rather than the wrong one");
	assert.equal(ticksPerSecond(null), 0);
	assert.equal(ticksPerSecond({ game: { time: {} } }), 0);
	// A zero in the table is not a usable rate: dividing by it would be worse than answering 0.
	assert.equal(ticksPerSecond({ game: { time: { defaultTicksPerSec: 0 } } }), 0);
});
