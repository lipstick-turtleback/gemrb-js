// SDL_audio — the SDL2 audio subset SDL_mixer (and so GemRB's plugins/SDLAudio) needs:
// audio formats, SDL_AudioCVT conversion, SDL_MixAudioFormat and a pull-driven audio
// device. GemRB never calls the device API itself. SDL_mixer opens it in Mix_OpenAudio
// and mixes into it from its callback (SDL_mixer.js).
//
// A device is "pull-driven": the host's audio output asks for `len` bytes, and the
// device runs the application callback on that buffer. SDL2's Emscripten backend does
// the same on the page thread (ScriptProcessorNode.onaudioprocess → SDL's
// FeedAudioDevice → the callback). Without a host the device is SDL's "dummy" driver:
// it opens and runs the callback only when someone pulls (`audioDevicePull`).
//
// Rates: as in SDL 2.30 a windowed-sinc filter makes the samples in between, here with a Kaiser window of our own
// measure (RESAMPLE-1). SDL_ConvertAudio and SDL_AudioStream share it, as in SDL.
// SPDX-License-Identifier: GPL-2.0-or-later

import { SDL_SetError } from "./SDL_error.js";

export const AUDIO_U8 = 0x0008;
export const AUDIO_S8 = 0x8008;
export const AUDIO_U16LSB = 0x0010;
export const AUDIO_S16LSB = 0x8010;
export const AUDIO_U16MSB = 0x1010;
export const AUDIO_S16MSB = 0x9010;
export const AUDIO_S32LSB = 0x8020;
export const AUDIO_F32LSB = 0x8120;
// Little-endian host (every JS engine we target; DataView reads below are explicit LE).
export const AUDIO_S16SYS = AUDIO_S16LSB;
export const AUDIO_S32SYS = AUDIO_S32LSB;
export const AUDIO_F32SYS = AUDIO_F32LSB;

export const SDL_AUDIO_MASK_BITSIZE = 0xff;
export const SDL_AUDIO_BITSIZE = (x) => x & SDL_AUDIO_MASK_BITSIZE;
export const SDL_AUDIO_ISFLOAT = (x) => (x & 0x100) !== 0;
export const SDL_AUDIO_ISBIGENDIAN = (x) => (x & 0x1000) !== 0;
export const SDL_AUDIO_ISSIGNED = (x) => (x & 0x8000) !== 0;

export const SDL_MIX_MAXVOLUME = 128;

export const SDL_AUDIO_ALLOW_FREQUENCY_CHANGE = 0x1;
export const SDL_AUDIO_ALLOW_FORMAT_CHANGE = 0x2;
export const SDL_AUDIO_ALLOW_CHANNELS_CHANGE = 0x4;
export const SDL_AUDIO_ALLOW_SAMPLES_CHANGE = 0x8;
export const SDL_AUDIO_ALLOW_ANY_CHANGE = 0xf;

export const SDL_AUDIO_STOPPED = 0;
export const SDL_AUDIO_PLAYING = 1;
export const SDL_AUDIO_PAUSED = 2;

const SUPPORTED_FORMATS = new Set([
	AUDIO_U8,
	AUDIO_S8,
	AUDIO_U16LSB,
	AUDIO_S16LSB,
	AUDIO_U16MSB,
	AUDIO_S16MSB,
	AUDIO_S32LSB,
	AUDIO_F32LSB,
]);

/** SDL_SilenceValueForFormat (SDL_audio.c): 0x80 for U8, 0 otherwise (U16 too in SDL2). */
export function SDL_SilenceValueForFormat(format) {
	return format === AUDIO_U8 ? 0x80 : 0;
}

/** SDL_AudioSpec — the fields SDL_mixer reads and writes. */
export class SDL_AudioSpec {
	constructor(init = {}) {
		this.freq = init.freq ?? 0;
		this.format = init.format ?? 0;
		this.channels = init.channels ?? 0;
		this.silence = init.silence ?? 0;
		this.samples = init.samples ?? 0;
		this.size = init.size ?? 0;
		this.callback = init.callback ?? null;
		this.userdata = init.userdata ?? null;
	}
}

