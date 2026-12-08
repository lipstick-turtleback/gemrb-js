// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/SDLAudio/SDLAudio.cpp plugins/SDLAudio/SDLAudio.h
// Purpose: SDLAudio implementation for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Literal port of plugins/SDLAudio/SDLAudio.{h,cpp} (r1698) against an injected SDL +
// SDL_mixer API (`@grb/sdl`), the way upstream links libSDL2 and libSDL2_mixer (AGENTS.md
// rule 23). Every channel, fade, loop, volume, position and stream decision is made here
// or in SDL_mixer, as upstream does.
//
// Two host limits, both recorded in docs/engine/audit-platform-shims-2026-12-02.md:
// - No blocking. Feed waits in SDL_Delay(5) for ring space (:242–252) while the
//   SDL_mixer callback drains the ring on another thread. In a JS host the callback runs
//   on the same thread, so a literal wait never ends. The port parks the rest of the
//   converted chunk (`blocked`) and finishes the same Feed from MusicLoop's next tick
//   (`resumeBlocked`), which is where upstream's MusicLoop thread would still be waiting.
// - No destructors. ~SDLSoundSourceHandle (Stop) and ~SDLSoundBufferHandle
//   (Mix_FreeChunk) run when the last Holder dies. JS has no such hook: callers that
//   need a halt call stop(), and the GC frees the chunk memory.

import {
	AudioBackend,
	SoundBufferHandle,
	SoundSourceHandle,
	SoundStreamSourceHandle,
	STREAM_QUEUE_MIN_SIZE,
} from "../../core/Audio/AudioBackend.js";
import { AudioPoint } from "../../core/Audio/PlaybackConfig.js";
import { angleFromPoints, distance as Distance } from "../../core/Geometry.js";
import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";
import { Point } from "../../core/Region.js";
import { ChannelManager } from "./ChannelManager.js";
import { RingBuffer } from "./RingBuffer.js";

const RESERVED_CHANNELS = 1; // SDLAudio.cpp:17

/** The linked SDL library (SDLAudioBackend's constructor installs it). */
let SDL = null;

/** Copy an AudioPlaybackConfig by value (C++ `config = other`). */
function copyConfig(config) {
	const c = { ...(config ?? {}) };
	const p = config?.position;
	c.position = new AudioPoint(p?.x ?? 0, p?.y ?? 0, p?.z ?? 0);
	return c;
}

/** SetChannelPosition (SDLAudio.cpp:22–34). */
function setChannelPosition(listenerPos, config, channel) {
	const p1 = new Point(listenerPos.x, listenerPos.y); // :24 static_cast<Point>
	const p2 = new Point(config.position.x, config.position.y); // :25
	// :27 int16_t(AngleFromPoints(p1, p2) * 180 / M_PI + 90): AngleFromPoints returns
	// float_t, so `* 180` is a float multiply (rounded), then `/ M_PI + 90` is double and
	// the int16_t assignment truncates toward zero (the wrap below is the int16 store).
	const af = Math.fround(angleFromPoints(p1, p2));
	let angle = Math.trunc(Math.fround(af * 180) / Math.PI + 90);
	angle = (angle << 16) >> 16;
	// :28–29 "for unknown reasons, if the hardware reports only 2 channels, the angle
	// needs to be shifted by 180°" (SDL_mixer swaps L/R past 180°, SDL_mixer.js)
	angle += SDLAudioBackend.audioChannels > 2 ? 0 : 180;
	angle = (angle << 16) >> 16;
	// :31 min(255u * Distance(p1, p2) / config.muteDistance, 255u) — unsigned math. A zero
	// muteDistance divides by zero in C; JS gets Infinity and clamps to 255.
	const muteDistance = config.muteDistance >>> 0;
	const distance = Math.min(Math.floor((255 * Distance(p1, p2)) / muteDistance), 255);
	SDL.Mix_SetPosition(channel, angle, distance); // :32
}

/** SDLSoundBufferHandle (SDLAudio.h:17–31, SDLAudio.cpp:36–66). */
export class SDLSoundBufferHandle extends SoundBufferHandle {
	/** @param {Uint8Array} buffer the chunk's bytes (chunkBuffer) */
	constructor(chunk, buffer) {
		super();
		this.chunk = chunk; // :36–37
		this.chunkBuffer = buffer;
		/** @type {Set<number>} */
		this.assignedChannels = new Set(); // SDLAudio.h:30
	}

	/**
	 * Disposable (SDLAudio.cpp:44–58). Upstream returns `playing`: true while one of its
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

/** SDLSoundSourceHandle (SDLAudio.h:33–70, SDLAudio.cpp:70–200). */
export class SDLSoundSourceHandle extends SoundSourceHandle {
	static nextId = 0; // SDLAudio.cpp:18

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
		this.reserved = false;
		if (channel !== -1) this.reserved = true; // :75–77
	}

	/** operator== (:84–92). */
	equals(handle) {
		if (!(handle instanceof SDLSoundSourceHandle)) return false;
		return this.getID() === handle.getID();
	}

	getID() {
		return this.id; // :94–97
	}

