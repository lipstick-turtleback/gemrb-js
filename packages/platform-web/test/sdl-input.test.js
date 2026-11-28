// sdl-input wheel scaling (SDL_emscriptenevents.c Emscripten_HandleWheel, SDL2) and the
// paste → SDL_TEXTINPUT emulation (SDL_SendKeyboardText).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { createSDL } from "@grb/sdl";
import { createSDLInput, wheelSteps } from "../src/sdl-input.js";

test("wheel deltas scale like SDL's web backend: 100 px / 3 lines a step, page = 80", () => {
	assert.deepEqual(wheelSteps({ deltaX: 0, deltaY: 100, deltaMode: 0 }), { x: 0, y: -1 });
	assert.deepEqual(wheelSteps({ deltaX: 4, deltaY: -4, deltaMode: 0 }), { x: 0.04, y: 0.04 });
	assert.deepEqual(wheelSteps({ deltaX: 0, deltaY: 3, deltaMode: 1 }), { x: 0, y: -1 });
	assert.deepEqual(wheelSteps({ deltaX: 0, deltaY: 1, deltaMode: 2 }), { x: 0, y: -80 });
});

function host() {
	const SDL = createSDL({ backend: "software" });
	const win = new EventTarget();
	const canvas = new EventTarget();
	canvas.width = 1024;
	canvas.height = 768;
	canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1024, height: 768 });
	canvas.focus = () => {};
	const prevWindow = globalThis.window;
	globalThis.window = win;
	const input = createSDLInput(SDL, canvas);
	return {
		SDL,
		win,
		input,
		restore: () => {
			input.stop();
			if (prevWindow === undefined) delete globalThis.window;
			else globalThis.window = prevWindow;
		},
		paste(text, { target = win, active = true } = {}) {
			if (active) SDL.SDL_StartTextInput();
			else SDL.SDL_StopTextInput();
			const ev = new Event("paste", { cancelable: true });
			ev.clipboardData = { getData: () => text };
			Object.defineProperty(ev, "target", { value: target });
			target.dispatchEvent(ev);
			return ev;
		},
		poll() {
			const e = {};
			return SDL.SDL_PollEvent(e) ? e : null;
		},
	};
}

test("a host paste becomes one SDL_TEXTINPUT while text input is active", () => {
	const h = host();
	try {
		h.paste("hello world");
		const e = h.poll();
		assert.equal(e.type, h.SDL.SDL_TEXTINPUT);
		assert.equal(e.text.text, "hello world");
		assert.equal(h.poll(), null, "exactly one event");
	} finally {
		h.restore();
	}
});

test("paste is clamped to SDL_TEXTINPUTEVENT_TEXT_SIZE-1 bytes (SDL_strlcpy)", () => {
	const h = host();
	try {
		h.paste("x".repeat(40));
		assert.equal(h.poll().text.text.length, 31);
	} finally {
		h.restore();
	}
});

test("no SDL_TEXTINPUT from paste when text input is off or the target is a form field", () => {
	const h = host();
	try {
		h.paste("ignored", { active: false });
		assert.equal(h.poll(), null, "text input off");
		const form = new EventTarget();
		form.closest = () => ({}); // inForm()
		h.paste("ignored", { target: form });
		assert.equal(h.poll(), null, "form field keeps the paste");
	} finally {
		h.restore();
	}
});
