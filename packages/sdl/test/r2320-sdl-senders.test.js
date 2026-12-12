// r2320 — the input senders a video backend calls (audit-sdl-web-adapters-2026-12-12.md):
// SDL_mouse.c SDL_PrivateSendMouseMotion/Button and SDL_SendMouseWheel (SWA-3),
// SDL_keyboard.c SDL_SendKeyboardKeyInternal/SDL_ResetKeyboard (SWA-4), SDL_windowevents.c
// focus dedupe (SWA-5), SDL_SendKeyboardText (SWA-6), SDL_VideoInit's text input (SWA-2)
// and the never-silent SDL_SetError hook (SWA-1).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { createSDL, splitTextInput } from "../src/index.js";

function setup() {
	const clock = { t: 0 };
	const SDL = createSDL({ now: () => clock.t, log: () => {} });
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_VIDEO);
	const window = SDL.SDL_CreateWindow("t", 0, 0, 64, 48, 0);
	const drain = () => {
		const out = [];
		for (;;) {
			const e = {};
			if (!SDL.SDL_PollEvent(e)) return out;
			out.push(e);
		}
	};
	return { SDL, clock, window, drain };
}

test("SWA-1: an instance made without `log` keeps SDL_SetError audible", (t) => {
	const logged = [];
	t.mock.method(console, "error", (m) => logged.push(m));
	const quiet = [];
	createSDL({ log: (m) => quiet.push(m) });
	const SDL = createSDL(); // used to clear the module-wide hook
	SDL.SDL_SetError("probe failure");
	assert.deepEqual(logged, ["SDL: probe failure"]);
	assert.equal(SDL.SDL_GetError(), "probe failure");
});

test("SWA-2: SDL_VideoInit turns text input on, once", () => {
	const SDL = createSDL({ log: () => {} });
	assert.equal(SDL.SDL_IsTextInputActive(), 0);
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_VIDEO);
	assert.equal(SDL.SDL_IsTextInputActive(), 1, "SDL_video.c: SDL_StartTextInput()");
	SDL.SDL_StopTextInput();
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_VIDEO); // already up: no second start
	assert.equal(SDL.SDL_IsTextInputActive(), 0);
});

test("SWA-3: motion carries xrel/yrel and SDL's button state; unchanged motion is dropped", () => {
	const { SDL, window, drain } = setup();
	assert.equal(SDL.sendMouseMotion(10, 20), 1);
	assert.equal(SDL.sendMouseMotion(10.9, 20.2), 0, "same integer position: dropped");
	SDL.sendMouseButton(SDL.SDL_PRESSED, SDL.SDL_BUTTON_LEFT);
	SDL.sendMouseMotion(13, 16);
	const [first, , moved] = drain();
	assert.deepEqual(
		[first.motion.xrel, first.motion.yrel],
		[0, 0],
		"first positioning: no relative",
	);
	assert.equal(first.motion.windowID, window.id);
	assert.deepEqual(
		[moved.motion.x, moved.motion.y, moved.motion.xrel, moved.motion.yrel],
		[13, 16, 3, -4],
	);
	assert.equal(moved.motion.state, SDL.SDL_BUTTON(SDL.SDL_BUTTON_LEFT));
	const pos = {};
	assert.equal(SDL.SDL_GetMouseState(pos), SDL.SDL_BUTTON(SDL.SDL_BUTTON_LEFT));
	assert.deepEqual(pos, { x: 13, y: 16 });
});

