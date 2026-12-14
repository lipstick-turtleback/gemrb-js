// SPDX-License-Identifier: GPL-2.0-or-later
// Chapter: docs/engine/mechanics/scripting/script-timers.md
//
// The chapter test pins the deadline predicates and that TimerExpired consumes an entry. Three
// laws it does not pin are the ones a script author trips over: the timer's unit and its 32-bit
// wrap, StartRandomTimer's odd `Roll` range (which is not the [a, b] the IESDP describes), and
// the per-profile ZERO_TIMER_IS_VALID split that decides whether an absent GLOBAL timer counts
// as expired. The split is where the page itself was wrong until this pass: it named iwd and how
// and left IWD2 out, although GemRB's own `unhardcoded/iwd2/gemrb.ini:160` turns the flag on.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { actionLinksBatch } from "../../../packages/engine/src/core/GameScript/ActionLinks.js";
import { variableActionLinks } from "../../../packages/engine/src/core/GameScript/VariableLinks.js";
import { roll } from "../../../packages/engine/src/core/RNG.js";
import { Scriptable, ScriptableType } from "../../../packages/engine/src/index.js";

const actions = new Map(actionLinksBatch);
const timerActions = new Map(variableActionLinks);

/** GemRB's `Time.defaultTicksPerSec` (Interface.h:101) and a movable clock. */
function senderAt(now) {
	let time = now;
	const s = new Scriptable(ScriptableType.ST_AREA, {
		getGameTime: () => time,
		defaultTicksPerSec: 15,
	});
	return { s, set: (t) => (time = t), tick: (d) => (time = (time + d) >>> 0) };
}

test("StartTimer stores GameTime + 15 x seconds, wrapping as unsigned 32 bits", () => {
	const { s, set } = senderAt(100);
	s.startTimer(7, 2);
	assert.equal(s.scriptTimers.get(7), 130, "two seconds is thirty ticks at the default scale");

	// The chapter's wrap example: from 0xfffffff8 one second lands on 7.
	set(0xfffffff8);
	s.startTimer(8, 1);
	assert.equal(s.scriptTimers.get(8), 7);
	// …so the deadline already reads as past at the wrapped time, and future again after 2^32.
	set(7);
	assert.equal(s.timerActive(8), false);
	assert.equal(s.timerExpired(8), true);
});

test("TimerActive never removes an entry, and equality is not active", () => {
	const { s, set } = senderAt(100);
	s.startTimer(7, 2); // deadline 130
	set(130);
	assert.equal(s.timerActive(7), false, "a deadline equal to GameTime is not active");
	assert.equal(s.scriptTimers.has(7), true, "…and TimerActive leaves it in the map");
	set(129);
	assert.equal(s.timerActive(7), true);
	assert.equal(s.scriptTimers.has(7), true);
	set(131);
	assert.equal(s.timerActive(7), false, "a past deadline is not active either");
	assert.equal(s.scriptTimers.has(7), true, "still nothing removed");
});

test("StartRandomTimer rolls (1, b - a, b - 1) and starts the timer with the result", () => {
	const calls = [];
	const { s } = senderAt(0);
	const runtime = {
		roll: (...args) => {
			calls.push(args);
			return 6;
		},
	};
	const handler = actions.get("startrandomtimer");
	handler(s, { int0Parameter: 3, int1Parameter: 2, int2Parameter: 5 }, runtime);
	assert.deepEqual(calls, [[1, 3, 4]], "dice 1, size b - a, add b - 1");
	assert.equal(s.scriptTimers.get(3), 6 * 15, "the roll is in seconds and StartTimer scales it");

	// Roll's own law: a non-positive size returns the addend without a draw.
	assert.equal(roll(1, 0, 4), 4);
	assert.equal(roll(1, -3, 5), 5);
});

test("SetGlobalTimerRandom sorts the bounds and reuses RandomNumValue", () => {
	const writes = [];
	const drawn = [];
	const runtime = {
		randomNumValue: 17,
		rand: (...args) => drawn.push(args),
		variables: {
			game: { gameTime: 100 },
			setVariable: (sender, name, value) => writes.push([name, value]),
		},
	};
	timerActions.get("setglobaltimerrandom")(
		{ svc: () => ({ defaultTicksPerSec: 15 }) },
		{ string0Parameter: "T", int0Parameter: 5, int1Parameter: 2 },
		runtime,
	);
	// low 2, width 4: 17 % 4 + 2 = 3 seconds, so 100 + 45.
	assert.deepEqual(writes, [["T", 145]]);
	assert.deepEqual(drawn, [], "no new draw: the modulo uses the tick's RandomNumValue");
});

test("ZERO_TIMER_IS_VALID is on for the three IWD profiles only", () => {
	const flag = (profile) => {
		const text = readFileSync(
			new URL(`../../../packages/engine/src/data/unhardcoded/${profile}.js`, import.meta.url),
			"utf8",
		);
		const match = text.match(/^ZeroTimerIsValid = (\d)$/mu);
		assert.ok(match, `${profile} ships a ZeroTimerIsValid row`);
		return Number(match[1]);
	};
	// The vendored tables are GemRB's own unhardcoded/<game>/gemrb.ini:160 (bg1/:159, pst/:157).
	assert.deepEqual(
		Object.fromEntries(
			["bg2", "bgee", "bg2ee", "iwd", "iwd2", "pst"].map((profile) => [profile, flag(profile)]),
		),
		{ bg2: 0, bgee: 0, bg2ee: 0, iwd: 1, iwd2: 1, pst: 0 },
	);
	// The port's IWD:EE patch clears the flag its `iwd` base turns on.
	assert.equal(flag("iwdee-patch"), 0);
});