/** SDL_AudioCVT — conversion description filled by SDL_BuildAudioCVT. */
export class SDL_AudioCVT {
	constructor() {
		this.needed = 0;
		this.src_format = 0;
		this.dst_format = 0;
		this.rate_incr = 0;
		/** @type {Uint8Array|null} caller-owned, at least len * len_mult bytes */
		this.buf = null;
		this.len = 0;
		this.len_cvt = 0;
		this.len_mult = 1;
		this.len_ratio = 1;
		// private (SDL keeps these in its filter list)
		this.src_channels = 0;
		this.dst_channels = 0;
		this.src_rate = 0;
		this.dst_rate = 0;
	}
}

/**
 * SDL_BuildAudioCVT — returns 1 when a conversion is needed, 0 when not, -1 on bad
 * arguments. len_mult/len_ratio follow SDL2 (SDL_audiocvt.c): every conversion goes
 * through float32, a channel or rate increase multiplies the buffer by its ceiling.
 * @param {SDL_AudioCVT} cvt
 */
export function SDL_BuildAudioCVT(
	cvt,
	src_format,
	src_channels,
	src_rate,
	dst_format,
	dst_channels,
	dst_rate,
) {
	if (!cvt) return SDL_SetError("Parameter 'cvt' is invalid");
	// SDL_BuildAudioCVT's argument checks (SDL_audiocvt.c)
	if (!SUPPORTED_FORMATS.has(src_format)) return SDL_SetError("Invalid source format");
	if (!SUPPORTED_FORMATS.has(dst_format)) return SDL_SetError("Invalid destination format");
	if (src_channels <= 0 || src_channels > 8) return SDL_SetError("Invalid source channels");
	if (dst_channels <= 0 || dst_channels > 8) return SDL_SetError("Invalid destination channels");
	if (src_rate <= 0) return SDL_SetError("Source rate is equal to or less than zero");
	if (dst_rate <= 0) return SDL_SetError("Destination rate is equal to or less than zero");
	if (src_rate >= 0x7fffffff / 4) return SDL_SetError("Source rate is too high");
	if (dst_rate >= 0x7fffffff / 4) return SDL_SetError("Destination rate is too high");

	Object.assign(cvt, new SDL_AudioCVT(), {
		src_format,
		dst_format,
		src_channels,
		dst_channels,
		src_rate,
		dst_rate,
		rate_incr: dst_rate / src_rate,
	});
	if (src_format === dst_format && src_channels === dst_channels && src_rate === dst_rate) {
		return 0; // "no conversion needed": needed = 0, len_mult = len_ratio = 1
	}
	const srcBits = SDL_AUDIO_BITSIZE(src_format);
	const dstBits = SDL_AUDIO_BITSIZE(dst_format);
	let mult = 1;
	let ratio = 1;
	// to float32 (SDL_Convert_*_to_F32 grows the buffer by 32/bits)
	if (srcBits < 32) {
		mult *= 32 / srcBits;
		ratio *= 32 / srcBits;
	}
	if (dst_channels > src_channels) {
		mult *= Math.ceil(dst_channels / src_channels);
		ratio *= dst_channels / src_channels;
	} else if (dst_channels < src_channels) {
		ratio *= dst_channels / src_channels;
	}
	if (src_rate < dst_rate) {
		const m = dst_rate / src_rate;
		mult *= Math.ceil(m);
		ratio *= m;
	} else if (src_rate > dst_rate) {
		ratio /= src_rate / dst_rate;
	}
	// back from float32
	if (dstBits < 32) ratio *= dstBits / 32;
	cvt.len_mult = mult;
	cvt.len_ratio = ratio;
	cvt.needed = 1;
	return 1;
}

