// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: decodes a long sound bit by bit while it plays

/**
 * Port addition (rule 25; GRADUAL-1): upstream decodes a sound as a whole before it starts (SDLAudio.cpp:372-400). In
 * native code that is quick. Here the chant of a spell took up to 17 ms, a whole frame, and a spoken line more. So a
 * long sound is decoded a tenth of a second at a time, as the mixer comes to it. The samples are the same.
 *
 * @module plugins/SDLAudio/GradualSound
 */

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";

const PARTS_PER_SECOND = 10;
const SHORTEST_PART = 256;
const SAMPLE_BYTES = 2; // the readers give 16-bit samples

export class GradualSound {
	/**
	 * @param {object} SDL the linked library
	 * @param {{getNumSamples(): number, getChannels(): number, getSampleRate(): number,
	 *   readSamples(buf: Int16Array, n: number): number}} resource a SoundMgr
	 * @param {{format: number, channels: number, rate: number}} to the format of the audio device
	 * @param {boolean} [anyLength] whether a short sound is taken too
	 * @returns {GradualSound | null} null for a sound that is short, or that SDL cannot convert
	 */
	static open(SDL, resource, to, anyLength = false) {
		const channels = resource.getChannels();
		const rate = resource.getSampleRate();
		const part = Math.max(SHORTEST_PART, Math.ceil(rate / PARTS_PER_SECOND));
		const frames = Math.floor(resource.getNumSamples() / channels);
		if (!(frames > (anyLength ? 0 : 2 * part))) return null;
		const stream = SDL.SDL_NewAudioStream(
			SDL.AUDIO_S16SYS,
			channels,
			rate,
			to.format,
			to.channels,
			to.rate,
		);
		return stream && new GradualSound(SDL, resource, stream, to, part * channels, frames);
	}

	constructor(SDL, resource, stream, to, part, frames) {
		Object.assign(this, { SDL, resource, stream });
		const frameBytes = to.channels * (SDL.SDL_AUDIO_BITSIZE(to.format) / 8);
		/** The whole sound as the device wants it: silence until it is decoded. */
		this.buffer = new Uint8Array(
			Math.floor((frames * to.rate) / resource.getSampleRate()) * frameBytes,
		);
		this.buffer.fill(SDL.SDL_SilenceValueForFormat(to.format));
		this.ready = 0;
		this.samples = new Int16Array(part);
		this.whole = resource.getChannels();
	}

	/** Decodes up to this byte of the buffer. */
	fill(end) {
		try {
			while (this.resource && this.ready < end) this.decodePart(); // each takes a part of a sound that has an end
		} catch (error) {
			Log(LogLevel.ERROR, "SDLAudio", "Cannot decode the rest of a sound: {}", error?.message);
			this.finish();
		}
	}

	decodePart() {
		const { SDL, stream, samples } = this;
		const got = this.resource.readSamples(samples, samples.length);
		const bytes = (got - (got % this.whole)) * SAMPLE_BYTES;
		SDL.SDL_AudioStreamPut(stream, new Uint8Array(samples.buffer), bytes);
		const last = got < samples.length;
		if (last) SDL.SDL_AudioStreamFlush(stream);
		const room = this.buffer.subarray(this.ready);
		this.ready += SDL.SDL_AudioStreamGet(stream, room, room.length);
		if (last || this.ready === this.buffer.length) this.finish();
	}

	/** The sound is complete; the reader and its file can go. */
	finish() {
		this.resource = null;
		this.stream = null;
		this.samples = null;
	}
}
