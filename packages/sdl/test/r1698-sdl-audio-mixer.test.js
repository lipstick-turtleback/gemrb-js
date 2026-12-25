// r1698: SDL audio + SDL_mixer proxy laws (docs/engine/archive/audits/audit-platform-shims-2026-12-02.md A1–A8).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import {
	AUDIO_S16SYS,
	AUDIO_U8,
	createSDL,
	SDL_AudioCVT,
	SDL_AudioStreamAvailable,
	SDL_AudioStreamFlush,
	SDL_AudioStreamGet,
	SDL_AudioStreamPut,
	SDL_BuildAudioCVT,
	SDL_ConvertAudio,
	SDL_MixAudioFormat,
	SDL_NewAudioStream,
} from "../src/index.js";

/** An opened mixer on the dummy driver: 22050 Hz S16 stereo, 24 channels, 1 reserved. */
function openMixer(now = () => 0) {
	const SDL = createSDL({ now });
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_AUDIO);
	assert.equal(SDL.Mix_OpenAudio(22050, SDL.MIX_DEFAULT_FORMAT, 2, 1024), 0);
	SDL.Mix_AllocateChannels(24);
	SDL.Mix_ReserveChannels(1);
	const dev = 2; // the first SDL_OpenAudioDevice id
	const pull = (len) => new Int16Array(SDL.audioDevicePull(dev, len).buffer);
	return { SDL, pull };
}

/** A chunk of `frames` stereo frames, every sample `value`. */
function chunkOf(SDL, frames, value = 1000) {
	const pcm = new Int16Array(frames * 2).fill(value);
	return SDL.Mix_QuickLoad_RAW(new Uint8Array(pcm.buffer), pcm.byteLength);
}

test("Mix_OpenAudio needs SDL_INIT_AUDIO and reports the obtained spec (mixer.c)", () => {
	const SDL = createSDL();
	assert.equal(SDL.Mix_OpenAudio(22050, SDL.MIX_DEFAULT_FORMAT, 2, 1024), -1);
	assert.match(SDL.SDL_GetError(), /not initialized/);
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_AUDIO);
	assert.equal(SDL.Mix_OpenAudio(22050, SDL.MIX_DEFAULT_FORMAT, 2, 1024), 0);
	assert.deepEqual(SDL.Mix_QuerySpec(), {
		opened: 1,
		frequency: 22050,
		format: AUDIO_S16SYS,
		channels: 2,
	});
	assert.equal(SDL.Mix_AllocateChannels(-1), 8, "MIX_CHANNELS at open");
});

test("a host may change the rate SDL_mixer allows it to (ALLOW_FREQUENCY_CHANGE)", () => {
	let opened = null;
	const SDL = createSDL({
		audio: {
			sampleRate: 48000,
			channels: 2,
			open(spec) {
				opened = spec;
				return true;
			},
		},
	});
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_AUDIO);
	SDL.Mix_OpenAudio(22050, SDL.MIX_DEFAULT_FORMAT, 2, 1024);
	assert.equal(opened.freq, 48000);
	assert.equal(SDL.Mix_QuerySpec().frequency, 48000);
});

test("Mix_PlayChannel(-1) never steals: no free unreserved channel → -1 + error (A2)", () => {
	const { SDL } = openMixer();
	for (let i = 0; i < 23; i++) assert.equal(SDL.Mix_PlayChannel(-1, chunkOf(SDL, 100), 0), i + 1);
	assert.equal(SDL.Mix_PlayChannel(-1, chunkOf(SDL, 100), 0), -1);
	assert.equal(SDL.Mix_GetError(), "No free channels available");
	assert.equal(SDL.Mix_Playing(-1), 23, "the playing sounds are untouched");
	assert.equal(SDL.Mix_Playing(0), 0, "channel 0 is reserved: -1 never takes it");
});

test("mixing: channel × chunk volume, SDL ADJUST_VOLUME truncation, clamp", () => {
	const { SDL, pull } = openMixer();
	const a = chunkOf(SDL, 10, 1001);
	SDL.Mix_VolumeChunk(a, 64);
	const ch = SDL.Mix_PlayChannel(-1, a, 0);
	SDL.Mix_Volume(ch, 128);
	// (1001 * 64) / 128 = 500.5 → 500
	assert.equal(pull(40)[0], 500);
	const b = chunkOf(SDL, 10, 30000);
	const c = chunkOf(SDL, 10, 30000);
	SDL.Mix_PlayChannel(-1, b, 0);
	SDL.Mix_PlayChannel(-1, c, 0);
	assert.equal(pull(40)[0], 32767, "clamped to Sint16");
});

