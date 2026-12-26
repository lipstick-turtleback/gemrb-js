// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/NullSound/NullSound.cpp plugins/NullSound/NullSound.h
// Purpose: NullSound implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// 1:1 port of GemRB's NullSound plugin (NullSound.h/.cpp): the `none` audio driver.
// Every capability is accepted and silently dropped — the handle types report the
// "already finished / freely disposable" answers so callers never wait on it.
// Upstream registers it as PLUGIN_DRIVER(NullSound, "none") (NullSound.cpp:31); the
// port publishes the same name through `name` so AudioDriverName="none" resolves here.

import {
	AudioBackend,
	SoundBufferHandle,
	SoundSourceHandle,
	SoundStreamSourceHandle,
} from "../../core/Audio/AudioBackend.js";

/** NullSoundBufferHandle (NullSound.h:12–15) — always disposable. */
export class NullSoundBufferHandle extends SoundBufferHandle {
	disposable() {
		return true;
	}
}

/** NullSoundSourceHandle (NullSound.h:17–35). */
export class NullSoundSourceHandle extends SoundSourceHandle {
	/** `static AudioPoint nullPoint` (NullSound.cpp:9) — shared, never mutated. */
	static nullPoint = Object.freeze({ x: 0, y: 0, z: 0 });

	/** operator== (:28) — a null source equals every source. */
	equals(_other) {
		return true;
	}

	enqueue(_buffer) {
		return true;
	}

	getPosition() {
		return NullSoundSourceHandle.nullPoint;
	}

	hasFinishedPlaying() {
		return true;
	}

	isSpatial() {
		return false;
	}

	reconfigure(_config) {
		/* null */
	}

	stop() {
		/* null */
	}

	stopLooping() {
		/* null */
	}

	setOccluded(_state) {
		/* null */
	}

	setPitch(_pitch) {
		/* null */
	}

	setPosition(_point) {
		/* null */
	}

	setVolume(_volume) {
		/* null */
	}
}

/** NullSoundStreamSourceHandle (NullSound.h:37–49). */
export class NullSoundStreamSourceHandle extends SoundStreamSourceHandle {
	feed(_format, _memory, _size) {
		return true;
	}

	hasProcessed() {
		return true;
	}

	pause() {
		/* null */
	}

	resume() {
		/* null */
	}

	stop() {
		/* null */
	}

	setVolume(_volume) {
		/* null */
	}
}

/** NullSound (NullSound.h:51–68) — the driver itself. */
export class NullSound extends AudioBackend {
	/** PLUGIN_DRIVER(NullSound, "none") (NullSound.cpp:31). */
	static name = "none";

	constructor() {
		super();
		this.point = { x: 0, y: 0, z: 0 };
	}

	init() {
		return true;
	}

	createPlaybackSource(_config, _priority = false) {
		return new NullSoundSourceHandle();
	}

	createStreamable(_config, _minQueueSize = 0) {
		return new NullSoundStreamSourceHandle();
	}

	loadSound(_resource, _config) {
		return new NullSoundBufferHandle();
	}

	hasOcclusionFeature() {
		return false;
	}

	getListenerPosition() {
		return this.point;
	}

	setListenerPosition(point) {
		this.point = point;
	}

	getStreamMode() {
		return AudioBackend.StreamMode.POLLING;
	}
}
