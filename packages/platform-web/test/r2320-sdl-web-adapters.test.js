// r2320 — the web adapters feeding @gemrb-js/sdl through its senders
// (audit-sdl-web-adapters-2026-12-12.md): mouse (SWA-3), keyboard sides/repeat (SWA-4),
// mouse and window focus (SWA-5), text (SWA-6), the audio node bound (SWA-7) and the
// refresh-rate log (SWA-8).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { createSDL } from "@gemrb-js/sdl";
import { createSDLAudio } from "../src/sdl-audio.js";
import { createSDLInput, keyText } from "../src/sdl-input.js";
import { measureRefreshRate } from "../src/sdl-video.js";

function host() {
	const clock = { t: 0 };
	const SDL = createSDL({ backend: "software", now: () => clock.t, log: () => {} });
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_VIDEO);
	SDL.SDL_CreateWindow("t", 0, 0, 1024, 768, 0);
	const win = new EventTarget();
	const canvas = new EventTarget();
	canvas.width = 1024;
	canvas.height = 768;
	// the page shows the 1024×768 mode at half size
	canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 512, height: 384 });
	canvas.focus = () => {};
	const prevWindow = globalThis.window;
	globalThis.window = win;
	const input = createSDLInput(SDL, canvas, { macPaste: false });
	const fire = (target, type, { target: evTarget = target, ...props } = {}) => {
		const ev = new Event(type, { cancelable: true });
		Object.assign(ev, { shiftKey: false, ctrlKey: false, altKey: false, metaKey: false }, props);
		Object.defineProperty(ev, "target", { value: evTarget });
		target.dispatchEvent(ev);
		return ev;
	};
	return {
		SDL,
		clock,
		canvas,
		win,
		key: (type, props) => fire(win, type, { repeat: false, ...props }),
		fire,
		drain() {
			const out = [];
			for (;;) {
				const e = {};
				if (!SDL.SDL_PollEvent(e)) return out;
				out.push(e);
			}
		},
		restore() {
			input.stop();
			if (prevWindow === undefined) delete globalThis.window;
			else globalThis.window = prevWindow;
		},
	};
}

test("SWA-3: a press goes out at its point with SDL's click count, not DOM detail", () => {
	const h = host();
	try {
		h.fire(h.canvas, "mousedown", { clientX: 50, clientY: 60, button: 0, detail: 7 });
		h.fire(h.win, "mouseup", { clientX: 50, clientY: 60, button: 0, detail: 7 });
		h.clock.t = 200;
		h.fire(h.canvas, "mousedown", { clientX: 51, clientY: 60, button: 0, detail: 7 });
		const events = h.drain();
		assert.deepEqual(
			events.map((e) => e.type),
			[
				h.SDL.SDL_MOUSEMOTION,
				h.SDL.SDL_MOUSEBUTTONDOWN,
				h.SDL.SDL_MOUSEBUTTONUP, // the release motion to the same point was dropped
				h.SDL.SDL_MOUSEMOTION,
				h.SDL.SDL_MOUSEBUTTONDOWN,
			],
		);
		assert.deepEqual([events[1].button.x, events[1].button.y], [100, 120], "logical pixels");
		assert.equal(events[1].button.clicks, 1);
		assert.equal(events[4].button.clicks, 2, "a double click by SDL's 500 ms / 32 px rule");
		assert.deepEqual([events[3].motion.xrel, events[3].motion.yrel], [2, 0]);
	} finally {
		h.restore();
	}
});

test("SWA-3: a release of a button SDL never saw pressed is not reported", () => {
	const h = host();
	try {
		h.fire(h.win, "mouseup", { clientX: 5, clientY: 5, button: 0, target: h.win });
		h.fire(h.win, "mousemove", { clientX: 5, clientY: 5, target: h.win });
		assert.deepEqual(h.drain(), [], "outside the canvas and nothing held: no motion either");
	} finally {
		h.restore();
	}
});