/** Read sample `i` of `format` from `view` as a float in [-1, 1). */
function readSample(view, format, i) {
	switch (format) {
		case AUDIO_U8:
			return (view.getUint8(i) - 128) / 128;
		case AUDIO_S8:
			return view.getInt8(i) / 128;
		case AUDIO_U16LSB:
			return (view.getUint16(i * 2, true) - 32768) / 32768;
		case AUDIO_U16MSB:
			return (view.getUint16(i * 2, false) - 32768) / 32768;
		case AUDIO_S16LSB:
			return view.getInt16(i * 2, true) / 32768;
		case AUDIO_S16MSB:
			return view.getInt16(i * 2, false) / 32768;
		case AUDIO_S32LSB:
			return view.getInt32(i * 4, true) / 2147483648;
		default:
			return view.getFloat32(i * 4, true);
	}
}

/** Write float `v` as sample `i` of `format` (SDL_Convert_F32_to_*: clamp, scale, truncate). */
function writeSample(view, format, i, v) {
	const c = v > 1 ? 1 : v < -1 ? -1 : v;
	switch (format) {
		case AUDIO_U8:
			view.setUint8(i, Math.trunc(c * 127) + 128);
			break;
		case AUDIO_S8:
			view.setInt8(i, Math.trunc(c * 127));
			break;
		case AUDIO_U16LSB:
			view.setUint16(i * 2, Math.trunc(c * 32767) + 32768, true);
			break;
		case AUDIO_U16MSB:
			view.setUint16(i * 2, Math.trunc(c * 32767) + 32768, false);
			break;
		case AUDIO_S16LSB:
			view.setInt16(i * 2, Math.trunc(c * 32767), true);
			break;
		case AUDIO_S16MSB:
			view.setInt16(i * 2, Math.trunc(c * 32767), false);
			break;
		case AUDIO_S32LSB:
			view.setInt32(i * 4, Math.trunc(c * 2147483647), true);
			break;
		default:
			view.setFloat32(i * 4, v, true); // float output is not clamped
	}
}

/** Samples to each side of a new one; a lower output rate takes as many more as it is lower. */
const FILTER_REACH = 12;
/** The part of the band that stays. What the filter cannot separate from its mirror image goes. */
const FILTER_BAND = 0.94;
const KAISER_BETA = 6;
const FILTER_ROWS = 2048;
const FILTERS_KEPT = 16;

const gcd = (a, b) => {
	let [x, y] = [a, b];
	while (y) [x, y] = [y, x % y]; // Euclid: y falls each time
	return x;
};

/** The modified Bessel function I0, by its series; 25 terms are exact enough for a Kaiser window. */
function bessel0(x) {
	let sum = 1;
	let term = 1;
	for (let k = 1; k <= 25; k++) {
		term *= (x / (2 * k)) ** 2;
		sum += term;
	}
	return sum;
}

/** @type {Map<string, {up: number, down: number, reach: number, rows: number, weights: Float32Array}>} */
const filters = new Map(); // at most FILTERS_KEPT

/** The weights of the samples around each position a new sample can have between two old ones. */
function resampleFilter(from, to) {
	const common = gcd(from, to);
	const [up, down] = [to / common, from / common];
	const key = `${down}:${up}`;
	const known = filters.get(key);
	if (known) return known;
	const scale = Math.min(1, to / from);
	const band = scale * FILTER_BAND;
	const reach = Math.ceil(FILTER_REACH / scale);
	const rows = Math.min(up, FILTER_ROWS);
	const weights = new Float32Array(rows * 2 * reach);
	for (let row = 0; row < rows; row++) {
		const at = row * 2 * reach;
		let sum = 0;
		for (let k = 0; k < 2 * reach; k++) {
			const x = k - reach + 1 - row / rows;
			const angle = Math.PI * band * x;
			const window = bessel0(KAISER_BETA * Math.sqrt(Math.max(0, 1 - (x / reach) ** 2)));
			weights[at + k] = (angle ? Math.sin(angle) / angle : 1) * window;
			sum += weights[at + k];
		}
		for (let k = 0; k < 2 * reach; k++) weights[at + k] /= sum; // an even sound stays as loud
	}
	const filter = { up, down, reach, rows, weights };
	if (filters.size >= FILTERS_KEPT) filters.delete(filters.keys().next().value);
	filters.set(key, filter);
	return filter;
}

/**
 * SDL_AudioStream (SDL_audiocvt.c) — converts sound that comes in pieces, without a seam between them. Before the
 * first sample and after the last the filter sees these repeated.
 */
