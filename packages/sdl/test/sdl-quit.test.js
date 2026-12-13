// SPDX-License-Identifier: GPL-2.0-or-later
// SDL_Quit (SDL.c) — the whole-set teardown, pinned against the proxy's own refcounts.
// found-issues SDL-1: the proxy supplied SDL_QuitSubSystem but not SDL_Quit, so a driver
// that quits the process had no call that means "everything".
import assert from "node:assert/strict";
import test from "node:test";

import {
	createSDL,
	SDL_INIT_AUDIO,
	SDL_INIT_EVENTS,
	SDL_INIT_TIMER,
	SDL_INIT_VIDEO,
} from "../src/index.js";

test("SDL_Quit releases every initialised subsystem and is idempotent", () => {
	const SDL = createSDL();
	SDL.SDL_InitSubSystem(SDL_INIT_VIDEO);
	SDL.SDL_InitSubSystem(SDL_INIT_AUDIO);
	assert.notEqual(SDL.SDL_WasInit(SDL_INIT_VIDEO), 0);
	SDL.SDL_Quit();
	// nothing is left initialised, and EVENTs went with them (VIDEO implied it)
	assert.equal(SDL.SDL_WasInit(0), 0, "SDL_WasInit(0) reports every subsystem");
	for (const flag of [SDL_INIT_TIMER, SDL_INIT_AUDIO, SDL_INIT_VIDEO, SDL_INIT_EVENTS]) {
		assert.equal(SDL.SDL_WasInit(flag), 0, `flag 0x${flag.toString(16)} is down`);
	}
	// a second quit is a no-op, not a refcount underflow
	SDL.SDL_Quit();
	assert.equal(SDL.SDL_WasInit(0), 0);
	// and the proxy can be brought back up afterwards, as SDL can
	assert.equal(SDL.SDL_InitSubSystem(SDL_INIT_TIMER), 0);
	assert.equal(SDL.SDL_WasInit(SDL_INIT_TIMER), SDL_INIT_TIMER);
	SDL.SDL_QuitSubSystem(SDL_INIT_TIMER);
});
