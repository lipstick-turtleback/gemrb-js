// SPDX-License-Identifier: GPL-2.0-or-later
// Executable checks for docs/engine/mechanics/presentation/audio.md §2b ("which reader gets
// a sound") — the port-map row and the paragraph that follow it.
//
// The page states a rule-13 boundary: Ogg decode is ENGINE side, synchronous, and the
// platform boundary is only the device. The law is libvorbisfile's, which GemRB links and
// `plugins/OGGReader/vorbisfile.js` shims: `ov_read` returns interleaved S16LE PCM, converts
// each sample with vorbis_ftoi (round to nearest, ties to even), clamps to [-32768, 32767],
// advances the packet and returns BYTES (vorbisfile.js:127–149; the C++ caller is
// OGGReader::read_samples, OGGReader.cpp:95–120). Nothing here may be a Promise: an async
// host decode would be the stand-in the page rules out.
//
// So these tests drive the real shim and the real reader method over a hand-filled
// `OggVorbisFile` (its documented state: `vf` = decoder handle, `channels`, `pcm` per-channel
// Float32 packets, `pcmOffset`/`pcmLength`, `eof`) — no game data, no device.

import assert from "node:assert/strict";
import test from "node:test";
import { OggReader } from "../../../packages/engine/src/plugins/OGGReader/OGGReader.js";
import {
	OggVorbisFile,
	ov_clear,
	ov_read,
} from "../../../packages/engine/src/plugins/OGGReader/vorbisfile.js";

/** A decoder whose current packet is already decoded: `frames` frames, `ch` channels. */
function packetOf(frames, ch, fill) {
	const vf = new OggVorbisFile();
	vf.vf = { stubbed: true }; // the decoder handle `ov_read` only truth-tests
	vf.channels = ch;
	vf.rate = 22050;
	vf.pcm = Array.from({ length: ch }, (_, c) =>
		Float32Array.from({ length: frames }, (_, f) => fill(f, c)),
	);
	vf.pcmOffset = 0;
	vf.pcmLength = frames;
	vf.eof = true; // no next packet: the test's packet is the whole stream
	return vf;
}

test("ov_read: S16LE interleaved, round half to even, clamped (vorbisfile.js:132–150)", () => {
	// 4 stereo frames. ftoi(v*32768): 0 → 0; 0.5/32768 → 0 (ties to even);
	// 1.5/32768 → 2 (ties to even); 2.0 → 65536 → clamp 32767.
	const vf = packetOf(4, 2, (f, c) => {
		if (f === 0) return 0;
		if (f === 1) return 0.5 / 32768;
		if (f === 2) return 1.5 / 32768;
		return c === 0 ? 2.0 : -2.0;
	});
	const out = new Int16Array(8);
	const bytes = ov_read(vf, out, 0, out.length * 2);
	assert.equal(bytes, 16, "ov_read returns BYTES, as libvorbisfile does");
	assert.deepEqual([...out], [0, 0, 0, 0, 2, 2, 32767, -32768]);
	assert.equal(vf.pcmOffset, 4, "the packet advanced");
});

test("ov_read: never reads past the current packet, and 0 at EOF", () => {
	const vf = packetOf(3, 1, (f) => (f + 1) / 32768);
	const out = new Int16Array(8);
	assert.equal(ov_read(vf, out, 0, 8 * 2), 6, "capped at pcmLength, not at length");
	assert.equal(vf.pcmOffset, 3);
	assert.equal(ov_read(vf, out, 0, 8 * 2), 0, "eof with an empty packet reads nothing");
});

test("ov_read and readSamples are synchronous: a number, never a promise", () => {
	const vf = packetOf(2, 1, () => 0.25);
	const out = new Int16Array(4);
	const bytes = ov_read(vf, out, 0, out.length * 2);
	assert.equal(typeof bytes, "number");
	assert.equal(typeof bytes?.then, "undefined", "no host decode hook: the call returns data");

	const reader = Object.create(OggReader.prototype);
	reader.oggStream = packetOf(5, 1, (f) => f / 32768);
	reader.channels = 1;
	reader.samplesLeft = 5;
	const got = reader.readSamples(new Int16Array(16), 16);
	assert.equal(typeof got, "number");
	assert.equal(typeof got?.then, "undefined");
	assert.equal(got, 5);
	assert.equal(reader.samplesLeft, 0);
});

test("readSamples clamps the request to samplesLeft (OGGReader.cpp:99–101)", () => {
	const reader = Object.create(OggReader.prototype);
	reader.oggStream = packetOf(10, 1, () => 0);
	reader.channels = 1;
	reader.samplesLeft = 4;
	const buffer = new Int16Array(32);
	assert.equal(reader.readSamples(buffer, 32), 4, "asked for 32, only 4 frames left");
	assert.equal(reader.samplesLeft, 0);
});

test("ov_clear drops the decoder and the packet", () => {
	const vf = packetOf(1, 1, () => 0);
	assert.equal(ov_clear(vf), 0);
	assert.equal(vf.vf, null);
	assert.equal(vf.pcm, null);
});