test("a non-looping chunk finishes: the finished callback runs and Mix_Playing drops", () => {
	const { SDL, pull } = openMixer();
	const finished = [];
	SDL.Mix_ChannelFinished((ch) => finished.push(ch));
	const ch = SDL.Mix_PlayChannel(-1, chunkOf(SDL, 100), 0);
	pull(200);
	assert.equal(SDL.Mix_Playing(ch), 1);
	pull(400);
	assert.equal(SDL.Mix_Playing(ch), 0);
	assert.deepEqual(finished, [ch]);
	assert.ok(SDL.Mix_GetChunk(ch), "Mix_GetChunk keeps the last chunk");
});

test("loops = -1 fills every buffer and never finishes on its own; Mix_HaltChannel stops it", () => {
	const { SDL, pull } = openMixer();
	const ch = SDL.Mix_PlayChannel(-1, chunkOf(SDL, 3, 7), -1);
	const out = pull(4096);
	assert.ok(
		out.every((v) => v === 7),
		"a full buffer of the looped chunk",
	);
	assert.equal(SDL.Mix_Playing(ch), 1);
	SDL.Mix_HaltChannel(ch);
	assert.equal(SDL.Mix_Playing(ch), 0);
});

test("playing on a busy channel calls the finished callback for the old chunk first", () => {
	const { SDL } = openMixer();
	const finished = [];
	SDL.Mix_ChannelFinished((ch) => finished.push(ch));
	SDL.Mix_PlayChannel(5, chunkOf(SDL, 100), 0);
	SDL.Mix_PlayChannel(5, chunkOf(SDL, 100), 0);
	assert.deepEqual(finished, [5]);
});

test("Mix_FadeOutChannel ramps the volume over SDL_GetTicks and halts at the end", () => {
	let t = 0;
	const { SDL, pull } = openMixer(() => t);
	const ch = SDL.Mix_PlayChannel(-1, chunkOf(SDL, 10, 1000), -1);
	assert.equal(SDL.Mix_FadeOutChannel(ch, 1000), 1);
	t = 500;
	assert.equal(pull(4)[0], 500, "half way: channel volume 64 → 1000 * 64 / 128");
	t = 1001;
	pull(4);
	assert.equal(SDL.Mix_Playing(ch), 0, "halted after fade_length");
	assert.equal(SDL.Mix_Volume(ch, -1), 128, "fade_volume_reset restored");
});

test("Mix_SetPosition stereo law: far ear by quadrant, distance scale, L/R swap past 180°", () => {
	const { SDL, pull } = openMixer();
	const ch = SDL.Mix_PlayChannel(-1, chunkOf(SDL, 10, 1000), -1);
	SDL.Mix_SetPosition(ch, 90, 0); // due east: left at 255*(0/89) → 0
	let out = pull(4);
	assert.deepEqual([out[0], out[1]], [0, 1000]);
	SDL.Mix_SetPosition(ch, 45, 0); // left = 255 - trunc(255 * 45/89) = 127
	out = pull(4);
	assert.equal(out[0], Math.trunc(Math.fround(1000 * Math.fround(127 / 255))));
	assert.equal(out[1], 1000);
	SDL.Mix_SetPosition(ch, 270, 128); // right = 255 - 255 = 0, then swapped; distance 127/255
	out = pull(4);
	const d = Math.fround(127 / 255);
	assert.deepEqual([out[0], out[1]], [0, Math.trunc(Math.fround(1000 * d))]);
	SDL.Mix_SetPosition(ch, 0, 0); // no positioning → effect removed
	out = pull(4);
	assert.deepEqual([out[0], out[1]], [1000, 1000]);
});

test("a finished channel loses its position effect (_Mix_remove_all_effects)", () => {
	const { SDL, pull } = openMixer();
	const ch = SDL.Mix_PlayChannel(-1, chunkOf(SDL, 1, 1000), 0);
	SDL.Mix_SetPosition(ch, 90, 0);
	pull(8);
	SDL.Mix_PlayChannel(ch, chunkOf(SDL, 1, 1000), 0);
	const out = pull(4);
	assert.deepEqual([out[0], out[1]], [1000, 1000]);
});

test("Mix_HookMusic runs before the channels and ignores Mix_PauseMusic (music.c)", () => {
	const { SDL, pull } = openMixer();
	let calls = 0;
	SDL.Mix_HookMusic((_u, stream, len) => {
		calls++;
		new Int16Array(stream.buffer, stream.byteOffset, len / 2).fill(100);
	}, null);
	SDL.Mix_PlayChannel(-1, chunkOf(SDL, 10, 5), 0);
	assert.equal(pull(4)[0], 105);
	SDL.Mix_PauseMusic();
	assert.equal(SDL.Mix_PausedMusic(), 1);
	pull(4);
	assert.equal(calls, 2, "the hook still runs while paused");
});

