// SPDX-License-Identifier: GPL-2.0-or-later
// r1615 — TimeStruct::ReadGameTimeTable + GetHour + Schedule pinned
// (Interface.cpp:895–915, Core.cpp:201–217; ported in Core.js but untested):
// gametime.2da DURATION rows set round/turn/attack/fade sizes with C++ trunc
// division for rounds_per_turn; hour/day are hardcoded 300s/24h; GetHour is an
// unsigned day wrap; Schedule offsets by half an hour (bit 0 = 00:30–01:29).

import assert from "node:assert/strict";
import test from "node:test";
import { defaultTimeStruct, schedule, TimeStruct } from "../src/core/Core.js";

test("r1615 ReadGameTimeTable (Interface.cpp:896–917) maps gametime.2da rows into the TimeStruct", () => {
	const t = new TimeStruct();
	t.defaultTicksPerSec = 15;
	const table = {
		ROUND_SECONDS: 6,
		TURN_SECONDS: 60,
		ATTACK_ROUND: 100,
		FADE_RESET: 150,
		FADE_DEFAULT: 20,
	};
	assert.equal(
		t.readGameTimeTable((row) => table[row]),
		true,
	);
	assert.equal(t.round_sec, 6);
	assert.equal(t.turn_sec, 60);
	assert.equal(t.round_size, 6 * 15, "round_sec * defaultTicksPerSec");
	assert.equal(t.rounds_per_turn, Math.trunc(60 / 6), "C++ unsigned int division truncates");
	assert.equal(t.attack_round_size, 100);
	assert.equal(t.hour_sec, 300, "hardcoded upstream");
	assert.equal(t.hour_size, 300 * 15);
	assert.equal(t.day_sec, 300 * 24);
	assert.equal(t.day_size, 300 * 24 * 15);
	assert.equal(t.fade_reset, 150);
	assert.equal(t.fade_default, 20);
	// trunc division for non-exact turns: 15 ticks/sec, turn 7s / round 2s → 3
	const t2 = new TimeStruct();
	t2.defaultTicksPerSec = 15;
	t2.readGameTimeTable((row) => ({ ROUND_SECONDS: 2, TURN_SECONDS: 7 })[row] ?? 0);
	assert.equal(t2.rounds_per_turn, 3, "7/2 truncates, not floors to 3.5");
});

test("r1615 defaultTimeStruct carries the measured BG2 gametime.2da values", () => {
	const t = defaultTimeStruct();
	assert.equal(t.round_sec, 6);
	assert.equal(t.round_size, 90);
	assert.equal(t.rounds_per_turn, 10);
	assert.equal(t.attack_round_size, 100);
	assert.equal(t.fade_reset, 150);
	assert.equal(t.fade_default, 20);
});

test("r1615 GetHour wraps unsigned over the day; Schedule offsets by half an hour (Core.cpp:201–217)", () => {
	const t = defaultTimeStruct();
	// hour = trunc(trunc(time/15) % 25920) / 300; hour_size = 4500 ticks
	assert.equal(t.getHour(0), 0);
	assert.equal(t.getHour(t.hour_size), 1);
	assert.equal(t.getHour(t.day_size - 1), 23, "last tick of the day is hour 23");
	assert.equal(t.getHour(t.day_size), 0, "day wrap");
	// schedule: bit h covers [h*hour_size + hour_size/2, (h+1)*hour_size + hour_size/2)
	assert.equal(schedule(1, 0, t), false, "bit 0 starts at 00:30 (half-hour offset)");
	assert.equal(schedule(1, t.hour_size / 2, t), true, "00:30 → hour 0 bit set");
	assert.equal(schedule(1, t.hour_size + t.hour_size / 2, t), false, "01:30 → hour 1");
	assert.equal(schedule(2, t.hour_size + t.hour_size / 2, t), true, "01:30 → bit 1");
});
