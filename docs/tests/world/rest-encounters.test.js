// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/rest-encounters.md §"Encounter decision and state transitions"
// — the gate order, both branches and the clock/return accounting of
// Map::CheckRestInterruptsAndPassTime (Map.cpp:2943–3005), plus the day/night band the
// caller supplies (Triggers.cpp:3965–3979, Game.cpp:1857–1859). The placement callback is
// a documented stub: shared placement itself is area-spawns.md's law, and what the port's
// loop decides (draws, hours, return, messages) is what these traces assert.
import assert from "node:assert/strict";
import test from "node:test";
import { Game, RestChecks } from "../../../packages/engine/src/core/Game.js";
import { GFFlags, TIMEOFDAY, timeOfDay } from "../../../packages/engine/src/core/globals.js";
import { AreaMap } from "../../../packages/engine/src/core/Map.js";
import { TileMap } from "../../../packages/engine/src/core/TileMap.js";

const HEADER = (over = {}) => ({
	creatureNum: 2,
	maximum: 3,
	enabled: 1,
	difficulty: 3,
	dayChance: 30,
	nightChance: 80,
	creatureRefs: ["MISSING", "POWER2"],
	strrefs: [409, 410],
	randomWalkDistance: 22,
	...over,
});
const CREATURES = { POWER2: { power: 2 }, POWER100: { power: 100 } };

function fixture({
	draws,
	header = HEADER(),
	creatures = CREATURES,
	levels = [1, 1],
	classicIwd = false,
	hofMode = false,
	failPlacement = false,
} = {}) {
	const rand = () => {
		assert.ok(draws.length, "the loop drew past the scripted sequence");
		return draws.shift();
	};
	const messages = [];
	const placements = [];
	const budgets = [];
	const advances = [];
	const game = new Game({ guiScriptEngine: { runFunction: () => null } });
	game.hofMode = hofMode;
	game.changeSong = () => {};
	for (const level of levels) {
		game.pcs.push({
			getXPLevel: () => level,
			getStat: () => 0,
			resetCommentTime() {},
			getConHealAmount: () => 0,
			heal() {},
		});
	}
	const advance = game.advanceTime.bind(game);
	game.advanceTime = (ticks) => {
		advances.push(ticks);
		advance(ticks);
	};
	const map = new AreaMap("AR0001", new TileMap({ XCellCount: 4, YCellCount: 4 }), {
		restHeader: header,
		rand,
		gameData: { getCreature: (ref) => creatures[ref] ?? null },
		displaymsg: { displayStringRef: (strref) => messages.push(strref) },
		hasFeature: (feature) => classicIwd && feature === GFFlags.IWD_REST_SPAWNS,
	});
	map.spawnCreature = (pos, ref, radius, walk, budget) => {
		if (failPlacement) {
			placements.push({ ref });
			return 0;
		}
		const power = creatures[ref].power;
		const first = !budget?.count;
		if (budget && !first && budget.difficulty < power) return 0;
		placements.push({ ref, radius, walk, budget });
		if (budget) {
			if (!budgets.includes(budget)) budgets.push(budget);
			budget.count++;
			budget.difficulty -= power;
		}
		return 1;
	};
	const hourSize = game.time.hour_size;
	const run = (day) => map.checkRestInterruptsAndPassTime({ x: 10, y: 10 }, 8, day, game);
	return { run, game, map, messages, placements, budgets, advances, draws, header, hourSize };
}

/** A PC that records what the recovery pass asks of it (Game.cpp:1865–1905). */
function restPc(map, calls = []) {
	return {
		Pos: { x: 1, y: 1 },
		getCurrentArea: () => map,
		getStat: () => 0,
		getXPLevel: () => 1,
		clearPath() {},
		setModal() {},
		heal: (amount) => calls.push(["heal", amount]),
		rest: (hours) => calls.push(["rest", hours]),
		partyRested: () => calls.push(["rested"]),
	};
}

test("a gate failure advances eight hours in one call and rolls no slot", () => {
	for (const header of [
		HEADER({ enabled: 0 }),
		HEADER({ creatureNum: 0 }),
		HEADER({ maximum: 0 }),
	]) {
		const f = fixture({ draws: [], header });
		assert.equal(f.run(true), 0);
		assert.deepEqual(f.advances, [8 * f.hourSize], "one AdvanceTime, no per-hour steps");
		assert.deepEqual(f.draws, [], "the chance roll is behind the three field checks");
		assert.deepEqual(f.placements, []);
	}
	// A draw equal to the chance fails the gate (:2955 `RAND < chance`).
	const equal = fixture({ draws: [30] });
	assert.equal(equal.run(true), 0);
	assert.deepEqual(equal.advances, [8 * equal.hourSize]);
	// Zero chance still consumes one draw; 100 always passes.
	const zero = fixture({ draws: [0], header: HEADER({ dayChance: 0 }) });
	assert.equal(zero.run(true), 0);
	assert.deepEqual(zero.draws, []);
	const always = fixture({ draws: [99, 1], header: HEADER({ dayChance: 100 }) });
	assert.equal(always.run(true), 8);
	assert.equal(always.placements.length, 3, "the gate passed and the budget branch ran");
});

