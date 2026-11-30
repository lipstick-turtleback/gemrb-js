// r1625 audio polish pins (plan: docs/engine/specs/audio-system.md):
//  A9 Ambient ieWord/ieDword unsigned wraps (Ambient.cpp:13–21, :33–40)
//  A8 WAVReader zero-filled fmt fields beyond fmtLen (WAVReader.cpp:139–143)
//  A2 LRU disposable law, A3 stopLooping 1 s fade, A5 24+1 channel allocator,
//  stream minQueueSize pass-through, listener re-pan — boot.js createHostAudioBackend
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { createHostAudioBackend } from "../src/boot.js";
import { Ambient } from "../src/core/Audio/Ambient.js";
import { LogLevel as LOG_LEVEL } from "../src/core/Logging/Logger.js";
import { parseWavHeader } from "../src/plugins/WAVReader/WAVReader.js";

// ---------- A9: Ambient unsigned wraps ----------

test("r1625 A9: Ambient.getTotalGain wraps mod 2^16 like ieWord (Ambient.cpp:13–21)", () => {
	const a = new Ambient();
	a.gain = 0xffff; // ieWord max
	a.gainVariance = 0xffff; // capped at gain/2 = 32767 internally
	let sawWrap = false;
	for (let i = 0; i < 200; i++) {
		const g = a.getTotalGain();
		assert.ok(Number.isInteger(g) && g >= 0 && g <= 0xffff, `ieWord range, got ${g}`);
		// unwrapped the sum can reach 65535+32767 = 98302 > 65535; a result below
		// 32768 proves the mod-2^16 wrap fired
		if (g < 32768) sawWrap = true;
	}
	assert.ok(sawWrap, "wrap observed (statistically certain over 200 draws)");
});

test("r1625 A9: Ambient.getTotalPitch wraps mod 2^32 like ieDword (Ambient.cpp:33–40)", () => {
	const a = new Ambient();
	a.pitchVariance = 0x80000000; // uncapped; base 100
	let sawWrap = false;
	for (let i = 0; i < 200; i++) {
		const p = a.getTotalPitch();
		assert.ok(Number.isInteger(p) && p >= 0 && p <= 0xffffffff, `ieDword range, got ${p}`);
		// unwrapped the sum goes negative about half the time; a value above
		// 0x80000000 proves the >>>0 wrap fired
		if (p > 0x80000000) sawWrap = true;
	}
	assert.ok(sawWrap, "wrap observed (statistically certain over 200 draws)");
});

// ---------- A8: WAVReader short fmt chunk zero-fills ----------

function wavBytes(fmtLen, fmtPayload, dataLen) {
	const head = new Uint8Array(12 + 8 + fmtLen + 8);
	const w = (o, s) => {
		for (let i = 0; i < s.length; i++) head[o + i] = s.charCodeAt(i);
	};
	w(0, "RIFF");
	head.set([0, 0, 0, 0], 4);
	w(8, "WAVE");
	w(12, "fmt ");
	head.set(new Uint8Array(new Uint32Array([fmtLen]).buffer), 16);
	head.set(fmtPayload.subarray(0, fmtLen), 20);
	const d = 20 + fmtLen;
	w(d, "data");
	head.set(new Uint8Array(new Uint32Array([dataLen]).buffer), d + 4);
	return head.subarray(0, d + 8);
}

test("r1625 A8: fmt chunk shorter than 16 bytes zero-fills the missing fields (WAVReader.cpp:139–143)", () => {
	// fmtLen = 10: wFormatTag(2) nChannels(2) nSamplesPerSec(4) nAvgBytesPerSec(4) —
	// wBitsPerSample sits at offset 14, beyond the chunk → must read 0, not the
	// "data" fourcc bytes the old code consumed.
	const fmt = new Uint8Array(16);
	const v = new DataView(fmt.buffer);
	v.setUint16(0, 1, true); // PCM
	v.setUint16(2, 1, true); // mono
	v.setUint32(4, 8000, true); // 8 kHz
	const h = parseWavHeader(wavBytes(10, fmt, 16));
	assert.equal(h.channels, 1);
	assert.equal(h.sampleRate, 8000);
	assert.equal(h.bitsPerSample, 0, "beyond-chunk field zero-filled like the memset struct");
	assert.equal(h.is16bit, false);
	assert.equal(h.samples, 16, "8-bit → samples = data length");
});

