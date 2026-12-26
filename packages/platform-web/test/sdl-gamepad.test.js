// sdl-gamepad: browser Gamepad API → @gemrb-js/sdl joysticks at SDL_PumpEvents (audit S13).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { createSDL } from "@gemrb-js/sdl";
import { createGamepadPump } from "../src/sdl-gamepad.js";

const pad = (over = {}) => ({
	index: 0,
	id: "Test Pad",
	connected: true,
	mapping: "standard",
	timestamp: 1,
	axes: [0, 0, 0, 0],
	buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
	...over,
});

test("a standard pad becomes a game controller; changes become controller events; unplug removes", () => {
	let pads = [];
	const SDL = createSDL({
		log: () => {},
		pumpEvents: createGamepadPump({ getGamepads: () => pads }),
	});
	const poll = () => {
		const out = [];
		const ev = {};
		while (SDL.SDL_PollEvent(ev))
			out.push({
				type: ev.type,
				axis: ev.caxis.axis,
				value: ev.caxis.value,
				button: ev.cbutton.button,
				which: ev.cdevice.which,
			});
		return out;
	};
	pads = [pad()];
	assert.deepEqual(poll(), [], "no joystick subsystem yet: nothing reported");
	assert.equal(SDL.SDL_NumJoysticks(), 0);
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_GAMECONTROLLER);
	const added = poll();
	assert.equal(added[0].type, SDL.SDL_CONTROLLERDEVICEADDED);
	assert.equal(added[0].which, 0, "device index");
	const c = SDL.SDL_GameControllerOpen(0);
	assert.ok(c);
	const p = pad({ timestamp: 2, axes: [-1, 0.5, 0, 0] });
	p.buttons[0] = { pressed: true, value: 1 };
	p.buttons[7] = { pressed: true, value: 1 };
	pads = [p];
	const got = poll();
	const axes = got.filter((e) => e.type === SDL.SDL_CONTROLLERAXISMOTION);
	assert.deepEqual(
		axes.map((e) => [e.axis, e.value]),
		[
			[SDL.SDL_CONTROLLER_AXIS_LEFTX, -32767],
			[SDL.SDL_CONTROLLER_AXIS_LEFTY, 16383],
			[SDL.SDL_CONTROLLER_AXIS_TRIGGERRIGHT, 32767],
		],
	);
	assert.deepEqual(
		got.filter((e) => e.type === SDL.SDL_CONTROLLERBUTTONDOWN).map((e) => e.button),
		[SDL.SDL_CONTROLLER_BUTTON_A],
	);
	assert.deepEqual(poll(), [], "same timestamp: no repeats");
	pads = [];
	// RecenterGameController releases A, zeroes LEFTX/LEFTY/TRIGGERRIGHT, then REMOVED
	assert.deepEqual(
		poll().map((e) => e.type),
		[
			SDL.SDL_CONTROLLERBUTTONUP,
			SDL.SDL_CONTROLLERAXISMOTION,
			SDL.SDL_CONTROLLERAXISMOTION,
			SDL.SDL_CONTROLLERAXISMOTION,
			SDL.SDL_CONTROLLERDEVICEREMOVED,
		],
	);
	assert.equal(SDL.SDL_NumJoysticks(), 0);
});

test("a getGamepads failure is logged once and skipped", () => {
	const logs = [];
	const pump = createGamepadPump({
		getGamepads: () => {
			throw new Error("denied");
		},
		log: (m) => logs.push(m),
	});
	const SDL = createSDL({ log: () => {}, pumpEvents: pump });
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_GAMECONTROLLER);
	SDL.SDL_PollEvent({});
	SDL.SDL_PollEvent({});
	assert.equal(logs.length, 1);
	assert.match(logs[0], /denied/);
});

test("r2321 SWA-14: a non-standard pad is a game controller through Emscripten's default mapping", () => {
	let pads = [pad({ mapping: "", id: "Odd Stick", timestamp: 0 })];
	const SDL = createSDL({
		log: () => {},
		pumpEvents: createGamepadPump({ getGamepads: () => pads }),
	});
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_GAMECONTROLLER);
	const ev = {};
	assert.ok(SDL.SDL_PollEvent(ev));
	assert.equal(ev.type, SDL.SDL_CONTROLLERDEVICEADDED);
	const c = SDL.SDL_GameControllerOpen(0);
	assert.equal(SDL.SDL_GameControllerName(c), "Standard Gamepad");
	const p = pad({ mapping: "", timestamp: 0 }); // timestamp 0: always a new state
	p.buttons[1] = { pressed: true, value: 1 };
	pads = [p];
	assert.ok(SDL.SDL_PollEvent(ev));
	assert.equal(ev.type, SDL.SDL_CONTROLLERBUTTONDOWN);
	assert.equal(ev.cbutton.button, SDL.SDL_CONTROLLER_BUTTON_B);
	// quitting the subsystem forgets the pad; a new init enumerates it again
	SDL.SDL_QuitSubSystem(SDL.SDL_INIT_GAMECONTROLLER);
	SDL.SDL_PumpEvents();
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_GAMECONTROLLER);
	SDL.SDL_PumpEvents();
	assert.equal(SDL.SDL_NumJoysticks(), 1);
});
