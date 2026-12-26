// SPDX-License-Identifier: GPL-2.0-or-later
// ECHO-1: areas echo (plugins/SDLAudio/Reverb.js, EchoBus.js, MapReverb.js).

import assert from "node:assert/strict";
import test from "node:test";
import { Table } from "@gemrb-js/engine";
import { MapReverb } from "@gemrb-js/engine/core/MapReverb.js";
import { Reverb } from "@gemrb-js/engine/plugins/SDLAudio/Reverb.js";
import { SDLAudioBackend } from "@gemrb-js/engine/plugins/SDLAudio/SDLAudio.js";
import { AudioPlaybackConfig } from "@gemrb-js/formats/core/Audio/PlaybackConfig.js";
import { createSDL } from "@gemrb-js/sdl";

const RATE = 44100;
const DEV = 2; // the mixer's device id on the dummy driver
const HALL = { reverbData: roomData(2.5), reverbDisabled: false, level: 0.15 };

function roomData(decay) {
	return {
		flDecayTime: decay,
		flDecayHFRatio: 0.5,
		flReflectionsDelay: 0.02,
		flLateReverbDelay: 0.03,
	};
}

/** Seconds in which a click's echo falls by 60 dB, from its fall between -5 and -25 dB. */
function decayOf(room) {
	const count = Math.ceil((room.decay + 1) * RATE);
	const input = new Float32Array(count);
	const left = new Float32Array(count);
	input[0] = 1;
	new Reverb({ rate: RATE, ...room }).process(input, left, new Float32Array(count), count);
	const rest = new Float64Array(count + 1);
	for (let i = count - 1; i >= 0; i--) rest[i] = rest[i + 1] + left[i] ** 2;
	const at = (db) => rest.findIndex((energy) => energy < rest[0] * 10 ** (db / 10));
	return ((at(-25) - at(-5)) / RATE) * 3;
}

test("ECHO-1: the echo falls by 60 dB in the decay time, and high tones shorten it", () => {
	for (const decay of [1.5, 2.5, 5]) {
		const measured = decayOf({ decay, level: 0.1 });
		assert.ok(Math.abs(measured - decay) < decay * 0.1, `${decay} s, measured ${measured}`);
	}
	assert.ok(decayOf({ decay: 2.5, highDecay: 0.3, level: 0.1 }) < 2.3);
});

test("ECHO-1: a lasting sound echoes at the level asked for", () => {
	for (const decay of [0.5, 2.5]) {
		const count = RATE * 6;
		const noise = new Float32Array(count);
		let seed = 1;
		for (let i = 0; i < count; i++) {
			seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
			noise[i] = seed / 2 ** 31 - 1;
		}
		const left = new Float32Array(count);
		new Reverb({ rate: RATE, decay, level: 0.15 }).process(
			noise,
			left,
			new Float32Array(count),
			count,
		);
		const loud = (all) => Math.sqrt(all.subarray(count / 2).reduce((sum, v) => sum + v * v, 0));
		const level = loud(left) / loud(noise);
		assert.ok(Math.abs(level - 0.15) < 0.03, `decay ${decay}: ${level}`);
	}
});

test("ECHO-1: the echo ends, also with the longest decay (rule 21)", () => {
	const room = new Reverb({ rate: RATE, decay: 99, highDecay: 9, level: 1 });
	const block = new Float32Array(4096).fill(1);
	const left = new Float32Array(4096);
	const right = new Float32Array(4096);
	room.process(block, left, right, 4096);
	let blocks = 0;
	while (room.process(null, left, right, 4096)) assert.ok(++blocks < (21 * RATE) / 4096);
	assert.ok(left.every(Number.isFinite));
	left.fill(0);
	assert.equal(room.process(null, left, right, 4096), false, "and then costs nothing");
	assert.ok(left.every((v) => v === 0));
});

let current = null;
function boot() {
	current?.destructor();
	const SDL = createSDL({ now: () => 0 });
	const backend = new SDLAudioBackend(SDL);
	assert.equal(backend.init(), true);
	current = backend;
	const pull = (frames) => new Int16Array(SDL.audioDevicePull(DEV, frames * 4).buffer);
	return { SDL, backend, pull };
}

