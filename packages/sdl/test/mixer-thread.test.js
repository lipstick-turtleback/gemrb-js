// The mixer on a thread of its own (mixer-thread.js, SOUNDTHREAD-1), with two ports that copy their messages as real ones do.
// SPDX-License-Identifier: Zlib

import assert from "node:assert/strict";
import test from "node:test";
import { createSDL } from "../src/index.js";
import { connectMixer, serveMixer } from "../src/mixer-thread.js";
import { createSDLAudio } from "../src/web/audio.js";

const SPEC = { freq: 44100, channels: 2 };
const SECOND = 44100 * 4;

/** Two ends of a channel; messages wait until `carry`, as they do for a page that is busy. */
function ports() {
	const ends = [{ inbox: [] }, { inbox: [] }];
	for (const [i, end] of ends.entries())
		end.postMessage = (data, transfer = []) =>
			ends[1 - i].inbox.push(structuredClone(data, { transfer }));
	const carry = (...to) => {
		for (const end of to) for (const data of end.inbox.splice(0)) end.onmessage({ data });
	};
	return { page: ends[0], thread: ends[1], carry };
}

function open(now) {
	const SDL = createSDL({ now });
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_AUDIO);
	assert.equal(SDL.Mix_OpenAudio(44100, SDL.MIX_DEFAULT_FORMAT, 2, 512), 0);
	SDL.Mix_AllocateChannels(16);
	return SDL;
}

/** An SDL whose sound another mixer makes. `mix(bytes)` is what the browser would play meanwhile. */
function threaded(now = () => 0, effects = {}) {
	const SDL = open(now);
	const { page, thread, carry } = ports();
	const errors = [];
	const finished = SDL.Mix_ThreadFinished;
	const mixer = serveMixer(thread, { ...SPEC, now, effects });
	const start = () =>
		SDL.Mix_SetThread(connectMixer(page, SPEC, { finished, error: (text) => errors.push(text) }));
	const mix = (length) => {
		carry(thread);
		const stream = new Uint8Array(length);
		mixer.mix(stream);
		return new Int16Array(stream.buffer);
	};
	return { SDL, start, mix, listen: () => carry(page), errors, mixer };
}

const tone = (SDL, frames, height = 9000, hertz = 300) => {
	const samples = Int16Array.from({ length: frames * 2 }, (_, i) =>
		Math.round(height * Math.sin((2 * Math.PI * hertz * (i >> 1)) / 44100)),
	);
	return SDL.Mix_QuickLoad_RAW(new Uint8Array(samples.buffer), samples.length * 2);
};

test("the thread makes the same sound as the page's own mixer", () => {
	let clock = 0;
	const now = () => clock;
	const here = open(now);
	const there = threaded(now);
	there.start();
	/** What a game does, by block. */
	const script = {
		0: (S, s) =>
			s.push(
				S.Mix_PlayChannel(-1, tone(S, 3000), 0),
				S.Mix_PlayChannel(-1, tone(S, 700, 5000, 900), -1),
			),
		1: (S) => S.Mix_SetPosition(1, 90, 40),
		2: (S) => S.Mix_Volume(0, 70),
		3: (S, s) => s.push(S.Mix_PlayChannel(-1, tone(S, 9000, 4000, 120), 0)),
		4: (S) => S.Mix_FadeOutChannel(2, 60),
		7: (S) => S.Mix_SetPosition(1, 270, 200),
		9: (S) => S.Mix_HaltChannel(1),
		10: (S, s) =>
			s.push(S.Mix_PlayChannel(1, tone(S, 800), 0), S.Mix_PlayChannel(1, tone(S, 800, 3000), 0)),
	};
	const [channelsHere, channelsThere] = [[], []];
	for (let block = 0; block < 20; block++) {
		script[block]?.(here, channelsHere);
		script[block]?.(there.SDL, channelsThere);
		const want = new Int16Array(here.audioDevicePull(2, 2048).buffer);
		assert.deepEqual(there.mix(2048), want, `block ${block}`);
		there.listen();
		for (let i = 0; i < 4; i++)
			assert.equal(
				there.SDL.Mix_Playing(i),
				here.Mix_Playing(i),
				`channel ${i} after block ${block}`,
			);
		clock += 11.6;
	}
	assert.deepEqual(channelsThere, channelsHere);
	assert.deepEqual(there.errors, []);
});

