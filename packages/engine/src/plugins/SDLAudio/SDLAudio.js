// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/SDLAudio/SDLAudio.cpp plugins/SDLAudio/SDLAudio.h
// Purpose: SDLAudio implementation for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Literal port of plugins/SDLAudio/SDLAudio.{h,cpp} (r1698) against an injected SDL +
// SDL_mixer API (`@gemrb-js/sdl`), the way upstream links libSDL2 and libSDL2_mixer (AGENTS.md
// rule 23). Every channel, fade, loop, volume, position and stream decision is made here
// or in SDL_mixer, as upstream does.
//
// The callback may run on a thread of its own all the same: `SDL.Mix_SetThread` (SOUNDTHREAD-1, `@gemrb-js/sdl`'s mixer-thread.js).
//
// Two host limits, both recorded in docs/engine/archive/audits/audit-platform-shims-2026-12-02.md:
// - No blocking. Feed waits in SDL_Delay(5) for ring space (:246–248) while the
//   SDL_mixer callback drains the ring on another thread. In a JS host the callback runs
//   on the same thread, so a literal wait never ends. The port parks the rest of the
//   converted chunk (`blocked`) and finishes the same Feed from MusicLoop's next tick
//   (`resumeBlocked`), which is where upstream's MusicLoop thread would still be waiting.
// - No destructors. ~SDLSoundSourceHandle (Stop) and ~SDLSoundBufferHandle
//   (Mix_FreeChunk) run when the last Holder dies. JS has no such hook: callers that
//   need a halt call stop(), and the GC frees the chunk memory.

import { AudioPoint } from "@gemrb-js/formats/core/Audio/PlaybackConfig.js";
import { angleFromPoints, distance as Distance } from "@gemrb-js/formats/core/Geometry.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import {
	AudioBackend,
	SoundBufferHandle,
	SoundSourceHandle,
	SoundStreamSourceHandle,
	STREAM_QUEUE_MIN_SIZE,
} from "../../core/Audio/AudioBackend.js";
import { ChannelManager } from "./ChannelManager.js";
import { EchoBus } from "./EchoBus.js";
import { GradualSound } from "./GradualSound.js";
import { RingBuffer } from "./RingBuffer.js";

const RESERVED_CHANNELS = 1; // SDLAudio.cpp:17
// Port deviation (rule 25; CHANNELS-1): SDLAudio.cpp:343 has 24, and a fight lost up to 8 sounds in half a minute. The
// OpenAL driver has no such limit. A channel without a sound costs nothing.
const MIX_CHANNELS = 48;
// Port deviation (rule 25; MIXRATE-1): SDLAudio.cpp:339 opens 22050 Hz, which cuts the voices (24000 Hz) and the music
// (44100 Hz) that the Enhanced Edition added. The buffer grows with the rate, so it holds as long as before.
const UPSTREAM_RATE = 22050;
/** Port addition (FILMGAP-1): so many seconds of a stream may wait for its ring; more means that nobody plays it. */
const WAITING_SECONDS = 10;
const MIX_RATE = 44100;
const MIX_SAMPLES = 2048;

/** The linked SDL library (SDLAudioBackend's constructor installs it). */
let SDL = null;

/** Copy an AudioPlaybackConfig by value (C++ `config = other`). */
function copyConfig(config) {
	const c = { ...(config ?? {}) };
	const p = config?.position;
	c.position = new AudioPoint(p?.x ?? 0, p?.y ?? 0, p?.z ?? 0);
	return c;
}

/** SetChannelPosition (SDLAudio.cpp:23–34). */
function setChannelPosition(listenerPos, config, channel) {
	const p1 = new Point(listenerPos.x, listenerPos.y); // :25 static_cast<Point>
	const p2 = new Point(config.position.x, config.position.y); // :26
	// :28 int16_t(AngleFromPoints(p1, p2) * 180 / M_PI + 90): AngleFromPoints returns
	// float_t, so `* 180` is a float multiply (rounded), then `/ M_PI + 90` is double and
	// the int16_t assignment truncates toward zero (the wrap below is the int16 store).
	const af = Math.fround(angleFromPoints(p1, p2));
	let angle = Math.trunc(Math.fround(af * 180) / Math.PI + 90);
	angle = (angle << 16) >> 16;
	// :29–30 "for unknown reasons, if the hardware reports only 2 channels, the angle
	// needs to be shifted by 180°" (SDL_mixer swaps L/R past 180°, SDL_mixer.js)
	angle += SDLAudioBackend.audioChannels > 2 ? 0 : 180;
	angle = (angle << 16) >> 16;
	// :32 min(255u * Distance(p1, p2) / config.muteDistance, 255u) — unsigned math. A zero
	// muteDistance divides by zero in C; JS gets Infinity and clamps to 255.
	const muteDistance = config.muteDistance >>> 0;
	const distance = Math.min(Math.floor((255 * Distance(p1, p2)) / muteDistance), 255);
	SDL.Mix_SetPosition(channel, angle, distance); // :33
}