export class SDL_AudioStream {
	constructor(src_format, src_channels, src_rate, dst_format, dst_channels, dst_rate) {
		Object.assign(this, { src_format, src_channels, src_rate, dst_format, dst_channels, dst_rate });
		this.src_frame = (SDL_AUDIO_BITSIZE(src_format) / 8) * src_channels;
		this.dst_frame = (SDL_AUDIO_BITSIZE(dst_format) / 8) * dst_channels;
		this.filter = src_rate === dst_rate ? null : resampleFilter(src_rate, dst_rate);
		this.held = new Float32Array(0); // frames the filter still needs, in the output's channels
		this.out = new Uint8Array(0);
		this.clear();
	}

	clear() {
		this.first = 0; // which frame held[0] is
		this.taken = 0; // frames that came in
		this.made = 0; // frames that went out
		this.start = 0; // the bytes of `out` still to be fetched
		this.end = 0;
	}

	/** @param {Uint8Array} bytes whole frames */
	put(bytes) {
		const { src_channels: from, dst_channels: to, src_format } = this;
		const frames = bytes.length / this.src_frame;
		const kept = (this.taken - this.first) * to;
		if (this.held.length < kept + frames * to) {
			const held = new Float32Array(kept + frames * to);
			held.set(this.held.subarray(0, kept));
			this.held = held;
		}
		const { held } = this;
		const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
		// SDL_ConvertMonoToStereo duplicates; SDL_ConvertStereoToMono averages; other layouts keep the shared
		// channels and silence the rest
		for (let f = 0, i = 0, o = kept; f < frames; f++, i += from, o += to) {
			if (from === 1) held.fill(readSample(view, src_format, i), o, o + to);
			else if (to === 1) {
				let sum = 0;
				for (let c = 0; c < from; c++) sum += readSample(view, src_format, i + c);
				held[o] = sum / from;
			} else {
				for (let c = 0; c < to; c++)
					held[o + c] = c < from ? readSample(view, src_format, i + c) : 0;
			}
		}
		this.taken += frames;
		this.make(false);
	}

	/** The end of the sound: what the filter held back comes out, and the next sound begins anew. */
	flush() {
		if (this.taken) this.make(true);
		this.first = 0;
		this.taken = 0;
		this.made = 0;
	}

	/** Makes the frames for which the filter has all it needs. */
	make(last) {
		const { filter, held, taken, dst_channels: channels, dst_format } = this;
		const until = !filter
			? taken
			: last
				? Math.floor((taken * filter.up) / filter.down)
				: Math.max(this.made, Math.ceil(((taken - filter.reach) * filter.up) / filter.down));
		const bytes = Math.max(0, until - this.made) * this.dst_frame;
		if (this.out.length < this.end + bytes) {
			const waiting = this.out.subarray(this.start, this.end);
			const out =
				waiting.length + bytes > this.out.length
					? new Uint8Array(2 * (waiting.length + bytes))
					: this.out;
			out.set(waiting);
			this.out = out;
			this.start = 0;
			this.end = waiting.length;
		}
		const view = new DataView(this.out.buffer, this.end);
		let o = 0;
		if (filter) {
			const { up, down, reach, rows, weights } = filter;
			for (let n = this.made; n < until; n++) {
				const at = Math.floor((n * down) / up);
				const phase = n * down - at * up;
				const from = at - reach + 1;
				let w = (rows === up ? phase : Math.floor((phase * rows) / up)) * 2 * reach;
				let [left, right] = [0, 0];
				if (channels === 2 && from >= this.first && at + reach < taken) {
					let i = (from - this.first) * 2;
					for (let k = 2 * reach; k > 0; k--, i += 2, w++) {
						left += held[i] * weights[w];
						right += held[i + 1] * weights[w];
					}
					writeSample(view, dst_format, o++, left);
					writeSample(view, dst_format, o++, right);
					continue;
				}
				for (let c = 0; c < channels; c++) {
					let sum = 0;
					for (let k = 0; k < 2 * reach; k++) {
						const frame = Math.max(this.first, Math.min(taken - 1, from + k));
						sum += held[(frame - this.first) * channels + c] * weights[w + k];
					}
					writeSample(view, dst_format, o++, sum);
				}
			}
		} else {
			const i = (this.made - this.first) * channels;
			for (; o < (until - this.made) * channels; o++) writeSample(view, dst_format, o, held[i + o]);
		}
		this.end += bytes;
		this.made = Math.max(this.made, until);
		const needed = filter
			? Math.floor((this.made * filter.down) / filter.up) - filter.reach + 1
			: taken;
		if (needed > this.first) {
			held.copyWithin(0, (needed - this.first) * channels, (taken - this.first) * channels);
			this.first = needed;
		}
	}
}

