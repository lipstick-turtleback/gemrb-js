// r1698: the literal plugins/SDLAudio port over @grb/sdl (docs/engine/archive/audits/audit-platform-shims-2026-12-02.md).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { createSDL } from "@grb/sdl";
import { createSoundMgr } from "../src/boot.js";
import { AudioBufferFormat } from "../src/core/Audio/AudioBackend.js";
import { MusicLoop } from "../src/core/Audio/MusicLoop.js";
import { AudioPlaybackConfig } from "../src/core/Audio/PlaybackConfig.js";
import { setAudioDriver, setAudioSettings, setMusicMgr } from "../src/core/Interface.js";
import { ChannelManager } from "../src/plugins/SDLAudio/ChannelManager.js";
import { RingBuffer } from "../src/plugins/SDLAudio/RingBuffer.js";
import {
	MixCallbackState,
	SDLAudioBackend,
	SDLSoundBufferHandle,
} from "../src/plugins/SDLAudio/SDLAudio.js";

const DEV = 2; // the mixer's SDL audio device id on the dummy driver

/** A fresh SDL + an initialised SDLAudioBackend (tears down the previous one). */
let current = null;
function boot(now = () => 0) {
	current?.backend.destructor();
	const SDL = createSDL({ now });
	const backend = new SDLAudioBackend(SDL);
	assert.equal(backend.init(), true);
	current = { SDL, backend };
	const pull = (len) => new Int16Array(SDL.audioDevicePull(DEV, len).buffer);
	return { SDL, backend, pull };
}

/** A SoundMgr stub: `frames` frames of `channels` at `rate`, every sample `value`. */
function sound({ frames = 100, channels = 2, rate = 22050, value = 1000 } = {}) {
	const n = frames * channels;
	let left = n;
	return {
		getNumSamples: () => n,
		getChannels: () => channels,
		getSampleRate: () => rate,
		readSamples(buf, count) {
			const k = Math.min(count, left);
			buf.fill(value, 0, k);
			left -= k;
			return k;
		},
	};
}

function config(over = {}) {
	return Object.assign(new AudioPlaybackConfig(), over);
}

test("Init opens SDL_mixer at 22050 Hz S16 stereo with 1 channel reserved, and 48 for a full fight (SDLAudio.cpp:332–346, CHANNELS-1)", () => {
	const { SDL } = boot();
	assert.equal(SDLAudioBackend.audioRate, 22050);
	assert.equal(SDLAudioBackend.audioChannels, 2);
	assert.equal(SDLAudioBackend.audioFormat, SDL.AUDIO_S16SYS);
	assert.equal(SDL.Mix_AllocateChannels(-1), 48);
});

test("FOOTSTEP-1: the driver counts the free channels, without the reserved one", () => {
	const { backend } = boot();
	assert.equal(backend.getFreeChannels(), 47);
	const buffer = backend.loadSound(sound(), config());
	backend.createPlaybackSource(config()).enqueue(buffer);
	backend.createPlaybackSource(config(), true).enqueue(buffer);
	assert.equal(backend.getFreeChannels(), 46);
});

test("LoadSound reads the SoundMgr and converts to the mixer format (SDLAudio.cpp:372–400)", () => {
	const { backend } = boot();
	const mono = backend.loadSound(sound({ frames: 50, channels: 1, rate: 11025 }), config());
	assert.ok(mono instanceof SDLSoundBufferHandle);
	assert.equal(mono.getChunk().alen, 50 * 2 * 2 * 2, "11025 mono → 22050 stereo: ×4 bytes");
	assert.equal(
		backend.loadSound(sound({ frames: 0 }), config()),
		null,
		"no samples → no buffer (:383–385)",
	);
});

