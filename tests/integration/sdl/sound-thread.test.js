// SPDX-License-Identifier: GPL-2.0-or-later
// SOUNDTHREAD-1: the engine's sound driver with SDL's mixer on a thread of its own (packages/sdl/src/mixer-thread.js).

import assert from "node:assert/strict";
import test from "node:test";
import { AudioBufferFormat } from "@gemrb-js/engine/core/Audio/AudioBackend.js";
import { EchoBus } from "@gemrb-js/engine/plugins/SDLAudio/EchoBus.js";
import { SDLAudioBackend } from "@gemrb-js/engine/plugins/SDLAudio/SDLAudio.js";
import { AudioPlaybackConfig } from "@gemrb-js/formats/core/Audio/PlaybackConfig.js";
import { createSDL } from "@gemrb-js/sdl";
import { connectMixer, serveMixer } from "@gemrb-js/sdl/mixer-thread";

const SPEC = { freq: 44100, channels: 2 };
const HALL = {
	reverbData: {
		flDecayTime: 2.5,
		flDecayHFRatio: 0.5,
		flReflectionsDelay: 0.02,
		flLateReverbDelay: 0.03,
	},
	reverbDisabled: false,
	level: 0.15,
};

let current = null;
/** @param {boolean} onThread @returns the driver, and `pull(bytes)`: the next sound, of whoever mixes */
function boot(onThread) {
	current?.destructor();
	const now = () => 0;
	const SDL = createSDL({ now });
	const backend = new SDLAudioBackend(SDL);
	assert.equal(backend.init(), true);
	current = backend;
	if (!onThread)
		return { backend, pull: (size) => new Int16Array(SDL.audioDevicePull(2, size).buffer) };
	const errors = [];
	const [page, thread] = [{ inbox: [] }, { inbox: [] }];
	page.postMessage = (data) => thread.inbox.push(structuredClone(data));
	thread.postMessage = (data) => page.inbox.push(structuredClone(data));
	const mixer = serveMixer(thread, {
		...SPEC,
		now,
		effects: { echo: (S, spec) => new EchoBus(S, spec) },
	});
	const told = { finished: SDL.Mix_ThreadFinished, error: (text) => errors.push(text) };
	SDL.Mix_SetThread(connectMixer(page, SPEC, told));
	const pull = (size) => {
		for (const data of thread.inbox.splice(0)) thread.onmessage({ data });
		const stream = new Uint8Array(size);
		mixer.mix(stream);
		for (const data of page.inbox.splice(0)) page.onmessage({ data });
		assert.deepEqual(errors, []);
		return new Int16Array(stream.buffer);
	};
	return { backend, pull };
}

const config = (over = {}) =>
	Object.assign(new AudioPlaybackConfig(), { masterVolume: 100, channelVolume: 80, ...over });

test("SOUNDTHREAD-1: a sound with its echo is the same, sample for sample", () => {
	const heard = [false, true].map((onThread) => {
		const { backend, pull } = boot(onThread);
		backend.setReverbProperties(HALL);
		let left = 8000;
		const handle = backend.loadSound({
			getNumSamples: () => 8000,
			getChannels: () => 1,
			getSampleRate: () => 22050,
			readSamples(buf, count) {
				const size = Math.min(count, left);
				for (let i = 0; i < size; i++) buf[i] = 9000 * Math.sin(i / 9);
				left -= size;
				return size;
			},
		});
		backend.createPlaybackSource(config({ efx: true })).enqueue(handle);
		return Array.from({ length: 20 }, () => pull(4096));
	});
	assert.ok(
		heard[0].at(-1).some((v) => v !== 0),
		"it still echoes",
	);
	for (const [i, block] of heard[0].entries()) assert.deepEqual(heard[1][i], block, `block ${i}`);
});

test("SOUNDTHREAD-1: music lies ready for four seconds, and a slider is heard at once all the same", () => {
	const { backend, pull } = boot(true);
	const stream = backend.createStreamable(config());
	const format = new AudioBufferFormat(16, 2, 44100);
	const second = () => stream.feed(format, new Int16Array(88200).fill(8000), 176400);
	for (let i = 0; i < 4; i++) second();
	assert.equal(stream.isBlocked(), false);
	second();
	assert.equal(stream.isBlocked(), true, "the fifth second waits");
	assert.ok(pull(176400 * 3.5).every((v) => Math.abs(v - 8000) <= 1));
	assert.equal(stream.isBlocked(), false, "and goes over when there is room");
	stream.setVolume(50);
	assert.ok(Math.abs(pull(400)[0] - 4000) <= 1);
	stream.stop();
	assert.ok(pull(400).every((v) => v === 0));
	stream.reclaim();
	second();
	assert.ok(Math.abs(pull(400)[0] - 4000) <= 1, "the volume stays");
});

test("SOUNDTHREAD-1: only the stream that plays gets to the thread", () => {
	const { backend, pull } = boot(true);
	const music = backend.createStreamable(config());
	const film = backend.createStreamable(config());
	const format = new AudioBufferFormat(16, 2, 44100);
	music.feed(format, new Int16Array(2000).fill(100), 4000);
	film.feed(format, new Int16Array(2000).fill(7000), 4000);
	assert.ok(Math.abs(pull(8)[0] - 7000) <= 1);
	film.stop();
	music.reclaim();
	music.feed(format, new Int16Array(2000).fill(100), 4000);
	assert.ok(Math.abs(pull(8)[0] - 100) <= 1);
});
