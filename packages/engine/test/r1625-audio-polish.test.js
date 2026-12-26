// r1625 audio polish pins (plan: packages/engine-docs/mechanics/presentation/audio.md):
//  A9 Ambient ieWord/ieDword unsigned wraps (Ambient.cpp:13–21, :33–40)
//  A8 WAVReader zero-filled fmt fields beyond fmtLen (WAVReader.cpp:139–143)
//  (the A2/A3/A5 driver-seam pins moved to r1698-sdl-audio.test.js with the literal SDLAudio port)
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel as LOG_LEVEL } from "@gemrb-js/formats/core/Logging/Logger.js";
import { parseWavHeader } from "@gemrb-js/formats/plugins/WAVReader/WAVReader.js";
import { Ambient } from "../src/core/Audio/Ambient.js";

// ---------- A9: Ambient unsigned wraps ----------

test("r1625 A9: Ambient.getTotalGain wraps mod 2^16 like ieWord (Ambient.cpp:13–21)", () => {
	const a = new Ambient();
	a.gain = 0xffff; // ieWord max
	a.gainVariance = 0x7fff; // the largest: it is signed (AMBIPITCH-1)
	let sawWrap = false;
	for (let i = 0; i < 200; i++) {
		const g = a.getTotalGain();
		assert.ok(Number.isInteger(g) && g >= 0 && g <= 0xffff, `ieWord range, got ${g}`);
		// unwrapped the sum can reach 65535+32767 = 98302 > 65535; a result below
		// 32768 proves the mod-2^16 wrap fired
		if (g < 32768) sawWrap = true;
	}
	assert.ok(sawWrap, "wrap observed (statistically certain over 200 draws)");
});

test("r1625 A9: Ambient.getTotalPitch wraps mod 2^32 like ieDword (Ambient.cpp:33–40)", () => {
	const a = new Ambient();
	a.pitchVariance = 0x80000000; // uncapped; base 100
	let sawWrap = false;
	for (let i = 0; i < 200; i++) {
		const p = a.getTotalPitch();
		assert.ok(Number.isInteger(p) && p >= 0 && p <= 0xffffffff, `ieDword range, got ${p}`);
		// unwrapped the sum goes negative about half the time; a value above
		// 0x80000000 proves the >>>0 wrap fired
		if (p > 0x80000000) sawWrap = true;
	}
	assert.ok(sawWrap, "wrap observed (statistically certain over 200 draws)");
});

test("AMBIPITCH-1: a variance of -1 is as small as one of 1", () => {
	const a = new Ambient();
	a.gain = 60;
	a.gainVariance = 0xffff;
	a.pitchVariance = 0xffffffff;
	const range = (get) => {
		const drawn = Array.from({ length: 300 }, get);
		return [Math.min(...drawn), Math.max(...drawn)];
	};
	assert.deepEqual(
		range(() => a.getTotalGain()),
		[59, 61],
	);
	assert.deepEqual(
		range(() => a.getTotalPitch()),
		[99, 101],
	);
});

// ---------- A8: WAVReader short fmt chunk zero-fills ----------

function wavBytes(fmtLen, fmtPayload, dataLen) {
	const head = new Uint8Array(12 + 8 + fmtLen + 8);
	const w = (o, s) => {
		for (let i = 0; i < s.length; i++) head[o + i] = s.charCodeAt(i);
	};
	w(0, "RIFF");
	head.set([0, 0, 0, 0], 4);
	w(8, "WAVE");
	w(12, "fmt ");
	head.set(new Uint8Array(new Uint32Array([fmtLen]).buffer), 16);
	head.set(fmtPayload.subarray(0, fmtLen), 20);
	const d = 20 + fmtLen;
	w(d, "data");
	head.set(new Uint8Array(new Uint32Array([dataLen]).buffer), d + 4);
	return head.subarray(0, d + 8);
}

test("r1625 A8: fmt chunk shorter than 16 bytes zero-fills the missing fields (WAVReader.cpp:139–143)", () => {
	// fmtLen = 10: wFormatTag(2) nChannels(2) nSamplesPerSec(4) nAvgBytesPerSec(4) —
	// wBitsPerSample sits at offset 14, beyond the chunk → must read 0, not the
	// "data" fourcc bytes the old code consumed.
	const fmt = new Uint8Array(16);
	const v = new DataView(fmt.buffer);
	v.setUint16(0, 1, true); // PCM
	v.setUint16(2, 1, true); // mono
	v.setUint32(4, 8000, true); // 8 kHz
	const h = parseWavHeader(wavBytes(10, fmt, 16));
	assert.equal(h.channels, 1);
	assert.equal(h.sampleRate, 8000);
	assert.equal(h.bitsPerSample, 0, "beyond-chunk field zero-filled like the memset struct");
	assert.equal(h.is16bit, false);
	assert.equal(h.samples, 16, "8-bit → samples = data length");
});

test("r1625 A8: full 16-byte fmt still parses as before", () => {
	const fmt = new Uint8Array(16);
	const v = new DataView(fmt.buffer);
	v.setUint16(0, 1, true);
	v.setUint16(2, 2, true);
	v.setUint32(4, 22050, true);
	v.setUint16(14, 16, true);
	const h = parseWavHeader(wavBytes(16, fmt, 400));
	assert.equal(h.channels, 2);
	assert.equal(h.sampleRate, 22050);
	assert.equal(h.is16bit, true);
	assert.equal(h.samples, 200);
});

// The boot.js createHostAudioBackend seam pins lived here. That stand-in was replaced by the
// literal plugins/SDLAudio port in r1698; its laws are pinned in r1698-sdl-audio.test.js.