/** SDLSoundBufferHandle (SDLAudio.h:19–33, SDLAudio.cpp:36–67). */
export class SDLSoundBufferHandle extends SoundBufferHandle {
	/** @param {Uint8Array} buffer the chunk's bytes (chunkBuffer) */
	constructor(chunk, buffer) {
		super();
		this.chunk = chunk; // :36–37
		this.chunkBuffer = buffer;
		/** @type {Set<number>} */
		this.assignedChannels = new Set(); // SDLAudio.h:32
	}

	/**
	 * Disposable (SDLAudio.cpp:44–57). Upstream returns `playing`: true while one of its
	 * channels still plays this chunk. The port keeps that expression as it stands.
	 */
	disposable() {
		let playing = false;
		for (const ch of [...this.assignedChannels]) {
			if (SDL.Mix_Playing(ch) && SDL.Mix_GetChunk(ch) === this.chunk) {
				playing = true;
			} else {
				this.assignedChannels.delete(ch);
			}
		}
		return playing;
	}

	/** AssignChannel (:60–63). */
	assignChannel(channel) {
		this.assignedChannels.add(channel);
	}

	/** GetChunk (:65–68). */
	getChunk() {
		return this.chunk;
	}
}

const deviceFormat = () => ({
	format: SDLAudioBackend.audioFormat,
	channels: SDLAudioBackend.audioChannels,
	rate: SDLAudioBackend.audioRate,
});

/** The handle of a sound that is decoded while it plays (GRADUAL-1), or null. */
function gradualHandle(gradual) {
	gradual.fill(1);
	if (!gradual.ready) return null; // :385–387
	const chunk = SDL.Mix_QuickLoad_RAW(gradual.buffer, gradual.buffer.length);
	if (!chunk) {
		Log(LogLevel.ERROR, "SDLAudio", "Error loading chunk!"); // :401
		return null;
	}
	chunk.fill = (end) => gradual.fill(end);
	return new SDLSoundBufferHandle(chunk, gradual.buffer);
}

/** The bytes of a chunk, read again as a sound of another sample rate. */
function rereadChunk(chunk, rate) {
	const samples = new Int16Array(chunk.abuf.buffer, chunk.abuf.byteOffset, chunk.abuf.length >> 1);
	let at = 0;
	return {
		getNumSamples: () => samples.length,
		getChannels: () => SDLAudioBackend.audioChannels,
		getSampleRate: () => rate,
		readSamples(buf, count) {
			const part = samples.subarray(at, at + count);
			at += part.length;
			chunk.fill?.(at * 2);
			buf.set(part);
			return part.length;
		},
	};
}

/** Port addition (AMBIPITCH-1): the same sound at `pitch` percent of its speed. The original stays as it is, for other sources. */
function pitched(handle, pitch) {
	const to = deviceFormat();
	const rate = Math.round((to.rate * pitch) / 100);
	const other =
		rate > 0 && to.format === SDL.AUDIO_S16SYS
			? GradualSound.open(SDL, rereadChunk(handle.getChunk(), rate), to, true)
			: null;
	const result = other && gradualHandle(other);
	if (!result) Log(LogLevel.WARNING, "SDLAudio", "Cannot play a sound at {}% of its speed", pitch);
	return result ?? handle;
}

/** SDLSoundSourceHandle (SDLAudio.h:35–69, SDLAudio.cpp:69–200). */
export class SDLSoundSourceHandle extends SoundSourceHandle {
	static nextId = 0; // SDLAudio.cpp:19

