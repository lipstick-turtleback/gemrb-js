// r1826 — SDL_GetWindowWMInfo's data shape (SDL_syswm.h:136–161): the proxy reports a subsystem
// only when the host has one, which is what makes GemRB's KMSDRM soft-fullscreen probe
// (SDL20Video.cpp:150–166) reachable on a real SDL host and skippable on the canvas.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";

import { createSDL, SDL_SYSWM_KMSDRM, SDL_SYSWM_UNKNOWN } from "@gemrb-js/sdl";

test("SDL_SYSWM_TYPE matches SDL's ABI enum (SDL_syswm.h:136–152)", () => {
	// The enum keeps MIR for ABI compatibility, so KMSDRM is the thirteenth name, not the fifth.
	assert.equal(SDL_SYSWM_UNKNOWN, 0);
	assert.equal(SDL_SYSWM_KMSDRM, 13);
});

test("SDL_GetWindowWMInfo is SDL_FALSE without a host hook, and fills the struct with one", () => {
	const plain = createSDL({ log: () => {} });
	assert.equal(plain.SDL_SYSWM_KMSDRM, SDL_SYSWM_KMSDRM, "the constant rides the SDL object");
	const info = { subsystem: SDL_SYSWM_UNKNOWN };
	assert.equal(
		plain.SDL_GetWindowWMInfo({}, info),
		0,
		"a canvas host has no system window manager: SDL_FALSE",
	);
	assert.equal(info.subsystem, SDL_SYSWM_UNKNOWN, "nothing is written on failure");

	const kms = createSDL({ log: () => {}, getWindowWMInfo: () => SDL_SYSWM_KMSDRM });
	const filled = { subsystem: SDL_SYSWM_UNKNOWN };
	assert.equal(kms.SDL_GetWindowWMInfo({}, filled), 1);
	assert.equal(filled.subsystem, SDL_SYSWM_KMSDRM);

	// a hook that reports nothing is the same as no hook
	const none = createSDL({ log: () => {}, getWindowWMInfo: () => undefined });
	assert.equal(none.SDL_GetWindowWMInfo({}, { subsystem: 0 }), 0);
});
