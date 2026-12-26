// r1338 pins: the SDL20 touch/gesture branches are ported — GetTouchFingers
// (SDL20Video.cpp:758–776) and the FINGERDOWN/UP/MOTION + MULTIGESTURE cases of
// ProcessEvent (SDL20Video.cpp:876–916), replacing the former "not ported" log.
// See decisions.md r1338.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { EventMgr, EventType, fingerState } from "@gemrb-js/engine/core/GUI/EventMgr.js";
import { SDL20VideoDriver } from "@gemrb-js/engine/plugins/SDLVideo/SDL20Video.js";
import { GetModState } from "@gemrb-js/engine/plugins/SDLVideo/SDLVideo.js";
import { createSDL, makeSDLEvent } from "@gemrb-js/sdl";

function touchDriver() {
	const SDL = createSDL({ now: () => 0, log: () => {} });
	const video = new SDL20VideoDriver(SDL);
	video.screenSize = { w: 800, h: 600 };
	const dispatched = [];
	// a real EventMgr: its dispatchEvent runs the finger bookkeeping (EventMgr.cpp:283–305)
	EventMgr.TouchInputEnabled = true; // Triggers.cpp:4314 static
	video.EvntManager = new EventMgr({
		windowManager: { dispatchEvent: (e) => dispatched.push(e) },
		getMilliseconds: () => 0,
	});
	video.core = { config: { GamepadSupport: 0 } };
	return { SDL, video, dispatched };
}

test("FINGERDOWN/UP dispatch a one-finger TouchDown/Up with screen-scaled coords (:876–888)", () => {
	const { SDL, video, dispatched } = touchDriver();
	SDL.setModState(SDL.KMOD_SHIFT);
	video.processEvent(
		makeSDLEvent({
			type: SDL.SDL_FINGERDOWN,
			tfinger: { x: 0.5, y: 0.25, dx: 0.01, dy: -0.02, fingerId: 7, pressure: 0.9 },
		}),
	);
	assert.equal(dispatched.length, 1);
	const e = dispatched[0];
	assert.equal(e.type, EventType.TouchDown);
	assert.equal(e.numFingers, 1);
	assert.equal(e.fingers[0].id, 7);
	assert.equal(e.fingers[0].x, 400); // 0.5 * 800
	assert.equal(e.fingers[0].y, 150); // 0.25 * 600
	assert.equal(e.fingers[0].deltaX, 8); // 0.01 * 800
	assert.equal(e.fingers[0].deltaY, -12); // -0.02 * 600
	assert.equal(e.pressure, Math.fround(0.9)); // tfinger.pressure is a C float
	assert.equal(e.mod, GetModState(SDL.KMOD_SHIFT), "modstate from SDL_GetModState (:831)");
	assert.deepEqual(
		fingerState(7),
		{ id: 7, x: 400, y: 150, deltaX: 8, deltaY: -12 },
		"FingerState tracked (EventMgr.cpp:486)",
	);
	video.processEvent(
		makeSDLEvent({
			type: SDL.SDL_FINGERUP,
			tfinger: { x: 0.5, y: 0.25, dx: 0, dy: 0, fingerId: 7, pressure: 0 },
		}),
	);
	assert.equal(dispatched[1].type, EventType.TouchUp);
	assert.equal(fingerState(7), null, "TouchUp clears the finger state (EventMgr.cpp:487)");
});

test("FINGERMOTION dispatches a swipe gesture from GetTouchFingers (:889–901)", () => {
	const { SDL, video, dispatched } = touchDriver();
	SDL.SDL_GetNumTouchFingers = () => 2;
	SDL.SDL_GetTouchFinger = (_dev, i) =>
		i === 0 ? { id: 1, x: 0.1, y: 0.1 } : { id: 2, x: 0.2, y: 0.2 };
	// seed a previous position so deltas are computed (SDL20Video.cpp:770–773)
	video.processEvent(
		makeSDLEvent({
			type: SDL.SDL_FINGERDOWN,
			tfinger: { x: 0.1, y: 0.1, dx: 0, dy: 0, fingerId: 1, pressure: 1 },
		}),
	);
	dispatched.length = 0;
	video.processEvent(
		makeSDLEvent({
			type: SDL.SDL_FINGERMOTION,
			mgesture: { touchId: 5 },
			tfinger: { pressure: 0.5 },
		}),
	);
	assert.equal(dispatched.length, 1);
	const e = dispatched[0];
	assert.equal(e.type, EventType.TouchGesture);
	assert.equal(e.numFingers, 2);
	assert.equal(e.dTheta, 0);
	assert.equal(e.dDist, 0);
	assert.equal(e.pressure, 0.5, "FINGERMOTION reads event.tfinger.pressure upstream quirk (:895)");
	// GetTouchFinger returns a fixed 0.1 for finger 1; the FINGERDOWN tracked (0.1,0.1)=(80,60),
	// so the delta is 0 — and untracked finger 2 zero-inits (upstream `= {}` init)
	assert.equal(e.fingers[0].deltaX, 0);
	assert.equal(e.fingers[1].deltaX, 0);
});

test("MULTIGESTURE dispatches pinch/rotate only when there is movement (:902–916)", () => {
	const { SDL, video, dispatched } = touchDriver();
	SDL.SDL_GetNumTouchFingers = () => 1;
	// track finger 1 at (80,60), then report it moved to (0.2,0.2)=(160,120) -> delta (80,60)
	video.processEvent(
		makeSDLEvent({
			type: SDL.SDL_FINGERDOWN,
			tfinger: { x: 0.1, y: 0.1, dx: 0, dy: 0, fingerId: 1, pressure: 1 },
		}),
	);
	dispatched.length = 0;
	SDL.SDL_GetTouchFinger = () => ({ id: 1, x: 0.2, y: 0.2 });
	video.processEvent(
		makeSDLEvent({
			type: SDL.SDL_MULTIGESTURE,
			mgesture: { touchId: 5, dTheta: 0.3, dDist: -0.1 },
		}),
	);
	assert.equal(dispatched.length, 1, "finger movement -> nonzero delta -> dispatched");
	assert.equal(dispatched[0].type, EventType.TouchGesture);
	assert.equal(dispatched[0].dTheta, Math.fround(0.3)); // mgesture.dTheta is a C float
	assert.equal(dispatched[0].dDist, Math.fround(-0.1));
	assert.equal(dispatched[0].deltaX, 80);
	assert.equal(dispatched[0].deltaY, 60);
	// a MULTIGESTURE with no movement is swallowed (:912–914)
	dispatched.length = 0;
	video.processEvent(
		makeSDLEvent({
			type: SDL.SDL_MULTIGESTURE,
			mgesture: { touchId: 5, dTheta: 0.1, dDist: 0 },
		}),
	);
	assert.equal(dispatched.length, 0, "zero deltas -> gesture not dispatched");
});

test("GetTouchFingers caps at the SDL-reported count and skips null fingers (:758–776)", () => {
	const { SDL, video } = touchDriver();
	SDL.SDL_GetNumTouchFingers = () => 3;
	SDL.SDL_GetTouchFinger = (_dev, i) => (i === 1 ? null : { id: i, x: 0.1 * i, y: 0.1 * i });
	const fingers = [];
	const n = video.getTouchFingers(fingers, 9);
	assert.equal(n, 3);
	assert.equal(fingers[0].id, 0);
	assert.equal(fingers[0].x, 0); // 0 * 800
	assert.equal(fingers[2].x, 160); // 0.2 * 800
	assert.equal(fingers[1], undefined, "null finger skipped (upstream asserts)");
});