test("a page that is busy for two seconds leaves no hole in sounds and music", () => {
	const { SDL, start, mix, listen } = threaded();
	start();
	SDL.Mix_PlayChannel(0, tone(SDL, 44100 * 3), 0);
	const music = SDL.Mix_ThreadMusic();
	const even = new Uint8Array(new Int16Array(44100 * 2 * 3).fill(500).buffer);
	assert.equal(music.fill(even, even.length), even.length);
	const heard = mix(2 * SECOND); // the page carries no message meanwhile
	let quiet = 0;
	for (let i = 0; i < heard.length; i += 2) if (heard[i] === 0 && heard[i + 2] === 0) quiet++;
	assert.equal(quiet, 0);
	assert.ok(music.waiting === even.length);
	listen();
	assert.equal(music.waiting, SECOND, "one second is left");
});

test("the channel belongs to the sound that plays there now, whatever the thread still tells of the one before", () => {
	const { SDL, start, mix, listen } = threaded();
	start();
	const ended = [];
	SDL.Mix_ChannelFinished((channel) => ended.push(channel));
	SDL.Mix_PlayChannel(3, tone(SDL, 100), 0);
	mix(2048); // it has ended, and the page does not know yet
	SDL.Mix_PlayChannel(3, tone(SDL, 5000), 0);
	assert.deepEqual(ended, [3]);
	listen();
	assert.equal(SDL.Mix_Playing(3), 1);
	assert.deepEqual(ended, [3]);
	mix(SECOND);
	listen();
	assert.equal(SDL.Mix_Playing(3), 0);
	assert.deepEqual(ended, [3, 3]);
});

test("what already plays goes on where it is, when the thread takes over and when it goes", () => {
	let clock = 0;
	const { SDL, start, mix, mixer } = threaded(() => clock);
	const count = Int16Array.from({ length: 60000 }, (_, i) => i >> 1); // each frame has its number
	SDL.Mix_PlayChannel(0, SDL.Mix_QuickLoad_RAW(new Uint8Array(count.buffer), 120000), 0);
	SDL.audioDevicePull(2, 4000);
	clock = 1000 * (1000 / 44100);
	start();
	assert.equal(mix(8)[0], 1000);
	clock = 1000 * (20000 / 44100);
	SDL.Mix_SetThread(null);
	const next = new Int16Array(SDL.audioDevicePull(2, 8).buffer)[0];
	assert.ok(Math.abs(next - 20000) < 50, `goes on at ${next}`);
	mix(8);
	assert.equal(mixer.closed(), true);
});

test("a sound that is decoded while it plays goes over in parts", async () => {
	const { SDL, start, mix, listen, errors } = threaded();
	start();
	const frames = 44100;
	const chunk = SDL.Mix_QuickLoad_RAW(new Uint8Array(frames * 4), frames * 4);
	const samples = new Int16Array(chunk.abuf.buffer);
	const asked = [];
	chunk.fill = (end) => {
		asked.push(end);
		samples.fill(700, 0, end / 2);
	};
	SDL.Mix_PlayChannel(0, chunk, 0);
	assert.deepEqual(asked, [SECOND / 2], "only the first half second at once");
	for (let i = 0; i < 20 && asked.at(-1) < frames * 4; i++)
		await new Promise((done) => setTimeout(done, 1));
	assert.ok(mix(SECOND).every((v) => v === 700));
	listen();
	assert.deepEqual(errors, []);
});

test("music: what was stopped is not heard any more, its volume counts at once, and room is told", () => {
	const { SDL, start, mix, listen } = threaded();
	start();
	const music = SDL.Mix_ThreadMusic();
	const even = (v) => new Uint8Array(new Int16Array(88200).fill(v).buffer);
	music.fill(even(1000), SECOND);
	assert.equal(mix(8)[0], 1000);
	music.setVolume(64);
	assert.equal(mix(8)[0], 500);
	music.reset();
	music.fill(even(300), SECOND);
	assert.equal(mix(8)[0], 150);
	let room = 0;
	music.onroom = () => room++;
	for (let i = 0; i < 9; i++) music.fill(even(1), SECOND);
	assert.equal(music.waiting, music.capacity, "no more than it holds");
	mix(SECOND);
	listen();
	assert.ok(room > 0 && music.waiting < music.capacity);
});

