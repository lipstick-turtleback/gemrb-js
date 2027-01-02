// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: ECHO-1, carries the sounds that echo to the area's reverb, with SDL_mixer's effect
// hooks. In upstream's OpenAL driver this is the auxiliary effect slot and the send of each source
// (OpenALAudio.cpp:118–122, 653–684).

import { Reverb } from "./Reverb.js";

/** MIX_CHANNEL_POST (SDL_mixer.h): the effect runs over the finished mix. */
const MIX_CHANNEL_POST = -2;

export class EchoBus {
	/** @param {any} SDL @param {{ rate: number, channels: number }} spec the opened S16 device */
	constructor(SDL, { rate, channels }) {
		this.SDL = SDL;
		this.rate = rate;
		this.channels = channels;
		/** @type {Reverb | null} */
		this.reverb = null;
		this.room = "";
		/** The channels whose sound goes to the reverb, at most one entry for each. */
		this.sending = new Set();
		this.pass = 0;
		this.heard = false;
		this.input = new Float32Array(0);
		this.left = new Float32Array(0);
		this.right = new Float32Array(0);
		this.send = this.send.bind(this);
		SDL.Mix_RegisterEffect(MIX_CHANNEL_POST, this.mix.bind(this), null, null);
	}

	/** @param {{ decay: number, highDecay: number, delay: number, level: number } | null} room */
	setRoom(room) {
		const key = room ? JSON.stringify(room) : "";
		if (key === this.room) return; // the same kind of place: let it ring on
		this.room = key;
		this.reverb = room ? new Reverb({ rate: this.rate, ...room }) : null;
		this.input.fill(0);
		this.heard = false;
		// SOUNDTHREAD-1: the bus beside the thread's mixer does the same; a room of 20 seconds costs too much to measure there
		this.SDL.Mix_TellThread?.(
			"echo",
			"setRoom",
			room && { ...room, gain: this.reverb.level },
			true,
		);
	}

	/** Let what plays on this channel echo until it ends. */
	attach(channel) {
		if (!this.reverb || this.sending.has(channel)) return;
		const done = () => this.sending.delete(channel);
		if (this.SDL.Mix_RegisterEffect(channel, this.send, done, { pass: -1, at: 0 }))
			this.sending.add(channel);
		this.SDL.Mix_TellThread?.("echo", "attach", channel);
	}

	#reserve(frames) {
		if (this.input.length >= frames) return;
		const input = new Float32Array(frames);
		input.set(this.input);
		this.input = input;
		this.left = new Float32Array(frames);
		this.right = new Float32Array(frames);
	}

	/** The channel's effect: it changes nothing, and adds the sound to what will echo. */
	send(channel, stream, len, place) {
		if (!this.reverb) return;
		if (place.pass !== this.pass) {
			place.pass = this.pass;
			place.at = 0; // a loop calls more than once for one buffer
		}
		const { SDL, channels } = this;
		const samples = new Int16Array(stream.buffer, stream.byteOffset, len >> 1);
		const frames = Math.floor(samples.length / channels);
		this.#reserve(place.at + frames);
		// effects run before the volume (mixer.c), so it is applied here
		const volume = SDL.Mix_Volume(channel, -1) * (SDL.Mix_GetChunk(channel)?.volume ?? 0);
		const gain = volume / (SDL.MIX_MAX_VOLUME * SDL.MIX_MAX_VOLUME * channels);
		const { input } = this;
		for (let f = 0, s = 0; f < frames; f++) {
			let sum = 0;
			for (let c = 0; c < channels; c++) sum += samples[s++];
			input[place.at + f] += sum * gain;
		}
		place.at += frames;
		if (gain > 0) this.heard = true;
	}

	/** The effect over the finished mix: adds the echo. */
	mix(_channel, stream, len) {
		this.pass++;
		if (!this.reverb) return;
		const { channels } = this;
		const samples = new Int16Array(stream.buffer, stream.byteOffset, len >> 1);
		const frames = Math.floor(samples.length / channels);
		this.#reserve(frames);
		const { input, left, right } = this;
		left.fill(0);
		right.fill(0);
		const rings = this.reverb.process(this.heard ? input : null, left, right, frames);
		if (this.heard) input.fill(0);
		this.heard = false;
		if (!rings) return;
		for (let f = 0, s = 0; f < frames; f++, s += channels) {
			if (channels === 1) {
				samples[s] = clamp(samples[s] + (left[f] + right[f]) / 2);
			} else {
				samples[s] = clamp(samples[s] + left[f]);
				samples[s + 1] = clamp(samples[s + 1] + right[f]);
			}
		}
	}
}

const clamp = (sample) => Math.max(-32768, Math.min(32767, Math.round(sample)));
