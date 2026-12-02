// r1698: the browser audio output for @grb/sdl (ScriptProcessorNode pull, SDL2 Emscripten backend).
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

test("the context runs at SDLAudio's 22050 Hz and the owner's 25% volume", () => {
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
	const { SDL } = createSDLAudio({ AudioContext: Ctx, log: () => {} });
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_AUDIO);
	assert.equal(SDL.Mix_OpenAudio(22050, SDL.MIX_DEFAULT_FORMAT, 2, 1024), 0);
	const node = made.processors[0];
	assert.equal(node.size, 1024);
	assert.equal(node.outputs, 2);
	const pcm = new Int16Array([16384, -16384]);
	const chunk = SDL.Mix_QuickLoad_RAW(new Uint8Array(pcm.buffer), 4);
	SDL.Mix_PlayChannel(-1, chunk, -1);
	const buf = outputBuffer(1024, 2);
	node.onaudioprocess({ outputBuffer: buf });
	assert.equal(buf.data[0][0], 0.5);
	assert.equal(buf.data[1][0], -0.5);
});

test("a browser that refuses 22050 Hz falls back to its default rate; SDL converts", () => {
	const { Ctx } = stubContext({ refuseRate: true });
	const logs = [];
	const { SDL } = createSDLAudio({ AudioContext: Ctx, log: (lvl, msg) => logs.push([lvl, msg]) });
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_AUDIO);
	SDL.Mix_OpenAudio(22050, SDL.MIX_DEFAULT_FORMAT, 2, 1024);
	assert.equal(SDL.Mix_QuerySpec().frequency, 48000);
	assert.ok(logs.some(([lvl, msg]) => lvl === "warning" && /22050/.test(msg)));
});

test("resume() wakes a suspended context after a gesture", async () => {
	const { Ctx, made } = stubContext();
	const out = createSDLAudio({ AudioContext: Ctx, log: () => {} });
	out.resume();
	await Promise.resolve();
	assert.equal(made.ctx.state, "running");
});

test("without Web Audio the SDL dummy driver still opens (silent), and says so", () => {
	const logs = [];
	const { SDL, context } = createSDLAudio({ AudioContext: null, log: (l, m) => logs.push(m) });
	assert.equal(context, null);
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_AUDIO);
	assert.equal(SDL.Mix_OpenAudio(22050, SDL.MIX_DEFAULT_FORMAT, 2, 1024), 0);
	assert.ok(logs.some((m) => /dummy driver/.test(m)));
});
