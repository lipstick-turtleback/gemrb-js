// r1360 — SDL keycode table completeness (SDL_keycode.h): the shim previously exported
// only a handful of ASCII keycodes (no SDLK_0/SDLK_5, no letters but SDLK_v), which is
// a fidelity gap for an SDL2 emulation even though the engine's TranslateKeycode passes
// letters/digits through as ASCII. Now the full printable-ASCII keycode set is present,
// and the default keymap agrees with it (scancode A -> SDLK_a, etc.).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import * as ev from "../src/SDL_events.js";

test("r1360: all digit and letter SDLK_ constants carry their ASCII values (SDL_keycode.h)", () => {
	for (let d = 0; d <= 9; d++) {
		const name = `SDLK_${d}`;
		assert.equal(ev[name], 48 + d, `${name} = ${48 + d}`);
	}
	for (let c = 0; c < 26; c++) {
		const ch = String.fromCharCode(97 + c);
		assert.equal(ev[`SDLK_${ch}`], 97 + c, `SDLK_${ch} = ${97 + c}`);
	}
});

test("r1360: punctuation keycodes match SDL_keycode.h ASCII values", () => {
	const punct = {
		SDLK_EXCLAIM: 33,
		SDLK_QUOTEDBL: 34,
		SDLK_HASH: 35,
		SDLK_DOLLAR: 36,
		SDLK_PERCENT: 37,
		SDLK_AMPERSAND: 38,
		SDLK_QUOTE: 39,
		SDLK_LEFTPAREN: 40,
		SDLK_RIGHTPAREN: 41,
		SDLK_ASTERISK: 42,
		SDLK_PLUS: 43,
		SDLK_COMMA: 44,
		SDLK_MINUS: 45,
		SDLK_PERIOD: 46,
		SDLK_SLASH: 47,
		SDLK_COLON: 58,
		SDLK_SEMICOLON: 59,
		SDLK_LESS: 60,
		SDLK_EQUALS: 61,
		SDLK_GREATER: 62,
		SDLK_QUESTION: 63,
		SDLK_AT: 64,
		SDLK_LEFTBRACKET: 91,
		SDLK_BACKSLASH: 92,
		SDLK_RIGHTBRACKET: 93,
		SDLK_CARET: 94,
		SDLK_UNDERSCORE: 95,
		SDLK_BACKQUOTE: 96,
		SDLK_SPACE: 32,
		SDLK_TAB: 9,
		SDLK_RETURN: 13,
		SDLK_ESCAPE: 27,
		SDLK_BACKSPACE: 8,
		SDLK_DELETE: 127,
	};
	for (const [name, value] of Object.entries(punct)) {
		assert.equal(ev[name], value, `${name} = ${value}`);
	}
});

test("r1360: scancode-masked keycodes and the default keymap agree with the SDLK_ table", () => {
	assert.equal(ev.SDLK_F1, ev.SDL_SCANCODE_TO_KEYCODE(ev.SDL_SCANCODE.F1) >>> 0);
	assert.equal(ev.SDLK_F12, ev.SDL_SCANCODE_TO_KEYCODE(ev.SDL_SCANCODE.F1 + 11) >>> 0);
	// SDL_default_keymap: letter/digit scancodes produce the ASCII keycodes
	assert.equal(ev.defaultKeyFromScancode(ev.SDL_SCANCODE.A), ev.SDLK_a);
	assert.equal(ev.defaultKeyFromScancode(ev.SDL_SCANCODE.Z), ev.SDLK_z);
	assert.equal(ev.defaultKeyFromScancode(ev.SDL_SCANCODE.N0), ev.SDLK_0);
	assert.equal(ev.defaultKeyFromScancode(ev.SDL_SCANCODE.N1 + 4), ev.SDLK_5); // N5 = N1+4
	assert.equal(ev.defaultKeyFromScancode(ev.SDL_SCANCODE.N9), ev.SDLK_9);
});