	/**
	 * @param {object} config AudioPlaybackConfig
	 * @param {() => AudioPoint} positionGetter
	 */
	constructor(config, positionGetter, channel = -1) {
		super();
		this.id = SDLSoundSourceHandle.nextId++; // :73
		this.config = copyConfig(config);
		this.positionGetter = positionGetter;
		this.channel = channel;
		this.pitch = 100;
		this.reserved = false;
		if (channel !== -1) this.reserved = true; // :75–77
	}

	/** operator== (:84–92). */
	equals(handle) {
		if (!(handle instanceof SDLSoundSourceHandle)) return false;
		return this.getID() === handle.getID();
	}

	getID() {
		return this.id; // :95–97
	}

	/** Enqueue (:99–123). */
	enqueue(handle) {
		if (!(handle instanceof SDLSoundBufferHandle)) return false; // :102–105

		const heard = this.pitch === 100 ? handle : pitched(handle, this.pitch); // Port addition (AMBIPITCH-1)
		const chunk = heard.getChunk(); // :107
		SDL.Mix_VolumeChunk(chunk, Math.trunc((SDL.MIX_MAX_VOLUME * this.config.channelVolume) / 100)); // :108

		if (!this.reserved && !SDL.Mix_Playing(this.channel) && this.canOperateOnChannel()) {
			this.channel = -1; // :110–112
		}

		const nextChannel = ChannelManager.request(this, this.channel, chunk, this.config.loop); // :114
		if (nextChannel === -1 && !this.reserved) {
			Log(LogLevel.ERROR, "SDLAudio", "Error playing channel! {}", SDL.Mix_GetError()); // :116
			return false;
		} else if (!this.reserved) {
			this.channel = nextChannel; // :119
		}

		this.configChannel(); // :122
		heard.assignChannel(this.channel); // :123
		return true;
	}

	/** CanOperateOnChannel (:125–128). */
	canOperateOnChannel() {
		return this.reserved || (this.channel !== -1 && ChannelManager.isMyChannel(this, this.channel));
	}

	isSpatial() {
		return Boolean(this.config.spatial); // :133–135
	}

	/** HasFinishedPlaying (:135–142). */
	hasFinishedPlaying() {
		if (this.canOperateOnChannel()) return SDL.Mix_Playing(this.channel) === 0;
		return true;
	}

	/** Reconfigure (:144–148). */
	reconfigure(newConfig) {
		this.config = copyConfig(newConfig);
		this.configChannel();
	}

	/** ConfigChannel (:150–158). */
	configChannel() {
		if (this.canOperateOnChannel()) {
			SDL.Mix_Volume(
				this.channel,
				Math.trunc((SDL.MIX_MAX_VOLUME * this.config.masterVolume) / 100),
			);
			if (this.config.spatial) {
				setChannelPosition(this.positionGetter(), this.config, this.channel);
			}
			// Port addition (ECHO-1): the send of OpenALAudio.cpp:118–122
			if (this.config.efx) SDLAudioBackend.echo?.attach(this.channel);
		}
	}

	/** Stop (:160–165). */
	stop() {
		if (this.canOperateOnChannel()) SDL.Mix_HaltChannel(this.channel);
	}

	/** StopLooping (:167–175). */
	stopLooping() {
		if (this.canOperateOnChannel()) {
			SDL.Mix_FadeOutChannel(this.channel, 1000);
			if (!this.reserved) this.channel = -1;
		}
	}

	/** SetOccluded (SDLAudio.h:52) — nop upstream. */
	setOccluded(_state) {}

	/**
	 * SetPitch (SDLAudio.h:53) — "no known implementation yet". Port addition (rule 25; AMBIPITCH-1): the sounds enqueued from
	 * now on play at this percentage of their speed, as with OpenAL (OpenALAudio.cpp:319–326).
	 */
	setPitch(pitch) {
		this.pitch = pitch;
	}

	getPosition() {
		return this.config.position; // :180–183
	}

	/** SetPosition (:182–188). */
	setPosition(position) {
		this.config.position = new AudioPoint(position?.x ?? 0, position?.y ?? 0, position?.z ?? 0);
		if (this.canOperateOnChannel() && this.config.spatial) {
			setChannelPosition(this.positionGetter(), this.config, this.channel);
		}
	}

