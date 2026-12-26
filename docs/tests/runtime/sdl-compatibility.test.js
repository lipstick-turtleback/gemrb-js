// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/runtime/sdl-compatibility.md — rule 23's two checkable claims:
// "@gemrb-js/sdl supplies every input and output capability the driver calls" (a closure over the
// ported driver's own source, not over a hand-kept list) and "createSDL() without hooks keeps
// Node runs working" (SDL's dummy driver: no window host, no audio host, no logger).
// The proxy's own error/log/union laws are already pinned under packages/sdl/test.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { createSDL } from "../../../packages/sdl/src/index.js";
import { makeSDLEvent } from "../../../packages/sdl/src/SDL_event_union.js";

const DRIVER_DIRS = ["plugins/SDLVideo", "plugins/SDLAudio"];
const ENGINE = new URL("../../../packages/engine/src/", import.meta.url);
const stripComments = (source) =>
	source.replace(/\/\*[\s\S]*?\*\//gu, "").replace(/(^|[^:])\/\/.*$/gmu, "$1");

/** Every `SDL.SDL_x(` the ported driver calls and every `SDL.SDL_X` constant it reads. */
function driverSurface() {
	const calls = new Set();
	const values = new Set();
	const files = [];
	for (const dir of DRIVER_DIRS) {
		const full = new URL(`${dir}/`, ENGINE);
		// bound: two plugin directories with a fixed file count, each read once.
		for (const name of fs.readdirSync(full)) {
			if (!name.endsWith(".js")) continue;
			const file = new URL(name, full);
			files.push(name);
			const code = stripComments(fs.readFileSync(file, "utf8"));
			for (const m of code.matchAll(/\bSDL\.(SDL_[A-Za-z0-9_]+)\s*\(/gu)) calls.add(m[1]);
			for (const m of code.matchAll(/\bSDL\.(SDL_[A-Za-z0-9_]+)\b(?!\s*\()/gu)) values.add(m[1]);
		}
	}
	return { calls, values, files };
}

test("a bare createSDL() exposes every SDL symbol the ported driver uses (rule 23)", () => {
	const { calls, values, files } = driverSurface();
	assert.equal(
		files.length,
		19,
		"SDLVideo + SDLAudio (with the echo and gradual decoding) are the whole driver surface",
	);
	assert.ok(calls.size > 80, `the scan must not pass vacuously (found ${calls.size} calls)`);
	assert.ok(values.size > 70, `…and not vacuously on the constants (${values.size})`);
	const sdl = createSDL();
	assert.deepEqual(
		[...calls].filter((name) => typeof sdl[name] !== "function"),
		[],
		"every SDL_x( the driver calls is a function on the proxy",
	);
	assert.deepEqual(
		[...values].filter((name) => !(name in sdl)),
		[],
		"every SDL_X constant the driver reads is present",
	);
});

test("with no hooks the proxy behaves like SDL's dummy driver, not like a refusal", () => {
	const sdl = createSDL();
	assert.equal(sdl.SDL_GetError(), "", "the error string starts empty");
	assert.equal(sdl.SDL_WasInit(0), 0, "nothing is initialised");
	assert.equal(sdl.SDL_NumJoysticks(), 0, "no pads without a host");
	assert.equal(sdl.SDL_GetClipboardText(), "", "no clipboard without a host");
	assert.equal(sdl.SDL_CreateWindow("t", 0, 0, 10, 10, 0), null, "no window before SDL_Init");
	assert.match(sdl.SDL_GetError(), /Video subsystem/);
	assert.equal(sdl.SDL_OpenAudioDevice(null, 0, {}, null, 0), 0, "no device without the subsystem");
	assert.match(sdl.SDL_GetError(), /Audio subsystem/);
	// After SDL_Init(VIDEO) the dummy driver comes up: GemRB's CreateSDLDisplay can run.
	assert.equal(sdl.SDL_Init(0x20), 0, "SDL_INIT_VIDEO");
	assert.equal(sdl.SDL_WasInit(0), 0x4020, "VIDEO implies EVENTS (SDL.c)");
	const win = sdl.SDL_CreateWindow("t", 0, 0, 10, 10, 0);
	assert.ok(win, "the dummy video driver still hands out a window");
	const renderer = sdl.SDL_CreateRenderer(win, -1, 0);
	assert.ok(renderer, "…and a software renderer");
	assert.doesNotThrow(() => {
		sdl.SDL_SetRenderDrawColor(renderer, 0, 0, 0, 255);
		sdl.SDL_RenderClear(renderer);
		sdl.SDL_RenderPresent(renderer);
	}, "drawing into a hostless renderer is a no-op, not a throw");
	sdl.SDL_QuitSubSystem(0x20);
	assert.equal(sdl.SDL_WasInit(0x20), 0, "the video refcount is released");
});

test("the pushed event is the C union: SDL_PollEvent fills the caller's object by alias", () => {
	const sdl = createSDL();
	const key = makeSDLEvent({ type: 0x300, key: { keysym: { sym: 0x6a, scancode: 36 } } }, 7);
	assert.equal(sdl.SDL_PushEvent(key), 1);
	const out = {};
	assert.equal(sdl.SDL_PollEvent(out), 1);
	assert.equal(out.type, 0x300);
	assert.equal(out.key.keysym.sym, 0x6a, "the 'j' journal hotkey");
	assert.equal(out.key.keysym.scancode, 36);
	assert.equal(out.jdevice.which, 0, "another member of the same union reads the same bytes");
	assert.equal(sdl.SDL_PollEvent(out), 0, "the queue is drained");
});
