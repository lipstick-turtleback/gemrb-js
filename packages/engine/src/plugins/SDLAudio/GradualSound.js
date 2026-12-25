// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: decodes a long sound bit by bit while it plays

/**
 * Port addition (rule 25; GRADUAL-1): upstream decodes a sound as a whole before it starts (SDLAudio.cpp:372-400). In
 * native code that is quick. Here the chant of a spell took up to 17 ms, a whole frame, and a spoken line more. So a
 * long sound is decoded a tenth of a second at a time, as the mixer comes to it. The samples are the same.
 *
 * @module plugins/SDLAudio/GradualSound
 */

import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";

const PARTS_PER_SECOND = 10;
const SAMPLE_BYTES = 2; // the readers give 16-bit samples

const gcd = (a, b) => {
	let [x, y] = [a, b];
	while (y) [x, y] = [y, x % y]; // Euclid: y falls each time
	return x;
};

export class GradualSound {
	/**
	 * @param {object} SDL the linked library
	 * @param {{getNumSamples(): number, getChannels(): number, getSampleRate(): number,
	 *   readSamples(buf: Int16Array, n: number): number}} resource a SoundMgr
	 * @param {{format: number, channels: number, rate: number}} to the format of the audio device
	 * @returns {GradualSound | null} null for a sound that is short, or that SDL cannot convert
	 */
	static open(SDL, resource, to) {
		const channels = resource.getChannels();
		const rate = resource.getSampleRate();
		if (!(channels > 0) || !(rate > 0) || !(to.rate > 0)) return null;
		const cvt = new SDL.SDL_AudioCVT();
		if (
			SDL.SDL_BuildAudioCVT(
				cvt,
				SDL.AUDIO_S16SYS,
				channels,
				rate,
				to.format,
				to.channels,
				to.rate,
			) < 0
		)
			return null;
		// Only where both rates have a whole sample can a part end and the next begin without a jump.
		const unit = rate / gcd(rate, to.rate);
		const part = Math.ceil(rate / PARTS_PER_SECOND / unit) * unit;
		const frames = Math.floor(resource.getNumSamples() / channels);
		if (frames <= 2 * (part + unit)) return null;
		return new GradualSound(SDL, resource, to, cvt, { channels, rate, unit, part, frames });
	}

	constructor(SDL, resource, to, cvt, shape) {
		Object.assign(this, { SDL, resource, to, cvt }, shape);
		this.frameBytes = to.channels * (SDL.SDL_AUDIO_BITSIZE(to.format) / 8);
		/** The whole sound as the device wants it: silence until it is decoded. */
		this.buffer = new Uint8Array(
			Math.floor((shape.frames * to.rate) / shape.rate) * this.frameBytes,
		);
		this.buffer.fill(SDL.SDL_SilenceValueForFormat(to.format));
		this.ready = 0;
		this.scratch = new Uint8Array(
			(shape.part + shape.unit) * shape.channels * SAMPLE_BYTES * cvt.len_mult,
		);
		this.samples = new Int16Array(this.scratch.buffer);
		/** What has been read beyond the last part: the first sample of the next is needed to come to it smoothly. */
		this.kept = new Int16Array(0);
	}

	/** Decodes up to this byte of the buffer. */
	fill(end) {
		try {
			while (this.resource && this.ready < end) this.decodePart(); // each part adds to `ready`, or it is the last
		} catch (error) {
			Log(LogLevel.ERROR, "SDLAudio", "Cannot decode the rest of a sound: {}", error?.message);
			this.finish();
		}
	}

	decodePart() {
		const { samples, kept, channels } = this;
		samples.set(kept);
		const want = (this.part + this.unit) * channels - kept.length;
		const got = this.resource.readSamples(samples.subarray(kept.length, kept.length + want), want);
		const last = got < want;
		const have = kept.length + got;
		if (!last) this.kept = samples.slice(this.part * channels, have);
		this.cvt.buf = this.scratch;
		this.cvt.len = have * SAMPLE_BYTES;
		this.SDL.SDL_ConvertAudio(this.cvt);
		const size = last
			? this.cvt.len_cvt
			: Math.round((this.part * this.to.rate) / this.rate) * this.frameBytes;
		const room = this.buffer.length - this.ready;
		this.buffer.set(this.scratch.subarray(0, Math.min(size, room)), this.ready);
		this.ready += Math.min(size, room);
		if (last || size >= room) this.finish();
	}

	/** The sound is complete; the reader and its file can go. */
	finish() {
		this.resource = null;
		this.scratch = null;
		this.samples = null;
		this.kept = null;
	}
}
