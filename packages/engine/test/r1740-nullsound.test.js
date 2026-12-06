// r1740 (parity wave 13, S1-09): plugins/NullSound — the `none` audio driver — is a
// real port, and a headless boot installs it instead of a bare null.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import {
	AudioBackend,
	SoundBufferHandle,
	SoundSourceHandle,
	SoundStreamSourceHandle,
} from "../src/core/Audio/AudioBackend.js";
import {
	NullSound,
	NullSoundBufferHandle,
	NullSoundSourceHandle,
	NullSoundStreamSourceHandle,
} from "../src/plugins/NullSound/NullSound.js";

test("NullSound is the `none` driver: every capability admits and drops (NullSound.h:12–68)", () => {
	const driver = new NullSound();
	assert.equal(NullSound.name, "none", 'PLUGIN_DRIVER(NullSound, "none"), NullSound.cpp:31');
	assert.ok(driver instanceof AudioBackend);
	assert.equal(driver.init(), true);
	assert.equal(driver.hasOcclusionFeature(), false);
	assert.equal(driver.getStreamMode(), AudioBackend.StreamMode.POLLING, "POLLING, not WAITING");

	const src = driver.createPlaybackSource({}, false);
	assert.ok(src instanceof NullSoundSourceHandle);
	assert.ok(src instanceof SoundSourceHandle);
	assert.equal(src.hasFinishedPlaying(), true, "callers never wait on a null source");
	assert.equal(src.isSpatial(), false);
	assert.equal(src.enqueue(new NullSoundBufferHandle()), true);
	assert.deepEqual(src.getPosition(), { x: 0, y: 0, z: 0 });
	assert.equal(src.equals({}), true);
	for (const fn of ["reconfigure", "stop", "stopLooping", "setOccluded", "setPitch"]) {
		assert.doesNotThrow(() => src[fn](0));
	}
	assert.doesNotThrow(() => src.setPosition({ x: 1, y: 2, z: 3 }));
	assert.doesNotThrow(() => src.setVolume(100));
	assert.deepEqual(src.getPosition(), { x: 0, y: 0, z: 0 }, "setPosition is a no-op");

	const stream = driver.createStreamable({}, 16);
	assert.ok(stream instanceof NullSoundStreamSourceHandle);
	assert.ok(stream instanceof SoundStreamSourceHandle);
	assert.equal(stream.feed({}, new Uint8Array(2), 2), true);
	assert.equal(stream.hasProcessed(), true);
	for (const fn of ["pause", "resume", "stop", "setVolume"]) {
		assert.doesNotThrow(() => stream[fn](0));
	}

	const buf = driver.loadSound({}, {});
	assert.ok(buf instanceof NullSoundBufferHandle);
	assert.ok(buf instanceof SoundBufferHandle);
	assert.equal(buf.disposable(), true);

	// the listener point is stored (SetListenerPosition/GetListenerPosition, NullSound.h:61–62)
	const point = { x: 5, y: 6, z: 7 };
	driver.setListenerPosition(point);
	assert.equal(driver.getListenerPosition(), point);
});
