// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Audio/AudioBackend.cpp core/Audio/AudioBackend.h
// Purpose: AudioBackend implementation for audio playback and spatial sound.
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful port of core/Audio/AudioBackend.{h,cpp} (round 1189). The class is a
// Plugin (platform seam, rule 14): concrete drivers live in the host, this file
// declares the contract the engine speaks. JS has no pure-virtual, so the
// abstract members throw — a concrete driver must implement them.

// "for SDL, and per channel; don't increase too much since it will make the
// volume slider delay" (AudioBackend.h:16).
export const STREAM_QUEUE_MIN_SIZE = 16384; // :17

/** AudioBufferFormat (AudioBackend.h:19–33). */
export class AudioBufferFormat {
	constructor(bits = 0, channels = 0, sampleRate = 0) {
		this.bits = bits; // :20
		this.channels = channels; // :21
		this.sampleRate = sampleRate; // :22
	}

	/** GetNumBytesForMs (AudioBackend.h:24–27) — upstream integer math. */
	getNumBytesForMs(ms) {
		return Math.trunc((this.sampleRate * this.channels * Math.trunc(this.bits / 8) * ms) / 1000); // :26
	}

	/** operator== (AudioBackend.h:29–32). */
	isEqualTo(other) {
		return (
			this.bits === other.bits &&
			this.channels === other.channels &&
			this.sampleRate === other.sampleRate
		); // :31
	}
}

/** SoundBufferHandle (AudioBackend.h:35–40). */
export class SoundBufferHandle {
	/** Disposable (:39) — whether the buffer may be evicted from the cache. */
	disposable() {
		throw new Error(
			"SoundBufferHandle.disposable is abstract — a concrete audio driver must override it",
		);
	}
}

/** SoundSourceHandle (AudioBackend.h:42–59). */
export class SoundSourceHandle {
	enqueue(_buffer) {
		throw new Error("SoundSourceHandle.enqueue is abstract"); // :48
	}
	getPosition() {
		throw new Error("SoundSourceHandle.getPosition is abstract"); // :49
	}
	hasFinishedPlaying() {
		throw new Error("SoundSourceHandle.hasFinishedPlaying is abstract"); // :50
	}
	isSpatial() {
		throw new Error("SoundSourceHandle.isSpatial is abstract"); // :51
	}
	reconfigure(_config) {
		throw new Error("SoundSourceHandle.reconfigure is abstract"); // :52
	}
	stop() {
		throw new Error("SoundSourceHandle.stop is abstract"); // :53
	}
	stopLooping() {
		throw new Error("SoundSourceHandle.stopLooping is abstract"); // :54
	}
	setOccluded(_state) {
		throw new Error("SoundSourceHandle.setOccluded is abstract"); // :55
	}
	setPitch(_pitch) {
		throw new Error("SoundSourceHandle.setPitch is abstract"); // :56
	}
	setPosition(_point) {
		throw new Error("SoundSourceHandle.setPosition is abstract"); // :57
	}
	setVolume(_volume) {
		throw new Error("SoundSourceHandle.setVolume is abstract"); // :58
	}
}

/** SoundStreamSourceHandle (AudioBackend.h:61–73). */
export class SoundStreamSourceHandle {
	feed(_format, _memory, _size) {
		throw new Error("SoundStreamSourceHandle.feed is abstract"); // :65
	}
	hasProcessed() {
		throw new Error("SoundStreamSourceHandle.hasProcessed is abstract"); // :66
	}
	pause() {
		throw new Error("SoundStreamSourceHandle.pause is abstract"); // :67
	}
	reclaim() {
		/* for SDLAudio (AudioBackend.h:68) — default no-op */
	}
	resume() {
		throw new Error("SoundStreamSourceHandle.resume is abstract"); // :69
	}
	stop() {
		throw new Error("SoundStreamSourceHandle.stop is abstract"); // :70
	}
	setVolume(_volume) {
		throw new Error("SoundStreamSourceHandle.setVolume is abstract"); // :72
	}
}

/** AudioBackend plugin contract (AudioBackend.h:75–95). */
export class AudioBackend {
	/** StreamMode (:78–79). */
	static StreamMode = Object.freeze({ POLLING: 0, WAITING: 1 });

	init() {
		throw new Error("AudioBackend.init is abstract"); // :81
	}

	/** HasOcclusionFeature (:83) — upstream default false. */
	hasOcclusionFeature() {
		return false; // :83
	}

	createPlaybackSource(_config, _priority = false) {
		throw new Error("AudioBackend.createPlaybackSource is abstract"); // :84
	}

	createStreamable(_config, _minQueueSize = STREAM_QUEUE_MIN_SIZE) {
		throw new Error("AudioBackend.createStreamable is abstract"); // :85–87
	}

	loadSound(_resource, _config) {
		throw new Error("AudioBackend.loadSound is abstract"); // :88
	}

	getListenerPosition() {
		throw new Error("AudioBackend.getListenerPosition is abstract"); // :90
	}

	setListenerPosition(_point) {
		throw new Error("AudioBackend.setListenerPosition is abstract"); // :91
	}

	/** SetReverbProperties (:92) — "Goodie feature per backend", default no-op. */
	setReverbProperties(_properties) {
		/* per-backend goodie (AudioBackend.h:92) */
	}

	getStreamMode() {
		throw new Error("AudioBackend.getStreamMode is abstract"); // :94
	}
}
