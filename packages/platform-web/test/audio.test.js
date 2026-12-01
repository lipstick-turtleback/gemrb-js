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

// --- r1625 polish pins (docs/engine/specs/audio-system.md §4) ---

function fakeAudioContextRich() {
	const ctx = fakeAudioContext();
	ctx.currentTime = 0;
	ctx.createBuffer = (channels, frames, rate) => ({
		channels,
		length: frames,
		frames,
		rate,
		sampleRate: rate,
		numberOfChannels: channels,
		getChannelData: () => new Float32Array(frames),
	});
	// StereoPanner stand-in
	const panners = [];
	ctx.createStereoPanner = () => {
		const p = { pan: { value: 0 }, connect: (d) => d };
		panners.push(p);
		return p;
	};
	ctx.panners = panners;
	// gain params with ramp recording
	for (const g of ctx.gains) {
		g.gain.ramp = [];
		g.gain.linearRampToValueAtTime = (v, t) => g.gain.ramp.push(["lin", v, t]);
		g.gain.setValueAtTime = (v, t) => g.gain.ramp.push(["set", v, t]);
		g.gain.cancelScheduledValues = () => {};
	}
	const origCreateGain = ctx.createGain;
	ctx.createGain = () => {
		const g = origCreateGain();
		g.gain.ramp = [];
		g.gain.linearRampToValueAtTime = (v, t) => g.gain.ramp.push(["lin", v, t]);
		g.gain.setValueAtTime = (v, t) => g.gain.ramp.push(["set", v, t]);
		g.gain.cancelScheduledValues = () => {};
		return g;
	};
	return ctx;
}

test("r1625: fadeOut ramps the gain to 0 over ms then stops the source (SDLAudio.cpp:172–179)", async () => {
	const ctx = fakeAudioContextRich();
	const svc = createAudioService({ AudioContext: ctxCtor(ctx) });
	const handle = svc.playSound(new Uint8Array([1, 2, 3, 4]));
	await flush();
	// gain creation order: master (gains[0]), per-source volume (gains[1]), spatial (gains[2])
	const volumeGain = ctx.gains[1];
	svc.fadeOut(handle, 1000);
	assert.deepEqual(
		volumeGain.gain.ramp.at(-1),
		["lin", 0, 1],
		"linearRampToValueAtTime(0, now+1s)",
	);
	assert.equal(ctx.stopped.length, 0, "still audible during the fade");
	await new Promise((r) => setTimeout(r, 1100));
	assert.equal(ctx.stopped.length, 1, "halted after the fade");
});

test("r1625: setPosition is idempotent — repeated calls do not compound distance attenuation", async () => {
	const ctx = fakeAudioContextRich();
	const svc = createAudioService({ AudioContext: ctxCtor(ctx) });
	const handle = svc.playSound(new Uint8Array([1, 2, 3, 4]), { angle: 90 });
	await flush();
	svc.setPosition(handle, 180, 128); // pan right, half distance
	const panner = ctx.panners[0];
	assert.ok(Math.abs(panner.pan.value - 1) < 1e-9, "angle 180 → pan +1");
	// the spatial (distance) gain is the last-created per-source gain
	const spatial = ctx.gains[ctx.gains.length - 1];
	const once = spatial.gain.value;
	svc.setPosition(handle, 180, 128);
	assert.equal(spatial.gain.value, once, "second identical call keeps the same factor");
	assert.ok(
		Math.abs(once - (1 - 128 / 255)) < 1e-9,
		"distance law (255-d)/255 (SDLAudio.cpp:24–37)",
	);
	svc.setPosition(handle, 180, 255);
	assert.equal(spatial.gain.value, 0, "distance 255 = full attenuation");
});

test("r1625: stopSound before the async decode resolves never starts the node (H-3)", async () => {
	const ctx = fakeAudioContext();
	const svc = createAudioService({ AudioContext: ctxCtor(ctx) });
	const handle = svc.playSound(new Uint8Array([1, 2, 3, 4]));
	svc.stopSound(handle); // decode still pending
	await flush();
	assert.equal(ctx.started.length, 0, "cancelled handle did not resurrect a source");
});

test("r1625: music stream queue is capped at 2*minQueueSize bytes of queued-ahead audio (SDLAudio.cpp:363)", () => {
	const ctx = fakeAudioContextRich();
	const audio = createAudioService({ AudioContext: ctxCtor(ctx) });
	// minQueueSize 16000 → cap = 32000 bytes = 1 s at 8000 Hz stereo 16-bit
	const stream = audio.createMusicStream(1, 16000);
	const chunk = new Float32Array(9600); // 4800 frames = 600 ms
	assert.equal(stream.feed(8000, chunk), true, "first chunk fits (0.6 s < 1 s cap)");
	assert.equal(stream.feed(8000, chunk), false, "queue full (1.2 s > 1 s cap) → backpressure");
	// after a chunk is processed the ring has room again
	ctx.started[0].onended();
	assert.equal(stream.hasProcessed(), true);
});

