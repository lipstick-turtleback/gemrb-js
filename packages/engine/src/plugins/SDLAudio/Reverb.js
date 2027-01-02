// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: ECHO-1, the echo of an area. Upstream has it in its OpenAL driver only, where the
// library computes it (OpenALAudio.cpp:656–688); its SDL driver, which this port runs, has none.
//
// A feedback delay network: the sound goes through a delay and two all-pass stages into eight delay
// lines that feed each other. Every line loses what makes the whole fall by 60 dB in the decay time,
// and more of the high tones. Four lines go to each ear.

/** Delay lines and all-pass stages in seconds; the sample counts are made odd and differ. */
const LINES = [0.0273, 0.0337, 0.0398, 0.0459, 0.0522, 0.059, 0.0656, 0.0724];
const DIFFUSERS = [0.0047, 0.0113];
const DIFFUSION = 0.6;
/** AL_REVERB's reference for high tones (MapReverb.h: flHFReference). */
const HIGH_TONE = 5000;
/** The longest decay the profiles allow (MapReverb.cpp:70), which bounds every loop over a tail. */
const MAX_DECAY = 20;

const samplesOf = (seconds, rate) => Math.max(1, Math.round(seconds * rate)) | 1;

/** The coefficient of a one-pole low-pass that lets `gain` of the reference tone through. */
function lowPass(gain, rate) {
	if (gain >= 0.9999) return 0;
	const g = Math.max(gain, 0.001) ** 2;
	const c = Math.cos((2 * Math.PI * Math.min(HIGH_TONE, rate * 0.45)) / rate);
	return (1 - g * c - Math.sqrt(2 * g * (1 - c) - g * g * (1 - c * c))) / (1 - g);
}

export class Reverb {
	/**
	 * @param {{ rate: number, decay: number, highDecay?: number, delay?: number, level: number, gain?: number }} room
	 *   `decay` seconds to -60 dB, `highDecay` its share for high tones, `delay` seconds before the
	 *   first echo, `level` how loud a lasting sound echoes in each ear, against the sound itself,
	 *   `gain` the `level` field of the same room made elsewhere: to find it takes a while
	 */
	constructor({ rate, decay, highDecay = 1, delay = 0, level, gain }) {
		const seconds = Math.min(Math.max(decay, 0.1), MAX_DECAY);
		this.lines = LINES.map((length) => new Float32Array(samplesOf(length, rate)));
		this.feedback = this.lines.map(({ length }) => 10 ** ((-3 * length) / (rate * seconds)));
		this.damping = this.lines.map(({ length }) =>
			lowPass(
				10 ** (((-3 * length) / (rate * seconds)) * (1 / Math.max(highDecay, 0.1) - 1)),
				rate,
			),
		);
		this.diffusers = DIFFUSERS.map((length) => new Float32Array(samplesOf(length, rate)));
		this.before = new Float32Array(samplesOf(delay, rate));
		this.at = new Int32Array(LINES.length + DIFFUSERS.length + 1);
		this.low = new Float32Array(LINES.length);
		/** Samples until the last sound has died away; 0 costs nothing. */
		this.ringing = 0;
		this.tail = Math.ceil((seconds + delay + 0.1) * rate);
		this.level = 1;
		this.level = gain ?? level / this.#loudness();
	}

	/**
	 * The loudness of the echo of a single click, which is that of lasting noise of loudness 1.
	 * Without the loss of high tones: the level is that of the low ones, as with AL_REVERB_GAIN.
	 */
	#loudness() {
		const damping = this.damping;
		this.damping = damping.map(() => 0);
		const input = new Float32Array(512);
		const left = new Float32Array(512);
		const right = new Float32Array(512);
		input[0] = 1;
		let energy = 0;
		for (let done = 0; done < this.tail; done += 512) {
			this.process(input, left, right, 512);
			input[0] = 0;
			for (let i = 0; i < 512; i++) energy += left[i] * left[i] + right[i] * right[i];
			left.fill(0);
			right.fill(0);
		}
		this.damping = damping;
		this.clear();
		return Math.sqrt(energy / 2) || 1;
	}

	/** Silence. */
	clear() {
		for (const line of [...this.lines, ...this.diffusers, this.before, this.low]) line.fill(0);
		this.ringing = 0;
	}

	/**
	 * Adds the echo of `count` samples of `input` to both ears.
	 * @param {Float32Array | null} input null when nothing plays
	 * @param {Float32Array} left
	 * @param {Float32Array} right
	 * @param {number} count
	 * @returns {boolean} false when all is silent and nothing was added
	 */
	process(input, left, right, count) {
		if (input) this.ringing = this.tail;
		else if (this.ringing <= 0) return false;
		const { lines, feedback, damping, diffusers, before, at, low, level } = this;
		const n = lines.length;
		for (let s = 0; s < count; s++) {
			let x = before[at[n + 2]];
			before[at[n + 2]] = input ? input[s] : 0;
			if (++at[n + 2] === before.length) at[n + 2] = 0;
			for (let d = 0; d < 2; d++) {
				const line = diffusers[d];
				const i = at[n + d];
				const held = line[i];
				const fed = x + held * DIFFUSION;
				line[i] = fed;
				x = held - fed * DIFFUSION;
				at[n + d] = i + 1 === line.length ? 0 : i + 1;
			}
			let sum = 0;
			for (let k = 0; k < n; k++) {
				const out = lines[k][at[k]] * feedback[k];
				low[k] = out + (low[k] - out) * damping[k];
				sum += low[k];
			}
			left[s] += (low[0] - low[2] + low[4] - low[6]) * level;
			right[s] += (low[1] - low[3] + low[5] - low[7]) * level;
			sum *= 2 / n; // a Householder matrix: it keeps the energy
			for (let k = 0; k < n; k++) {
				const line = lines[k];
				line[at[k]] = x + low[k] - sum + 1e-18; // the constant keeps denormals away
				if (++at[k] === line.length) at[k] = 0;
			}
		}
		if (!input) this.ringing -= count;
		return true;
	}
}