test("checkchunkintegral trims a chunk to whole frames and refuses an empty one", () => {
	const { SDL } = openMixer();
	const c = SDL.Mix_QuickLoad_RAW(new Uint8Array(7), 7);
	assert.equal(SDL.Mix_PlayChannel(-1, c, 0), 1);
	assert.equal(c.alen, 4);
	const empty = SDL.Mix_QuickLoad_RAW(new Uint8Array(3), 3);
	assert.equal(SDL.Mix_PlayChannel(-1, empty, 0), -1);
	assert.match(SDL.Mix_GetError(), /bad frame/);
});

test("SDL_BuildAudioCVT: no conversion → 0; mono 11025 → stereo 22050 doubles twice", () => {
	const same = new SDL_AudioCVT();
	assert.equal(SDL_BuildAudioCVT(same, AUDIO_S16SYS, 2, 22050, AUDIO_S16SYS, 2, 22050), 0);
	assert.equal(same.len_mult, 1);
	assert.equal(same.len_ratio, 1);
	const cvt = new SDL_AudioCVT();
	assert.equal(SDL_BuildAudioCVT(cvt, AUDIO_S16SYS, 1, 11025, AUDIO_S16SYS, 2, 22050), 1);
	assert.equal(cvt.len_ratio, 4);
	assert.ok(cvt.len_mult >= 4);
	const pcm = new Int16Array([1000, 2000, 3000, 4000]);
	cvt.buf = new Uint8Array(pcm.byteLength * cvt.len_mult);
	cvt.buf.set(new Uint8Array(pcm.buffer));
	cvt.len = pcm.byteLength;
	assert.equal(SDL_ConvertAudio(cvt), 0);
	assert.equal(cvt.len_cvt, 32);
	const out = new Int16Array(cvt.buf.buffer, 0, 16);
	assert.ok(Math.abs(out[0] - 1000) < 80, "the first sample, a little smoothed");
	assert.equal(out[0], out[1], "both sides alike");
	assert.equal(
		SDL_BuildAudioCVT(new SDL_AudioCVT(), AUDIO_S16SYS, 0, 22050, AUDIO_S16SYS, 2, 22050),
		-1,
	);
});

test("SDL_MixAudioFormat U8 mixes around the 0x80 midpoint and volume 0 is a no-op", () => {
	const dst = new Uint8Array([0x80, 0x80]);
	SDL_MixAudioFormat(dst, new Uint8Array([0xc0, 0x40]), AUDIO_U8, 2, 128);
	assert.deepEqual([...dst], [0xc0, 0x40]);
	SDL_MixAudioFormat(dst, new Uint8Array([0xff, 0xff]), AUDIO_U8, 2, 0);
	assert.deepEqual([...dst], [0xc0, 0x40]);
});

test("a paused device produces silence without running the callback", () => {
	const { SDL, pull } = openMixer();
	SDL.Mix_PlayChannel(-1, chunkOf(SDL, 10, 1000), -1);
	SDL.SDL_PauseAudioDevice(2, 1);
	assert.ok(pull(16).every((v) => v === 0));
	SDL.SDL_PauseAudioDevice(2, 0);
	assert.equal(pull(4)[0], 1000);
});

test("effects run on a copy of the channel, and those on the post channel over the mix (mixer.c)", () => {
	const { SDL, pull } = openMixer();
	const chunk = chunkOf(SDL, 4);
	const seen = [];
	const double = (channel, stream, len, arg) => {
		seen.push([channel, len, arg]);
		const samples = new Int16Array(stream.buffer, stream.byteOffset, len >> 1);
		for (let i = 0; i < samples.length; i++) samples[i] *= 2;
	};
	const add = (channel, stream, len) => {
		seen.push([channel, len]);
		new Int16Array(stream.buffer, stream.byteOffset, len >> 1).forEach((v, i, all) => {
			all[i] = v + 1;
		});
	};
	const done = [];
	SDL.Mix_PlayChannel(3, chunk, 0);
	assert.equal(
		SDL.Mix_RegisterEffect(3, double, (...args) => done.push(args), "arg"),
		1,
	);
	assert.equal(SDL.Mix_RegisterEffect(SDL.MIX_CHANNEL_POST ?? -2, add, null, null), 1);
	assert.deepEqual([...pull(24)], [...Array(8).fill(2001), ...Array(4).fill(1)]);
	assert.deepEqual(seen, [
		[3, 16, "arg"],
		[-2, 24],
	]);
	assert.deepEqual(done, [[3, "arg"]], "a finished channel drops its effects");
	assert.equal(new Int16Array(chunk.abuf.buffer)[0], 1000, "the chunk itself is untouched");
});

