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
