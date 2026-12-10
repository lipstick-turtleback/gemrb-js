// SPDX-License-Identifier: GPL-2.0-or-later
// r1819 — Phase-1 item 1.5 (Game.cpp audit): AdvanceTime (Game.cpp:1429–1513), the
// one time path every rest, wish and scripted wait goes through. The port matched the
// oracle section by section; these pins are the test file the plan asked for
// ("new game-time.test.js") and they cover each trigger in upstream order:
//   :1434 hour bucket + GameTime, :1436 the rest-until-healed suppression,
//   :1440–1450 weather/clock/item-expiry, :1452–1454 the day/night song,
//   :1461–1487 the >= one-hour pass (regeneration, doors, familiars),
//   :1488–1494 the fatigue timers, :1496–1513 the tileset change and its movie.

import assert from "node:assert/strict";
import test from "node:test";
import { Game } from "../src/core/Game.js";
import { AREA_TYPE } from "../src/plugins/AREImporter/AREFormat.js";

const HOUR = 100;

const pc = ({ conRate = 0, regenerating = false, calls = [] } = {}) => ({
	Timers: {},
	resetCommentTime: () => calls.push("resetComment"),
	getConHealAmount: () => conRate,
	fxqueue: { hasEffect: () => regenerating },
	heal: (amount) => calls.push(["heal", amount]),
	calls,
});

/** A Game with a map whose transitions are all observable. */
function mkGame({ hour = 10, pcs = [pc()], healOnRest = 0, map = {} } = {}) {
	const calls = [];
	const game = new Game({
		getDictionary: (key, fallback) => (key === "Heal Party on Rest" ? healOnRest : fallback),
		playMovie: (ref) => calls.push(["movie", ref]),
		guiScriptEngine: { runFunction: (mod, fn) => calls.push([mod, fn]) },
	});
	game.time = { hour_size: HOUR, getHour: (gt) => Math.trunc(gt / HOUR) % 24 };
	game.gameTime = hour * HOUR;
	game.pcs = pcs;
	game.daymovies = ["DAY0"];
	game.nightmovies = ["NIGHT0"];
	game.changeSong = () => calls.push("song");
	const area = {
		AreaType: 0,
		actors: [{ inventory: { checkExpiry: (hour2) => calls.push(["expiry", hour2]) } }],
		autoLockDoors: () => calls.push("autoLock"),
		getScriptRef: () => "AR0600",
		changeMap: () => false,
		...map,
	};
	game.getCurrentArea = () => area;
	return { game, calls, area };
}

test("r1819 AdvanceTime fires the hour-change block only when the hour bucket moves (Game.cpp:1434–1454)", () => {
	const { game, calls } = mkGame({ hour: 10 });
	game.advanceTime(HOUR - 1); // still hour 10
	assert.deepEqual(calls, [], "same hour: no clock, no expiry, no song");
	game.advanceTime(1); // hour 11
	assert.deepEqual(
		calls,
		[
			["Clock", "UpdateClock"],
			["expiry", 11],
		],
		"clock + expiry",
	);
	calls.length = 0;
	// 10 → 22 crosses the day/night line (IsDay is 6..20 inclusive)
	const { game: g2, calls: c2 } = mkGame({ hour: 20 });
	g2.advanceTime(2 * HOUR);
	assert.ok(c2.includes("song"), "day → night changes the song");
});

test("r1819 AdvanceTime's heal-only pass suppresses the clock block (Game.cpp:1436)", () => {
	const { game, calls } = mkGame({ hour: 10, healOnRest: 99 });
	game.advanceTime(2 * HOUR);
	assert.ok(!calls.some((c) => Array.isArray(c) && c[0] === "Clock"), "no clock update");
	assert.ok(!calls.includes("song"), "no day/night song");
	assert.ok(!calls.includes("autoLock"), "and the >= one-hour pass returns before the doors");
});

