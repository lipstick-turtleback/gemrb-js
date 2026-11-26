// AudioBackend contract pins — core/Audio/AudioBackend.h:15–97.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	AudioBackend,
	AudioBufferFormat,
	SoundStreamSourceHandle,
	STREAM_QUEUE_MIN_SIZE,
} from "../src/index.js";

test("GetNumBytesForMs keeps upstream integer math (:22–25)", () => {
	const f = new AudioBufferFormat(16, 2, 44100);
	assert.equal(f.getNumBytesForMs(1000), 176400);
	assert.equal(f.getNumBytesForMs(3), 529, "integer division truncates (:23)");
	// bits/8 truncates first (bits=8 → 1 byte/channel)
	assert.equal(new AudioBufferFormat(8, 1, 22050).getNumBytesForMs(500), 11025);
	assert.equal(new AudioBufferFormat().getNumBytesForMs(100), 0);
});

test("format equality compares all three fields (:27–30)", () => {
	const a = new AudioBufferFormat(16, 2, 44100);
	assert.equal(a.isEqualTo(new AudioBufferFormat(16, 2, 48000)), false);
	assert.equal(a.isEqualTo(new AudioBufferFormat(16, 2, 44100)), true);
});

test("backend defaults and abstract seams (:83–95)", () => {
	assert.equal(STREAM_QUEUE_MIN_SIZE, 16384, ":15");
	assert.equal(Object.isFrozen(AudioBackend.StreamMode), true);
	assert.equal(AudioBackend.StreamMode.POLLING, 0);
	assert.equal(AudioBackend.StreamMode.WAITING, 1);

	const backend = new AudioBackend();
	assert.equal(backend.hasOcclusionFeature(), false, ":83 default false");
	assert.throws(() => backend.init(), /abstract/); // :81
	assert.throws(() => backend.loadSound({}, {}), /abstract/); // :89
	assert.doesNotThrow(() => backend.setReverbProperties({}), ":93 default no-op");
	assert.doesNotThrow(() => new SoundStreamSourceHandle().reclaim(), ":64 default no-op");
});
