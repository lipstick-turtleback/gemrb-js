// r1926 — ProcessAxisMotion (SDLVideo.cpp:274–342), the axis half of the SDL driver that
// had no pin: `ProcessControllerEvent` (r1337) and `GetTouchFingers` (r1338) were covered,
// but the held-stick law — left stick moves the cursor with `|v|^accel · sign · dt · speed`
// clamped to the screen, right stick becomes the four scroll keys on value transitions —
// was only exercised indirectly.
//
// The dead-zone arithmetic is the interesting part: `HandleAxisEvent` stores 0 for a stick
// inside its dead zone, and `ProcessAxisMotion` computes the sign as
// `(v > dz) - (v < dz)` (SDLVideo.cpp:281–282). For v = 0 that is `0 - 1 = -1`, so the
// branch runs with a zero delta and **dispatches a motion event at the unchanged position**
// on every tick. The port reproduces that; the last test pins it so a "clever" fix cannot
// change the engine's event stream.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { EventType, GEM_KEY } from "@gemrb-js/engine/core/GUI/EventMgr.js";
import { setSDL } from "@gemrb-js/engine/plugins/SDLVideo/SDL.js";
import { SDL20VideoDriver } from "@gemrb-js/engine/plugins/SDLVideo/SDL20Video.js";
import * as SDLConsts from "@gemrb-js/sdl";
import { createSDL } from "@gemrb-js/sdl";

const {
	SDL_CONTROLLER_AXIS_LEFTX,
	SDL_CONTROLLER_AXIS_LEFTY,
	SDL_CONTROLLER_AXIS_RIGHTX,
	SDL_CONTROLLER_AXIS_RIGHTY,
} = SDLConsts;

// The driver with a fake clock and screen; speed 1 (500/500) and accel 1 (100/100) keep
// the expected pixels exact, dead zones 1 so small test values pass the gate. The
// configuration goes through the **driver** (`SDLVideoDriver::ConfigurePointer`,
// SDLVideo.cpp:346–349) — calling `gamepadControl.configurePointer` here would keep the
// port's missing forwarding invisible, which is exactly how INPT-4 stayed green.
function mkDriver() {
	const clock = { now: 0 };
	const sdl = createSDL({ now: () => clock.now, log: () => {} });
	setSDL(sdl);
	const video = new SDL20VideoDriver(sdl);
	video.screenSize = { w: 320, h: 200 }; // Video.h:75
	const dispatched = [];
	video.EvntManager = { dispatchEvent: (e) => dispatched.push(e) };
	video.configurePointer(500, 100, 1, 1); // SDLVideo.cpp:346–349 → GamepadControl.cpp:7–13
	return { clock, video, dispatched, gp: video.gamepadControl };
}

/** Key events only — the motion quirk above interleaves with them. */
const keys = (dispatched) => dispatched.filter((e) => e.keycode !== undefined);
const kind = (e) => (e.type === EventType.KeyDown ? "down" : "up");

test("r1926: ProcessAxisMotion always re-stamps lastAxisMovementTime (:276–278)", () => {
	const { clock, video } = mkDriver();
	clock.now = 250;
	video.processAxisMotion();
	assert.equal(video.gamepadControl.lastAxisMovementTime, 250);
	clock.now = 400;
	video.processAxisMotion();
	assert.equal(video.gamepadControl.lastAxisMovementTime, 400);
});

test("r1926: the left stick moves the cursor by |v|^accel · dt · speed (:280–302)", () => {
	const { clock, video, dispatched, gp } = mkDriver();
	gp.setGamepadPosition(100, 100);
	gp.handleAxisEvent(SDL_CONTROLLER_AXIS_LEFTX, 10);
	gp.handleAxisEvent(SDL_CONTROLLER_AXIS_LEFTY, -4);
	clock.now = 500; // dt 500 ms → 0.5 s
	video.processAxisMotion();
	const e = dispatched.at(-1);
	assert.equal(e.type, EventType.MouseMove);
	assert.equal(e.pos.x, 105, "10 · 0.5 s · speed 1");
	assert.equal(e.pos.y, 98, "-4 · 0.5 s · speed 1");
	assert.equal(gp.xAxisFloatPos, 105, "the float position is kept");
});

