// SPDX-License-Identifier: GPL-2.0-or-later
// r1672 — wave-10 PLG-3: the ACM reader streams (SoundMgr::read_samples), it does not
// materialise whole sounds.
//
// Oracle: plugins/ACMReader/ACMReader.cpp — `make_new_samples` (:63–76) unpacks ONE block into
// `block` and points `values` at it with `samples_ready`/`samples_left` counters; `read_samples`
// (:78–100) copies at most `count` samples and returns how many it produced; and
// `ReadSamplesIntoChannels` (:102–132) splits the interleaved stream into two planar channels in
// CHANNEL_SPLIT_SAMPLE_SIZE (2048) frames per read. `core/SoundMgr.h:27` is that contract, and
// `GetLengthMs` (:29–35) derives the duration from `samples / channels`.
import assert from "node:assert/strict";
import test from "node:test";
import { BinaryFormatError } from "../src/core/errors.js";
import {
	ACM_WHOLE_DECODE_SAMPLES,
	AcmReader,
	CHANNEL_SPLIT_SAMPLE_SIZE,
	decodeAcm,
} from "../src/plugins/ACMReader/ACMReader.js";

/**
 * A two-block ACM stream: 2^1 bands × 2 subblocks = block_size 4, 8 samples.
 * The block payloads are the ones `acm.test.js` pins to [2, 6, -4, -2, -2, 0, 0, 0].
 */
function acmStream({ channels = 1, sampleCount = 8 } = {}) {
	const bits = [];
	const put = (value, count) => {
		for (let i = 0; i < count; i++) bits.push((value >> i) & 1);
	};
	put(3, 4);
	put(4, 16);
	put(3, 5);
	put(5, 3);
	put(3, 3);
	put(3, 5);
	put(3, 3);
	put(4, 3);
	put(0, 30); // second block: two silent bands, transform history still rings
	const bytes = new Uint8Array(14 + Math.ceil(bits.length / 8));
	const header = new DataView(bytes.buffer);
	header.setUint32(0, 0x01032897, true); // IP_ACM_SIG
	header.setUint32(4, sampleCount, true);
	header.setUint16(8, channels, true);
	header.setUint16(10, 22050, true);
	header.setUint16(12, 0x21, true); // levels 1 (2 bands), subblocks 2
	for (const [i, bit] of bits.entries()) bytes[14 + (i >> 3)] |= bit << (i & 7);
	return bytes;
}

const EXPECTED = [2, 6, -4, -2, -2, 0, 0, 0];

test("r1672: read_samples hands out bounded chunks and reports the count it produced", () => {
	const reader = new AcmReader({ name: "chunked.acm", bytes: acmStream() });
	assert.equal(reader.getChannels(), 1);
	assert.equal(reader.getSampleRate(), 22050);
	assert.equal(reader.getSampleCount(), 8);
	// 8 samples, 1 channel, 22050 Hz: `((8 / 1) * 1000) / 22050` is 0.3628 ms, and
	// SoundMgr.h:29–35 both divides are INTEGER, so the answer is 0 — this pin used
	// to assert the fraction, i.e. the port's own deviation (found-issues AUD-1).
	assert.equal(reader.getLengthMs(), 0, "GetLengthMs truncates twice (SoundMgr.h:29–35)");

	const out = new Int16Array(16);
	// A request larger than one block still returns only what the block holds.
	assert.equal(reader.readSamples(out, 3), 3);
	assert.deepEqual([...out.subarray(0, 3)], EXPECTED.slice(0, 3));
	assert.equal(reader.readSamples(out, 3), 3);
	assert.deepEqual([...out.subarray(0, 3)], EXPECTED.slice(3, 6));
	// The tail is short, and then the stream is exhausted rather than repeating.
	assert.equal(reader.readSamples(out, 4), 2);
	assert.deepEqual([...out.subarray(0, 2)], EXPECTED.slice(6));
	assert.equal(reader.readSamples(out, 4), 0);
	assert.equal(reader.readSamples(out, 4), 0);
});

test("r1672: the whole-buffer helper is the same stream drained, and it caps (rule 21)", () => {
	const bytes = acmStream();
	const whole = decodeAcm({ bytes });
	assert.deepEqual([...whole.samples], EXPECTED);

	// A bounded read sequence produces exactly the same samples as one helper call.
	const reader = new AcmReader({ bytes });
	const chunked = [];
	const chunk = new Int16Array(3);
	for (;;) {
		const n = reader.readSamples(chunk, chunk.length);
		if (!n) break;
		chunked.push(...chunk.subarray(0, n));
	}
	assert.deepEqual(chunked, [...whole.samples]);

	// The cap belongs to the convenience helper only: `AcmReader` streams the same sound with a
	// lower ceiling set by the caller, and the refusal names the streaming alternative.
	assert.throws(
		() => decodeAcm({ name: "capped.acm", bytes, maxSamples: 4 }),
		(err) => err instanceof BinaryFormatError && /whole-buffer cap/.test(err.message),
	);
	const streamed = new AcmReader({ bytes });
	const four = new Int16Array(4);
	assert.equal(streamed.readSamples(four, 4), 4, "the same bytes still stream past the cap");
	assert.deepEqual([...four], EXPECTED.slice(0, 4));
	assert.equal(ACM_WHOLE_DECODE_SAMPLES, 2 ** 24, "the helper's ceiling stays bounded");
});

test("r1672: the reader allocates one decoded block, never the whole sound", () => {
	// block_size comes from the header geometry (rows × bands), not from the sample count:
	// a stream claiming more samples cannot make the reader reserve them.
	const reader = new AcmReader({ bytes: acmStream() });
	assert.equal(reader.block.length, 4, "2 bands × 2 subblocks");
	assert.equal(reader.blockSize, 4);
	assert.equal(reader.samples, 8);
	// Draining leaves the block buffer sized as before — no growth with the stream.
	const sink = new Int16Array(8);
	reader.readSamples(sink, 8);
	assert.equal(reader.block.length, 4);
	assert.equal(reader.samplesLeft, 0);
});

test("r1672: ReadSamplesIntoChannels planarises in CHANNEL_SPLIT_SAMPLE_SIZE frames", () => {
	const reader = new AcmReader({ name: "stereo.acm", bytes: acmStream({ channels: 2 }) });
	assert.equal(reader.getChannels(), 2);
	const left = new Int16Array(8);
	const right = new Int16Array(8);
	const frames = reader.readSamplesIntoChannels(left, right, 4);
	assert.equal(frames, 4, "8 interleaved samples are 4 frames");
	assert.deepEqual([...left.subarray(0, 4)], [2, -4, -2, 0], "even samples are channel 1");
	assert.deepEqual([...right.subarray(0, 4)], [6, -2, 0, 0], "odd samples are channel 2");
	assert.equal(CHANNEL_SPLIT_SAMPLE_SIZE, 2048, "ACMReader.cpp:104 scratch size");

	// An interrupted stream still splits what it has.
	const short = new AcmReader({ name: "short.acm", bytes: acmStream({ channels: 2 }) });
	const l2 = new Int16Array(8);
	const r2 = new Int16Array(8);
	assert.equal(short.readSamplesIntoChannels(l2, r2, 0), 4, "stops after the first chunk's worth");
	assert.deepEqual([...l2.subarray(0, 4)], [2, -4, -2, 0]);
});