	/** Enqueue (:99–123). */
	enqueue(handle) {
		if (!(handle instanceof SDLSoundBufferHandle)) return false; // :101–104

		const chunk = handle.getChunk(); // :106
		SDL.Mix_VolumeChunk(chunk, Math.trunc((SDL.MIX_MAX_VOLUME * this.config.channelVolume) / 100)); // :107

		if (!this.reserved && !SDL.Mix_Playing(this.channel) && this.canOperateOnChannel()) {
			this.channel = -1; // :109–111
		}

		const nextChannel = ChannelManager.request(this, this.channel, chunk, this.config.loop); // :113
		if (nextChannel === -1 && !this.reserved) {
			Log(LogLevel.ERROR, "SDLAudio", "Error playing channel! {}", SDL.Mix_GetError()); // :115
			return false;
		} else if (!this.reserved) {
			this.channel = nextChannel; // :118
		}

		this.configChannel(); // :121
		handle.assignChannel(this.channel); // :122
		return true;
	}

	/** CanOperateOnChannel (:125–128). */
	canOperateOnChannel() {
		return this.reserved || (this.channel !== -1 && ChannelManager.isMyChannel(this, this.channel));
	}

	isSpatial() {
		return Boolean(this.config.spatial); // :130–133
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

	/** SetPitch (SDLAudio.h:53) — "no known implementation yet". */
	setPitch(_pitch) {}

	getPosition() {
		return this.config.position; // :177–180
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

/** MixCallbackState (SDLAudio.h:96–104) — the handle the music hook drains. */
export const MixCallbackState = { handle: null };

/** SDLSoundStreamSourceHandle (SDLAudio.h:72–94, SDLAudio.cpp:202–316). */
export class SDLSoundStreamSourceHandle extends SoundStreamSourceHandle {
	/** @param {number} ringBufferSize bytes */
	constructor(ringBufferSize) {
		super();
		this.volume = 128; // SDLAudio.h:89
		this.ringBuffer = new RingBuffer(ringBufferSize); // :206
		this.fillWait = true; // SDLAudio.h:91
		/** @type {{ buf: Uint8Array, offset: number } | null} the parked rest of a Feed */
		this.blocked = null;
		this.reclaim(); // :208
	}

	/**
	 * Feed (:216–255). `memory` is the MusicLoop's Int16 chunk; `length` is in bytes.
	 * @param {Int16Array|Uint8Array} memory
	 */
	feed(_format, memory, length) {
		const src =
			memory instanceof Uint8Array
				? memory
				: new Uint8Array(memory.buffer, memory.byteOffset, memory.byteLength);
		let convertBuffer = new Uint8Array(length); // :218

		// :220–229 "We can't use `Mix_VolumeMusic` since we don't use Mix to play files"
		if (this.volume === SDL.MIX_MAX_VOLUME) {
			convertBuffer.set(src.subarray(0, length));
		} else {
			SDL.SDL_MixAudioFormat(convertBuffer, src, SDL.MIX_DEFAULT_FORMAT, length, this.volume);
		}

		const cvt = new SDL.SDL_AudioCVT(); // :231
		SDL.SDL_BuildAudioCVT(
			cvt,
			SDL.AUDIO_S16SYS,
			2,
			22050,
			SDLAudioBackend.audioFormat,
			SDLAudioBackend.audioChannels,
			SDLAudioBackend.audioRate,
		); // :232–234

		const grown = new Uint8Array(convertBuffer.length * cvt.len_mult); // :236
		grown.set(convertBuffer);
		cvt.buf = grown; // :237
		cvt.len = length; // :238
		SDL.SDL_ConvertAudio(cvt); // :239
		convertBuffer = grown.subarray(0, Math.trunc(length * cvt.len_ratio)); // :240

		this.blocked = { buf: convertBuffer, offset: 0 };
		this.#fillLoop(); // :242–252
		return this.fillWait; // :254
	}

	/**
	 * The do/while of Feed (:242–252). Where upstream sleeps in SDL_Delay(5) for the
	 * mixer thread to drain the ring, the port returns and keeps the rest in `blocked`.
	 */
	#fillLoop() {
		const b = this.blocked;
		if (!b) return;
		do {
			const written = this.ringBuffer.fill(b.buf, b.buf.length - b.offset, b.offset); // :244
			b.offset += written; // :245
			if (b.offset < b.buf.length) {
				SDL.SDL_Delay(5); // :247–249 — cannot block here; resumed on the next tick
				break;
			}
		} while (b.offset < b.buf.length && this.fillWait); // :250
		if (b.offset >= b.buf.length || !this.fillWait) this.blocked = null;
	}

	/** Port addition: is a Feed still waiting for ring space (upstream: blocked in SDL_Delay)? */
	isBlocked() {
		return this.blocked !== null;
	}

	/** Port addition: one more wake-up of the blocked Feed's loop (another SDL_Delay elapsed). */
	resumeBlocked() {
		if (!this.fillWait) {
			this.blocked = null; // Stop() ended the wait: the loop condition fails (:250)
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
		this.fillWait = true; // :276
		if (MixCallbackState.handle !== this) {
			// :278–284
			MixCallbackState.handle = this;
			this.ringBuffer.reset();
		}
		SDL.Mix_HookMusic(SDLSoundStreamSourceHandle.streamCallback, null); // :285
	}

	/** Stop (:287–295). */
	stop() {
		this.fillWait = false; // :289 — a waiting Feed's loop ends (:250)
		this.blocked = null;
		MixCallbackState.handle = null; // :290–293
		SDL.Mix_HaltMusic(); // :294
	}

	/** SetVolume (:297–300). */
	setVolume(value) {
		this.volume = Math.trunc((SDL.MIX_MAX_VOLUME * value) / 100);
	}

	/** StreamCallback (:302–316) — the Mix_HookMusic mixer. */
	static streamCallback(_udata, dest, len) {
		const handle = MixCallbackState.handle; // :305
		if (!handle) return; // :306–308

		const length = len >>> 0; // :310
		const read = handle.ringBuffer.consume(dest, length); // :311

		if (read < length) dest.fill(0, read, length); // :313–315
	}
}

/** SDLAudioBackend (SDLAudio.h:106–131, SDLAudio.cpp:318–434). */
export class SDLAudioBackend extends AudioBackend {
	static audioRate = 0; // :328
	static audioFormat = 0; // :329
	static audioChannels = 0; // :330

	/** @param {any} sdl the SDL + SDL_mixer API (`@grb/sdl` createSDL) */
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
		MixCallbackState.handle = null;
	}

	/** Init (:332–346). */
	init() {
		if (SDL.SDL_InitSubSystem(SDL.SDL_INIT_AUDIO) < 0) {
			Log(LogLevel.ERROR, "SDLAudio", "InitSubSystem failed: {}", SDL.SDL_GetError()); // :334
			return false;
		}
		if (SDL.Mix_OpenAudio(22050, SDL.MIX_DEFAULT_FORMAT, 2, 1024) < 0) {
			// :336–338 — upstream returns false silently; rule 12 names the reason
			Log(LogLevel.ERROR, "SDLAudio", "Mix_OpenAudio failed: {}", SDL.Mix_GetError());
			return false;
		}

		ChannelManager.init(SDL, 24, RESERVED_CHANNELS); // :340
		const spec = SDL.Mix_QuerySpec(); // :341
		SDLAudioBackend.audioRate = spec.frequency;
		SDLAudioBackend.audioFormat = spec.format;
		SDLAudioBackend.audioChannels = spec.channels;
		return true;
	}

	hasOcclusionFeature() {
		return false; // SDLAudio.h:112
	}

	/** CreatePlaybackSource (:348–365). */
	createPlaybackSource(config, priority = false) {
		this.housekeeping(); // :350

		if (priority && this.reservedCounter === RESERVED_CHANNELS) {
			Log(LogLevel.ERROR, "SDLAudio", "Cannot issue any more reserved channels."); // :353
			return null;
		}

		const channel = priority ? this.reservedCounter++ : -1; // :357
		const handle = new SDLSoundSourceHandle(config, () => this.getListenerPosition(), channel);
		this.issuedChannels.push(new WeakRef(handle)); // :362
		return handle;
	}

	/** CreateStreamable (:367–370); the default comes from AudioBackend.h:85–87. */
	createStreamable(_config, minQueueSize = STREAM_QUEUE_MIN_SIZE) {
		return new SDLSoundStreamSourceHandle(SDLAudioBackend.audioChannels * minQueueSize);
	}

	/**
	 * LoadSound (:372–400).
	 * @param {{ getNumSamples(): number, getChannels(): number, getSampleRate(): number,
	 *   readSamples(buf: Int16Array, n: number): number }} resource a SoundMgr
	 */
	loadSound(resource, _config) {
		const numSamples = resource.getNumSamples(); // :376
		const riffChans = resource.getChannels(); // :377
		const sampleRate = resource.getSampleRate(); // :378

		let buffer = new Uint8Array(numSamples * 2); // :380–381
		const actualSamples = resource.readSamples(
			new Int16Array(buffer.buffer, 0, numSamples),
			numSamples,
		); // :382
		if (actualSamples === 0) return null; // :383–385

		const cvt = new SDL.SDL_AudioCVT(); // :387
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
			// upstream ignores the result (:388); rule 12 says why the bytes pass unconverted
			Log(
				LogLevel.WARNING,
				"SDLAudio",
				"Cannot convert {} channel(s) at {} Hz: {}",
				riffChans,
				sampleRate,
				SDL.SDL_GetError(),
			);
		}

		const grown = new Uint8Array(actualSamples * 2 * cvt.len_mult); // :390
		grown.set(buffer.subarray(0, actualSamples * 2));
		buffer = grown;
		cvt.buf = buffer; // :391
		cvt.len = actualSamples * 2; // :392
		SDL.SDL_ConvertAudio(cvt); // :393

		const len = Math.trunc(cvt.len * cvt.len_ratio);
		buffer = buffer.subarray(0, len); // :395
		const chunk = SDL.Mix_QuickLoad_RAW(buffer, len); // :396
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