	/** SetVolume (:190–195). */
	setVolume(volume) {
		if (this.canOperateOnChannel()) {
			SDL.Mix_Volume(this.channel, Math.trunc((SDL.MIX_MAX_VOLUME * volume) / 100));
		}
	}
}

/** MixCallbackState (SDLAudio.h:94–101) — the handle the music hook drains. */
export const MixCallbackState = { handle: null };

/** SDLSoundStreamSourceHandle (SDLAudio.h:71–92, SDLAudio.cpp:202–317). */
export class SDLSoundStreamSourceHandle extends SoundStreamSourceHandle {
	/** @param {number} ringBufferSize bytes */
	constructor(ringBufferSize) {
		super();
		this.volume = 128; // SDLAudio.h:86
		this.ringBuffer = new RingBuffer(ringBufferSize); // :203
		/** Port addition (SOUNDTHREAD-1): the place for music at the mixer's own thread, once it runs. */
		this.threadRing = null;
		this.fillWait = true; // SDLAudio.h:89
		/** Port addition (MUSICSPEED-1): the SDL_AudioStream of the sound that is being fed. */
		this.converter = null;
		/** @type {{ buf: Uint8Array, offset: number } | null} the parked rest of a Feed */
		this.blocked = null;
		this.reclaim(); // :205
	}

	/**
	 * Feed (:216–255). `memory` is the MusicLoop's Int16 chunk; `length` is in bytes.
	 * Port deviation (rule 25; MUSICSPEED-1): upstream takes every sound for 22050 Hz (:233), so the music that the
	 * Enhanced Edition added, at 44100 and 48000 Hz, plays at half its speed. Here the format counts, and one SDL_AudioStream
	 * converts all chunks, so that there is no seam between them.
	 * @param {{ sampleRate: number, channels: number }} format
	 * @param {Int16Array|Uint8Array} memory
	 */
	feed(format, memory, length) {
		const src =
			memory instanceof Uint8Array
				? memory
				: new Uint8Array(memory.buffer, memory.byteOffset, memory.byteLength);
		let convertBuffer = new Uint8Array(length); // :215

		// :217–228 "We can't use `Mix_VolumeMusic` since we don't use Mix to play files"
		// The thread does it while it plays, so that a slider is heard at once (SOUNDTHREAD-1).
		if (this.volume === SDL.MIX_MAX_VOLUME || this.#ring() === this.threadRing) {
			convertBuffer.set(src.subarray(0, length));
		} else {
			SDL.SDL_MixAudioFormat(convertBuffer, src, SDL.MIX_DEFAULT_FORMAT, length, this.volume);
		}

		const rest = this.#convertFrom(format?.sampleRate || UPSTREAM_RATE, format?.channels || 2);
		if (!this.converter) return false;
		const whole = length - (length % this.converter.src_frame);
		SDL.SDL_AudioStreamPut(this.converter, convertBuffer, whole); // :230–238
		const size = SDL.SDL_AudioStreamAvailable(this.converter);
		convertBuffer = new Uint8Array(rest.length + size);
		convertBuffer.set(rest);
		SDL.SDL_AudioStreamGet(this.converter, convertBuffer.subarray(rest.length), size);

		// Upstream's film waits in here until its sound has room (:246–248). A page cannot, so the next piece comes while the rest
		// of this one waits, and stands in line behind it (FILMGAP-1).
		if (this.blocked) {
			const waiting = this.blocked.buf.subarray(this.blocked.offset);
			const most = WAITING_SECONDS * SDLAudioBackend.audioRate * SDLAudioBackend.audioChannels * 2;
			if (waiting.length + convertBuffer.length > most) {
				Log(
					LogLevel.WARNING,
					"SDLAudio",
					"{} bytes of a stream wait, one piece is dropped",
					waiting.length,
				);
				return false;
			}
			const line = new Uint8Array(waiting.length + convertBuffer.length);
			line.set(waiting);
			line.set(convertBuffer, waiting.length);
			convertBuffer = line;
		}
		this.blocked = { buf: convertBuffer, offset: 0 };
		this.#fillLoop(); // :242–251
		return this.fillWait; // :251
	}

