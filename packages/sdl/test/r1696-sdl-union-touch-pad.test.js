// audit-sdl-proxy round 2 (S10–S13): the SDL_Event union, push stamps, SDL touch with
// touch→mouse and multigesture, and the joystick/game-controller API.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { createSDL } from "../src/index.js";

function sdl(now = () => 0) {
	const SDL = createSDL({ log: () => {}, now });
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_VIDEO);
	SDL.SDL_CreateWindow("t", 0, 0, 100, 50, 0);
	const drain = () => {
		const out = [];
		const ev = {};
		while (SDL.SDL_PollEvent(ev)) out.push({ type: ev.type, ev: structuredClone(snapshot(ev)) });
		return out;
	};
	return { SDL, drain };
}
// copy the members a test inspects out of the union views
const snapshot = (ev) => ({
	button: { ...ev.button },
	motion: { ...ev.motion },
	tfinger: { ...ev.tfinger },
	mgesture: { ...ev.mgesture },
	cdevice: { ...ev.cdevice },
	caxis: { ...ev.caxis },
	cbutton: { ...ev.cbutton },
	timestamp: ev.common.timestamp,
});

test("S10: a reused event holds the union, not stale members — members alias like C", () => {
	const SDL = createSDL({ log: () => {} });
	SDL.SDL_PushEvent({ type: SDL.SDL_MOUSEBUTTONDOWN, button: { which: 7, button: 2, x: 5, y: 6 } });
	SDL.SDL_PushEvent({ type: SDL.SDL_MOUSEMOTION, motion: { which: 0, state: 0, x: 9, y: 8 } });
	SDL.SDL_PushEvent({ type: SDL.SDL_CONTROLLERDEVICEADDED, cdevice: { which: 3 } });
	const ev = { stale: true };
	SDL.SDL_PollEvent(ev);
	assert.equal("stale" in ev, false, "plain members are dropped on first fill");
	assert.equal(ev.button.which, 7);
	assert.equal(ev.button.state, SDL.SDL_PRESSED, "state from the type");
	SDL.SDL_PollEvent(ev);
	assert.equal(ev.type, SDL.SDL_MOUSEMOTION);
	assert.equal((ev.button ?? ev.motion).which, 0, "button.which aliases motion.which");
	assert.equal(ev.button.x, 9, "button.x aliases motion.x (offset 20)");
	assert.equal(ev.key.keysym.sym, 9, "key.keysym.sym reads the same bytes as in C");
	SDL.SDL_PollEvent(ev);
	assert.equal(ev.jdevice.which, 3, "jdevice.which aliases cdevice.which (SDL20Video.cpp:797)");
});

test("S10: SDL_TEXTINPUT text is char[32] — at most 31 bytes, never a split UTF-8 sequence", () => {
	const SDL = createSDL({ log: () => {} });
	SDL.SDL_PushEvent({ type: SDL.SDL_TEXTINPUT, text: { text: `${"a".repeat(30)}é` } });
	const ev = {};
	SDL.SDL_PollEvent(ev);
	assert.equal(ev.text.text, "a".repeat(30), "the 2-byte é would cross byte 31");
});

test("S11: SDL_PushEvent stamps SDL_GetTicks", () => {
	let t = 0;
	const { SDL, drain } = sdl(() => t);
	t = 1234;
	SDL.SDL_PushEvent({ type: SDL.SDL_QUIT });
	assert.equal(drain()[0].ev.timestamp, 1234);
});

test("S12: a touch is SDL touch plus a TOUCH_MOUSEID mouse for the first finger", () => {
	const { SDL, drain } = sdl();
	assert.equal(SDL.SDL_GetNumTouchDevices(), 0);
	SDL.addTouch(1);
	SDL.sendTouch(1, 42, true, 0.5, 0.5, 1);
	assert.equal(SDL.SDL_GetNumTouchFingers(1), 1);
	assert.deepEqual(SDL.SDL_GetTouchFinger(1, 0), { id: 42, x: 0.5, y: 0.5, pressure: 1 });
	SDL.sendTouchMotion(1, 42, 0.6, 0.5, 1);
	SDL.sendTouchMotion(1, 42, 0.6, 0.5, 1); // no change: dropped
	SDL.sendTouch(1, 42, false, 0.6, 0.5, 1);
	const got = drain();
	assert.deepEqual(
		got.map((e) => e.type),
		[
			SDL.SDL_MOUSEMOTION,
			SDL.SDL_MOUSEBUTTONDOWN,
			SDL.SDL_FINGERDOWN,
			SDL.SDL_MOUSEMOTION,
			SDL.SDL_FINGERMOTION,
			SDL.SDL_MOUSEBUTTONUP,
			SDL.SDL_FINGERUP,
		],
	);
	assert.equal(got[1].ev.button.which, SDL.SDL_TOUCH_MOUSEID);
	assert.deepEqual([got[1].ev.button.x, got[1].ev.button.y], [50, 25], "window pixels");
	assert.equal(got[4].ev.tfinger.fingerId, 42);
	assert.ok(Math.abs(got[4].ev.tfinger.dx - 0.1) < 1e-6);
	assert.equal(SDL.SDL_GetNumTouchFingers(1), 0);
	assert.equal(SDL.SDL_GetNumTouchDevices(), 1);
});