test("r1926: the cursor is clamped to the screen before it is dispatched (:293–294)", () => {
	const { clock, video, dispatched, gp } = mkDriver();
	gp.setGamepadPosition(318, 1);
	gp.handleAxisEvent(SDL_CONTROLLER_AXIS_LEFTX, 10);
	gp.handleAxisEvent(SDL_CONTROLLER_AXIS_LEFTY, -4);
	clock.now = 500;
	video.processAxisMotion();
	assert.equal(dispatched.at(-1).pos.x, 320, "clamped to the screen width");
	assert.equal(dispatched.at(-1).pos.y, 0, "clamped to zero");
});

test("r1926: the right stick becomes the scroll keys on value transitions (:304–340)", () => {
	const { clock, video, dispatched, gp } = mkDriver();
	const poll = () => {
		clock.now += 100;
		video.processAxisMotion();
	};

	gp.handleAxisEvent(SDL_CONTROLLER_AXIS_RIGHTX, 6000);
	poll();
	assert.deepEqual(
		keys(dispatched).map((e) => [e.keycode, kind(e)]),
		[[GEM_KEY.RIGHT, "down"]],
		"right press",
	);
	poll();
	assert.equal(keys(dispatched).length, 1, "held: no repeat (:320–323)");
	gp.handleAxisEvent(SDL_CONTROLLER_AXIS_RIGHTX, 0);
	poll();
	assert.deepEqual(
		keys(dispatched).map((e) => [e.keycode, kind(e)]),
		[
			[GEM_KEY.RIGHT, "down"],
			[GEM_KEY.RIGHT, "up"],
		],
		"right release",
	);

	gp.handleAxisEvent(SDL_CONTROLLER_AXIS_RIGHTX, -6000);
	poll();
	assert.equal(keys(dispatched).at(-1).keycode, GEM_KEY.LEFT, "negative x scrolls left");
	assert.equal(kind(keys(dispatched).at(-1)), "down");
	gp.handleAxisEvent(SDL_CONTROLLER_AXIS_RIGHTY, 6000);
	poll();
	assert.equal(keys(dispatched).at(-1).keycode, GEM_KEY.DOWN, "positive y scrolls down");
	gp.handleAxisEvent(SDL_CONTROLLER_AXIS_RIGHTY, -6000);
	poll();
	assert.equal(keys(dispatched).at(-1).keycode, GEM_KEY.UP, "negative y scrolls up");
});

test("r1926: crossing from one direction to the other releases the first key (:306–319)", () => {
	const { clock, video, dispatched, gp } = mkDriver();
	gp.handleAxisEvent(SDL_CONTROLLER_AXIS_RIGHTX, 6000);
	clock.now = 100;
	video.processAxisMotion();
	gp.handleAxisEvent(SDL_CONTROLLER_AXIS_RIGHTX, -6000);
	clock.now = 200;
	video.processAxisMotion();
	assert.deepEqual(
		keys(dispatched).map((e) => [e.keycode, kind(e)]),
		[
			[GEM_KEY.RIGHT, "down"],
			[GEM_KEY.RIGHT, "up"],
			[GEM_KEY.LEFT, "down"],
		],
	);
});

test("r1926: a resting stick still emits a zero-delta motion event (the :281–282 quirk)", () => {
	const { clock, video, dispatched, gp } = mkDriver();
	gp.setGamepadPosition(100, 100);
	gp.handleAxisEvent(SDL_CONTROLLER_AXIS_LEFTX, 1); // at the dead-zone edge → stored 0
	gp.handleAxisEvent(SDL_CONTROLLER_AXIS_LEFTY, -1);
	assert.equal(gp.xAxisLValue, 0, "inside the dead zone the value is 0 (GamepadControl.cpp:36)");
	clock.now = 500;
	video.processAxisMotion();
	assert.equal(dispatched.length, 1, "`(0 > 1) - (0 < 1)` is -1, so the branch runs");
	assert.equal(dispatched[0].pos.x, 100, "the delta is |0|^accel, so nothing moves");
	assert.equal(dispatched[0].pos.y, 100);
	assert.equal(gp.xAxisFloatPos, 100);
});

test("UE-PI-3: PollEvents (SDLVideo.cpp:41–55) does not re-stamp lastAxisMovementTime per event", () => {
	const { clock, video } = mkDriver();
	video.gamepadControl.lastAxisMovementTime = 100;
	clock.now = 900;
	let queued = 3; // three mouse/key events and no joystick
	setSDL({ SDL_NumJoysticks: () => 0, SDL_PollEvent: () => queued-- > 0 });
	video.processEvent = () => 0;
	video.pollEvents();
	assert.equal(queued, -1, "the queue drained");
	assert.equal(
		video.gamepadControl.lastAxisMovementTime,
		100,
		"event traffic does not re-stamp it",
	);
});
