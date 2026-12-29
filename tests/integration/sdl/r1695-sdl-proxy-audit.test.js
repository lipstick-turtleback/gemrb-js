// audit-sdl-proxy-2026-12-02: the engine's SDL driver runs unchanged on @gemrb-js/sdl —
// Init's gamepad block (SDL20Video.cpp:90–112) and the ScaleQuality hint
// (SDL20Video.cpp:113) now read core->config like upstream.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { CoreSettings } from "@gemrb-js/engine/core/InterfaceConfig.js";
import { SDL20VideoDriver } from "@gemrb-js/engine/plugins/SDLVideo/SDL20Video.js";
import { createSDL } from "@gemrb-js/sdl";

function boot(config, sdlOpts = {}) {
	const SDL = createSDL({ backend: "software", now: () => 0, log: () => {}, ...sdlOpts });
	const video = new SDL20VideoDriver(SDL);
	video.core = { config };
	return { SDL, video };
}

test("Init opens the first game controller when GamepadSupport is on (SDL20Video.cpp:99–109)", () => {
	const { SDL, video } = boot(new CoreSettings());
	const pad = { pad: 1 };
	SDL.SDL_NumJoysticks = () => 2;
	SDL.SDL_IsGameController = (i) => (i === 1 ? 1 : 0);
	SDL.SDL_GameControllerOpen = (i) => (i === 1 ? pad : null);
	assert.equal(video.init(), 0);
	assert.equal(video.gameController, pad);
	assert.ok(SDL.SDL_WasInit(SDL.SDL_INIT_GAMECONTROLLER));
});

test("Init skips the controllers when GamepadSupport=0 (SDL20Video.cpp:94–97)", () => {
	const config = new CoreSettings();
	config.GamepadSupport = 0;
	const { SDL, video } = boot(config);
	SDL.SDL_NumJoysticks = () => {
		throw new Error("must not enumerate");
	};
	assert.equal(video.init(), 0);
	assert.equal(video.gameController, null);
	assert.equal(SDL.SDL_WasInit(SDL.SDL_INIT_GAMECONTROLLER), 0);
});

test("CreateSDLDisplay sets the scale hint from core->config.ScaleQuality; textures follow it", () => {
	const { SDL, video } = boot(new CoreSettings()); // ScaleQuality "best" (InterfaceConfig.h:110)
	assert.equal(video.init(), 0);
	assert.equal(video.createDisplay({ w: 8, h: 8 }, 32, false, "t", false), 0);
	assert.equal(SDL.SDL_GetHint(SDL.SDL_HINT_RENDER_SCALE_QUALITY), "best");
	const tex = SDL.SDL_CreateTexture(video.renderer, SDL.SDL_PIXELFORMAT_ARGB8888, 0, 2, 2);
	assert.equal(tex.scaleMode, SDL.SDL_ScaleModeBest);
	const nearest = new CoreSettings();
	nearest.ScaleQuality = "nearest";
	const b = boot(nearest);
	b.video.init();
	b.video.createDisplay({ w: 8, h: 8 }, 32, false, "t", false);
	const t2 = b.SDL.SDL_CreateTexture(b.video.renderer, b.SDL.SDL_PIXELFORMAT_ARGB8888, 0, 2, 2);
	assert.equal(t2.scaleMode, b.SDL.SDL_ScaleModeNearest);
});

test("Init hides the system cursor through the host hook (SDLVideo.cpp:60)", () => {
	const shown = [];
	const { SDL, video } = boot(new CoreSettings(), { showCursor: (on) => shown.push(on) });
	video.init();
	assert.deepEqual(shown, [false]);
	assert.equal(SDL.SDL_ShowCursor(SDL.SDL_QUERY), SDL.SDL_DISABLE);
});

// Round 2 (S10–S13): the unmodified driver consumes proxy-sourced touch and controllers
// through SDL_PollEvent, union aliasing included.

test("S12: a touch reaches the driver as fingers; its TOUCH_MOUSEID mouse is dropped (SDL20Video.cpp:1012)", async () => {
	const { EventMgr, EventType } = await import("@gemrb-js/engine/core/GUI/EventMgr.js");
	const SDL = createSDL({ backend: "software", now: () => 0, log: () => {} });
	const video = new SDL20VideoDriver(SDL);
	video.core = { config: { GamepadSupport: 0 } };
	video.init();
	video.createDisplay({ w: 100, h: 50 }, 32, false, "t", false);
	const dispatched = [];
	EventMgr.TouchInputEnabled = true;
	video.EvntManager = new EventMgr({
		windowManager: { dispatchEvent: (e) => dispatched.push(e) },
		getMilliseconds: () => 0,
	});
	SDL.addTouch(1);
	SDL.sendTouch(1, 9, true, 0.5, 0.5);
	SDL.sendTouch(1, 9, false, 0.5, 0.5);
	video.pollEvents();
	assert.deepEqual(
		dispatched.map((e) => e.type),
		[EventType.TouchDown, EventType.TouchUp],
		"only the finger events: the emulated mouse carries which = SDL_TOUCH_MOUSEID",
	);
	assert.equal(dispatched[0].fingers[0].x, 50);
});

test("S13: a controller plugged in after Init is opened from CONTROLLERDEVICEADDED via jdevice.which (:797)", () => {
	const { SDL, video } = boot(new CoreSettings());
	video.EvntManager = { dispatchEvent: () => {} };
	assert.equal(video.init(), 0);
	assert.equal(video.gameController, null);
	SDL.joystickAdded({ instanceId: 11, name: "pad", isGameController: true });
	video.pollEvents();
	assert.ok(video.gameController, "opened by the ported device-added branch");
	assert.equal(SDL.SDL_GameControllerFromInstanceID(11), video.gameController);
	SDL.joystickRemoved(11);
	video.pollEvents();
	assert.equal(video.gameController, null, "closed by the ported device-removed branch");
});
