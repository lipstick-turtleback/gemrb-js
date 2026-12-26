// r1757 (wave-14 batch B8, part 2) — the last four rows: Main's own `time`, the custom-font
// search source and the 8-bit channel split.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { WavPcmReader } from "@gemrb-js/formats/plugins/WAVReader/WAVReader.js";
import { initializeSearchPath, mainLoopFrame } from "../src/core/Interface.js";

// --- S2-05 — lastGameUpdate is Main's own sample ---------------------------------------

test("r1757 S2-05: the tick stores the SAME clock sample that decided it (Interface.cpp:1052,1060)", () => {
	// The clock is constant within a frame, so "the tick's own sample" is unambiguous: whatever
	// of the frame's reads it took, the stamp must be that frame's value — and the read count
	// must not grow after the game loop (the old boot driver re-sampled the clock there).
	const perFrame = [1000, 5000, 9000];
	let frame = -1;
	let reads = 0;
	const frameClock = { lastGameUpdate: 0 };
	const run = () => {
		frame += 1;
		const value = perFrame[frame];
		const before = reads;
		mainLoopFrame({
			getMilliseconds: () => (reads++, value),
			lastGameUpdate: frameClock.lastGameUpdate,
			frameClock,
			time: { ticksPerSec: 15 }, // oneTick = 66
			gameLoopSeams: { game: { gameTime: 0 } },
		});
		return reads - before;
	};
	assert.equal(run(), 2, "one frame reads the clock twice (timer sweep + Main's :1052)");
	assert.equal(frameClock.lastGameUpdate, 1000, "the tick stores that frame's own sample");
	run();
	assert.equal(frameClock.lastGameUpdate, 5000, "and the next tick stores its own");
	assert.equal(reads <= 4, true, "no read after either game loop (the old driver re-sampled)");
	assert.equal(frameClock.lastGameUpdate !== 9000, true, "never a later frame's instant");
});

test("r1757 S2-05: a frame that does not tick leaves the stamp alone", () => {
	const samples = [2000, 2030];
	let i = 0;
	const frameClock = { lastGameUpdate: 1990 };
	mainLoopFrame({
		getMilliseconds: () => samples[i++],
		lastGameUpdate: frameClock.lastGameUpdate,
		frameClock,
		time: { ticksPerSec: 15 }, // oneTick 66; 2000 - 1990 = 10 → frozen
		gameLoopSeams: { game: { gameTime: 0 } },
	});
	assert.equal(frameClock.lastGameUpdate, 1990, "frozen frames never move the gate");
	assert.equal(i, 2);
});

// --- S2-06 — the CustomFonts search source --------------------------------------------

function recordingManager() {
	const calls = [];
	return {
		calls,
		addSource(path, label, factory, flags, isPlainDirectory) {
			calls.push({ path, label, flags, isPlainDirectory, importer: factory?.() });
			return true;
		},
		addPathToSource() {},
	};
}

test("r1757 S2-06: CustomFontPath becomes the LAST search source (Interface.cpp:424–425)", () => {
	const rm = recordingManager();
	const ok = initializeSearchPath(
		rm,
		{ GamePath: "/game", GameDataPath: "data", GameType: "bg2", CD: [], CustomFontPath: "/fonts" },
		{ dirExists: () => false, userProfilePath: "" },
	);
	assert.equal(ok, true);
	const font = rm.calls.filter((c) => c.label === "CustomFonts");
	assert.equal(font.length, 1, "the font directory is mounted");
	assert.equal(font[0].path, "/fonts");
	assert.equal(rm.calls.at(-1).label, "CustomFonts", "mounted last, so it has the lowest priority");
	// A plain directory importer, not the cached one (upstream passes PLUGIN_RESOURCE_DIRECTORY).
	assert.equal(font[0].importer.constructor.name, "DirectoryImporter");
	// …and the plain-directory flag that arms "Empty directory given" (ResourceManager.cpp:81–87,
	// wave-15 W15-20: the recorder used to drop this argument, so the pin could not fail).
	assert.equal(
		font[0].isPlainDirectory,
		true,
		"PLUGIN_RESOURCE_DIRECTORY → the empty-folder check",
	);
	assert.equal(font[0].flags ?? 0, 0, "no RM_SILENT: a missing or empty directory warns");
});

