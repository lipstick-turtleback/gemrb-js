// r1698: the literal plugins/SDLAudio port over @gemrb-js/sdl (docs/engine/archive/audits/audit-platform-shims-2026-12-02.md).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { createSoundMgr } from "@gemrb-js/engine/boot.js";
import { AudioBufferFormat } from "@gemrb-js/engine/core/Audio/AudioBackend.js";
import { MusicLoop } from "@gemrb-js/engine/core/Audio/MusicLoop.js";
import { setAudioDriver, setAudioSettings, setMusicMgr } from "@gemrb-js/engine/core/Interface.js";
import { ChannelManager } from "@gemrb-js/engine/plugins/SDLAudio/ChannelManager.js";
import { GradualSound } from "@gemrb-js/engine/plugins/SDLAudio/GradualSound.js";
import { RingBuffer } from "@gemrb-js/engine/plugins/SDLAudio/RingBuffer.js";
import {
	MixCallbackState,
	SDLAudioBackend,
	SDLSoundBufferHandle,
} from "@gemrb-js/engine/plugins/SDLAudio/SDLAudio.js";
import { AudioPlaybackConfig } from "@gemrb-js/formats/core/Audio/PlaybackConfig.js";
import { createSDL } from "@gemrb-js/sdl";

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
function sound({ frames = 100, channels = 2, rate = 44100, value = 1000 } = {}) {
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

test("Init opens SDL_mixer at 44100 Hz S16 stereo with 1 channel reserved, and 48 for a full fight (SDLAudio.cpp:335–349, CHANNELS-1, MIXRATE-1)", () => {
	const { SDL } = boot();
	assert.equal(SDLAudioBackend.audioRate, 44100);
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

test("LoadSound reads the SoundMgr and converts to the mixer format (SDLAudio.cpp:375–403)", () => {
	const { backend } = boot();
	const mono = backend.loadSound(sound({ frames: 50, channels: 1, rate: 11025 }), config());
	assert.ok(mono instanceof SDLSoundBufferHandle);
	assert.equal(mono.getChunk().alen, 50 * 2 * 2 * 4, "11025 mono → 44100 stereo: ×8 bytes");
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
	assert.equal(stream.feed(new AudioBufferFormat(16, 2, 44100), pcm, 8), true);
	const out = pull(12);
	assert.deepEqual(
		[...out].map((v, i) => (i < 4 ? Math.ceil(v / 10) * 10 : v)),
		[10, 20, 30, 40, 0, 0],
		"underrun fills with zeros (:313–315)",
	);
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
	loop.tick(0); // ramp-up: the first chunk alone overflows the 64 KiB ring
	assert.equal(loop.streamHandle.isBlocked(), true);
	const readAfterRamp = read;
	loop.tick(2);
	assert.equal(read, readAfterRamp, "still blocked: no new samples are read");
	pull(32768);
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

test("GRADUAL-1: a long sound is decoded as it plays, and comes out the same", () => {
	const { SDL } = boot();
	const wave = (frames, channels) =>
		Int16Array.from({ length: frames * channels }, (_, i) =>
			Math.round(9000 * Math.sin(i * i * 1e-5)),
		);
	for (const [rate, channels, to] of [
		[22050, 1, 44100],
		[22050, 2, 48000],
		[11025, 1, 48000],
		[44100, 2, 44100],
		[44100, 2, 22050],
	]) {
		const data = wave(rate * 2 + 77, channels);
		const reader = () => {
			let at = 0;
			return {
				getNumSamples: () => data.length,
				getChannels: () => channels,
				getSampleRate: () => rate,
				readSamples(buf, n) {
					const part = data.subarray(at, at + n);
					buf.set(part);
					at += part.length;
					return part.length;
				},
				at: () => at,
			};
		};
		const cvt = new SDL.SDL_AudioCVT();
		SDL.SDL_BuildAudioCVT(cvt, SDL.AUDIO_S16SYS, channels, rate, SDL.AUDIO_S16SYS, 2, to);
		cvt.buf = new Uint8Array(data.length * 2 * cvt.len_mult);
		cvt.buf.set(new Uint8Array(data.buffer));
		cvt.len = data.length * 2;
		SDL.SDL_ConvertAudio(cvt);
		const whole = new Int16Array(cvt.buf.buffer, 0, cvt.len_cvt / 2);

		const source = reader();
		const gradual = GradualSound.open(SDL, source, {
			format: SDL.AUDIO_S16SYS,
			channels: 2,
			rate: to,
		});
		gradual.fill(1);
		assert.ok(source.at() < data.length / 8, "only its beginning at first");
		assert.equal(gradual.buffer.length, cvt.len_cvt);
		gradual.fill(gradual.buffer.length);
		assert.equal(gradual.resource, null, "the reader is let go");
		const parts = new Int16Array(gradual.buffer.buffer);
		let off = 0;
		for (let i = 0; i < whole.length; i++) off = Math.max(off, Math.abs(whole[i] - parts[i]));
		assert.ok(off <= 1, `${rate} to ${to}: ${off}`);
	}
});

test("GRADUAL-1: a reader that ends early or fails leaves silence, and a short sound is decoded at once", () => {
	const { SDL } = boot();
	const to = { format: SDL.AUDIO_S16SYS, channels: 2, rate: 44100 };
	const reader = (readSamples, samples = 44100) => ({
		getNumSamples: () => samples,
		getChannels: () => 1,
		getSampleRate: () => 22050,
		readSamples,
	});
	let calls = 0;
	const early = GradualSound.open(
		SDL,
		reader((buf, n) => (calls++ ? 0 : (buf.fill(500), n))),
		to,
	);
	early.fill(early.buffer.length);
	assert.equal(early.resource, null);
	const heard = new Int16Array(early.buffer.buffer);
	assert.deepEqual([heard[0] >= 499, heard.at(-1)], [true, 0]);
	const broken = GradualSound.open(
		SDL,
		reader(() => {
			throw new Error("bad packet");
		}),
		to,
	);
	broken.fill(broken.buffer.length);
	assert.deepEqual([broken.resource, broken.ready], [null, 0]);
	assert.equal(
		GradualSound.open(
			SDL,
			reader(() => 0, 3000),
			to,
		),
		null,
	);
});

test("MUSICSPEED-1: music plays at the rate it was made for, and its chunks have no seam", () => {
	for (const rate of [22050, 44100, 48000]) {
		const { backend, pull } = boot();
		const stream = backend.createStreamable(config(), 65536);
		const format = new AudioBufferFormat(16, 2, rate);
		const tone = (from, frames) =>
			Int16Array.from({ length: frames * 2 }, (_, i) =>
				Math.round(10000 * Math.sin((2 * Math.PI * 441 * (from + (i >> 1))) / rate)),
			);
		const chunk = Math.round(rate / 40);
		for (let n = 0; n < 8; n++) stream.feed(format, tone(n * chunk, chunk), chunk * 4);
		const out = pull(4 * 8000);
		let [rises, jump] = [0, 0];
		for (let f = 100; f < 7999; f++) {
			if (out[f * 2] < 0 && out[f * 2 + 2] >= 0) rises++;
			jump = Math.max(jump, Math.abs(out[f * 2 + 2] - out[f * 2]));
		}
		assert.ok(Math.abs(rises - 79) <= 1, `${rate}: ${rises} waves of 100 samples each in 7900`);
		assert.ok(jump < 640, `${rate}: the steepest step of the wave is 628, here ${jump}`);
		stream.stop();
	}
});

test("MUSICSPEED-1: the next piece may have another rate; the end of the one before is not lost", () => {
	const { backend, pull } = boot();
	const stream = backend.createStreamable(config(), 65536);
	const even = (frames) => new Int16Array(frames * 2).fill(3000);
	stream.feed(new AudioBufferFormat(16, 2, 22050), even(500), 2000);
	stream.feed(new AudioBufferFormat(16, 2, 44100), even(500), 2000);
	const out = pull(4 * 1600);
	const heard = out.findIndex((v) => v < 2990) >> 1;
	assert.equal(heard, 1500);
});

test("FILMGAP-1: a film's pieces wait in line for the ring, and none of their sound is lost", () => {
	const { backend, pull } = boot();
	const stream = backend.createStreamable(config());
	const format = new AudioBufferFormat(16, 2, 44100);
	let made = 0; // each frame has its own number, so a lost or a repeated one shows
	const piece = (frames) => {
		const samples = Int16Array.from({ length: frames * 2 }, (_, i) => 1 + made + (i >> 1));
		made += frames;
		assert.equal(stream.feed(format, samples, frames * 4), true);
	};
	// A Bink film starts with 0.8 seconds, more than the ring holds, and goes on with a piece for a picture or two.
	piece(24000);
	assert.ok(stream.isBlocked());
	const heard = [];
	for (let n = 0; n < 8; n++) {
		piece(1000);
		for (const [i, v] of pull(4 * 1000).entries()) if (i % 2 === 0) heard.push(v);
	}
	while (heard.length < made)
		for (const [i, v] of pull(4 * 1000).entries()) if (i % 2 === 0) heard.push(v);
	const wrong = heard.findIndex((v, i) => Math.abs(v - i) > 1);
	assert.equal(
		wrong,
		-1,
		`frame ${wrong} of ${heard.length}: ${heard.slice(Math.max(0, wrong - 2), wrong + 6)}`,
	);
	assert.equal(stream.isBlocked(), false);
	// Nobody plays it: the line has an end.
	let taken = 0;
	while (taken < 1000 && stream.feed(format, new Int16Array(88200), 88200 * 2)) taken++;
	assert.ok(taken < 15, `${taken} seconds wait`);
});

test("AMBIPITCH-1: a pitch changes the speed of the sounds that follow, and leaves the original alone", () => {
	const crossings = (samples) => {
		let n = 0;
		for (let i = 2; i < samples.length; i += 2) if (samples[i - 2] < 0 && samples[i] >= 0) n++;
		return n;
	};
	for (const seconds of [0.1, 1]) {
		const { backend, pull } = boot();
		const frames = 44100 * seconds;
		const tone = Int16Array.from({ length: frames }, (_, i) =>
			Math.round(9000 * Math.sin((2 * Math.PI * 1000 * (i + 0.5)) / 44100)),
		);
		let at = 0;
		const handle = backend.loadSound({
			getNumSamples: () => frames,
			getChannels: () => 1,
			getSampleRate: () => 44100,
			readSamples(buf, n) {
				const part = tone.subarray(at, at + n);
				buf.set(part);
				at += part.length;
				return part.length;
			},
		});
		const lasts = (pitch) => {
			const source = backend.createPlaybackSource({ masterVolume: 100, channelVolume: 100 });
			source.setPitch(pitch);
			assert.equal(source.enqueue(handle), true);
			const out = pull(4 * 44100 * 2);
			const end = out.findLastIndex((v) => v !== 0) + 1;
			return [end / 2 / 44100 / seconds, crossings(out) / seconds];
		};
		for (const pitch of [125, 80, 100]) {
			const [length, waves] = lasts(pitch);
			assert.ok(Math.abs(length - 100 / pitch) < 0.01, `${pitch}%: ${length} of its length`);
			assert.ok(Math.abs(waves - 1000) <= 10, `${pitch}%: every wave is there, ${waves}`);
		}
	}
});