	/**
	 * Port addition (SOUNDTHREAD-1): where the sound of this stream goes: to the thread, if the mixer has one and nobody else
	 * streams, else to the ring. The thread takes four seconds, so that loading an area leaves no hole in the music.
	 */
	#ring() {
		const thread = MixCallbackState.handle === this ? (SDL.Mix_ThreadMusic?.() ?? null) : null;
		if (thread && thread !== this.threadRing) {
			this.threadRing = thread;
			thread.setVolume(this.volume);
			thread.onroom = () => {
				if (this.blocked) this.resumeBlocked();
			};
			this.ringBuffer.reset(); // a third of a second that the page alone would have played
		}
		return thread ?? this.ringBuffer;
	}

	/**
	 * Port addition (rule 25; MUSICSPEED-1): sets the converter up for sound of this format.
	 * @returns {Uint8Array} what the converter of the sound before still held
	 */
	#convertFrom(rate, channels) {
		const before = this.converter;
		if (before?.src_rate === rate && before.src_channels === channels) return new Uint8Array(0);
		let rest = new Uint8Array(0);
		if (before) {
			SDL.SDL_AudioStreamFlush(before);
			rest = new Uint8Array(SDL.SDL_AudioStreamAvailable(before));
			SDL.SDL_AudioStreamGet(before, rest, rest.length);
		}
		this.converter = SDL.SDL_NewAudioStream(
			SDL.AUDIO_S16SYS,
			channels,
			rate,
			SDLAudioBackend.audioFormat,
			SDLAudioBackend.audioChannels,
			SDLAudioBackend.audioRate,
		);
		if (!this.converter)
			Log(
				LogLevel.ERROR,
				"SDLAudio",
				"Cannot convert music of {} channel(s) at {} Hz: {}",
				channels,
				rate,
				SDL.SDL_GetError(),
			);
		return rest;
	}

	/**
	 * The do/while of Feed (:242–249). Where upstream sleeps in SDL_Delay(5) for the
	 * mixer thread to drain the ring, the port returns and keeps the rest in `blocked`.
	 */
	#fillLoop() {
		const b = this.blocked;
		if (!b) return;
		do {
			const written = this.#ring().fill(b.buf, b.buf.length - b.offset, b.offset); // :246
			b.offset += written; // :244
			if (b.offset < b.buf.length) {
				SDL.SDL_Delay(5); // :246–248 — cannot block here; resumed on the next tick
				break;
			}
		} while (b.offset < b.buf.length && this.fillWait); // :249
		if (b.offset >= b.buf.length || !this.fillWait) this.blocked = null;
	}

	/** Port addition: is a Feed still waiting for ring space (upstream: blocked in SDL_Delay)? */
	isBlocked() {
		return this.blocked !== null;
	}

	/** Port addition: one more wake-up of the blocked Feed's loop (another SDL_Delay elapsed). */
	resumeBlocked() {
		if (!this.fillWait) {
			this.blocked = null; // Stop() ended the wait: the loop condition fails (:249)
			return false;
		}
		this.#fillLoop();
		return this.blocked === null;
	}

	/** HasProcessed (:257–260). */
	hasProcessed() {
		return true;
	}

	/** Pause (:262–265). */
	pause() {
		SDL.Mix_PauseMusic();
	}

	/** Resume (:267–270). */
	resume() {
		SDL.Mix_ResumeMusic();
	}

	/** Reclaim (:272–285). */
	reclaim() {
		this.fillWait = true; // :273
		if (MixCallbackState.handle !== this) {
			// :277–282
			MixCallbackState.handle = this;
			this.ringBuffer.reset();
			this.threadRing = null;
			SDL.Mix_ThreadMusic?.()?.reset();
		}
		SDL.Mix_HookMusic(SDLSoundStreamSourceHandle.streamCallback, null); // :282
	}

	/** Stop (:287–295). */
	stop() {
		this.fillWait = false; // :290 — a waiting Feed's loop ends (:249)
		this.blocked = null;
		this.converter = null;
		if (MixCallbackState.handle === this) SDL.Mix_ThreadMusic?.()?.reset();
		MixCallbackState.handle = null; // :290–292
		SDL.Mix_HaltMusic(); // :292
	}

	/** SetVolume (:297–300). */
	setVolume(value) {
		this.volume = Math.trunc((SDL.MIX_MAX_VOLUME * value) / 100);
		if (this.threadRing && this.#ring() === this.threadRing) this.threadRing.setVolume(this.volume);
	}

	/** StreamCallback (:302–316) — the Mix_HookMusic mixer. */
	static streamCallback(_udata, dest, len) {
		const handle = MixCallbackState.handle; // :303
		if (!handle) return; // :304–306

		const length = len >>> 0; // :308
		const read = handle.ringBuffer.consume(dest, length); // :309

		if (read < length) dest.fill(0, read, length); // :311–313
		if (handle.blocked) handle.resumeBlocked(); // there is room again, which ends upstream's SDL_Delay (:246–248; FILMGAP-1)
	}
}

