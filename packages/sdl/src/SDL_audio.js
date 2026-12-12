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
// Fidelity note: SDL 2.30's SDL_ConvertAudio resamples with a windowed-sinc filter
// (SDL_audiocvt.c). SDL's sources are not in _blobs_. This proxy converts formats and
// channel layouts exactly and resamples linearly. The gap is recorded in
// docs/engine/archive/audits/audit-platform-shims-2026-12-02.md.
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
	const sBytes = SDL_AUDIO_BITSIZE(cvt.src_format) / 8;
	const dBytes = SDL_AUDIO_BITSIZE(cvt.dst_format) / 8;
	const sCh = cvt.src_channels;
	const dCh = cvt.dst_channels;
	const inFrames = Math.floor(cvt.len / (sBytes * sCh));
	const src = new DataView(cvt.buf.buffer, cvt.buf.byteOffset, cvt.len);
	// 1. decode to float frames
	let frames = new Float32Array(inFrames * sCh);
	for (let i = 0; i < frames.length; i++) frames[i] = readSample(src, cvt.src_format, i);
	// 2. channels (SDL_ConvertMonoToStereo duplicates; SDL_ConvertStereoToMono averages;
	//    other layouts keep the shared channels and silence the rest)
	if (dCh !== sCh) {
		const out = new Float32Array(inFrames * dCh);
		for (let f = 0; f < inFrames; f++) {
			if (sCh === 1) {
				for (let c = 0; c < dCh; c++) out[f * dCh + c] = frames[f];
			} else if (dCh === 1) {
				let sum = 0;
				for (let c = 0; c < sCh; c++) sum += frames[f * sCh + c];
				out[f] = sum / sCh;
			} else {
				for (let c = 0; c < Math.min(sCh, dCh); c++) out[f * dCh + c] = frames[f * sCh + c];
			}
		}
		frames = out;
	}
	// 3. rate (linear; see the fidelity note at the top)
	let outFrames = inFrames;
	if (cvt.src_rate !== cvt.dst_rate && inFrames > 0) {
		outFrames = Math.floor((inFrames * cvt.dst_rate) / cvt.src_rate);
		const out = new Float32Array(outFrames * dCh);
		const step = cvt.src_rate / cvt.dst_rate;
		for (let f = 0; f < outFrames; f++) {
			const pos = f * step;
			const i0 = Math.floor(pos);
			const i1 = Math.min(i0 + 1, inFrames - 1);
			const t = pos - i0;
			for (let c = 0; c < dCh; c++) {
				const a = frames[i0 * dCh + c];
				out[f * dCh + c] = a + (frames[i1 * dCh + c] - a) * t;
			}
		}
		frames = out;
	}
	// 4. encode into the caller's buffer
	const outLen = outFrames * dCh * dBytes;
	const capacity = cvt.buf.length;
	if (outLen > capacity) {
		return SDL_SetError(`SDL_ConvertAudio: buffer too small (${capacity} < ${outLen} bytes)`);
	}
	const dst = new DataView(cvt.buf.buffer, cvt.buf.byteOffset, outLen);
	for (let i = 0; i < frames.length; i++) writeSample(dst, cvt.dst_format, i, frames[i]);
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
