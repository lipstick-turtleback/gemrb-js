// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/time-stop.md, driven through the engine's own Game and the
// registered opcode-231 descriptor (the map side is the sibling time-stop.map.test.js):
//  - the handler's unsigned halving, end = (G + floor(((D − G) mod 2^32) / 2)) mod 2^32
//    (FXOpcodes.cpp:6439–6445), checked against a BigInt evaluation of the same expression so a
//    regression to double arithmetic shows up as a wrong end, not as a rounding difference;
//  - Effect::PrepareDuration's seconds → ticks step, 15 ticks per second
//    (Effect.cpp:181–184, Interface.h:101);
//  - Game::TimeStop's single owner/end pair (Game.cpp:2137–2141) and TimeStoppedFor's three
//    exemptions, which never compare the deadline (Game.cpp:2144–2153);
//  - IsTimestopActive against RemainingTimestop at both ends of the 32-bit wrap
//    (Game.cpp:2431–2440), and the null owner the PST opcode installs
//    (PSTOpcodes.cpp:1146–1150).
import assert from "node:assert/strict";
import test from "node:test";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { buildFxOpcodes, Effect, FX_RESULT, Game, IE } from "../../../packages/engine/src/index.js";
import { buildPstOpcodes } from "../../../packages/engine/src/plugins/PSTOpcodes/PSTOpcodes.js";

/**
 * The oracle's arithmetic evaluated in BigInt, independent of the handler's 32-bit Number
 * arithmetic: `(fx->Duration - GameTime) / 2 + GameTime` over `ieDword` (FXOpcodes.cpp:6442).
 */
function oracleEnd(gameTime, duration) {
	const g = BigInt(gameTime >>> 0);
	const d = BigInt(duration >>> 0);
	const remaining = (d - g + 0x100000000n) % 0x100000000n;
	return Number((g + remaining / 2n) % 0x100000000n);
}

const timestop = (game) => buildFxOpcodes({ game }).find((desc) => desc.name === "Timestop");

test("opcode 231 stores the effect target as the owner and returns NOT_APPLIED", () => {
	const game = new Game();
	game.gameTime = 100;
	const owner = new Actor();
	const target = new Actor();
	const fx = { Duration: 641, Parameter1: 7, Parameter2: 9 };
	const desc = timestop(game);
	assert.ok(desc, "the descriptor is registered as Timestop (FXOpcodes.cpp:758)");
	assert.equal(desc.fn(owner, target, fx), FX_RESULT.NOT_APPLIED);
	assert.equal(game.getTimestopOwner(), target, "the effect Target, not the Owner argument");
	assert.equal(game.timestopEnd, 370, "floor((641 − 100) / 2) + 100");
	assert.equal(fx.Duration, 641, "the handler reads Duration and does not rewrite it");

	// Parameter1 and Parameter2 are unused: zeroing them cannot move the deadline.
	const again = new Game();
	again.gameTime = 100;
	timestop(again).fn(owner, target, { Duration: 641, Parameter1: 0, Parameter2: 0 });
	assert.equal(again.timestopEnd, 370);
});

// The page's "Signedness" table, as literals: [G, D, end]. A wrapped interval halves to the far
// future, and the handler must produce exactly that number.
const ROWS = [
	[100, 641, 370], // an odd positive interval loses its last tick
	[100, 100, 100], // the deadline is already inactive
	[100, 99, 2147483747], // 0xFFFFFFFF halves to 2³¹−1, then the add wraps out of the sign bit
	[0xfffffff0, 14, 4294967295], // a 30-tick interval crosses the wrap
	[100000, 36, 2147533666], // a timing-mode-1 record hands the raw field straight over
];

test("the page's Signedness table: the oracle formula and the handler's end are one number", () => {
	for (const [gameTime, duration, end] of ROWS) {
		assert.equal(oracleEnd(gameTime, duration), end, `oracle at G=${gameTime} D=${duration}`);
		const game = new Game();
		game.gameTime = gameTime;
		timestop(game).fn(null, new Actor(), { Duration: duration });
		assert.equal(game.timestopEnd, end, `port at G=${gameTime} D=${duration}`);
	}
	// A raw duration at or below GameTime still installs an *active* stop: `(D − G)` wraps at
	// 32 bits and the halving is a shift (FXOpcodes.cpp:6442), so the end lands about 2³¹ ticks
	// ahead of GameTime. Each row below is checked against `isTimestopActive`, not just its end.
	for (const [gameTime, duration] of [
		[100, 99],
		[0xfffffff0, 14],
		[100000, 36],
	]) {
		const game = new Game();
		game.gameTime = gameTime;
		timestop(game).fn(null, new Actor(), { Duration: duration });
		assert.equal(game.isTimestopActive(), true, `G=${gameTime} D=${duration} stays active`);
	}
});