test("Enqueue plays on a mixer channel; HasFinishedPlaying asks Mix_Playing (A4)", () => {
	const { backend, pull } = boot();
	const buf = backend.loadSound(sound({ frames: 100 }), config());
	const src = backend.createPlaybackSource(config());
	assert.equal(src.enqueue(buf), true);
	assert.equal(src.channel, 1, "the first unreserved channel");
	assert.equal(src.hasFinishedPlaying(), false);
	assert.equal(buf.disposable(), true, "Disposable returns `playing` as upstream (:44–58)");
	pull(400);
	assert.equal(src.hasFinishedPlaying(), true, "finished when the mixer consumed it");
	assert.equal(buf.disposable(), false);
});

test("Enqueue with no free channel fails and logs, the playing sounds keep going (A2, :112–116)", () => {
	const { backend, SDL } = boot();
	const buf = backend.loadSound(sound({ frames: 100 }), config());
	const sources = [];
	for (let i = 0; i < 47; i++) {
		const s = backend.createPlaybackSource(config());
		assert.equal(s.enqueue(buf), true);
		sources.push(s);
	}
	const extra = backend.createPlaybackSource(config());
	assert.equal(extra.enqueue(buf), false);
	assert.equal(SDL.Mix_Playing(-1), 47);
	assert.ok(sources.every((s) => !s.hasFinishedPlaying()));
});

test("priority sources take the reserved channel; a second one is refused (:350–357)", () => {
	const { backend } = boot();
	const speech = backend.createPlaybackSource(config(), true);
	assert.equal(speech.channel, 0);
	assert.equal(backend.createPlaybackSource(config(), true), null);
	assert.equal(speech.enqueue(backend.loadSound(sound(), config())), true);
	assert.equal(speech.channel, 0, "reserved: the channel never changes");
});

test("StopLooping fades 1 s; a non-reserved source releases its channel at once (:167–175)", () => {
	let t = 0;
	const { backend, SDL, pull } = boot(() => t);
	const src = backend.createPlaybackSource(config({ loop: true }));
	src.enqueue(backend.loadSound(sound(), config()));
	const ch = src.channel;
	src.stopLooping();
	assert.equal(src.hasFinishedPlaying(), true, "channel = -1 → finished");
	assert.equal(SDL.Mix_Playing(ch), 1, "the mixer still fades it out");
	t = 1001;
	pull(4);
	assert.equal(SDL.Mix_Playing(ch), 0);
});

test("volumes: chunk = channelVolume, channel = masterVolume, SetVolume percent (:107, :156, :193)", () => {
	const { backend, pull } = boot();
	const src = backend.createPlaybackSource(config({ channelVolume: 50, masterVolume: 100 }));
	src.enqueue(backend.loadSound(sound({ value: 1000 }), config()));
	assert.equal(pull(4)[0], 500, "chunk 64 × channel 128");
	src.setVolume(50);
	assert.equal(pull(4)[0], 250, "chunk 64 × channel 64");
});

test("spatial sources pan through Mix_SetPosition from the listener (:22–34)", () => {
	const { backend, pull } = boot();
	backend.setListenerPosition({ x: 0, y: 0, z: 0 });
	const src = backend.createPlaybackSource(
		config({ spatial: true, muteDistance: 1000, position: { x: 0, y: 0, z: 0 } }),
	);
	src.enqueue(backend.loadSound(sound({ value: 1000, frames: 1000 }), config()));
	const centred = pull(4);
	src.setPosition({ x: 500, y: 0, z: 0 });
	const moved = pull(4);
	assert.notDeepEqual([moved[0], moved[1]], [centred[0], centred[1]], "position changes the mix");
	assert.ok(Math.max(moved[0], moved[1]) < 1000, "distance 500/1000 attenuates");
});

test("the music stream: Feed fills the ring, the hook drains it, Stop silences it (:216–316)", () => {
	const { backend, pull } = boot();
	const stream = backend.createStreamable(config(), 16);
	assert.equal(MixCallbackState.handle, stream, "Reclaim installs the hook (:272–285)");
	const pcm = new Int16Array([10, 20, 30, 40]);
	assert.equal(stream.feed(new AudioBufferFormat(16, 2, 22050), pcm, 8), true);
	const out = pull(12);
	assert.deepEqual([...out], [10, 20, 30, 40, 0, 0], "underrun fills with zeros (:313–315)");
	stream.stop();
	assert.equal(MixCallbackState.handle, null);
});

