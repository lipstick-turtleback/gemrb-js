// Browser AudioService (platform-interface sound seam) with a fake AudioContext.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { createAudioService } from "../src/audio.js";

function fakeAudioContext() {
	const started = [];
	const stopped = [];
	const gains = [];
	class FakeGain {
		constructor() {
			this.gain = { value: 1 };
			gains.push(this);
		}
		connect(dest) {
			return dest;
		}
	}
	class FakeSource {
		connect(dest) {
			return dest;
		}
		start() {
			started.push(this);
		}
		stop() {
			stopped.push(this);
		}
	}
	return {
		destination: {},
		started,
		stopped,
		gains,
		createGain: () => new FakeGain(),
		createBufferSource: () => new FakeSource(),
		decodeAudioData: async (buf) => ({ duration: 1, _bytes: buf.byteLength }),
	};
}
const flush = () => new Promise((r) => setTimeout(r, 0));
// A constructible stand-in: `new Ctx()` yields the shared fake context.
const ctxCtor = (ctx) =>
	class {
		constructor() {
			// biome-ignore lint/correctness/noConstructorReturn: intentional — `new Ctx()` must yield the shared fake context object, not a fresh instance.
			return ctx;
		}
	};

test("AudioService: playSound decodes + starts a source, returns a handle", async () => {
	const ctx = fakeAudioContext();
	const svc = createAudioService({ AudioContext: ctxCtor(ctx) });
	const handle = svc.playSound(new Uint8Array([1, 2, 3, 4]));
	assert.ok(handle > 0);
	await flush();
	assert.equal(ctx.started.length, 1, "one source started");
});

test("AudioService: stopSound stops the tracked source", async () => {
	const ctx = fakeAudioContext();
	const svc = createAudioService({ AudioContext: ctxCtor(ctx) });
	const handle = svc.playSound(new Uint8Array([1, 2, 3, 4]));
	await flush();
	svc.stopSound(handle);
	assert.equal(ctx.stopped.length, 1);
});

test("AudioService: setMuted zeroes the master gain", () => {
	const ctx = fakeAudioContext();
	const svc = createAudioService({ AudioContext: ctxCtor(ctx) });
	svc.setMuted(true);
	assert.equal(ctx.gains[0].gain.value, 0, "master gain muted");
	svc.setMuted(false);
	assert.equal(ctx.gains[0].gain.value, 0.25);
});

test("AudioService: no AudioContext degrades to silent no-ops", () => {
	const svc = createAudioService({ AudioContext: undefined });
	assert.equal(svc.playSound(new Uint8Array([1])), 0);
	svc.playMusic(new Uint8Array([1])); // no throw
	svc.stopMusic();
	svc.setMasterVolume(0.5);
});

test("AudioService: master volume defaults to 25%, mute/unmute restores it", () => {
	const ctx = fakeAudioContext();
	const svc = createAudioService({ AudioContext: ctxCtor(ctx) });
	const master = ctx.gains[0];
	assert.equal(master.gain.value, 0.25);
	svc.setMuted(true);
	assert.equal(master.gain.value, 0);
	svc.setMuted(false);
	assert.equal(master.gain.value, 0.25);
	svc.setMasterVolume(0.6);
	svc.setMuted(true);
	svc.setMuted(false);
	assert.equal(master.gain.value, 0.6);
});

test("music stream de-interleaves MusicLoop's stereo frames into planar channels", () => {
	const ctx = fakeAudioContext();
	ctx.currentTime = 0;
	const buffers = [];
	ctx.createBuffer = (channels, frames, rate) => {
		const planes = Array.from({ length: channels }, () => new Float32Array(frames));
		const b = { channels, frames, rate, getChannelData: (c) => planes[c] };
		buffers.push(b);
		return b;
	};
	const audio = createAudioService({ AudioContext: ctxCtor(ctx) });
	const stream = audio.createMusicStream(1);
	// L,R,L,R,L,R — three frames (MusicLoop.cpp:40–45, 114–127)
	assert.equal(stream.feed(22050, new Float32Array([0.1, -0.1, 0.2, -0.2, 0.3, -0.3])), true);
	assert.equal(buffers.length, 1);
	assert.equal(buffers[0].frames, 3);
	assert.deepEqual(
		[...buffers[0].getChannelData(0)].map((v) => +v.toFixed(2)),
		[0.1, 0.2, 0.3],
	);
	assert.deepEqual(
		[...buffers[0].getChannelData(1)].map((v) => +v.toFixed(2)),
		[-0.1, -0.2, -0.3],
	);
});

test("music stream HasProcessed follows OpenAL: true once any queued chunk finished", () => {
	const ctx = fakeAudioContext();
	ctx.currentTime = 0;
	ctx.createBuffer = (channels, frames) => ({
		getChannelData: () => new Float32Array(frames),
	});
	const audio = createAudioService({ AudioContext: ctxCtor(ctx) });
	const stream = audio.createMusicStream(1);
	// AL_BUFFERS_PROCESSED is 0 before the first feed (OpenALAudio.cpp:383–389; r1622 fix).
	assert.equal(stream.hasProcessed(), false, "nothing fed yet");
	const chunk = new Float32Array(8);
	for (let i = 0; i < 3; i++) stream.feed(22050, chunk); // ramp-up
	assert.equal(stream.hasProcessed(), false, "queue full, nothing finished");
	ctx.started[0].onended(); // one chunk played out
	assert.equal(stream.hasProcessed(), true);
	stream.feed(22050, chunk); // the refill reuses the processed slot
	assert.equal(stream.hasProcessed(), false, "two chunks still queued");
});