test("the day flag is the TimeOfDay 07:00–20:59 band, sampled once by the caller", () => {
	// Triggers.cpp:3975 — TIMEOFDAY_DAY is `hour >= 7 && hour < 21`; 06:00 is Morning and
	// 21:00 is Dusk, so both use NightChance even though Game::IsDay accepts hour 6.
	assert.deepEqual(
		[6, 7, 20, 21].map((hour) => timeOfDay(hour, TIMEOFDAY.DAY)),
		[0, 1, 1, 0],
	);
	const seen = [];
	const game = new Game({ guiScriptEngine: { runFunction: () => null } });
	game.changeSong = () => {};
	game.canPartyRest = () => true;
	game.castOnRest = () => false;
	const map = {
		checkRestInterruptsAndPassTime(pos, hours, day) {
			seen.push(day);
			return 7;
		},
	};
	const pc = restPc(map);
	game.pcs.push(pc);
	game.getCurrentArea = () => map;
	game.getPC = () => pc;
	for (const hour of [6, 7, 20, 21]) {
		game.gameTime = hour * game.time.hour_size;
		assert.equal(game.restParty(RestChecks.Area, -1, 0), false);
	}
	assert.deepEqual(seen, [false, true, true, false], "06:00, 07:00, 20:00, 21:00");
});

test("the budget branch charges the party level × difficulty and stops at the power floor", () => {
	const f = fixture({ draws: [79, 0, 1] });
	assert.equal(f.run(false), 7, "one failed probe, then a successful hour");
	assert.deepEqual(f.draws, [], "chance 79, slot 0, slot 1 — and no more");
	assert.deepEqual(f.advances, [f.hourSize], "only the failed probe advances the clock");
	assert.deepEqual(f.messages, [410], "the paired strref is announced once");
	assert.equal(f.placements.length, 3, "budget max(1, 2 × 3) = 6, power 2 each");
	assert.equal(f.placements[0].walk, 22, "RandomWalkDistance is passed to placement");
	assert.deepEqual([f.placements[0].radius.w, f.placements[0].radius.h], [20, 20]);
	assert.equal(f.budgets.length, 1, "one shared counter pair for the whole call");
	assert.deepEqual([f.budgets[0].count, f.budgets[0].difficulty], [3, 0], "final power zero");
});

test("a first placement may exceed the budget, and a zero placement still returns the sleep", () => {
	// difficulty 0 → budget max(1, 2 × 0) = 1; the first creature costs 100 and is still placed.
	const big = fixture({
		draws: [0, 1],
		header: HEADER({ difficulty: 0, creatureRefs: ["POWER100", "POWER100"] }),
	});
	assert.equal(big.run(true), 8, "no hour was unsuccessfully probed");
	assert.deepEqual(big.advances, []);
	assert.equal(big.placements.length, 1);
	assert.equal(big.budgets[0].difficulty, -99, "the first placement is not gated by the budget");
	// A CRE probe can succeed and the placement still fail: message shown, nothing spawned.
	const failed = fixture({ draws: [0, 1], failPlacement: true });
	assert.equal(failed.run(true), 8);
	assert.deepEqual(failed.messages, [410]);
	assert.equal(failed.placements.length, 1);
});

test("all eight probes failing advances eight separate hours and returns zero", () => {
	// one chance roll (0 < 30) plus one slot draw per hour, all landing on MISSING.
	const f = fixture({ draws: Array(9).fill(0) });
	assert.equal(f.run(true), 0);
	assert.equal(f.advances.length, 8, "one advance per failed probe, not one call of eight");
	assert.ok(f.advances.every((ticks) => ticks === f.hourSize));
	assert.deepEqual(f.messages, [], "a missing CRE is not announced");
	assert.deepEqual(f.placements, []);
});

test("a leftover of L credits H − L hours and scales the heal allowance", () => {
	const calls = [];
	const game = new Game({ guiScriptEngine: { runFunction: () => null } });
	game.changeSong = () => {};
	game.canPartyRest = () => true;
	game.castOnRest = () => false;
	const map = { checkRestInterruptsAndPassTime: () => 7 };
	const pc = restPc(map, calls);
	game.pcs.push(pc);
	game.getCurrentArea = () => map;
	game.getPC = () => pc;
	game.gameTime = 7 * game.time.hour_size;
	assert.equal(game.restParty(RestChecks.Area, -1, 5), false);
	// H − L = 1 slept hour; hp 5 over 8 hours → max(1, trunc(5 / 8)) = 1 (Game.cpp:1859–1865).
	// A partial rest emits no complete-rest PartyRested.
	assert.deepEqual(calls, [
		["heal", 1],
		["rest", 1],
	]);
	// Zero HP keeps its full-heal meaning and is not scaled.
	calls.length = 0;
	game.restParty(RestChecks.Area, -1, 0);
	assert.deepEqual(calls, [
		["heal", 0],
		["rest", 1],
	]);
});

test("the classic IWD branch advances first, adds the HoF attempt and returns H − 1", () => {
	const hof = fixture({
		draws: [0, 1, -2],
		classicIwd: true,
		hofMode: true,
		header: HEADER({ maximum: 1 }),
	});
	assert.equal(hof.run(true), 7);
	assert.deepEqual(hof.advances, [hof.hourSize], "the hour is advanced before the slot draw");
	assert.equal(hof.placements.length, 2, "max(1, 1 − 2) = 1, plus one for Heart of Fury");
	assert.deepEqual(hof.messages, [410]);
	assert.equal(hof.placements[0].budget, undefined, "no shared counters on this branch");
	// A missing CRE returns zero at once: no message, no delta draw, one hour gone.
	const missing = fixture({ draws: [0, 0], classicIwd: true });
	assert.equal(missing.run(true), 0);
	assert.deepEqual(missing.draws, [], "exactly two draws: chance and slot");
	assert.deepEqual(missing.advances, [missing.hourSize]);
	assert.deepEqual(missing.messages, []);
	assert.deepEqual(missing.placements, []);
});