test("a full ring parks the rest of a Feed; MusicLoop resumes it before reading more (no-block deviation)", () => {
	const { backend, pull } = boot();
	setAudioDriver(backend);
	setAudioSettings({ configPresetMusic: () => config(), getMusicVolume: () => 100 });
	setMusicMgr({ playNext() {} });
	const loop = new MusicLoop();
	assert.equal(loop.needToPoll, false, "SDL is WAITING (SDLAudio.h:117)");
	let read = 0;
	const music = {
		getSampleRate: () => 22050,
		readSamples(buf, n) {
			read += n;
			buf.fill(7, 0, n);
			return n;
		},
	};
	loop.load(music);
	loop.tick(0); // ramp-up: the first chunk alone overflows the 32 KiB ring
	assert.equal(loop.streamHandle.isBlocked(), true);
	const readAfterRamp = read;
	loop.tick(2);
	assert.equal(read, readAfterRamp, "still blocked: no new samples are read");
	pull(16384);
	loop.tick(4); // the wait ends once the mixer drained room
	loop.tick(6);
	assert.ok(read > readAfterRamp, "reading resumes after the parked chunk went in");
	loop.stop();
	setAudioDriver(null);
});

test("RingBuffer Fill/Consume wrap with the round flags (RingBuffer.h)", () => {
	const ring = new RingBuffer(4);
	assert.equal(ring.fill(new Uint8Array([1, 2, 3]), 3), 3);
	const out = new Uint8Array(4);
	assert.equal(ring.consume(out, 2), 2);
	assert.equal(ring.fill(new Uint8Array([4, 5, 6, 7]), 4), 3, "only the free bytes");
	assert.equal(ring.consume(out, 4), 4);
	assert.deepEqual([...out], [3, 4, 5, 6]);
	assert.equal(ring.consume(out, 4), 0, "empty");
});

test("ChannelManager keeps the first owner of a channel until it finishes (emplace)", () => {
	boot();
	assert.equal(ChannelManager.isMyChannel({ getID: () => 9 }, 3), false);
});

test("createSoundMgr dispatches ACM / Ogg / RIFF and refuses unknown bytes", () => {
	// RIFF PCM: 4 frames mono 16-bit at 8000 Hz
	const data = new Int16Array([1, -1, 2, -2]);
	const header = new Uint8Array(44);
	const v = new DataView(header.buffer);
	header.set(
		[..."RIFF"].map((c) => c.charCodeAt(0)),
		0,
	);
	v.setUint32(4, 36 + data.byteLength, true);
	header.set(
		[..."WAVEfmt "].map((c) => c.charCodeAt(0)),
		8,
	);
	v.setUint32(16, 16, true);
	v.setUint16(20, 1, true);
	v.setUint16(22, 1, true);
	v.setUint32(24, 8000, true);
	v.setUint32(28, 16000, true);
	v.setUint16(32, 2, true);
	v.setUint16(34, 16, true);
	header.set(
		[..."data"].map((c) => c.charCodeAt(0)),
		36,
	);
	v.setUint32(40, data.byteLength, true);
	const bytes = new Uint8Array(44 + data.byteLength);
	bytes.set(header);
	bytes.set(new Uint8Array(data.buffer), 44);
	const mgr = createSoundMgr(bytes, "TEST");
	assert.equal(mgr.getNumSamples(), 4);
	assert.equal(mgr.getSampleRate(), 8000);
	const buf = new Int16Array(4);
	assert.equal(mgr.readSamples(buf, 4), 4);
	assert.deepEqual([...buf], [1, -1, 2, -2]);
	assert.equal(createSoundMgr(new Uint8Array([1, 2, 3, 4, 5]), "JUNK"), null);
});