test("r1819 AdvanceTime heals through regeneration or the constitution rate (Game.cpp:1459–1474)", () => {
	const regen = pc({ regenerating: true });
	const con = pc({ conRate: 4 });
	const plain = pc();
	const { game, calls } = mkGame({ pcs: [regen, con, plain] });
	game.advanceTime(4 * HOUR);
	assert.deepEqual(regen.calls, ["resetComment", ["heal", 0]], "regenerating → Heal(0)");
	assert.deepEqual(con.calls, ["resetComment", ["heal", HOUR]], "add / conRate");
	assert.deepEqual(plain.calls, ["resetComment"], "nothing to heal");
	assert.ok(calls.includes("autoLock"), "doors close once the hour pass runs");
});

test("REG-2: hour skips divide by the unsigned Constitution rate (Game.cpp:1464–1474)", () => {
	const actor = pc({ conRate: -2 });
	const { game } = mkGame({ pcs: [actor] });
	game.advanceTime(0xfffffffe);
	assert.deepEqual(actor.calls, ["resetComment", ["heal", 1]]);
});

test("r1819 AdvanceTime keeps the fatigue timers in step only when asked (Game.cpp:1488–1494)", () => {
	const tired = pc();
	const { game } = mkGame({ pcs: [tired] });
	game.advanceTime(2 * HOUR);
	assert.deepEqual(tired.Timers, {}, "fatigue=true: no compensation");
	game.advanceTime(2 * HOUR, false);
	assert.equal(tired.Timers.lastRested, 2 * HOUR);
	assert.equal(tired.Timers.lastFatigueCheck, 2 * HOUR);
});

test("FAT-1/2: AdvanceTime uses an unsigned duration and preserves wide fatigue timers (Game.cpp:1429–1494)", () => {
	const tired = pc({ conRate: 4 });
	tired.Timers = { lastRested: 1, lastFatigueCheck: 2 };
	const { game, calls } = mkGame({ pcs: [tired] });
	game.advanceTime(-1, false);
	assert.equal(game.gameTime, 10 * HOUR - 1);
	assert.deepEqual(tired.calls, ["resetComment", ["heal", 0x3fffffff]]);
	assert.ok(calls.includes("autoLock"));
	assert.equal(tired.Timers.lastRested, 0x100000000);
	assert.equal(tired.Timers.lastFatigueCheck, 0x100000001);
});

test("r1819 AdvanceTime plays the tileset-transition movie only for a real change (Game.cpp:1496–1513)", () => {
	let changed = true;
	const { game, calls } = mkGame({ hour: 20, map: { changeMap: () => changed } });
	game.advanceTime(2 * HOUR); // 20 → 22, i.e. day → night
	// Upstream's naming is the transition, not the state: `IsDay()` false selects the
	// *day* movie (`Game.cpp:1507–1511`), i.e. the day↔night clip that belongs to it.
	assert.deepEqual(
		calls.filter((c) => Array.isArray(c) && c[0] === "movie"),
		[["movie", "DAY0"]],
	);
	// a scripted (fatigue=false) transition changes the tileset but plays nothing
	calls.length = 0;
	game.advanceTime(2 * HOUR, false);
	assert.ok(!calls.some((c) => Array.isArray(c) && c[0] === "movie"));
	// and no change → no movie at all
	calls.length = 0;
	changed = false;
	game.advanceTime(2 * HOUR);
	assert.ok(!calls.some((c) => Array.isArray(c) && c[0] === "movie"));
});

test("r1819 AdvanceTime moves the familiars only in a day/night area (Game.cpp:1478–1481)", () => {
	const moved = [];
	const { game } = mkGame({
		hour: 10,
		map: { AreaType: AREA_TYPE.DAYNIGHT, getScriptRef: () => "AR0600" },
	});
	game.pcs = [{ ...pc(), Pos: { x: 100, y: 200 } }];
	game.moveFamiliars = (area, pos, face) => moved.push([area, pos, face]);
	game.advanceTime(2 * HOUR);
	assert.deepEqual(moved, [["AR0600", { x: 100, y: 200 }, -1]]);

	const plain = mkGame({ hour: 10 });
	plain.game.pcs = [{ ...pc(), Pos: { x: 1, y: 2 } }];
	plain.game.moveFamiliars = () => moved.push("wrong-area");
	plain.game.advanceTime(2 * HOUR);
	assert.equal(moved.length, 1, "a non-day/night area never moves the familiar");
});