test("r1757 S2-06: an empty CustomFontPath mounts nothing", () => {
	const rm = recordingManager();
	initializeSearchPath(
		rm,
		{ GamePath: "/game", GameDataPath: "data", GameType: "bg2", CD: [], CustomFontPath: "" },
		{ dirExists: () => false, userProfilePath: "" },
	);
	assert.equal(rm.calls.filter((c) => c.label === "CustomFonts").length, 0);
});

// --- S2-09 — the 8-bit channel split --------------------------------------------------

/** RIFF/WAVE header + `data` bytes (PCM). */
function mkWav({ channels, bits, data }) {
	const fmt = new Uint8Array(16);
	const fv = new DataView(fmt.buffer);
	fv.setUint16(0, 1, true); // PCM
	fv.setUint16(2, channels, true);
	fv.setUint32(4, 22050, true);
	fv.setUint32(8, 22050 * channels * (bits / 8), true);
	fv.setUint16(12, channels * (bits / 8), true);
	fv.setUint16(14, bits, true);
	const bodyLen = 4 + (8 + 16) + (8 + data.length);
	const out = new Uint8Array(8 + bodyLen);
	const dv = new DataView(out.buffer);
	out.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
	dv.setUint32(4, bodyLen, true);
	out.set([0x57, 0x41, 0x56, 0x45], 8); // WAVE
	out.set([0x66, 0x6d, 0x74, 0x20], 12); // "fmt "
	dv.setUint32(16, 16, true);
	out.set(fmt, 20);
	out.set([0x64, 0x61, 0x74, 0x61], 36); // "data"
	dv.setUint32(40, data.length, true);
	out.set(data, 44);
	return out;
}

test("r1757 S2-09: an 8-bit stereo WAV splits into CONVERTED samples, not raw bytes", () => {
	// Upstream copies raw bytes into the split and declares them 16-bit
	// (OpenALAudio.cpp:617–625) — audible garbage, its own defect. The port decodes
	// (WAVReader.cpp:57–76) and says so; the chunk geometry stays upstream's.
	const data = new Uint8Array([0x00, 0x80, 0xff, 0xc0, 0x40, 0x00]);
	const reader = new WavPcmReader(mkWav({ channels: 2, bits: 8, data }), "eight");
	const left = new Int16Array(8);
	const right = new Int16Array(8);
	const frames = reader.readSamplesIntoChannels(left, right, 8);
	// Upstream's doubled accounting (r1740): the first chunk seeds the count and is then added
	// again, so 3 frames are reported as 6.
	assert.equal(frames, 6, "the :99 double-count is kept");
	// ReadSamples: unsigned 8-bit → signed 16 (sample - 128) << 8
	// The decoded stream for [0x00, 0x80, 0xff, 0xc0, 0x40, 0x00] is
	// [-32768, 0, 32512, -16384, -16384, -32768]; the split then takes every other sample, which
	// is upstream's byte-pair geometry applied to a decoded stream.
	assert.deepEqual(Array.from(left.subarray(0, 3)), [-32768, 32512, -16384]);
	assert.deepEqual(Array.from(right.subarray(0, 3)), [0, 16384, -32768]);
	// A raw-byte copy (upstream's shape) would have produced 0x00ff = 255 here, not 16384.
	assert.notEqual(right[1], 255, "the split is decoded, not reinterpreted");
});

test("r1757 S2-09: a 16-bit stereo WAV splits byte-for-byte like upstream", () => {
	const data = new Uint8Array([0x01, 0x00, 0x02, 0x00, 0x03, 0x00, 0x04, 0x00]);
	const reader = new WavPcmReader(mkWav({ channels: 2, bits: 16, data }), "sixteen");
	const left = new Int16Array(8);
	const right = new Int16Array(8);
	reader.readSamplesIntoChannels(left, right, 8);
	assert.deepEqual([left[0], right[0], left[1], right[1]], [1, 2, 3, 4]);
});
