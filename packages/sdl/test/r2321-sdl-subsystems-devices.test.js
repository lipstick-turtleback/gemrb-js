// r2321 — audit-sdl-proxy-round2-2026-12-12.md: SDL.c subsystem reference counts (SWA-15),
// SDL_GameControllerInit's ADDED events (SWA-16), removal recentering (SWA-17), touch
// FINGERUP position and window id (SWA-18), per-device audio output ownership (SWA-19) and
// the setVideoHost seam behind one SDL per page (SWA-13).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { createSDL } from "../src/index.js";

function drainOf(SDL) {
	return () => {
		const out = [];
		for (;;) {
			const e = {};
			if (!SDL.SDL_PollEvent(e)) return out;
			out.push(e);
		}
	};
}

test("SWA-15: subsystems are reference counted with SDL's implications", () => {
	const SDL = createSDL({ log: () => {} });
	assert.equal(SDL.SDL_WasInit(0), 0);
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_VIDEO);
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_VIDEO);
	assert.equal(SDL.SDL_WasInit(SDL.SDL_INIT_EVENTS), SDL.SDL_INIT_EVENTS, "video implies events");
	SDL.SDL_QuitSubSystem(SDL.SDL_INIT_VIDEO);
	assert.equal(SDL.SDL_WasInit(SDL.SDL_INIT_VIDEO), SDL.SDL_INIT_VIDEO, "one quit of two inits");
	SDL.SDL_QuitSubSystem(SDL.SDL_INIT_VIDEO);
	assert.equal(SDL.SDL_WasInit(SDL.SDL_INIT_VIDEO | SDL.SDL_INIT_EVENTS), 0);

	SDL.SDL_InitSubSystem(SDL.SDL_INIT_AUDIO);
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_GAMECONTROLLER);
	assert.equal(
		SDL.SDL_WasInit(0),
		SDL.SDL_INIT_AUDIO | SDL.SDL_INIT_GAMECONTROLLER | SDL.SDL_INIT_JOYSTICK | SDL.SDL_INIT_EVENTS,
	);
	// GemRB's SDLVideoDriver destructor (SDLVideo.cpp) quits these three together
	SDL.SDL_QuitSubSystem(SDL.SDL_INIT_GAMECONTROLLER | SDL.SDL_INIT_JOYSTICK | SDL.SDL_INIT_VIDEO);
	assert.equal(
		SDL.SDL_WasInit(0),
		SDL.SDL_INIT_AUDIO | SDL.SDL_INIT_EVENTS,
		"audio keeps its events",
	);
	SDL.SDL_QuitSubSystem(SDL.SDL_INIT_AUDIO);
	assert.equal(SDL.SDL_WasInit(0), 0);
	SDL.SDL_QuitSubSystem(SDL.SDL_INIT_AUDIO); // an extra quit never underflows
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_AUDIO);
	assert.equal(SDL.SDL_WasInit(SDL.SDL_INIT_AUDIO), SDL.SDL_INIT_AUDIO);
});

test("SWA-15: a reference count saturates at 255 instead of wrapping", () => {
	const SDL = createSDL({ log: () => {} });
	for (let i = 0; i < 300; i++) SDL.SDL_InitSubSystem(SDL.SDL_INIT_TIMER);
	for (let i = 0; i < 254; i++) SDL.SDL_QuitSubSystem(SDL.SDL_INIT_TIMER);
	assert.equal(SDL.SDL_WasInit(SDL.SDL_INIT_TIMER), SDL.SDL_INIT_TIMER);
	SDL.SDL_QuitSubSystem(SDL.SDL_INIT_TIMER);
	assert.equal(SDL.SDL_WasInit(SDL.SDL_INIT_TIMER), 0);
});

test("SWA-15: video's real init restarts text input; audio's real quit closes its devices", () => {
	const closed = [];
	const SDL = createSDL({ log: () => {} });
	SDL.setAudioHost({
		sampleRate: 22050,
		channels: 2,
		open: () => true,
		close: () => closed.push(1),
	});
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_AUDIO);
	const spec = { freq: 22050, format: SDL.AUDIO_S16SYS, channels: 2, samples: 512 };
	const id = SDL.SDL_OpenAudioDevice(null, 0, spec, {}, 0);
	assert.ok(id > 0);
	SDL.SDL_QuitSubSystem(SDL.SDL_INIT_AUDIO);
	assert.deepEqual(closed, [1], "SDL_AudioQuit closed the device");
	assert.equal(SDL.SDL_GetAudioDeviceStatus(id), SDL.SDL_AUDIO_STOPPED);

	SDL.SDL_InitSubSystem(SDL.SDL_INIT_VIDEO);
	SDL.SDL_StopTextInput();
	SDL.SDL_QuitSubSystem(SDL.SDL_INIT_VIDEO);
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_VIDEO);
	assert.equal(SDL.SDL_IsTextInputActive(), 1, "a fresh SDL_VideoInit");
});