/** SDL_NewAudioStream — null, with the reason in SDL_GetError, for a format SDL cannot convert. */
export function SDL_NewAudioStream(
	src_format,
	src_channels,
	src_rate,
	dst_format,
	dst_channels,
	dst_rate,
) {
	const formats = [src_format, src_channels, src_rate, dst_format, dst_channels, dst_rate];
	if (SDL_BuildAudioCVT(new SDL_AudioCVT(), ...formats) < 0) return null;
	return new SDL_AudioStream(...formats);
}

/** SDL_AudioStreamPut — @param {SDL_AudioStream} stream @param {Uint8Array} buf @param {number} len */
export function SDL_AudioStreamPut(stream, buf, len) {
	if (!stream) return SDL_SetError("Parameter 'stream' is invalid");
	if (!buf) return SDL_SetError("Parameter 'buf' is invalid");
	if (len % stream.src_frame) return SDL_SetError("Can't add partial sample frames");
	if (len > 0) stream.put(buf.subarray(0, len));
	return 0;
}

/** SDL_AudioStreamAvailable — the converted bytes that wait to be fetched. */
export const SDL_AudioStreamAvailable = (stream) => (stream ? stream.end - stream.start : 0);

/** SDL_AudioStreamGet — copies at most `len` bytes into `buf`. @returns {number} how many */
export function SDL_AudioStreamGet(stream, buf, len) {
	if (!stream) return SDL_SetError("Parameter 'stream' is invalid");
	if (!buf) return SDL_SetError("Parameter 'buf' is invalid");
	if (len % stream.dst_frame) return SDL_SetError("Can't request partial sample frames");
	const size = Math.min(len, stream.end - stream.start);
	buf.set(stream.out.subarray(stream.start, stream.start + size));
	stream.start += size;
	if (stream.start === stream.end) stream.start = stream.end = 0;
	return size;
}

/** SDL_AudioStreamFlush — no more will come: the filter gives out what it held back. */
export function SDL_AudioStreamFlush(stream) {
	if (!stream) return SDL_SetError("Parameter 'stream' is invalid");
	stream.flush();
	return 0;
}

/**
 * SDL_ConvertAudio — converts cvt.len bytes in cvt.buf in place and sets len_cvt.
 * The caller sized cvt.buf to at least len * len_mult bytes, as SDL requires.
 * @param {SDL_AudioCVT} cvt
 */
export function SDL_ConvertAudio(cvt) {
	if (!cvt?.buf) return SDL_SetError("No buffer allocated for conversion");
	if (!cvt.needed) {
		cvt.len_cvt = cvt.len;
		return 0;
	}
	const stream = new SDL_AudioStream(
		cvt.src_format,
		cvt.src_channels,
		cvt.src_rate,
		cvt.dst_format,
		cvt.dst_channels,
		cvt.dst_rate,
	);
	const len = cvt.len - (cvt.len % stream.src_frame);
	if (len > 0) stream.put(cvt.buf.subarray(0, len));
	stream.flush();
	const outLen = SDL_AudioStreamAvailable(stream);
	const capacity = cvt.buf.length;
	if (outLen > capacity) {
		return SDL_SetError(`SDL_ConvertAudio: buffer too small (${capacity} < ${outLen} bytes)`);
	}
	SDL_AudioStreamGet(stream, cvt.buf, outLen);
	cvt.len_cvt = outLen;
	return 0;
}

