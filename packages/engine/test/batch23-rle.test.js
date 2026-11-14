// Batch 23 Video/RLE decoders (round 399): DecodeRLEData (literal pixels +
// colorKey runs) and FindRLEPos (skip to a pixel coordinate in the compressed
// stream). The RLEIterator lands with the PixelIterator base (Video/Pixels.h).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { decodeRLEData, findRLEPos } from "../src/index.js";

test("DecodeRLEData literal pixels (RLE.h:27–31)", () => {
	const out = decodeRLEData(Uint8Array.from([1, 2, 3]), { w: 3, h: 1 }, 0);
	assert.deepEqual([...out], [1, 2, 3]);
});

test("DecodeRLEData colorKey run (RLE.h:24–26)", () => {
	// colorKey 0, count 2 → run of 3 transparent pixels.
	const out = decodeRLEData(Uint8Array.from([0, 2]), { w: 3, h: 1 }, 0);
	assert.deepEqual([...out], [0, 0, 0]);
});

test("DecodeRLEData mixed literals and runs (RLE.h:18–34)", () => {
	// 1, run of 2 zeros, 2 → [1, 0, 0, 2]
	const out = decodeRLEData(Uint8Array.from([1, 0, 1, 2]), { w: 4, h: 1 }, 0);
	assert.deepEqual([...out], [1, 0, 0, 2]);
});

test("DecodeRLEData clamps a run to the buffer end (RLE.h:25)", () => {
	// run claims 10 pixels but only 3 remain.
	const out = decodeRLEData(Uint8Array.from([0, 9]), { w: 3, h: 1 }, 0);
	assert.deepEqual([...out], [0, 0, 0]);
});

test("DecodeRLEData 2D buffer (RLE.h:14)", () => {
	const out = decodeRLEData(Uint8Array.from([1, 2, 3, 4]), { w: 2, h: 2 }, 0);
	assert.deepEqual([...out], [1, 2, 3, 4]);
});

test("FindRLEPos skips literal pixels (RLE.h:39–50)", () => {
	const data = Uint8Array.from([1, 2, 3, 4]);
	assert.equal(findRLEPos(data, 4, { x: 2, y: 0 }, 0), 2);
	assert.equal(findRLEPos(data, 4, { x: 0, y: 0 }, 0), 0);
});

test("FindRLEPos skips a colorKey run (RLE.h:43–45)", () => {
	// run of 3 zeros (pixels 0..2), then pixel 3 at byte index 2.
	const data = Uint8Array.from([0, 2, 5]);
	assert.equal(findRLEPos(data, 4, { x: 3, y: 0 }, 0), 2);
});