test("SWA-16/17: controllers attached before GAMECONTROLLER init are announced; any removal reports", () => {
	const SDL = createSDL({ log: () => {} });
	const drain = drainOf(SDL);
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_JOYSTICK);
	SDL.joystickAdded({
		instanceId: 1,
		name: "a",
		isGameController: true,
		controllerName: "Standard Gamepad",
	});
	SDL.joystickAdded({ instanceId: 2, name: "b", isGameController: false });
	SDL.joystickAdded({ instanceId: 3, name: "c", isGameController: true });
	assert.equal(drain().length, 0);
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_GAMECONTROLLER);
	assert.deepEqual(
		drain().map((e) => [e.type, e.cdevice.which]),
		[
			[SDL.SDL_CONTROLLERDEVICEADDED, 0],
			[SDL.SDL_CONTROLLERDEVICEADDED, 2],
		],
	);
	const c = SDL.SDL_GameControllerOpen(0);
	assert.equal(SDL.SDL_GameControllerName(c), "Standard Gamepad", "the mapping's name");
	SDL.joystickRemoved(2); // never a controller, never opened: still reported
	SDL.joystickRemoved(1); // opened, at rest: nothing to recenter
	assert.deepEqual(
		drain().map((e) => [e.type, e.cdevice.which]),
		[
			[SDL.SDL_CONTROLLERDEVICEREMOVED, 2],
			[SDL.SDL_CONTROLLERDEVICEREMOVED, 1],
		],
	);
	assert.equal(SDL.SDL_GameControllerGetAttached(c), 0);
	SDL.SDL_QuitSubSystem(SDL.SDL_INIT_GAMECONTROLLER);
	// joystick was also initialized on its own: the game-controller quit drops one reference
	assert.equal(SDL.SDL_WasInit(SDL.SDL_INIT_JOYSTICK), SDL.SDL_INIT_JOYSTICK);
	assert.equal(SDL.SDL_NumJoysticks(), 1, "the joystick layer still holds its device");
	SDL.SDL_QuitSubSystem(SDL.SDL_INIT_JOYSTICK);
	assert.equal(SDL.SDL_WasInit(SDL.SDL_INIT_JOYSTICK), 0);
	assert.equal(SDL.SDL_NumJoysticks(), 0, "SDL_JoystickQuit forgets the devices");
	assert.equal(SDL.SDL_GameControllerFromInstanceID(1), null, "SDL_GameControllerQuit closed it");
});

test("SWA-18: FINGERUP reports the finger's last position and the window id", () => {
	const SDL = createSDL({ log: () => {} });
	const drain = drainOf(SDL);
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_VIDEO);
	const w = SDL.SDL_CreateWindow("t", 0, 0, 100, 100, 0);
	SDL.SDL_SetHint("SDL_TOUCH_MOUSE_EVENTS", "0");
	SDL.addTouch(1);
	SDL.sendTouch(1, 9, true, 0.25, 0.5);
	SDL.sendTouchMotion(1, 9, 0.3, 0.5);
	SDL.sendTouch(1, 9, false, 0.9, 0.9);
	const fingers = drain();
	const up = fingers.at(-1);
	assert.equal(up.type, SDL.SDL_FINGERUP);
	assert.ok(Math.abs(up.tfinger.x - 0.3) < 1e-6 && Math.abs(up.tfinger.y - 0.5) < 1e-6);
	assert.ok(fingers.every((e) => e.tfinger.windowID === w.id));
});

test("SWA-19: only the device that owns the host output closes or pauses it", () => {
	const calls = [];
	const SDL = createSDL({ log: () => {} });
	SDL.setAudioHost({
		sampleRate: 22050,
		channels: 2,
		open: () => calls.push("open") > 0,
		close: () => calls.push("close"),
		pause: (p) => calls.push(`pause:${p}`),
	});
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_AUDIO);
	const spec = { freq: 22050, format: SDL.AUDIO_S16SYS, channels: 2, samples: 512 };
	const first = SDL.SDL_OpenAudioDevice(null, 0, spec, {}, 0);
	const second = SDL.SDL_OpenAudioDevice(null, 0, spec, {}, 0);
	SDL.SDL_PauseAudioDevice(first, 0);
	SDL.SDL_CloseAudioDevice(first);
	assert.deepEqual(calls, ["open", "open"], "the old device no longer owns the output");
	SDL.SDL_PauseAudioDevice(second, 0);
	SDL.SDL_CloseAudioDevice(second);
	assert.deepEqual(calls, ["open", "open", "pause:false", "close"]);
});

test("SWA-13: setVideoHost attaches video hooks to an existing instance; unknown hooks are logged", () => {
	const logged = [];
	const titles = [];
	const SDL = createSDL({ log: (m) => logged.push(m) });
	SDL.setVideoHost({ setWindowTitle: (t) => titles.push(t), refreshRate: () => 75, bogus: 1 });
	assert.ok(logged.some((m) => /unknown video host hook "bogus"/.test(m)));
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_VIDEO);
	const w = SDL.SDL_CreateWindow("GemRB", 0, 0, 64, 48, 0);
	assert.deepEqual(titles, ["GemRB"]);
	const mode = {};
	SDL.SDL_GetCurrentDisplayMode(0, mode);
	assert.equal(mode.refresh_rate, 75);
	assert.ok(SDL.SDL_CreateRenderer(w, -1, 0), "the default software backend still works");
});