test("r1625 A8: full 16-byte fmt still parses as before", () => {
	const fmt = new Uint8Array(16);
	const v = new DataView(fmt.buffer);
	v.setUint16(0, 1, true);
	v.setUint16(2, 2, true);
	v.setUint32(4, 22050, true);
	v.setUint16(14, 16, true);
	const h = parseWavHeader(wavBytes(16, fmt, 400));
	assert.equal(h.channels, 2);
	assert.equal(h.sampleRate, 22050);
	assert.equal(h.is16bit, true);
	assert.equal(h.samples, 200);
});

// ---------- boot.js createHostAudioBackend seam laws ----------

function fakeHostAudio({ withFade = true } = {}) {
	const calls = {
		playSound: [],
		stopSound: [],
		setVolume: [],
		fadeOut: [],
		setPosition: [],
		streams: [],
	};
	let seq = 100;
	const audio = {
		playSound: (bytes, opts) => {
			calls.playSound.push({ bytes, opts });
			return seq++;
		},
		stopSound: (h) => calls.stopSound.push(h),
		setVolume: (h, v) => calls.setVolume.push([h, v]),
		setPlaybackRate: () => {},
		setPosition: (h, angle, distance) => calls.setPosition.push([h, angle, distance]),
		createMusicStream: (vol, minQueueSize) => {
			const s = {
				vol,
				minQueueSize,
				feeds: [],
				stopped: false,
				feed: (rate, data) => {
					s.feeds.push([rate, data]);
					return true;
				},
				hasProcessed: () => false,
				pause() {},
				resume() {},
				reclaim() {},
				stop() {
					s.stopped = true;
				},
				setVolume() {},
			};
			calls.streams.push(s);
			return s;
		},
	};
	if (withFade) audio.fadeOut = (h, ms) => calls.fadeOut.push([h, ms]);
	return { audio, calls };
}

function makeBackend(withFade = true) {
	const { audio, calls } = fakeHostAudio({ withFade });
	const logs = [];
	let now = 0;
	const backend = createHostAudioBackend({
		audio,
		getMilliseconds: () => now,
		log: (level, msg) => logs.push([level, msg]),
	});
	return { backend, calls, logs, advance: (ms) => (now += ms), setNow: (v) => (now = v) };
}

const snd = (len = 100) => ({
	bytes: new Uint8Array([1, 2, 3]),
	getLengthMs: () => len,
	name: "tst",
});

test("r1625 seam: no host audio service → null driver", () => {
	assert.equal(
		createHostAudioBackend({ audio: null, getMilliseconds: () => 0, log: () => {} }),
		null,
	);
});

test("r1625 A2: loadSound disposable law — busy while enqueued, free after stop/end", () => {
	const { backend, setNow } = makeBackend();
	const buf = backend.loadSound(snd(100));
	assert.equal(buf.disposable(), true, "free before any source uses it");
	const src = backend.createPlaybackSource({ loop: false });
	src.enqueue(buf);
	assert.equal(buf.disposable(), false, "in use while a source holds it (SDLAudio.cpp:44–58)");
	src.stop();
	assert.equal(buf.disposable(), true, "freed on stop");
	const src2 = backend.createPlaybackSource({ loop: false });
	src2.enqueue(buf);
	setNow(101); // past finishedAt → natural end frees it
	assert.equal(src2.hasFinishedPlaying(), true);
	assert.equal(buf.disposable(), true, "freed on natural end");
});

test("r1625 A5 / r1626 D4: 24-allocated pool with 1 reserved within it → 23 stealable; second priority refused", () => {
	const { backend, calls, logs } = makeBackend();
	const buf = backend.loadSound(snd(1000));
	const sources = [];
	// Mix_AllocateChannels(24) + Mix_ReserveChannels(1) (ChannelManager.cpp:25–33):
	// the reserved channel is WITHIN the 24, so 23 non-reserved play before a steal.
	for (let i = 0; i < 23; i++) {
		const s = backend.createPlaybackSource({ loop: false });
		s.enqueue(buf);
		sources.push(s);
	}
	assert.equal(calls.playSound.length, 23);
	// 24th non-reserved source: all 23 busy → the oldest is stolen (Mix_PlayChannel)
	const s24 = backend.createPlaybackSource({ loop: false });
	s24.enqueue(buf);
	assert.equal(calls.stopSound.length, 1, "oldest source stopped to free a channel");
	assert.equal(calls.stopSound[0], 100, "victim is the first-allocated handle");
	assert.ok(
		logs.some(([l, m]) => l === LOG_LEVEL.WARNING && m.includes("stealing")),
		"steal is logged (rule 12)",
	);
	// priority (speech): first reserved channel ok, second refused with ERROR
	const p1 = backend.createPlaybackSource({}, true);
	assert.ok(p1, "first priority source gets the reserved channel");
	const p2 = backend.createPlaybackSource({}, true);
	assert.equal(p2, null, "reserved channel taken → refused (SDLAudio.cpp:350–352)");
	assert.ok(
		logs.some(([l, m]) => l === LOG_LEVEL.ERROR && m.includes("reserved")),
		"refusal logged",
	);
});