/** SDLAudioBackend (SDLAudio.h:103–129, SDLAudio.cpp:319–432). */
export class SDLAudioBackend extends AudioBackend {
	static audioRate = 0; // :329
	static audioFormat = 0; // :330
	static audioChannels = 0; // :331
	/** @type {EchoBus | null} Port addition (ECHO-1) */
	static echo = null;

	/** @param {any} sdl the SDL + SDL_mixer API (`@gemrb-js/sdl` createSDL) */
	constructor(sdl) {
		super();
		SDL = sdl;
		this.SDL = sdl;
		this.listenerPosition = new AudioPoint(); // SDLAudio.h:124
		this.reservedCounter = 0; // :125
		/** @type {WeakRef<SDLSoundSourceHandle>[]} std::weak_ptr list (:126) */
		this.issuedChannels = [];
	}

	/** ~SDLAudioBackend (:318–326) — called by the host at teardown. */
	destructor() {
		SDL.Mix_HaltChannel(-1);
		SDL.Mix_ChannelFinished(null);
		SDL.Mix_HaltMusic();
		SDL.Mix_CloseAudio();
		SDL.SDL_QuitSubSystem(SDL.SDL_INIT_AUDIO);
		ChannelManager.shutdown();
		SDLAudioBackend.echo = null;
		MixCallbackState.handle = null;
	}

	/** Init (:332–346). */
	init() {
		if (SDL.SDL_InitSubSystem(SDL.SDL_INIT_AUDIO) < 0) {
			Log(LogLevel.ERROR, "SDLAudio", "InitSubSystem failed: {}", SDL.SDL_GetError()); // :333
			return false;
		}
		if (SDL.Mix_OpenAudio(MIX_RATE, SDL.MIX_DEFAULT_FORMAT, 2, MIX_SAMPLES) < 0) {
			// :335–337 — upstream returns false silently; rule 12 names the reason
			Log(LogLevel.ERROR, "SDLAudio", "Mix_OpenAudio failed: {}", SDL.Mix_GetError());
			return false;
		}

		ChannelManager.init(SDL, MIX_CHANNELS, RESERVED_CHANNELS); // :340
		const spec = SDL.Mix_QuerySpec(); // :341
		SDLAudioBackend.audioRate = spec.frequency;
		SDLAudioBackend.audioFormat = spec.format;
		SDLAudioBackend.audioChannels = spec.channels;
		if (spec.format === SDL.AUDIO_S16SYS)
			SDLAudioBackend.echo = new EchoBus(SDL, { rate: spec.frequency, channels: spec.channels });
		else
			Log(LogLevel.WARNING, "SDLAudio", "No echo: the device format is {}, not S16", spec.format);
		return true;
	}

	/**
	 * Port addition (ECHO-1): upstream's SDL driver leaves the areas dry; the values are those its
	 * OpenAL driver hands on (OpenALAudio.cpp:656–688).
	 */
	setReverbProperties(properties) {
		const { reverbDisabled = true, reverbData, level = 0 } = properties ?? {};
		SDLAudioBackend.echo?.setRoom(
			reverbDisabled || !reverbData || level <= 0
				? null
				: {
						decay: reverbData.flDecayTime,
						highDecay: reverbData.flDecayHFRatio,
						delay: reverbData.flReflectionsDelay + reverbData.flLateReverbDelay,
						level,
					},
		);
	}

	hasOcclusionFeature() {
		return false; // SDLAudio.h:112
	}

	/** Port addition (FOOTSTEP-1): the channels nothing plays on, without the one reserved for speech. */
	getFreeChannels() {
		let free = 0;
		for (let channel = RESERVED_CHANNELS; channel < MIX_CHANNELS; channel++)
			if (!SDL.Mix_Playing(channel)) free++;
		return free;
	}