test("SWA-4: right-hand modifiers report their own bits; repeat is SDL's", () => {
	const h = host();
	try {
		h.key("keydown", { code: "ShiftRight", key: "Shift", shiftKey: true });
		h.key("keydown", { code: "KeyA", key: "A", shiftKey: true });
		h.key("keydown", { code: "KeyA", key: "A", shiftKey: true, repeat: false }); // auto-repeat
		h.key("keyup", { code: "KeyB", key: "b" }); // never pressed
		const events = h
			.drain()
			.filter((e) => e.type === h.SDL.SDL_KEYDOWN || e.type === h.SDL.SDL_KEYUP);
		assert.equal(events.length, 3, "the stray key-up is dropped");
		assert.equal(events[0].key.keysym.mod & h.SDL.KMOD_SHIFT, h.SDL.KMOD_RSHIFT);
		assert.equal(events[1].key.keysym.mod & h.SDL.KMOD_SHIFT, h.SDL.KMOD_RSHIFT);
		assert.equal(events[1].key.keysym.sym, h.SDL.SDLK_a, "unshifted layout key");
		assert.deepEqual(
			events.map((e) => e.key.repeat),
			[0, 0, 1],
		);
		assert.equal(h.SDL.SDL_GetModState() & h.SDL.KMOD_SHIFT, h.SDL.KMOD_RSHIFT);
	} finally {
		h.restore();
	}
});

test("SWA-5: mouseenter/leave send the crossing motion and deduped window events; blur resets keys", () => {
	const h = host();
	try {
		h.fire(h.canvas, "mouseenter", { clientX: 0, clientY: 10 });
		h.fire(h.canvas, "mouseenter", { clientX: 0, clientY: 10 });
		h.key("keydown", { code: "KeyJ", key: "j" });
		h.fire(h.win, "focus");
		h.fire(h.win, "blur");
		const events = h.drain();
		const shape = events.map((e) =>
			e.type === h.SDL.SDL_WINDOWEVENT ? `win:${e.window.event}` : e.type,
		);
		assert.deepEqual(shape, [
			h.SDL.SDL_MOUSEMOTION,
			`win:${h.SDL.SDL_WINDOWEVENT_ENTER}`,
			h.SDL.SDL_KEYDOWN,
			h.SDL.SDL_TEXTINPUT, // SDL_VideoInit left text input on
			`win:${h.SDL.SDL_WINDOWEVENT_FOCUS_GAINED}`,
			h.SDL.SDL_KEYUP, // SDL_ResetKeyboard before FOCUS_LOST
			`win:${h.SDL.SDL_WINDOWEVENT_FOCUS_LOST}`,
		]);
		assert.equal(events[5].key.keysym.sym, h.SDL.SDLK_j);
	} finally {
		h.restore();
	}
});

test("SWA-6: text follows keypress rules — astral characters and AltGr type, shortcuts do not", () => {
	assert.equal(keyText({ key: "😀", ctrlKey: false, altKey: false, metaKey: false }), "😀");
	assert.equal(keyText({ key: "@", ctrlKey: true, altKey: true, metaKey: false }), "@", "AltGr");
	assert.equal(
		keyText({ key: "å", ctrlKey: false, altKey: true, metaKey: false }),
		"å",
		"Mac Option",
	);
	assert.equal(keyText({ key: "a", ctrlKey: true, altKey: false, metaKey: false }), "");
	assert.equal(keyText({ key: "a", ctrlKey: false, altKey: false, metaKey: true }), "");
	assert.equal(keyText({ key: "Enter", ctrlKey: false, altKey: false, metaKey: false }), "");
	const h = host();
	try {
		h.key("keydown", { code: "Digit1", key: "😀" });
		const text = h.drain().find((e) => e.type === h.SDL.SDL_TEXTINPUT);
		assert.equal(text.text.text, "😀");
	} finally {
		h.restore();
	}
});

function stubContext({ failProcessor = false } = {}) {
	const made = { processors: [], gains: [] };
	class Ctx {
		constructor(options) {
			this.sampleRate = options?.sampleRate ?? 48000;
			this.state = "running";
			this.destination = {};
		}
		createGain() {
			const g = { gain: { value: 1 }, connect() {} };
			made.gains.push(g);
			return g;
		}
		createScriptProcessor(size, inputs, outputs) {
			if (failProcessor) throw new Error("IndexSizeError");
			const p = {
				size,
				outputs,
				onaudioprocess: null,
				disconnected: false,
				connect() {},
				disconnect() {
					this.disconnected = true;
				},
			};
			made.processors.push(p);
			return p;
		}
		close() {
			return Promise.resolve();
		}
	}
	return { Ctx, made };
}