test("r1625 A3 / r1626 D1: stopLooping fades 1000 ms; non-reserved reports finished at once, reserved after the fade", () => {
	const { backend, calls, setNow } = makeBackend();
	// non-reserved source: channel = -1 immediately → HasFinishedPlaying true now
	// (SDLAudio.cpp:130–143, :172–179), the host still fades audibly for 1 s.
	const src = backend.createPlaybackSource({ loop: true });
	src.enqueue(backend.loadSound(snd(60000)));
	src.stopLooping();
	assert.deepEqual(calls.fadeOut, [[100, 1000]], "Mix_FadeOutChannel(channel, 1000)");
	assert.equal(calls.stopSound.length, 0, "not halted immediately");
	assert.equal(src.hasFinishedPlaying(), true, "non-reserved: channel released → finished now");
	// reserved (speech) source keeps the channel: finished only after the fade
	const p = backend.createPlaybackSource({ loop: true }, true);
	p.enqueue(backend.loadSound(snd(60000)));
	p.stopLooping();
	assert.equal(p.hasFinishedPlaying(), false, "reserved: still playing during the fade");
	setNow(999);
	assert.equal(p.hasFinishedPlaying(), false);
	setNow(1000);
	assert.equal(p.hasFinishedPlaying(), true, "reserved: fade done → channel finished");
});

test("r1625 A3: without host fadeOut support, stopLooping falls back to a hard stop", () => {
	const { backend, calls } = makeBackend(false);
	const src = backend.createPlaybackSource({ loop: true });
	src.enqueue(backend.loadSound(snd(60000)));
	src.stopLooping();
	assert.equal(calls.fadeOut.length, 0);
	assert.equal(calls.stopSound.length, 1);
	assert.equal(src.hasFinishedPlaying(), true);
});

test("r1625 seam: createStreamable passes minQueueSize and converts Int16 PCM → Float32", () => {
	const { backend, calls } = makeBackend();
	const stream = backend.createStreamable({ channelVolume: 50 }, 4096);
	assert.ok(stream, "stream created");
	assert.equal(calls.streams[0].minQueueSize, 4096, "ring capacity handed to the host");
	assert.equal(calls.streams[0].vol, 0.5, "channelVolume percent → gain");
	const pcm = new Int16Array([0, 16384, -32768]);
	assert.equal(stream.feed({ sampleRate: 22050 }, pcm, pcm.length * 2), true);
	const [rate, data] = calls.streams[0].feeds[0];
	assert.equal(rate, 22050);
	assert.ok(data instanceof Float32Array, "MusicLoop.cpp:121 feed law");
	assert.equal(data[0], 0);
	assert.ok(Math.abs(data[1] - 0.5) < 1e-6);
	assert.equal(data[2], -1);
});

test("r1625 seam: listener move re-applies pan/distance on live spatial sources (SDLAudio.cpp:396–405)", () => {
	const { backend, calls } = makeBackend();
	const src = backend.createPlaybackSource({ spatial: true, muteDistance: 100, loop: true });
	src.enqueue(backend.loadSound(snd(60000)));
	src.setPosition({ x: 50, y: 0, z: 0 });
	assert.equal(calls.setPosition.length, 1);
	backend.setListenerPosition({ x: 10, y: 0, z: 0 });
	assert.equal(calls.setPosition.length, 2, "ConfigChannel re-run after listener move");
	const [, angle, dist] = calls.setPosition[1];
	// listener at (10,0), source at (50,0): dx=40, dy=0 → angle = 0+90 = 90 (center), dist = min(255*40/100,255) = 102
	assert.equal(angle, 90);
	assert.equal(dist, 102);
});
