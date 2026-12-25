// SPDX-License-Identifier: GPL-2.0-or-later
// Executable checks for docs/engine/mechanics/runtime/clocks.md.
//
// The page states four laws that need no host canvas, only the engine's own seams:
//   1. the TimeStruct conversions (Interface.cpp:896–915, Interface.h:100–117),
//   2. the gametime.2da derivation, read from GemRB's own vendored tables,
//   3. the GlobalTimer trace table (GlobalTimer.cpp:108–191) — driven, not replayed,
//   4. the outer per-frame gate in Interface::Main (Interface.cpp:1024–1062).
// Each vector is the page's own table, so a wrong row fails here.

import assert from "node:assert/strict";
import test from "node:test";
import { TimeStruct } from "../../../packages/engine/src/core/Core.js";
import { GlobalTimer } from "../../../packages/engine/src/core/GlobalTimer.js";
import { DF_FREEZE_SCRIPTS } from "../../../packages/engine/src/core/GUI/GameControlDefs.js";
import { mainLoopFrame } from "../../../packages/engine/src/core/Interface.js";
import { Region } from "../../../packages/engine/src/core/Region.js";
import { Table } from "../../../packages/engine/src/core/Table.js";
import { UNHARDCODED_BG2 } from "../../../packages/engine/src/data/unhardcoded/bg2.js";
import { UNHARDCODED_IWD } from "../../../packages/engine/src/data/unhardcoded/iwd.js";
import { UNHARDCODED_PST } from "../../../packages/engine/src/data/unhardcoded/pst.js";

/** The gametime.2da derivation from a shipped table, exactly as boot does it (boot.js:2993). */
function timeFor(tables, key) {
	const table = new Table(tables[key], "gametime");
	const time = new TimeStruct();
	time.readGameTimeTable((row, col) => table.queryFieldUnsigned(row, col));
	return time;
}

test("GetHour: 15 ticks per second, an hour is 4500 ticks, a day wraps at 108000", () => {
	const time = timeFor(UNHARDCODED_BG2, "gametime.2da");
	// Interface.h:115 — (time / 15) % day_sec / hour_sec, all integer division.
	assert.deepEqual(
		[0, 1, 4499, 4500, 8999, 107999, 108000, 108001, 0xffffffff].map((t) => time.getHour(t)),
		[0, 0, 0, 1, 1, 23, 0, 0, 5],
	);
	// The Schedule mask probes half an hour early (globals.h:158), so the wrap is a real edge.
	assert.equal(time.hour_size, 4500);
	assert.equal(time.day_size, 108000);
});

test("Ticks2Ms multiplies before it divides, in unsigned 32-bit like the oracle", () => {
	const time = timeFor(UNHARDCODED_BG2, "gametime.2da");
	assert.deepEqual(
		[0, 1, 2, 15, 16, 4294968].map((t) => time.ticks2Ms(t)),
		// Interface.h:116 evaluates t*1000 as unsigned 32-bit: 4294968*1000 wraps to 704,
		// so GemRB answers 46. The port multiplies with Math.imul and masks to 32 bits
		// (CLK-3); a Number product answers 286331200 and fails this row.
		[0, 66, 133, 1000, 1066, 46],
	);
});

test("gametime.2da: round ticks are ROUND_SECONDS×15, ATTACK_ROUND is copied, never derived", () => {
	// The two rows of the page's profile table that the page quotes verbatim.
	const bg2 = timeFor(UNHARDCODED_BG2, "gametime.2da");
	assert.deepEqual(
		[bg2.round_sec, bg2.turn_sec, bg2.round_size, bg2.rounds_per_turn, bg2.attack_round_size],
		[6, 60, 90, 10, 100],
	);
	assert.deepEqual([bg2.fade_reset, bg2.fade_default], [150, 20]);
	const pst = timeFor(UNHARDCODED_PST, "gametime.2da");
	assert.deepEqual(
		[pst.round_sec, pst.turn_sec, pst.round_size, pst.rounds_per_turn, pst.attack_round_size],
		// pst's round is 5 s → 75 ticks while ATTACK_ROUND stays 50: the two are independent.
		[5, 50, 75, 10, 50],
	);
	assert.deepEqual([pst.fade_reset, pst.fade_default], [75, 20]);
	// iwd is the row where a "derive ATTACK_ROUND from the round" mistake shows: 105 vs 100.
	const iwd = timeFor(UNHARDCODED_IWD, "gametime.2da");
	assert.deepEqual(
		[iwd.round_sec, iwd.turn_sec, iwd.round_size, iwd.rounds_per_turn, iwd.attack_round_size],
		[7, 70, 105, 10, 100],
	);
});