/**
 * SDL_MixAudioFormat (SDL_mixer.c) — adds `len` bytes of `src` into `dst` at `volume`
 * (0..SDL_MIX_MAXVOLUME), clamping. Integer formats use SDL's ADJUST_VOLUME
 * (`s = (s * v) / SDL_MIX_MAXVOLUME`, C division truncating toward zero).
 * @param {Uint8Array} dst
 * @param {Uint8Array} src
 */
export function SDL_MixAudioFormat(dst, src, format, len, volume) {
	if (volume === 0) return; // "Nothing to do"
	const n = Math.min(len, dst.length, src.length);
	const d = new DataView(dst.buffer, dst.byteOffset, n);
	const s = new DataView(src.buffer, src.byteOffset, n);
	const adjust = (v) => Math.trunc((v * volume) / SDL_MIX_MAXVOLUME);
	switch (format) {
		case AUDIO_U8:
			for (let i = 0; i < n; i++) {
				// SDL mixes U8 through a signed lookup: (src - 128) adjusted, + dst
				const m = adjust(s.getUint8(i) - 128) + d.getUint8(i);
				d.setUint8(i, m > 255 ? 255 : m < 0 ? 0 : m);
			}
			break;
		case AUDIO_S8:
			for (let i = 0; i < n; i++) {
				const m = adjust(s.getInt8(i)) + d.getInt8(i);
				d.setInt8(i, m > 127 ? 127 : m < -128 ? -128 : m);
			}
			break;
		case AUDIO_S16LSB:
		case AUDIO_S16MSB: {
			const le = format === AUDIO_S16LSB;
			for (let i = 0; i + 1 < n; i += 2) {
				const m = adjust(s.getInt16(i, le)) + d.getInt16(i, le);
				d.setInt16(i, m > 32767 ? 32767 : m < -32768 ? -32768 : m, le);
			}
			break;
		}
		case AUDIO_U16LSB:
		case AUDIO_U16MSB: {
			const le = format === AUDIO_U16LSB;
			for (let i = 0; i + 1 < n; i += 2) {
				const m = adjust(s.getUint16(i, le) - 32768) + (d.getUint16(i, le) - 32768);
				const c = m > 32767 ? 32767 : m < -32768 ? -32768 : m;
				d.setUint16(i, c + 32768, le);
			}
			break;
		}
		case AUDIO_S32LSB:
			for (let i = 0; i + 3 < n; i += 4) {
				const m =
					Math.trunc((s.getInt32(i, true) * volume) / SDL_MIX_MAXVOLUME) + d.getInt32(i, true);
				d.setInt32(i, m > 2147483647 ? 2147483647 : m < -2147483648 ? -2147483648 : m, true);
			}
			break;
		case AUDIO_F32LSB: {
			const fvol = Math.fround(volume / SDL_MIX_MAXVOLUME);
			for (let i = 0; i + 3 < n; i += 4) {
				const m = Math.fround(s.getFloat32(i, true) * fvol) + d.getFloat32(i, true);
				d.setFloat32(i, m > 1 ? 1 : m < -1 ? -1 : m, true);
			}
			break;
		}
		default:
			SDL_SetError("SDL_MixAudioFormat(): unknown audio format");
	}
}

/**
 * The device half of the audio subsystem. `getHost()` returns the platform's audio
 * output hook, or null for SDL's dummy driver:
 *   host.open(obtainedSpec, pull) → true | false   (pull(lenBytes) → Uint8Array)
 *   host.close(), host.pause?(on)
 *   host.sampleRate / host.channels — what the output actually runs at
 * @param {{ SDL_WasInit: (f: number) => number }} api
 * @param {() => any} getHost
 */