test("r1625: no AudioContext warns once (rule 12), not per call", () => {
	const warnings = [];
	const svc = createAudioService({ AudioContext: undefined, warn: (m) => warnings.push(m) });
	svc.playSound(new Uint8Array([1]));
	svc.playMusic(new Uint8Array([1]));
	assert.equal(svc.playSound(new Uint8Array([1])), 0);
	assert.equal(warnings.length, 1, "single no-AudioContext warning");
	assert.ok(warnings[0].includes("no AudioContext"));
});

test("r1626 D2: stream reclaim() keeps the queue on the same handle (SDLAudio.cpp:264–279); stop() hard-clears", () => {
	const ctx = fakeAudioContextRich();
	const audio = createAudioService({ AudioContext: ctxCtor(ctx) });
	const stream = audio.createMusicStream(1, 1 << 20); // huge cap → no backpressure
	const chunk = new Float32Array(8);
	stream.feed(22050, chunk);
	stream.feed(22050, chunk);
	assert.equal(ctx.started.length, 2);
	stream.reclaim();
	assert.equal(ctx.stopped.length, 0, "same-handle Reclaim keeps queued audio (no hard cut)");
	assert.equal(ctx.started.length, 2);
	stream.stop();
	assert.equal(ctx.stopped.length, 2, "Mix_HaltMusic drops the queue on stop");
});

test("r1626 D5: stream setVolume composes the creation-time channelVolume base (OpenALAudio.cpp:415–419)", () => {
	const ctx = fakeAudioContextRich();
	const audio = createAudioService({ AudioContext: ctxCtor(ctx) });
	const stream = audio.createMusicStream(0.5, 1 << 20); // channelVolume 50%
	stream.setVolume(0.8); // music volume 80%
	const streamGain = ctx.gains[ctx.gains.length - 1];
	assert.ok(Math.abs(streamGain.gain.value - 0.4) < 1e-9, "0.8 * 0.5, not 0.8");
});

test("r1626 D7: non-Uint8Array playSound warns once per kind and returns 0 (rule 12)", () => {
	const warnings = [];
	const ctx = fakeAudioContext();
	const svc = createAudioService({ AudioContext: ctxCtor(ctx), warn: (m) => warnings.push(m) });
	assert.equal(svc.playSound("not-bytes"), 0);
	assert.equal(svc.playSound(42), 0);
	assert.equal(warnings.length, 1, "warned once for the kind, not per call");
	assert.ok(warnings[0].includes("playSound"));
});

test("r1626 D8: cancelled set is bounded (oldest dropped past the cap) — rule 21", () => {
	const ctx = fakeAudioContext();
	const svc = createAudioService({ AudioContext: ctxCtor(ctx) });
	// stop 1100 unknown handles — none ever decode, entries must not accumulate past 1024
	for (let i = 0; i < 1100; i++) svc.stopSound(100000 + i);
	// a pending decode that resolves after its stop must still not start (H-3 intact)
	const h = svc.playSound(new Uint8Array([1, 2, 3, 4]));
	svc.stopSound(h);
	return flush().then(() => {
		assert.equal(ctx.started.length, 0, "cancelled pending decode never started");
	});
});

test("r1630: Ogg bytes go straight to the native decoder (no bogus ACM warning)", async () => {
	// BG2:EE keeps Ogg streams inside .wav/.acm resources (OGGReader.cpp:161–166);
	// the ACM reader must not claim them (ACMReader.cpp:18–27).
	const warnings = [];
	const ctx = fakeAudioContext();
	const svc = createAudioService({ AudioContext: ctxCtor(ctx), warn: (m) => warnings.push(m) });
	const ogg = new Uint8Array([0x4f, 0x67, 0x67, 0x53, 1, 2, 3, 4]);
	const handle = svc.playSound(ogg, { name: "AM0604" });
	await flush();
	assert.equal(ctx.started.length, 1, "played");
	assert.equal(
		warnings.filter((m) => m.includes("ACM decode failed")).length,
		0,
		"not reported as ACM",
	);
	assert.ok(handle > 0);
});

test("r1630: undecodable native bytes warn once and fail loudly (rule 12)", async () => {
	const warnings = [];
	const ctx = fakeAudioContext();
	ctx.decodeAudioData = async () => {
		throw new Error("unsupported container");
	};
	const svc = createAudioService({ AudioContext: ctxCtor(ctx), warn: (m) => warnings.push(m) });
	svc.playSound(new Uint8Array([0x52, 0x49, 0x46, 0x46]), { name: "broken.wav" });
	await flush();
	assert.ok(
		warnings.some((m) => m.includes("decode failed for broken.wav")),
		`got: ${JSON.stringify(warnings)}`,
	);
});

test("r1630: ACM-signed bytes that will not decode still report and fall back", async () => {
	const warnings = [];
	const ctx = fakeAudioContext();
	const svc = createAudioService({ AudioContext: ctxCtor(ctx), warn: (m) => warnings.push(m) });
	// "WAVC" with no ACM header at offset 28 → decodeAcm throws, native decode runs
	svc.playSound(new Uint8Array([0x57, 0x41, 0x56, 0x43, 0, 0, 0, 0]), { name: "bad.acm" });
	await flush();
	assert.ok(
		warnings.some((m) => m.includes("ACM decode failed for bad.acm")),
		`got: ${JSON.stringify(warnings)}`,
	);
	assert.equal(ctx.started.length, 1, "native decoder still got a chance");
});
