// The sound thread of a page (an AudioWorklet): SDL_mixer's audio callback runs here (mixer-thread.js). A script of its own, which
// calls `registerMixer` and is handed to `createSDLAudio` by its address (`thread`).
// SPDX-License-Identifier: Zlib

import { serveMixer } from "../mixer-thread.js";

export const MIXER_NAME = "sdl-mixer";
/** The mixer makes so many frames at once, four times what the browser asks for: 12 ms. */
const BLOCK = 512;
const CHANNELS = 2;

/** @param {Parameters<typeof serveMixer>[1]["effects"]} [effects] what the program adds to the mixer */
export function registerMixer(effects) {
	const { AudioWorkletProcessor, registerProcessor, sampleRate } = globalThis; // of the sound thread
	class Mixer extends AudioWorkletProcessor {
		constructor() {
			super();
			this.mixer = serveMixer(this.port, {
				freq: sampleRate,
				channels: CHANNELS,
				now: () => globalThis.currentTime * 1000,
				effects,
			});
			this.bytes = new Uint8Array(BLOCK * CHANNELS * 2);
			this.samples = new Int16Array(this.bytes.buffer);
			this.at = BLOCK;
		}

		process(_inputs, [output]) {
			const frames = output[0].length;
			for (let f = 0; f < frames; f++) {
				if (this.at === BLOCK) {
					this.mixer.mix(this.bytes);
					this.at = 0;
				}
				for (let c = 0; c < CHANNELS; c++)
					output[c][f] = this.samples[this.at * CHANNELS + c] / 32768;
				this.at++;
			}
			return !this.mixer.closed();
		}
	}
	registerProcessor(MIXER_NAME, Mixer);
}
