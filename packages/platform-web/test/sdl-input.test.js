// sdl-input wheel scaling (SDL_emscriptenevents.c Emscripten_HandleWheel, SDL2).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { wheelSteps } from "../src/sdl-input.js";

test("wheel deltas scale like SDL's web backend: 100 px / 3 lines a step, page = 80", () => {
	assert.deepEqual(wheelSteps({ deltaX: 0, deltaY: 100, deltaMode: 0 }), { x: 0, y: -1 });
	assert.deepEqual(wheelSteps({ deltaX: 4, deltaY: -4, deltaMode: 0 }), { x: 0.04, y: 0.04 });
	assert.deepEqual(wheelSteps({ deltaX: 0, deltaY: 3, deltaMode: 1 }), { x: 0, y: -1 });
	assert.deepEqual(wheelSteps({ deltaX: 0, deltaY: 1, deltaMode: 2 }), { x: 0, y: -80 });
});