test("S12: two fingers spreading send SDL_MULTIGESTURE with the centroid and dDist", () => {
	const { SDL, drain } = sdl();
	SDL.addTouch(1);
	SDL.sendTouch(1, 1, true, 0.4, 0.5);
	SDL.sendTouch(1, 2, true, 0.6, 0.5);
	drain();
	SDL.sendTouchMotion(1, 2, 0.7, 0.5);
	const g = drain().find((e) => e.type === SDL.SDL_MULTIGESTURE).ev.mgesture;
	assert.equal(g.numFingers, 2);
	assert.ok(Math.abs(g.x - 0.55) < 1e-6, `centroid x ${g.x}`);
	assert.ok(g.dDist > 0, "spreading");
	assert.ok(Math.abs(g.dTheta) < 1e-6, "no rotation");
});

test("S13: joysticks — add before/after subsystem init, open, axis/button only when open, removal", () => {
	const { SDL, drain } = sdl();
	SDL.joystickAdded({ instanceId: 4, name: "early", isGameController: true });
	assert.equal(SDL.SDL_NumJoysticks(), 0, "no joystick devices before SDL_INIT_JOYSTICK");
	assert.match(SDL.SDL_GetError(), /joystick subsystem is not initialized/);
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_JOYSTICK);
	SDL.joystickAdded({ instanceId: 5, name: "pad", isGameController: true });
	assert.equal(drain().length, 0, "no CONTROLLERDEVICEADDED before SDL_INIT_GAMECONTROLLER");
	assert.equal(SDL.SDL_NumJoysticks(), 1);
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_GAMECONTROLLER);
	// SDL_GameControllerInit: "Send added events for controllers currently attached" (SWA-16)
	const added = drain();
	assert.deepEqual(
		added.map((e) => [e.type, e.ev.cdevice.which]),
		[[SDL.SDL_CONTROLLERDEVICEADDED, 0]],
	);
	assert.ok(SDL.SDL_WasInit(SDL.SDL_INIT_JOYSTICK), "gamecontroller brings up joysticks");
	SDL.controllerAxis(5, SDL.SDL_CONTROLLER_AXIS_LEFTX, 100);
	assert.equal(drain().length, 0, "closed controller: no axis events");
	assert.equal(SDL.SDL_IsGameController(0), 1);
	const c = SDL.SDL_GameControllerOpen(0);
	assert.equal(SDL.SDL_GameControllerFromInstanceID(5), c);
	SDL.controllerAxis(5, SDL.SDL_CONTROLLER_AXIS_LEFTX, -32767);
	SDL.controllerButton(5, SDL.SDL_CONTROLLER_BUTTON_A, true);
	assert.equal(SDL.SDL_GameControllerGetButton(c, SDL.SDL_CONTROLLER_BUTTON_A), 1);
	assert.equal(SDL.SDL_GameControllerGetAxis(c, SDL.SDL_CONTROLLER_AXIS_LEFTX), -32767);
	SDL.joystickRemoved(5);
	const got = drain();
	// RecenterGameController (button-ups, then non-zero axes to 0), then REMOVED (SWA-17)
	assert.deepEqual(
		got.map((e) => e.type),
		[
			SDL.SDL_CONTROLLERAXISMOTION,
			SDL.SDL_CONTROLLERBUTTONDOWN,
			SDL.SDL_CONTROLLERBUTTONUP,
			SDL.SDL_CONTROLLERAXISMOTION,
			SDL.SDL_CONTROLLERDEVICEREMOVED,
		],
	);
	assert.equal(got[0].ev.caxis.value, -32767);
	assert.equal(got[1].ev.cbutton.state, SDL.SDL_PRESSED);
	assert.equal(got[3].ev.caxis.value, 0);
	assert.equal(got[4].ev.cdevice.which, 5, "removal carries the instance id");
	assert.equal(SDL.SDL_GameControllerOpen(0), null);
	assert.match(SDL.SDL_GetError(), /0 joysticks/);
});
