// WAV header parser tests — port of GemRB plugins/WAVReader/WAVReader.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import { strict as assert } from "node:assert";
import test from "node:test";

import { parseWavHeader } from "../../engine/src/plugins/WAVReader/WAVReader.js";

/** Build a minimal RIFF/WAVE buffer. */
function mkWav({ channels = 1, sampleRate = 22050, bits = 16, dataLen = 100, fact = false } = {}) {
	const fmtLen = 16;
	const chunks = [];
	const fmt = new Uint8Array(fmtLen);
	const fv = new DataView(fmt.buffer);
	fv.setUint16(0, 1, true); // PCM
	fv.setUint16(2, channels, true);
	fv.setUint32(4, sampleRate, true);
	fv.setUint32(8, sampleRate * channels * (bits / 8), true);
	fv.setUint16(12, channels * (bits / 8), true);
	fv.setUint16(14, bits, true);
	chunks.push(["fmt ", fmt]);
	if (fact) {
		const f = new Uint8Array(4);
		new DataView(f.buffer).setUint32(0, dataLen / (bits / 8), true);
		chunks.push(["fact", f]);
	}
	chunks.push(["data", new Uint8Array(dataLen)]);
	let bodyLen = 4; // "WAVE"
	for (const [, b] of chunks) bodyLen += 8 + b.length;
	const out = new Uint8Array(12 + bodyLen - 4);
	const dv = new DataView(out.buffer);
	out.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
	dv.setUint32(4, bodyLen, true);
	out.set([0x57, 0x41, 0x56, 0x45], 8); // WAVE
	let off = 12;
	for (const [tag, b] of chunks) {
		for (let i = 0; i < 4; i++) out[off + i] = tag.charCodeAt(i);
		dv.setUint32(off + 4, b.length, true);
		out.set(b, off + 8);
		off += 8 + b.length;
	}
	return out;
}

test("parses a 16-bit mono WAV header (WAVReader.cpp:109–171)", () => {
	const h = parseWavHeader(mkWav({ channels: 1, sampleRate: 22050, bits: 16, dataLen: 100 }));
	assert.equal(h.channels, 1);
	assert.equal(h.sampleRate, 22050);
	assert.equal(h.is16bit, true);
	assert.equal(h.samples, 50, "100 bytes / 2");
	assert.equal(h.dataLength, 100);
});

test("parses 8-bit stereo and skips a fact chunk", () => {
	const h = parseWavHeader(
		mkWav({ channels: 2, sampleRate: 44100, bits: 8, dataLen: 64, fact: true }),
	);
	assert.equal(h.channels, 2);
	assert.equal(h.sampleRate, 44100);
	assert.equal(h.is16bit, false);
	assert.equal(h.samples, 64, "8-bit: one byte per sample");
});

test("rejects non-RIFF / non-PCM", () => {
	assert.throws(() => parseWavHeader(new Uint8Array(64)), /not RIFF/);
	const bad = mkWav();
	new DataView(bad.buffer).setUint16(20, 3, true); // formatTag = 3 (float)
	assert.throws(() => parseWavHeader(bad), /not PCM/);
});
