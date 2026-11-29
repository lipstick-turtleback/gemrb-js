// r1447 — rule-12 + SDL2 fidelity: the webgl backend throws when WebGL2 is
// unavailable; SDL_CreateRenderer must translate that into a null return + SDL error
// string + log hook (like SDL2 with no matching render driver), so the engine's
// "couldnt create renderer" ERROR path runs instead of an escaping exception.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { createSDL } from "../src/index.js";

test("r1447 throwing webgl backend → SDL_CreateRenderer null + error + log", () => {
	const logged = [];
	const SDL = createSDL({
		backend: "webgl",
		createWebGLBackend: () => {
			throw new Error("WebGL2 is unavailable");
		},
		log: (m) => logged.push(m),
		now: () => 0,
	});
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_VIDEO);
	const win = SDL.SDL_CreateWindow("t", 0, 0, 64, 64, 0);
	assert.ok(win, "window created (backend is lazy)");
	SDL.SDL_ClearError();
	const r = SDL.SDL_CreateRenderer(win, -1, 0);
	assert.equal(r, null, "renderer is null, not an exception");
	assert.match(SDL.SDL_GetError(), /webgl backend init failed: WebGL2 is unavailable/);
	assert.ok(
		logged.some((m) => /webgl backend init failed/.test(m)),
		"log hook fired",
	);
	// and the window stays usable for a later retry
	assert.equal(win.renderer, null);
});

test("r1447 webgl requested without createWebGLBackend → null + error + log", () => {
	const logged = [];
	const SDL = createSDL({ backend: "webgl", log: (m) => logged.push(m), now: () => 0 });
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_VIDEO);
	const win = SDL.SDL_CreateWindow("t", 0, 0, 64, 64, 0);
	SDL.SDL_ClearError();
	assert.equal(SDL.SDL_CreateRenderer(win, -1, 0), null);
	assert.match(SDL.SDL_GetError(), /without createWebGLBackend/);
	assert.ok(logged.some((m) => /without createWebGLBackend/.test(m)));
});
