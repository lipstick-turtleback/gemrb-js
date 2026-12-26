// sdl-input wheel scaling (SDL_emscriptenevents.c Emscripten_HandleWheel, SDL2) and the
// clipboard mirror behind GemRB's own Ctrl+V branch (SDL20Video.cpp:1015–1027).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { createSDL } from "@gemrb-js/sdl";
import { createSDLInput, wheelSteps } from "../src/sdl-input.js";

test("wheel deltas scale like SDL's web backend: 100 px / 3 lines a step, page = 80", () => {
	assert.deepEqual(wheelSteps({ deltaX: 0, deltaY: 100, deltaMode: 0 }), { x: 0, y: -1 });
	assert.deepEqual(wheelSteps({ deltaX: 4, deltaY: -4, deltaMode: 0 }), { x: 0.04, y: 0.04 });
	assert.deepEqual(wheelSteps({ deltaX: 0, deltaY: 3, deltaMode: 1 }), { x: 0, y: -1 });
	assert.deepEqual(wheelSteps({ deltaX: 0, deltaY: 1, deltaMode: 2 }), { x: 0, y: -80 });
});

function host(opts = {}) {
	const SDL = createSDL({ backend: "software" });
	const density = opts.density ?? 1;
	Object.defineProperty(SDL, "pixelDensity", { value: density });
	const win = new EventTarget();
	const canvas = new EventTarget();
	canvas.width = 1024 * density;
	canvas.height = 768 * density;
	canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1024, height: 768 });
	canvas.focus = () => {};
	const prevWindow = globalThis.window;
	globalThis.window = win;
	const input = createSDLInput(SDL, canvas, opts);
	return {
		SDL,
		canvas,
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
		key(type, { code = "KeyV", key = "v", ctrlKey = false, metaKey = false } = {}) {
			const ev = new Event(type, { cancelable: true });
			Object.assign(ev, {
				code,
				key,
				ctrlKey,
				metaKey,
				shiftKey: false,
				altKey: false,
				repeat: false,
			});
			Object.defineProperty(ev, "target", { value: win });
			win.dispatchEvent(ev);
			return ev;
		},
		poll() {
			const e = {};
			return SDL.SDL_PollEvent(e) ? e : null;
		},
	};
}

test("Ctrl+V: the keydown waits for its paste event, which fills the clipboard first", () => {
	const h = host();
	try {
		const down = h.key("keydown", { ctrlKey: true });
		assert.equal(down.defaultPrevented, false, "the browser must still fire paste");
		assert.equal(h.poll(), null, "held until the paste event");
		const paste = h.paste("hello world");
		assert.equal(paste.defaultPrevented, true);
		assert.equal(h.SDL.SDL_HasClipboardText(), 1);
		assert.equal(h.SDL.SDL_GetClipboardText(), "hello world");
		const e = h.poll();
		assert.equal(e.type, h.SDL.SDL_KEYDOWN);
		assert.equal(e.key.keysym.sym, h.SDL.SDLK_v);
		assert.equal(h.poll(), null, "no synthetic SDL_TEXTINPUT: the driver reads the clipboard");
	} finally {
		h.restore();
	}
});

test("Ctrl+V without a paste event is delivered at the end of the task", async () => {
	const h = host();
	try {
		h.key("keydown", { ctrlKey: true });
		assert.equal(h.poll(), null);
		await new Promise((r) => setTimeout(r, 0));
		assert.equal(h.poll().type, h.SDL.SDL_KEYDOWN);
	} finally {
		h.restore();
	}
});

test("a held Ctrl+V keeps its place before the next key event", () => {
	const h = host();
	try {
		h.key("keydown", { ctrlKey: true });
		h.key("keyup", { ctrlKey: true });
		assert.equal(h.poll().type, h.SDL.SDL_KEYDOWN);
		assert.equal(h.poll().type, h.SDL.SDL_KEYUP);
	} finally {
		h.restore();
	}
});

test("a paste without Ctrl+V (Cmd+V, menu) only updates the clipboard; form fields keep theirs", () => {
	const h = host();
	try {
		h.paste("menu paste");
		assert.equal(h.poll(), null, "no event of its own");
		assert.equal(h.SDL.SDL_GetClipboardText(), "menu paste");
		const form = new EventTarget();
		form.closest = () => ({}); // inForm()
		h.paste("form text", { target: form });
		assert.equal(h.SDL.SDL_GetClipboardText(), "menu paste");
	} finally {
		h.restore();
	}
});

test("macOS: Cmd+V is delivered as the Ctrl+V keydown GemRB pastes on (KMOD_CTRL)", () => {
	const h = host({ macPaste: true });
	try {
		const down = h.key("keydown", { metaKey: true });
		assert.equal(down.defaultPrevented, false, "the browser must still fire paste");
		assert.equal(h.poll(), null, "held until the paste event");
		h.paste("from the mac");
		const e = h.poll();
		assert.equal(e.type, h.SDL.SDL_KEYDOWN);
		assert.equal(e.key.keysym.sym, h.SDL.SDLK_v);
		assert.ok(e.key.keysym.mod & h.SDL.KMOD_CTRL, "Ctrl in the event");
		assert.equal(e.key.keysym.mod & h.SDL.KMOD_GUI, 0, "Cmd removed");
		assert.ok(h.SDL.SDL_GetModState() & h.SDL.KMOD_CTRL, "SDL_GetModState says Ctrl");
		assert.equal(h.SDL.SDL_GetClipboardText(), "from the mac");
	} finally {
		h.restore();
	}
});

test("off macOS, Cmd+V stays a plain GUI-modified key", () => {
	const h = host({ macPaste: false });
	try {
		h.key("keydown", { metaKey: true });
		const e = h.poll();
		assert.equal(e.type, h.SDL.SDL_KEYDOWN, "not held");
		assert.equal(e.key.keysym.mod & h.SDL.KMOD_CTRL, 0);
	} finally {
		h.restore();
	}
});

test("on a canvas of double density the pointer still counts the window's own pixels", () => {
	const h = host({ density: 2 });
	try {
		const enter = new Event("mouseenter");
		h.canvas.dispatchEvent(Object.assign(enter, { clientX: 512, clientY: 384 }));
		const at = { x: 0, y: 0 };
		h.SDL.SDL_GetMouseState(at);
		assert.deepEqual(at, { x: 512, y: 384 });
	} finally {
		h.restore();
	}
});