const spec = (SDL) => ({ freq: 44100, format: SDL.AUDIO_S16SYS, channels: 2, samples: 1024 });

test("SWA-7: reopening the device detaches the previous script processor", () => {
	const { Ctx, made } = stubContext();
	const logs = [];
	const audio = createSDLAudio({ AudioContext: Ctx, log: (l, m) => logs.push([l, m]) });
	const { SDL } = audio;
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_AUDIO);
	assert.ok(SDL.SDL_OpenAudioDevice(null, 0, spec(SDL), {}, 0) > 0);
	assert.ok(SDL.SDL_OpenAudioDevice(null, 0, spec(SDL), {}, 0) > 0);
	assert.equal(made.processors.length, 2);
	assert.equal(made.processors[0].disconnected, true);
	assert.equal(made.processors[0].onaudioprocess, null, "the old node stops pulling");
	assert.equal(made.processors[1].disconnected, false);
	assert.ok(logs.some(([l, m]) => l === "warning" && /reopened/.test(m)));
	audio.close();
});

test("SWA-7: a refused script processor fails the open with a logged reason", () => {
	const { Ctx } = stubContext({ failProcessor: true });
	const logs = [];
	const sdlErrors = [];
	const SDL = createSDL({ log: (m) => sdlErrors.push(m) });
	createSDLAudio({ SDL, AudioContext: Ctx, log: (l, m) => logs.push([l, m]) });
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_AUDIO);
	assert.equal(SDL.SDL_OpenAudioDevice(null, 0, spec(SDL), {}, 0), 0);
	assert.ok(
		logs.some(([l, m]) => l === "error" && /createScriptProcessor.*IndexSizeError/.test(m)),
	);
	assert.ok(sdlErrors.some((m) => /Couldn't open the host audio output/.test(m)));
});

test("SWA-7: the initial master volume is clamped like setMasterVolume", () => {
	const { Ctx, made } = stubContext();
	createSDLAudio({ AudioContext: Ctx, masterVolume: 5, log: () => {} });
	assert.equal(made.gains[0].gain.value, 1);
	const { Ctx: Ctx2, made: made2 } = stubContext();
	createSDLAudio({ AudioContext: Ctx2, masterVolume: "loud", log: () => {} });
	assert.equal(made2.gains[0].gain.value, 0);
});

test("SWA-8: an unknown refresh rate is logged through the injected hook", async () => {
	const logs = [];
	assert.equal(await measureRefreshRate(undefined, 10, (m) => logs.push(m)), 0);
	assert.equal(
		await measureRefreshRate(
			() => {},
			10,
			(m) => logs.push(m),
		),
		0,
		"rAF never fires",
	);
	assert.equal(logs.length, 2);
	assert.match(logs[0], /no requestAnimationFrame/);
	assert.match(logs[1], /no display refresh rate/);
});

test("r2321 SWA-20: a hidden page waits until visible before sampling the refresh rate", async () => {
	const logs = [];
	const doc = new EventTarget();
	doc.hidden = true;
	let frames = 0;
	let t = 0;
	const raf = (cb) => {
		frames++;
		t += 1000 / 60;
		const time = t;
		queueMicrotask(() => cb(time));
	};
	const pending = measureRefreshRate(raf, 1000, (m) => logs.push(m), doc);
	await new Promise((r) => setTimeout(r, 5));
	assert.equal(frames, 0, "no sampling while hidden");
	doc.dispatchEvent(new Event("visibilitychange")); // still hidden: keep waiting
	await new Promise((r) => setTimeout(r, 5));
	assert.equal(frames, 0);
	doc.hidden = false;
	doc.dispatchEvent(new Event("visibilitychange"));
	assert.equal(await pending, 60);
	assert.match(logs[0], /page hidden/);
	assert.equal(logs.length, 1, "a measured rate logs nothing more");
});