function play(backend, over) {
	const pcm = Int16Array.from({ length: 2000 }, (_, i) => (i & 32 ? 8000 : -8000));
	const buffer = backend.loadSound(
		{
			getNumSamples: () => pcm.length,
			getChannels: () => 2,
			getSampleRate: () => RATE,
			readSamples: (out) => {
				out.set(pcm);
				return pcm.length;
			},
		},
		null,
	);
	const source = backend.createPlaybackSource(Object.assign(new AudioPlaybackConfig(), over));
	assert.equal(source.enqueue(buffer), true);
	return source;
}

/** The loudest sample after the sound itself (1000 frames) has ended. */
function tailOf({ backend, pull }, properties, over) {
	backend.setReverbProperties(properties);
	play(backend, over);
	pull(1024);
	return pull(8192).reduce((most, v) => Math.max(most, Math.abs(v)), 0);
}

test("ECHO-1: only sounds of the area echo, and only where the area does", () => {
	assert.ok(tailOf(boot(), HALL, { efx: true }) > 50, "a sound in a hall rings on");
	assert.equal(tailOf(boot(), HALL, { efx: false }), 0, "a button does not");
	assert.equal(tailOf(boot(), { ...HALL, reverbDisabled: true }, { efx: true }), 0);
	assert.equal(tailOf(boot(), { ...HALL, level: 0 }, { efx: true }), 0);
	assert.equal(tailOf(boot(), undefined, { efx: true }), 0);
});

test("ECHO-1: the echo follows the volume, and leaves the sound itself as it is", () => {
	const full = tailOf(boot(), HALL, { efx: true });
	const half = tailOf(boot(), HALL, { efx: true, masterVolume: 50 });
	assert.ok(Math.abs(half / full - 0.5) < 0.05, `${half} of ${full}`);
	const first = (properties) => {
		const { backend, pull } = boot();
		backend.setReverbProperties(properties);
		play(backend, { efx: true });
		return [...pull(256)];
	};
	assert.deepEqual(first(HALL), first(undefined), "before the first echo comes back");
});

test("ECHO-1: moving the listener does not add a second send", () => {
	const { SDL, backend, pull } = boot();
	let sends = 0;
	const register = SDL.Mix_RegisterEffect;
	SDL.Mix_RegisterEffect = (...args) => {
		sends++;
		return register(...args);
	};
	backend.setReverbProperties(HALL);
	const source = play(backend, { efx: true });
	for (let x = 0; x < 20; x++) backend.setListenerPosition({ x, y: 0, z: 0 });
	assert.equal(sends, 1);
	pull(2048);
	assert.equal(source.hasFinishedPlaying(), true);
	assert.equal(SDLAudioBackend.echo.sending.size, 0, "a finished channel is let go");
});

test("ECHO-1: a profile gives the level and the damping, and stone rooms echo", () => {
	const table = new Table(
		[
			"2DA V1.0",
			"0",
			"ENVIRONMENT VOLUME DECAY DAMPING REVERB_LEVEL",
			"NO_REVERB GENERIC 0.0 0.0 0.0 0.0",
			"OUTSIDE CITY 0.0 0.0 0.00 0.0",
			"DUNGEON AUDITORIUM 0.15 2.5 0.50 1.0",
			"Med_Stone_Rm STONEROOM 1.00 1.5 0.89 1.0",
		].join("\n"),
	);
	const of = (id) => new MapReverb(0, id, { loadTable: () => table }).properties;
	assert.equal(of(1).level, 0, "outdoors is dry");
	assert.equal(of(2).level, 0.15);
	assert.equal(of(2).reverbData.flDecayHFRatio, 0.5);
	const stone = of(3);
	assert.equal(stone.reverbDisabled, false);
	assert.equal(stone.level, 0.15, "1.00 would drown the sounds");
	assert.equal(stone.reverbData.flDecayHFRatio, 0.89);
});