test("an effect of the program runs on the thread, and learns what was told before", () => {
	const told = [];
	const effect = () => ({ room: (v) => told.push(v), attach: (v) => told.push(v) });
	const { SDL, start, mix } = threaded(() => 0, { echo: effect });
	SDL.Mix_TellThread("echo", "room", "cave", true);
	SDL.Mix_TellThread("echo", "attach", 1);
	start();
	SDL.Mix_TellThread("echo", "attach", 2);
	mix(8);
	assert.deepEqual(told, ["cave", 2]);
});

// --- the page's side: when the thread takes over ------------------------------------------------

function browser({ refuse = false } = {}) {
	const listeners = [];
	const nodes = [];
	const processors = [];
	class Ctx {
		constructor() {
			this.sampleRate = 44100;
			this.state = "suspended";
			this.audioWorklet = {
				addModule: () => (refuse ? Promise.reject(new Error("not here")) : Promise.resolve()),
			};
			Ctx.last = this;
		}
		addEventListener(_type, listener) {
			listeners.push(listener);
		}
		createGain = () => ({ gain: {}, connect() {} });
		createScriptProcessor() {
			const node = { onaudioprocess: null, connect() {}, disconnect() {} };
			processors.push(node);
			return node;
		}
		become(state) {
			this.state = state;
			for (const listener of listeners) listener();
		}
	}
	class AudioWorkletNode {
		constructor() {
			this.port = { sent: [], postMessage: (data) => this.port.sent.push(data), onmessage: null };
			nodes.push(this);
		}
		connect() {}
		disconnect() {
			this.gone = true;
		}
	}
	return { Ctx, AudioWorkletNode, nodes, processors };
}

test("the page mixes until the thread is ready and sound is allowed, and again when it is lost", async (t) => {
	t.mock.timers.enable({ apis: ["setInterval"] });
	const { Ctx, AudioWorkletNode, nodes, processors } = browser();
	const logs = [];
	const audio = createSDLAudio({
		AudioContext: Ctx,
		AudioWorkletNode,
		thread: "sound-thread.js",
		log: (level, text) => logs.push(`${level} ${text}`),
	});
	const { SDL } = audio;
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_AUDIO);
	SDL.Mix_OpenAudio(44100, SDL.MIX_DEFAULT_FORMAT, 2, 2048);
	await new Promise(setImmediate);
	assert.equal(audio.onThread(), false, "no click yet");
	assert.ok(processors[0].onaudioprocess);
	Ctx.last.become("running");
	assert.equal(audio.onThread(), true);
	assert.equal(processors[0].onaudioprocess, null, "only one of the two plays");
	assert.deepEqual(nodes[0].port.sent[0], { call: "Mix_AllocateChannels", args: [8] });

	Ctx.last.become("interrupted");
	assert.equal(audio.onThread(), false);
	assert.ok(processors[1].onaudioprocess);
	Ctx.last.become("running");
	assert.equal(nodes.length, 2);

	nodes[1].onprocessorerror();
	assert.equal(audio.onThread(), false);
	assert.ok(nodes[1].gone);
	assert.ok(logs.some((line) => line.startsWith("error the sound thread stopped")));
	audio.close();
});

test("a browser that refuses the thread keeps the old way, and the log says so", async () => {
	const { Ctx, AudioWorkletNode, nodes, processors } = browser({ refuse: true });
	const logs = [];
	const audio = createSDLAudio({
		AudioContext: Ctx,
		AudioWorkletNode,
		thread: "x.js",
		log: (_level, text) => logs.push(text),
	});
	const { SDL } = audio;
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_AUDIO);
	SDL.Mix_OpenAudio(44100, SDL.MIX_DEFAULT_FORMAT, 2, 2048);
	Ctx.last.become("running");
	await new Promise(setImmediate);
	assert.equal(nodes.length, 0);
	assert.ok(processors[0].onaudioprocess);
	assert.match(logs[0], /no sound thread, the page mixes: not here/);
	audio.close();
});
