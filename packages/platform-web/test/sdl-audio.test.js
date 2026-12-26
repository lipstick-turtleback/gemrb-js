// r1698: the browser audio output for @gemrb-js/sdl (ScriptProcessorNode pull, SDL2 Emscripten backend).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { createSDLAudio, DEFAULT_MASTER_VOLUME, SDL_AUDIO_RATE } from "../src/sdl-audio.js";

function stubContext({ refuseRate = false } = {}) {
	const made = { processors: [], gains: [], ctxOptions: null };
	class Ctx {
		constructor(options) {
			if (options && refuseRate) throw new Error("rate not supported");
			made.ctxOptions = options ?? null;
			this.sampleRate = options?.sampleRate ?? 48000;
			this.state = "suspended";
			this.destination = {};
			made.ctx = this;
		}
		createGain() {
			const g = { gain: { value: 1 }, connect() {} };
			made.gains.push(g);
			return g;
		}
		createScriptProcessor(size, inputs, outputs) {
			const p = { size, inputs, outputs, onaudioprocess: null, connect() {}, disconnect() {} };
			made.processors.push(p);
			return p;
		}
		resume() {
			this.state = "running";
			return Promise.resolve();
		}
		close() {
			return Promise.resolve();
		}
	}
	return { Ctx, made };
}

function outputBuffer(frames, channels) {
	const data = Array.from({ length: channels }, () => new Float32Array(frames));
	return { length: frames, getChannelData: (c) => data[c], data };
}

test("the context runs at SDLAudio's 44100 Hz and the owner's 25% volume", () => {
	const { Ctx, made } = stubContext();
	const out = createSDLAudio({ AudioContext: Ctx, log: () => {} });
	assert.equal(made.ctxOptions.sampleRate, SDL_AUDIO_RATE);
	assert.equal(made.gains[0].gain.value, DEFAULT_MASTER_VOLUME);
	out.setMuted(true);
	assert.equal(made.gains[0].gain.value, 0);
	out.setMuted(false);
	out.setMasterVolume(0.5);
	assert.equal(made.gains[0].gain.value, 0.5);
});

test("Mix_OpenAudio opens a ScriptProcessorNode that pulls the mixer (S16 → float)", () => {
	const { Ctx, made } = stubContext();
	const audio = createSDLAudio({ AudioContext: Ctx, log: () => {} });
	const { SDL } = audio;
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_AUDIO);
	assert.equal(SDL.Mix_OpenAudio(44100, SDL.MIX_DEFAULT_FORMAT, 2, 2048), 0);
	const node = made.processors[0];
	assert.equal(node.size, 2048);
	assert.equal(node.outputs, 2);
	const pcm = new Int16Array([16384, -16384]);
	const chunk = SDL.Mix_QuickLoad_RAW(new Uint8Array(pcm.buffer), 4);
	SDL.Mix_PlayChannel(-1, chunk, -1);
	const buf = outputBuffer(2048, 2);
	node.onaudioprocess({ outputBuffer: buf });
	assert.equal(buf.data[0][0], 0.5);
	assert.equal(buf.data[1][0], -0.5);
	audio.close();
});

// AUTOPLAY-1: before the first click nothing pulled the device, so 16 sounds took every channel.
test("sounds end while the browser still blocks audio, and the real output takes over", (t) => {
	t.mock.timers.enable({ apis: ["setInterval"] });
	const { Ctx, made } = stubContext();
	const audio = createSDLAudio({ AudioContext: Ctx, log: () => {} });
	const { SDL } = audio;
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_AUDIO);
	SDL.Mix_OpenAudio(44100, SDL.MIX_DEFAULT_FORMAT, 2, 2048);
	const play = () => SDL.Mix_PlayChannel(0, SDL.Mix_QuickLoad_RAW(new Uint8Array(4096), 4096), 0);
	play();
	assert.equal(SDL.Mix_Playing(0), 1);
	t.mock.timers.tick(200);
	assert.equal(SDL.Mix_Playing(0), 0, "the sound ended unheard");

	made.processors[0].onaudioprocess({ outputBuffer: outputBuffer(2048, 2) });
	play();
	t.mock.timers.tick(200);
	assert.equal(SDL.Mix_Playing(0), 1, "only the real output advances it now");
	audio.close();
});

test("closing blocked audio stops the timer", (t) => {
	t.mock.timers.enable({ apis: ["setInterval"] });
	const { Ctx } = stubContext();
	const audio = createSDLAudio({ AudioContext: Ctx, log: () => {} });
	const { SDL } = audio;
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_AUDIO);
	SDL.Mix_OpenAudio(44100, SDL.MIX_DEFAULT_FORMAT, 2, 2048);
	SDL.Mix_PlayChannel(0, SDL.Mix_QuickLoad_RAW(new Uint8Array(4096), 4096), 0);
	audio.close();
	t.mock.timers.tick(1000);
	assert.equal(SDL.Mix_Playing(0), 1, "nothing pulls a closed output");
});

test("a browser that refuses 44100 Hz falls back to its default rate; SDL converts", () => {
	const { Ctx } = stubContext({ refuseRate: true });
	const logs = [];
	const audio = createSDLAudio({ AudioContext: Ctx, log: (lvl, msg) => logs.push([lvl, msg]) });
	const { SDL } = audio;
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_AUDIO);
	SDL.Mix_OpenAudio(44100, SDL.MIX_DEFAULT_FORMAT, 2, 2048);
	assert.equal(SDL.Mix_QuerySpec().frequency, 48000);
	assert.ok(logs.some(([lvl, msg]) => lvl === "warning" && /44100/.test(msg)));
	audio.close();
});

test("resume() wakes a suspended context after a gesture", async () => {
	const { Ctx, made } = stubContext();
	const out = createSDLAudio({ AudioContext: Ctx, log: () => {} });
	out.resume();
	await Promise.resolve();
	assert.equal(made.ctx.state, "running");
});

// DUMMYAUDIO-1: nothing pulled the silent device, so after 16 sounds no channel was ever free again.
test("without Web Audio sounds are silent, end on time, and the log says so", (t) => {
	t.mock.timers.enable({ apis: ["setInterval"] });
	const logs = [];
	const audio = createSDLAudio({ AudioContext: null, log: (l, m) => logs.push(m) });
	const { SDL } = audio;
	assert.equal(audio.context, null);
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_AUDIO);
	assert.equal(SDL.Mix_OpenAudio(44100, SDL.MIX_DEFAULT_FORMAT, 2, 2048), 0);
	assert.ok(logs.some((m) => /dummy driver/.test(m)));
	const play = () => SDL.Mix_PlayChannel(0, SDL.Mix_QuickLoad_RAW(new Uint8Array(4096), 4096), 0);
	play();
	assert.equal(SDL.Mix_Playing(0), 1);
	t.mock.timers.tick(200);
	assert.equal(SDL.Mix_Playing(0), 0);
	play();
	audio.close();
	t.mock.timers.tick(200);
	assert.equal(SDL.Mix_Playing(0), 1, "nothing pulls a closed output");
});