test("SWA-3: clicks count within 500 ms and 32 px; redundant states are dropped", () => {
	const { SDL, clock, drain } = setup();
	const click = () => {
		SDL.sendMouseButton(SDL.SDL_PRESSED, SDL.SDL_BUTTON_LEFT);
		SDL.sendMouseButton(SDL.SDL_RELEASED, SDL.SDL_BUTTON_LEFT);
	};
	SDL.sendMouseMotion(5, 5);
	click();
	clock.t = 300;
	SDL.sendMouseMotion(30, 30); // 25 px away: still inside the radius
	click();
	clock.t = 900; // 600 ms after the last press
	click();
	SDL.sendMouseMotion(80, 30); // 50 px away
	clock.t = 1000;
	click();
	assert.equal(SDL.sendMouseButton(SDL.SDL_RELEASED, SDL.SDL_BUTTON_LEFT), 0, "already up");
	const buttons = drain().filter((e) => e.type !== SDL.SDL_MOUSEMOTION);
	assert.deepEqual(
		buttons.map((e) => [e.type === SDL.SDL_MOUSEBUTTONDOWN ? "down" : "up", e.button.clicks]),
		[
			["down", 1],
			["up", 1],
			["down", 2],
			["up", 2],
			["down", 1],
			["up", 1],
			["down", 1],
			["up", 1],
		],
	);
	assert.deepEqual(
		[buttons[6].button.x, buttons[6].button.y],
		[80, 30],
		"x/y: SDL's mouse position",
	);
	assert.equal(buttons[0].button.state, SDL.SDL_PRESSED);
});

test("SWA-3: the click count stops at 255 and the hints override time and radius", () => {
	const { SDL, clock, drain } = setup();
	SDL.SDL_SetHint("SDL_MOUSE_DOUBLE_CLICK_TIME", "100");
	SDL.sendMouseMotion(0, 0);
	SDL.sendMouseButton(SDL.SDL_PRESSED, 1);
	SDL.sendMouseButton(SDL.SDL_RELEASED, 1);
	clock.t = 150;
	SDL.sendMouseButton(SDL.SDL_PRESSED, 1);
	assert.equal(drain().at(-1).button.clicks, 1, "past the 100 ms hint");
	SDL.SDL_SetHint("SDL_MOUSE_DOUBLE_CLICK_TIME", null);
	for (let i = 0; i < 300; i++) {
		SDL.sendMouseButton(SDL.SDL_RELEASED, 1);
		SDL.sendMouseButton(SDL.SDL_PRESSED, 1);
	}
	assert.equal(drain().at(-1).button.clicks, 255);
});

test("SWA-3: the wheel reports SDL's stored mouse position and window", () => {
	const { SDL, window, drain } = setup();
	SDL.sendMouseMotion(7, 9);
	SDL.sendMouseWheel(0, 1);
	const wheel = drain().at(-1);
	assert.deepEqual(
		[wheel.wheel.mouseX, wheel.wheel.mouseY, wheel.wheel.windowID],
		[7, 9, window.id],
	);
});

test("SWA-4: key state, SDL's repeat and the dropped stray release", () => {
	const { SDL, drain } = setup();
	const A = SDL.SDL_SCANCODE.A;
	assert.equal(SDL.sendKeyboardKey(SDL.SDL_RELEASED, A, SDL.SDLK_a, 0), 0, "never down: dropped");
	assert.equal(SDL.sendKeyboardKey(SDL.SDL_PRESSED, 0, SDL.SDLK_a, 0), 0, "SDL_SCANCODE_UNKNOWN");
	SDL.sendKeyboardKey(SDL.SDL_PRESSED, A, SDL.SDLK_a, 0);
	assert.equal(SDL.SDL_GetKeyboardState()[A], 1);
	SDL.sendKeyboardKey(SDL.SDL_PRESSED, A, SDL.SDLK_a, 0);
	SDL.sendKeyboardKey(SDL.SDL_RELEASED, A, SDL.SDLK_a, 0);
	const events = drain();
	assert.deepEqual(
		events.map((e) => [e.type, e.key.repeat, e.key.state]),
		[
			[SDL.SDL_KEYDOWN, 0, SDL.SDL_PRESSED],
			[SDL.SDL_KEYDOWN, 1, SDL.SDL_PRESSED],
			[SDL.SDL_KEYUP, 0, SDL.SDL_RELEASED],
		],
	);
	assert.equal(SDL.SDL_GetKeyboardState()[A], 0);
	assert.equal(SDL.SDL_GetKeyboardState().length, SDL.SDL_NUM_SCANCODES);
});

