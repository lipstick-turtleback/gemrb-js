// r1439 — rule-12 + SDL2 fidelity: SDL_PushEvent(NULL) / SDL_PollEvent(NULL) are
// SDL_InvalidParamError("event") in SDL2 (SDL_events.c SDL_AddEvent / SDL_WaitEventTimeout
// both check `if (!event)`), returning -1 with the error string set AND the log hook
// fired. The shim previously swallowed a pushed null (falsy shift = "empty queue") and
// silently returned 1 from a null poll.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { createSDL } from "../src/index.js";

function setup() {
	const logged = [];
	const SDL = createSDL({ log: (m) => logged.push(m), now: () => 0 });
	return { SDL, logged };
}

test("r1439 SDL_PushEvent(null) refuses with SDL_InvalidParamError semantics (-1 + error + log)", () => {
	const { SDL, logged } = setup();
	SDL.SDL_ClearError();
	assert.equal(SDL.SDL_PushEvent(null), -1);
	assert.match(SDL.SDL_GetError(), /SDL_PushEvent/);
	assert.ok(
		logged.some((m) => /SDL_PushEvent/.test(m)),
		"log hook fired",
	);
	// the null was NOT queued: poll finds the queue empty
	assert.equal(SDL.SDL_PollEvent({}), 0);
});

test("r1439 SDL_PollEvent(null) refuses with SDL_InvalidParamError semantics (-1 + error + log)", () => {
	const { SDL, logged } = setup();
	SDL.SDL_PushEvent({ type: 0x100 });
	SDL.SDL_ClearError();
	assert.equal(SDL.SDL_PollEvent(null), -1);
	assert.match(SDL.SDL_GetError(), /SDL_PollEvent/);
	assert.ok(
		logged.some((m) => /SDL_PollEvent/.test(m)),
		"log hook fired",
	);
	// the queued event survived the refused poll
	const ev = {};
	assert.equal(SDL.SDL_PollEvent(ev), 1);
	assert.equal(ev.type, 0x100);
});