test("preparation turns seconds into ticks before the handler sees the duration", () => {
	const fx = new Effect();
	fx.Duration = 36;
	fx.prepareDuration(100);
	assert.equal(fx.Duration, 640, "36 s × 15 ticks per second + GameTime");
	const game = new Game();
	game.gameTime = 100;
	timestop(game).fn(null, new Actor(), fx);
	assert.equal(game.timestopEnd, 370);
	assert.equal(game.remainingTimestop(), 270, "the worked example's 270 ticks");

	const zero = new Effect();
	zero.prepareDuration(100);
	assert.equal(zero.Duration, 101, "a zero duration is prepared as one tick");
	const second = new Game();
	second.gameTime = 100;
	timestop(second).fn(null, new Actor(), zero);
	assert.equal(second.timestopEnd, 100, "one tick halves to nothing");
	assert.equal(second.isTimestopActive(), false);
});

test("one owner/end pair: a second TimeStop replaces both and the old owner is stopped again", () => {
	const game = new Game();
	game.gameTime = 100;
	const first = new Actor();
	const second = new Actor();
	game.timeStop(first, 370);
	assert.equal(game.getTimestopOwner(), first);
	assert.equal(game.timeStoppedFor(first), false);
	assert.equal(game.timeStoppedFor(second), true);

	game.timeStop(second, 200); // shorter than the stop it replaces
	assert.equal(game.timestopEnd, 200);
	assert.equal(game.getTimestopOwner(), second);
	assert.equal(game.timeStoppedFor(first), true, "the earlier owner keeps no exemption");
	assert.equal(game.timeStoppedFor(second), false);

	game.timeStop(first, -1); // Game.timeStop narrows the end with >>> 0
	assert.equal(game.timestopEnd, 0xffffffff);
	assert.equal(game.isTimestopActive(), true);
});

test("TimeStoppedFor exempts the owner and IE_DISABLETIMESTOP and never reads the deadline", () => {
	const game = new Game();
	game.gameTime = 100;
	const owner = new Actor();
	const bystander = new Actor();
	const immune = new Actor();
	immune.setBase(IE.IE_DISABLETIMESTOP, 1);
	assert.equal(game.timeStoppedFor(bystander), false, "no owner is no timestop at all");

	game.timeStop(owner, 370);
	assert.equal(game.timeStoppedFor(owner), false);
	assert.equal(game.timeStoppedFor(immune), false);
	assert.equal(game.timeStoppedFor(bystander), true);
	assert.equal(immune.getStat(IE.IE_DISABLETIMESTOP), 1);

	game.gameTime = 1000; // the deadline is long past, the owner is still stored
	assert.equal(game.timeStoppedFor(bystander), true, "no deadline comparison in this predicate");
	assert.equal(game.isTimestopActive(), false, "the other query disagrees with it");
});

test("a null owner with a future end is active but stops nobody (PSTOpcodes.cpp:1147–1149)", () => {
	const game = new Game();
	game.gameTime = 100;
	const anyone = new Actor();
	game.timeStop(null, 0xffffffff);
	assert.equal(game.isTimestopActive(), true);
	assert.equal(game.getTimestopOwner(), null);
	assert.equal(game.timeStoppedFor(anyone), false, "no actor is a victim without an owner");

	game.timeStop(null, 0);
	assert.equal(game.isTimestopActive(), false, "the zero end is already inactive");

	// The PST opcode is where the null-owner shape comes from (PSTOpcodes.cpp:1146–1150).
	const pst = new Game();
	pst.gameTime = 100;
	const stopAll = buildPstOpcodes({ getGame: () => pst }).find((d) => d.name === "StopAllAction");
	assert.equal(stopAll.fn(null, anyone, { Parameter2: 0 }), FX_RESULT.NOT_APPLIED);
	assert.equal(pst.timestopEnd, 0xffffffff, "a zero Parameter2 asks for the endless end");
	assert.equal(pst.getTimestopOwner(), null);
	assert.equal(pst.timeStoppedFor(anyone), false);
	assert.equal(stopAll.fn(null, anyone, { Parameter2: 1 }), FX_RESULT.NOT_APPLIED);
	assert.equal(pst.isTimestopActive(), false, "a nonzero Parameter2 asks for the zero end");
});

test("the global and the remaining query disagree at both ends of the wrap", () => {
	const game = new Game();
	game.gameTime = 0;
	game.timeStop(null, 0xffffffff);
	assert.equal(game.isTimestopActive(), true);
	assert.equal(game.remainingTimestop(), 0, "0xFFFFFFFF as a signed int is −1");

	game.gameTime = 0xfffffffe;
	game.timeStop(null, 2);
	assert.equal(game.isTimestopActive(), false, "2 is not greater than 0xFFFFFFFE");
	assert.equal(game.remainingTimestop(), 4, "2 − 0xFFFFFFFE wraps to 4 as unsigned");
});
