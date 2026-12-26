// SPDX-License-Identifier: GPL-2.0-or-later
//
// docs/engine/platform-interface.md §"The seams" — the boundary, checked as a capability
// surface. Rule 23 makes a row that says "supplied" a lie when the proxy has no code behind
// it, and a host that drops an adapter is a different engine, not a slower one.
//
// What this pins, per page section:
//  - §"Layering" / "The SDL library": one bare `createSDL()` (no hooks) answers every SDL2
//    call the page lists, with the audio device pull-driven (`audioDevicePull`) and
//    `SDL.setAudioHost` as the only host half (`packages/sdl/src/SDL_audio.js:452`,
//    `index.js:1117`; oracle `plugins/SDLAudio/SDLAudio.cpp:104–117`).
//  - §audio: the mixer subset the page names is present (`Mix_SetPosition`, `Mix_HookMusic`,
//    `Mix_PlayChannel`, `Mix_FadeOutChannel` — oracle `SDLAudio.cpp:29–30`, `:107`, `:156`,
//    `:170–177`).
//  - §input: the web adapter's factories exist (`createSDLInput` sends
//    `sendMouseMotion`/`sendKeyboardKey`/`sendKeyboardText`; `createGamepadPump`).
//  - §time: `createTimeService()` with `now`/`schedule`/`cancel`.
//  - §pathfinding workers: both documented worker factories exist (node and web).
//  - §filesystem / §compression: the write seam the page calls optional is implemented by both
//    shipped filesystems (`VFS.cpp:439–496`, `:637–655`), and both codecs expose
//    `inflateSync` plus `inflateSyncInfo` (`ZLibManager.cpp:67–68`).
//  - The export map: the page names `@gemrb-js/platform-web/…` subpaths as the seam, so a renamed
//    subpath is a broken boundary, not a refactor.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { MemoryFilesystem } from "../../packages/engine/src/core/Resources/memory-fs.js";
import { nodeCompression } from "../../packages/platform-node/src/compression.js";
import { NodeFilesystem } from "../../packages/platform-node/src/filesystem.js";
import { createPathFinderWorker } from "../../packages/platform-node/src/pathfinder-worker.js";
import { webCompression } from "../../packages/platform-web/src/compression.js";
import { pathFinderWorkerFactory } from "../../packages/platform-web/src/pathfinder-worker.js";
import { createSDLAudio } from "../../packages/platform-web/src/sdl-audio.js";
import { createGamepadPump } from "../../packages/platform-web/src/sdl-gamepad.js";
import { createSDLInput } from "../../packages/platform-web/src/sdl-input.js";
import { createSDLVideo } from "../../packages/platform-web/src/sdl-video.js";
import { createTimeService } from "../../packages/platform-web/src/time.js";
import { createSDL } from "../../packages/sdl/src/index.js";

/** The SDL2 subset the page says `@gemrb-js/sdl` owns, on a bare instance. */
const SDL_CAPABILITIES = [
	"SDL_PollEvent",
	"SDL_PushEvent",
	"SDL_GetTicks",
	"SDL_NumJoysticks",
	"SDL_OpenAudioDevice",
	"SDL_ConvertAudio",
	"SDL_MixAudioFormat",
	"Mix_PlayChannel",
	"Mix_FadeOutChannel",
	"Mix_SetPosition",
	"Mix_HookMusic",
	"setAudioHost",
	"audioDevicePull",
];

test("a bare createSDL() supplies every capability the boundary page lists", () => {
	const SDL = createSDL({ now: () => 0 });
	for (const name of SDL_CAPABILITIES) {
		assert.equal(typeof SDL[name], "function", `${name} missing from a hook-less createSDL()`);
	}
	// The audio device is pull-driven: the host half hands bytes out, it is not pushed.
	assert.equal(typeof SDL.setAudioHost, "function");
});

test("the web and node adapters export the factories the page sends hosts to", () => {
	assert.equal(typeof createSDLVideo, "function");
	assert.equal(typeof createSDLAudio, "function");
	assert.equal(typeof createSDLInput, "function");
	assert.equal(typeof createGamepadPump, "function");
	assert.equal(typeof pathFinderWorkerFactory, "function");
	assert.equal(typeof createPathFinderWorker, "function");
	const time = createTimeService({ now: () => 0 });
	assert.equal(typeof time.now, "function");
	assert.equal(typeof time.schedule, "function");
	assert.equal(typeof time.cancel, "function");
});

test("both codecs and both filesystems implement the seam the page calls optional", () => {
	for (const [label, codec] of [
		["node", nodeCompression],
		["web", webCompression],
	]) {
		assert.equal(typeof codec.inflateSync, "function", `${label} inflateSync`);
		assert.equal(typeof codec.inflateSyncInfo, "function", `${label} inflateSyncInfo`);
	}
	for (const [label, fs] of [
		["MemoryFilesystem", new MemoryFilesystem()],
		["NodeFilesystem", new NodeFilesystem(".")],
	]) {
		for (const name of [
			"makeDirectorySync",
			"writeFileSync",
			"unlinkSync",
			"removeDirectorySync",
			"renameDirectorySync",
		]) {
			assert.equal(typeof fs[name], "function", `${label}.${name}`);
		}
	}
});

test("the platform-web export map still carries every subpath the page names", () => {
	const pkg = JSON.parse(readFileSync("packages/platform-web/package.json", "utf8"));
	for (const sub of [
		"./time",
		"./sdl-video",
		"./sdl-audio",
		"./sdl-input",
		"./sdl-gamepad",
		"./pathfinder-worker",
		"./pathfinder-worker-entry",
		"./filesystem",
		"./http-filesystem",
		"./cache-filesystem",
		"./save-filesystem",
		"./block-cache",
		"./compression",
	]) {
		assert.ok(pkg.exports[sub], `@gemrb-js/platform-web${sub.slice(1)} is not exported`);
	}
});