test("SWA-4: SDL_ResetKeyboard releases held keys, clearing their modifier bits only", () => {
	const { SDL, drain } = setup();
	const S = SDL.SDL_SCANCODE;
	SDL.sendKeyboardKey(SDL.SDL_PRESSED, S.RSHIFT, SDL.SDLK_RSHIFT, SDL.KMOD_RSHIFT | SDL.KMOD_CAPS);
	SDL.sendKeyboardKey(SDL.SDL_PRESSED, S.A, SDL.SDLK_a, SDL.KMOD_RSHIFT | SDL.KMOD_CAPS);
	drain();
	SDL.resetKeyboard();
	const ups = drain();
	assert.deepEqual(
		ups.map((e) => [e.type, e.key.keysym.scancode]),
		[
			[SDL.SDL_KEYUP, S.A],
			[SDL.SDL_KEYUP, S.RSHIFT],
		],
	);
	assert.equal(ups[1].key.keysym.mod, SDL.KMOD_CAPS);
	assert.equal(SDL.SDL_GetModState(), SDL.KMOD_CAPS);
	SDL.resetKeyboard();
	assert.equal(drain().length, 0, "nothing left down");
});

test("SWA-5: window ENTER/LEAVE and FOCUS_GAINED/LOST post only on a change", () => {
	const { SDL, drain } = setup();
	const W = SDL;
	for (const e of [
		W.SDL_WINDOWEVENT_ENTER,
		W.SDL_WINDOWEVENT_ENTER,
		W.SDL_WINDOWEVENT_LEAVE,
		W.SDL_WINDOWEVENT_LEAVE,
		W.SDL_WINDOWEVENT_FOCUS_GAINED,
		W.SDL_WINDOWEVENT_FOCUS_GAINED,
		W.SDL_WINDOWEVENT_FOCUS_LOST,
		W.SDL_WINDOWEVENT_MINIMIZED,
		W.SDL_WINDOWEVENT_MINIMIZED,
	])
		SDL.sendWindowEvent(e);
	assert.deepEqual(
		drain().map((e) => e.window.event),
		[
			W.SDL_WINDOWEVENT_ENTER,
			W.SDL_WINDOWEVENT_LEAVE,
			W.SDL_WINDOWEVENT_FOCUS_GAINED,
			W.SDL_WINDOWEVENT_FOCUS_LOST,
			W.SDL_WINDOWEVENT_MINIMIZED,
			W.SDL_WINDOWEVENT_MINIMIZED,
		],
	);
});

test("SWA-6: SDL_SendKeyboardText — text input gate, control filter, 31-byte pieces", () => {
	const { SDL, drain } = setup();
	SDL.SDL_StopTextInput();
	assert.equal(SDL.sendKeyboardText("a"), 0, "text input off");
	SDL.SDL_StartTextInput();
	assert.equal(SDL.sendKeyboardText("\t"), 0, "first byte < ' '");
	assert.equal(SDL.sendKeyboardText("\x7f"), 0, "DEL");
	assert.equal(SDL.sendKeyboardText("😀"), 1, "an astral character is one piece");
	const long = "é".repeat(20); // 40 bytes: 15 two-byte characters fit in 31
	SDL.sendKeyboardText(long);
	const texts = drain().map((e) => e.text.text);
	assert.deepEqual(texts, ["😀", "é".repeat(15), "é".repeat(5)]);
});

test("splitTextInput never splits a UTF-8 sequence and terminates on any input", () => {
	assert.deepEqual(splitTextInput(""), []);
	const pieces = splitTextInput("😀".repeat(100)); // 400 bytes of 4-byte sequences
	assert.ok(pieces.every((p) => new TextEncoder().encode(p).length <= 31));
	assert.equal(pieces.join(""), "😀".repeat(100));
	assert.equal(pieces[0], "😀".repeat(7), "7 × 4 = 28 bytes, the 8th would need 32");
	// a lone surrogate encodes as U+FFFD (3 bytes): still bounded
	assert.equal(splitTextInput("\ud800".repeat(50)).join("").length, 50);
});
