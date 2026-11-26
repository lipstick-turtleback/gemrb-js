// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Audio/AudioBackend.cpp core/Audio/AudioBackend.h
// Purpose: Audio backend contract — buffer format, source/stream handles, backend plugin.
// Readiness: ported (round 1189)
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-status.md
// End GemRB port metadata

// Faithful port of core/Audio/AudioBackend.{h,cpp} (round 1189). The class is a
// Plugin (platform seam, rule 14): concrete drivers live in the host, this file
// declares the contract the engine speaks. JS has no pure-virtual, so the
// abstract members throw — a concrete driver must implement them.

// "for SDL, and per channel; don't increase too much since it will make the
// volume slider delay" (AudioBackend.h:15).
export const STREAM_QUEUE_MIN_SIZE = 16384; // :15

/** AudioBufferFormat (AudioBackend.h:17–31). */
export class AudioBufferFormat {
	constructor(bits = 0, channels = 0, sampleRate = 0) {
		this.bits = bits; // :18
		this.channels = channels; // :19
		this.sampleRate = sampleRate; // :20
	}

	/** GetNumBytesForMs (AudioBackend.h:22–25) — upstream integer math. */
	getNumBytesForMs(ms) {
		return Math.trunc((this.sampleRate * this.channels * Math.trunc(this.bits / 8) * ms) / 1000); // :23
	}

	/** operator== (AudioBackend.h:27–30). */
	isEqualTo(other) {
		return (
			this.bits === other.bits &&
			this.channels === other.channels &&
			this.sampleRate === other.sampleRate
		); // :28–29
	}
}

/** SoundBufferHandle (AudioBackend.h:33–38). */
export class SoundBufferHandle {
	/** Disposable (:36) — whether the buffer may be evicted from the cache. */
	disposable() {
		throw new Error(
			"SoundBufferHandle.disposable is abstract — a concrete audio driver must override it",
		);
	}
}

/** SoundSourceHandle (AudioBackend.h:40–57). */
export class SoundSourceHandle {
	enqueue(_buffer) {
		throw new Error("SoundSourceHandle.enqueue is abstract"); // :44
	}
	getPosition() {
		throw new Error("SoundSourceHandle.getPosition is abstract"); // :45
	}
	hasFinishedPlaying() {
		throw new Error("SoundSourceHandle.hasFinishedPlaying is abstract"); // :46
	}
	isSpatial() {
		throw new Error("SoundSourceHandle.isSpatial is abstract"); // :47
	}
	reconfigure(_config) {
		throw new Error("SoundSourceHandle.reconfigure is abstract"); // :48
	}
	stop() {
		throw new Error("SoundSourceHandle.stop is abstract"); // :49
	}
	stopLooping() {
		throw new Error("SoundSourceHandle.stopLooping is abstract"); // :50
	}
	setOccluded(_state) {
		throw new Error("SoundSourceHandle.setOccluded is abstract"); // :51
	}
	setPitch(_pitch) {
		throw new Error("SoundSourceHandle.setPitch is abstract"); // :52
	}
	setPosition(_point) {
		throw new Error("SoundSourceHandle.setPosition is abstract"); // :53
	}
	setVolume(_volume) {
		throw new Error("SoundSourceHandle.setVolume is abstract"); // :54
	}
}

/** SoundStreamSourceHandle (AudioBackend.h:59–74). */
export class SoundStreamSourceHandle {
	feed(_format, _memory, _size) {
		throw new Error("SoundStreamSourceHandle.feed is abstract"); // :61
	}
	hasProcessed() {
		throw new Error("SoundStreamSourceHandle.hasProcessed is abstract"); // :62
	}
	pause() {
		throw new Error("SoundStreamSourceHandle.pause is abstract"); // :63
	}
	reclaim() {
		/* for SDLAudio (AudioBackend.h:64) — default no-op */
	}
	resume() {
		throw new Error("SoundStreamSourceHandle.resume is abstract"); // :65
	}
	stop() {
		throw new Error("SoundStreamSourceHandle.stop is abstract"); // :66
	}
	setVolume(_volume) {
		throw new Error("SoundStreamSourceHandle.setVolume is abstract"); // :68
	}
}

/** AudioBackend plugin contract (AudioBackend.h:76–97). */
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
		throw new Error("AudioBackend.createPlaybackSource is abstract"); // :84–85
	}

	createStreamable(_config, _minQueueSize = STREAM_QUEUE_MIN_SIZE) {
		throw new Error("AudioBackend.createStreamable is abstract"); // :86–88
	}

	loadSound(_resource, _config) {
		throw new Error("AudioBackend.loadSound is abstract"); // :89
	}

	getListenerPosition() {
		throw new Error("AudioBackend.getListenerPosition is abstract"); // :91
	}

	setListenerPosition(_point) {
		throw new Error("AudioBackend.setListenerPosition is abstract"); // :92
	}

	/** SetReverbProperties (:93) — "Goodie feature per backend", default no-op. */
	setReverbProperties(_properties) {
		/* per-backend goodie (AudioBackend.h:93) */
	}

	getStreamMode() {
		throw new Error("AudioBackend.getStreamMode is abstract"); // :95
	}
}
