// SPDX-License-Identifier: GPL-2.0-or-later
// GlobalTimer::Freeze (GlobalTimer.cpp:17–31) — what a paused frame still does.
// GSUpdate(false) calls this instead of Update, so the world tick is gone while the
// viewport pan, screen shake, fades and Game::RealTime keep going. Pinned against a
// map whose every update is counted: a paused frame must touch none of them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { GlobalTimer } from "../../../packages/engine/src/core/GlobalTimer.js";
import { Point, Region } from "../../../packages/engine/src/core/Region.js";

const harness = (clock) => {
	const calls = [];
	const map = {
		updateFog: () => calls.push("fog"),
		updateEffects: () => calls.push("effects"),
		updateProjectiles: () => calls.push("projectiles"),
		updateScripts: () => calls.push("scripts"),
	};
	const game = {
		realTime: 0,
		advanceTime: (n) => calls.push(`advance:${n}`),
		checkPartyBanter: () => false,
		checkAreaComment: () => calls.push("comment"),
		checkBored: () => calls.push("bored"),
		getCurrentArea: () => map,
	};
	const viewport = new Region(100, 100, 640, 480);
	const gameControl = {
		viewport: () => viewport,
		moveViewportTo: (p) => {
			calls.push(`viewport:${p.x},${p.y}`);
			viewport.x = p.x;
			viewport.y = p.y;
			return true;
		},
	};
	const timer = new GlobalTimer({
		getMilliseconds: () => clock.t,
		game,
		gameControl,
		map,
		time: { ticksPerSec: 15, fade_default: 20, fade_reset: 150 },
		windowManager: { fadeColor: { a: 0 } },
	});
	return { timer, calls, game, gameControl, viewport };
};

test("Freeze steps the viewport, runs the fade step and counts RealTime — and nothing else (GlobalTimer.cpp:17–31)", () => {
	const clock = { t: 1000 };
	const { timer, calls, game, viewport } = harness(clock);
	timer.startTime = 1000 - 200; // 200 ms elapsed: 3 whole 66 ms ticks
	timer.currentVP = new Region(100, 100, 640, 480);
	timer.goal = new Point(160, 100); // a pan in flight
	timer.speed = 3;

	timer.freeze();

	assert.equal(game.realTime, 1, "RealTime advances while paused");
	assert.equal(timer.startTime, 1000, "the clock is re-armed from this sample");
	assert.ok(viewport.x > 100, `DoStep moved the viewport (x=${viewport.x})`);
	assert.deepEqual(
		calls.filter((c) => !c.startsWith("viewport:")),
		[],
		"no fog, effects, projectiles, scripts, banter or boredom on a paused frame",
	);
});

test("Freeze inside the viewport interval returns before anything (GlobalTimer.cpp:21–23)", () => {
	const clock = { t: 1000 };
	const { timer, calls, game } = harness(clock);
	timer.startTime = 1000 - 10; // less than one 66 ms tick

	timer.freeze();

	assert.equal(game.realTime, 0, "an early return skips the RealTime increment");
	assert.equal(timer.startTime, 990, "and leaves startTime alone");
	assert.deepEqual(calls, []);
});

test("Freeze without a game still steps the viewport (GlobalTimer.cpp:26–30)", () => {
	const clock = { t: 2000 };
	const { timer, calls, viewport } = harness(clock);
	timer.services.game = null;
	timer.startTime = 2000 - 200;
	timer.currentVP = new Region(100, 100, 640, 480);
	timer.goal = new Point(100, 160);
	timer.speed = 3;

	timer.freeze();

	assert.ok(viewport.y > 100, "DoStep ran");
	assert.deepEqual(
		calls.filter((c) => !c.startsWith("viewport:")),
		[],
		"still no world updates",
	);
});