test("Mix_UnregisterEffect and its refusals set SDL's error (mixer.c)", () => {
	const { SDL } = openMixer();
	const nothing = () => {};
	assert.equal(SDL.Mix_RegisterEffect(99, nothing, null, null), 0);
	assert.match(SDL.SDL_GetError(), /Invalid channel/);
	assert.equal(SDL.Mix_UnregisterEffect(1, nothing), 0);
	assert.match(SDL.SDL_GetError(), /No such effect/);
	let done = 0;
	SDL.Mix_RegisterEffect(1, nothing, () => done++, null);
	assert.equal(SDL.Mix_UnregisterEffect(1, nothing), 1);
	SDL.Mix_RegisterEffect(1, nothing, () => done++, null);
	assert.equal(SDL.Mix_UnregisterAllEffects(1), 1);
	assert.equal(done, 2);
});

test("RESAMPLE-1: a tone keeps its height and loudness, and no other tone comes with it", () => {
	const rms = (v) => Math.sqrt(v.reduce((sum, x) => sum + x * x, 0) / v.length);
	const convert = (from, to, hz) => {
		const pcm = Int16Array.from({ length: from }, (_, i) =>
			Math.round(12000 * Math.sin((2 * Math.PI * hz * i) / from)),
		);
		const stream = SDL_NewAudioStream(AUDIO_S16SYS, 1, from, AUDIO_S16SYS, 1, to);
		SDL_AudioStreamPut(stream, new Uint8Array(pcm.buffer), pcm.byteLength);
		SDL_AudioStreamFlush(stream);
		const out = new Int16Array(to);
		assert.equal(SDL_AudioStreamAvailable(stream), to * 2);
		SDL_AudioStreamGet(stream, new Uint8Array(out.buffer), to * 2);
		return out;
	};
	for (const [from, to, hz] of [
		[22050, 44100, 7000],
		[24000, 44100, 9000],
		[48000, 44100, 9000],
		[44100, 22050, 7000],
	]) {
		const out = convert(from, to, hz);
		// what is left after the best sine of this height is taken away
		let [a, b] = [0, 0];
		const angle = (i) => (2 * Math.PI * hz * i) / to;
		out.forEach((v, i) => {
			a += (2 * v * Math.sin(angle(i))) / to;
			b += (2 * v * Math.cos(angle(i))) / to;
		});
		const other = rms([...out].map((v, i) => v - a * Math.sin(angle(i)) - b * Math.cos(angle(i))));
		assert.ok(Math.abs(Math.hypot(a, b) - 12000) < 130, `${from} to ${to}: ${Math.hypot(a, b)}`);
		assert.ok(other < 60, `${from} to ${to}: ${other} of other tones`); // linear steps: over 1000
	}
	// a tone the lower rate cannot carry is gone, it does not come back as a lower one
	assert.ok(rms([...convert(44100, 22050, 15000)].slice(100, -100)) < 60);
});

test("RESAMPLE-1: a stream in pieces gives the same as the whole, and refuses half a frame", () => {
	const pcm = Int16Array.from({ length: 9000 }, (_, i) =>
		Math.round(9000 * Math.sin(i * i * 1e-4)),
	);
	const run = (cuts) => {
		const stream = SDL_NewAudioStream(AUDIO_S16SYS, 2, 24000, AUDIO_S16SYS, 2, 44100);
		const bytes = new Uint8Array(pcm.buffer);
		let at = 0;
		const out = [];
		const fetch = () => {
			const part = new Uint8Array(SDL_AudioStreamAvailable(stream));
			SDL_AudioStreamGet(stream, part, part.length);
			out.push(...part);
		};
		for (const frames of cuts) {
			const len = Math.min(frames * 4, bytes.length - at);
			SDL_AudioStreamPut(stream, bytes.subarray(at), len);
			at += len;
			fetch();
		}
		SDL_AudioStreamFlush(stream);
		fetch();
		return out;
	};
	const whole = run([4500]);
	assert.equal(whole.length, Math.floor((4500 * 441) / 240) * 4);
	assert.deepEqual(run([1, 3, 700, 5, 2000, 40, 4000]), whole);
	const stream = SDL_NewAudioStream(AUDIO_S16SYS, 2, 24000, AUDIO_S16SYS, 2, 44100);
	assert.equal(SDL_AudioStreamPut(stream, new Uint8Array(6), 6), -1);
	assert.equal(SDL_NewAudioStream(AUDIO_S16SYS, 0, 24000, AUDIO_S16SYS, 2, 44100), null);
});