/** A live game, current map, empty selection and one shared clock sample per call. */
function timerHarness() {
	const state = {
		now: 0,
		gameTime: 0,
		realTime: 0,
		dialog: false,
		frozen: false,
		fog: 0,
		effects: 0,
		projectiles: 0,
	};
	const map = {
		updateFog: () => state.fog++,
		updateEffects: () => state.effects++,
		updateProjectiles: () => state.projectiles++,
	};
	const game = {
		getCurrentArea: () => map,
		advanceTime: (n) => {
			state.gameTime = (state.gameTime + n) >>> 0;
		},
		checkPartyBanter: () => false,
		checkAreaComment: () => {},
		checkBored: () => {},
		get realTime() {
			return state.realTime;
		},
		set realTime(v) {
			state.realTime = v;
		},
	};
	const gameControl = {
		viewport: () => new Region(0, 0, 640, 480),
		inDialog: () => state.dialog,
		// DF_FREEZE_SCRIPTS is its own bit: ordinary dialogue with it clear still ticks.
		getDialogueFlags: () => (state.frozen ? DF_FREEZE_SCRIPTS : 0),
	};
	const timer = new GlobalTimer({
		getMilliseconds: () => state.now,
		game,
		gameControl,
		time: { ticksPerSec: 15, fade_default: 20, fade_reset: 150 },
		windowManager: { fadeColor: { a: 0 } },
	});
	return { state, timer };
}

test("the page's eleven sample trace: GameLoop samples 100…826 give the same gate, clocks, baseline and fade", () => {
	const { state, timer } = timerHarness();
	// [T, freeze?, GSUpdate, GameTime, RealTime, startTime, fadeToCounter]
	const rows = [
		[100, false, true, 0, 0, 100, 0],
		[165, false, false, 0, 0, 100, 0],
		[166, false, true, 1, 1, 166, 0],
		[364, false, true, 2, 2, 364, 0],
		[430, true, false, 2, 3, 430, 0],
		[496, true, false, 2, 4, 496, 0],
		[562, false, true, 3, 5, 562, 0],
		[628, false, false, 3, 6, 628, 3],
		[694, false, false, 3, 7, 694, 2],
		[760, false, false, 3, 8, 760, 1],
		[826, false, true, 4, 9, 826, 0],
	];
	for (const [now, freeze, gate, gameTime, realTime, start, fade] of rows) {
		state.now = now;
		if (now === 628) timer.setFadeToColor(4, 1); // "SetFadeToColor(4, 1) before call"
		if (now === 496) state.frozen = true; // dialogue with the freeze bit
		if (now === 562) {
			state.frozen = false; // dialogue only: the bit is clear, the world ticks
			state.dialog = true;
		}
		let result;
		if (freeze) {
			timer.freeze(); // GameLoop's disabled-update limb
			result = false;
		} else {
			result = timer.update();
		}
		assert.deepEqual(
			[result, state.gameTime, state.realTime, timer.startTime, timer.fadeToCounter],
			[gate, gameTime, realTime, start, fade],
			`T=${now}`,
		);
	}
	// The ordinary ticks ran the map in the page's order and advanced the world once each.
	assert.deepEqual([state.gameTime, state.fog, state.effects, state.projectiles], [4, 4, 4, 4]);
});

test("the subinterval remainder is kept (port deviation) and RealTime wraps like an ieDword", () => {
	const { state, timer } = timerHarness();
	state.now = 100;
	timer.update(); // baseline
	state.now = 187;
	assert.equal(timer.update(), true);
	// GlobalTimer.cpp:183 stores 187; the port keeps the remainder: 187 − 87 % 66 = 166.
	assert.equal(timer.startTime, 166);
	assert.equal(state.gameTime, 1);
	// RealTime is `game->RealTime++` on an ieDword (Game.h:254, GlobalTimer.cpp:30): the
	// increment wraps 0xffffffff → 0, and all three increment sites narrow (CLK-2).
	state.realTime = 0xffffffff;
	state.now = 300;
	timer.freeze();
	assert.equal(state.realTime, 0);
});

test("the outer gate is one comparison per frame: no catch-up loop, and the sample that decided is kept", () => {
	const state = { now: 100, ticks: 0, drawn: 0 };
	const timer = { update: () => true, freeze: () => {} };
	const game = { updateScripts: () => state.ticks++, selected: [] };
	const opts = {
		getMilliseconds: () => state.now,
		frameClock: {},
		time: { ticksPerSec: 15 },
		gameControl: { getDialogueFlags: () => 0 },
		gameLoopSeams: { game, gameControl: { getDialogueFlags: () => 0 }, timer },
		drawWindows: () => state.drawn++,
	};
	// Interface.cpp:1055 — oneTick = 1000 / 15 = 66 ms.
	assert.deepEqual(
		[100, 165, 166].map((now) => {
			state.now = now;
			return mainLoopFrame(opts);
		}),
		[true, false, true],
	);
	assert.equal(state.ticks, 2);
	// A 200 ms jump is still exactly one GameLoop call — there is no loop to catch up.
	state.now = 366;
	mainLoopFrame(opts);
	assert.equal(state.ticks, 3);
	assert.equal(state.drawn, 4, "DrawWindows runs every iteration, tick or not");
});