export function createAudioDevices(api, getHost) {
	const devices = new Map(); // id -> device
	let nextId = 2; // SDL: device id 1 is the legacy SDL_OpenAudio device
	// The platform has one output (SDL_emscriptenaudio.c keeps one script processor): it
	// belongs to the device that opened it last, and only that device's pause or close
	// reaches it — close_audio_device touches its own device only (audit SWA-19).
	let hostOwner = 0;

	/** Run one device callback into a fresh `len`-byte buffer (SDL's FeedAudioDevice). */
	const feed = (dev, len) => {
		const stream = new Uint8Array(len);
		if (dev.paused || !dev.spec.callback) {
			stream.fill(dev.spec.silence);
			return stream;
		}
		// SDL2 memsets the stream to silence before the callback (SDL_RunAudio)
		stream.fill(dev.spec.silence);
		dev.spec.callback(dev.spec.userdata, stream, len);
		return stream;
	};

	/** SDL_OpenAudioDevice reports failure as device id 0, with the reason in SDL_GetError. */
	const openFailed = (message) => {
		SDL_SetError(message);
		return 0;
	};

	const deviceApi = {
		SDL_OpenAudioDevice(device, iscapture, desired, obtained, allowed_changes = 0) {
			if (!(api.SDL_WasInit(0x10) & 0x10)) return openFailed("Audio subsystem is not initialized");
			if (iscapture) return openFailed("Audio capture is not supported");
			if (!desired) return openFailed("Parameter 'desired' is invalid");
			if (!SUPPORTED_FORMATS.has(desired.format))
				return openFailed(`Unsupported audio format 0x${desired.format.toString(16)}`);
			if (desired.channels <= 0 || desired.channels > 8)
				return openFailed("Unsupported number of audio channels.");
			const host = getHost();
			const spec = new SDL_AudioSpec(desired);
			// SDL_OpenAudioDevice: the driver may change what the caller allows it to
			if (host && allowed_changes & SDL_AUDIO_ALLOW_FREQUENCY_CHANGE && host.sampleRate > 0)
				spec.freq = host.sampleRate;
			if (host && allowed_changes & SDL_AUDIO_ALLOW_CHANNELS_CHANGE && host.channels > 0)
				spec.channels = host.channels;
			spec.silence = SDL_SilenceValueForFormat(spec.format);
			if (!spec.samples) spec.samples = 4096;
			spec.size = spec.samples * spec.channels * (SDL_AUDIO_BITSIZE(spec.format) / 8);
			const dev = { id: nextId++, spec, paused: true, device };
			if (host) {
				const ok = host.open(spec, (len) => feed(dev, len));
				if (!ok) return openFailed("Couldn't open the host audio output");
				hostOwner = dev.id;
			}
			devices.set(dev.id, dev);
			if (obtained) Object.assign(obtained, spec);
			return dev.id;
		},
		/** SDL_PauseAudioDevice — devices open paused; SDL_mixer unpauses in Mix_OpenAudio. */
		SDL_PauseAudioDevice(id, pause_on) {
			const dev = devices.get(id);
			if (!dev) return;
			dev.paused = Boolean(pause_on);
			if (id === hostOwner) getHost()?.pause?.(dev.paused);
		},
		SDL_GetAudioDeviceStatus(id) {
			const dev = devices.get(id);
			if (!dev) return SDL_AUDIO_STOPPED;
			return dev.paused ? SDL_AUDIO_PAUSED : SDL_AUDIO_PLAYING;
		},
		// The callback runs on the page thread between engine frames, never concurrently,
		// so the device lock has nothing to exclude.
		SDL_LockAudioDevice: (_id) => {},
		SDL_UnlockAudioDevice: (_id) => {},
		SDL_CloseAudioDevice(id) {
			const dev = devices.get(id);
			if (!dev) return;
			devices.delete(id);
			if (id !== hostOwner) return;
			hostOwner = 0;
			getHost()?.close?.();
		},
		/** SDL_AudioQuit (not SDL API): close every open device when the subsystem stops. */
		audioQuit() {
			for (const id of [...devices.keys()]) deviceApi.SDL_CloseAudioDevice(id);
		},
		/**
		 * Host seam (not SDL API): pull `len` bytes from a device, as the audio hardware
		 * would. The dummy driver (no host) is driven only through this.
		 */
		audioDevicePull(id, len) {
			const dev = devices.get(id);
			if (!dev) return null;
			return feed(dev, len);
		},
	};
	return deviceApi;
}