	/** CreatePlaybackSource (:348–365). */
	createPlaybackSource(config, priority = false) {
		this.housekeeping(); // :351

		if (priority && this.reservedCounter === RESERVED_CHANNELS) {
			Log(LogLevel.ERROR, "SDLAudio", "Cannot issue any more reserved channels."); // :351
			return null;
		}

		const channel = priority ? this.reservedCounter++ : -1; // :355
		const handle = new SDLSoundSourceHandle(config, () => this.getListenerPosition(), channel);
		this.issuedChannels.push(new WeakRef(handle)); // :361
		return handle;
	}

	/** CreateStreamable (:366–369); the default comes from AudioBackend.h:85–87. */
	createStreamable(_config, minQueueSize = STREAM_QUEUE_MIN_SIZE) {
		const longer = Math.max(1, Math.round(SDLAudioBackend.audioRate / UPSTREAM_RATE)); // MIXRATE-1: as many ms as before
		return new SDLSoundStreamSourceHandle(SDLAudioBackend.audioChannels * minQueueSize * longer);
	}

	/**
	 * LoadSound (:372–400).
	 * @param {{ getNumSamples(): number, getChannels(): number, getSampleRate(): number,
	 *   readSamples(buf: Int16Array, n: number): number }} resource a SoundMgr
	 */
	loadSound(resource, _config) {
		const gradual = GradualSound.open(SDL, resource, deviceFormat()); // Port deviation (rule 25; GRADUAL-1)
		if (gradual) return gradualHandle(gradual);
		const numSamples = resource.getNumSamples(); // :375
		const riffChans = resource.getChannels(); // :376
		const sampleRate = resource.getSampleRate(); // :380

		let buffer = new Uint8Array(numSamples * 2); // :379–380
		const actualSamples = resource.readSamples(
			new Int16Array(buffer.buffer, 0, numSamples),
			numSamples,
		); // :384
		if (actualSamples === 0) return null; // :382–384

		const cvt = new SDL.SDL_AudioCVT(); // :386
		if (
			SDL.SDL_BuildAudioCVT(
				cvt,
				SDL.AUDIO_S16SYS,
				riffChans,
				sampleRate,
				SDLAudioBackend.audioFormat,
				SDLAudioBackend.audioChannels,
				SDLAudioBackend.audioRate,
			) < 0
		) {
			// upstream ignores the result (:387); rule 12 says why the bytes pass unconverted
			Log(
				LogLevel.WARNING,
				"SDLAudio",
				"Cannot convert {} channel(s) at {} Hz: {}",
				riffChans,
				sampleRate,
				SDL.SDL_GetError(),
			);
		}

		const grown = new Uint8Array(actualSamples * 2 * cvt.len_mult); // :389
		grown.set(buffer.subarray(0, actualSamples * 2));
		buffer = grown;
		cvt.buf = buffer; // :390
		cvt.len = actualSamples * 2; // :394
		SDL.SDL_ConvertAudio(cvt); // :392

		const len = Math.trunc(cvt.len * cvt.len_ratio);
		buffer = buffer.subarray(0, len); // :394
		const chunk = SDL.Mix_QuickLoad_RAW(buffer, len); // :395
		if (!chunk) {
			Log(LogLevel.ERROR, "SDLAudio", "Error loading chunk!"); // :398
			return null;
		}

		return new SDLSoundBufferHandle(chunk, buffer); // :402
	}

	getListenerPosition() {
		return this.listenerPosition; // :404–407
	}

	/** SetListenerPosition (:409–418). */
	setListenerPosition(p) {
		this.listenerPosition = new AudioPoint(p?.x ?? 0, p?.y ?? 0, p?.z ?? 0);
		for (const ref of this.issuedChannels) {
			const channel = ref.deref();
			if (channel) channel.configChannel();
		}
	}

	getStreamMode() {
		return AudioBackend.StreamMode.WAITING; // SDLAudio.h:117
	}

	/** Housekeeping (:420–429) — drop expired weak references. */
	housekeeping() {
		this.issuedChannels = this.issuedChannels.filter((ref) => ref.deref() !== undefined);
	}
}
