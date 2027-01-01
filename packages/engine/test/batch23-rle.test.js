// Batch 23 Video/RLE decoders (round 399): DecodeRLEData (literal pixels +
// colorKey runs) and FindRLEPos (skip to a pixel coordinate in the compressed
// stream). The RLEIterator lands with the PixelIterator base (Video/Pixels.h).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Direction, decodeRLEData, findRLEPos, RLEIterator } from "../src/index.js";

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

test("DecodeRLEData complains of missing pixels only: a last mark without its count is whole", () => {
	const lines = [];
	const writer = { writeLogMessage: (message) => lines.push(message.message), flush() {} };
	addLogWriter(writer);
	try {
		// as BOOT01D of IWD:EE ends
		assert.deepEqual([...decodeRLEData(Uint8Array.from([1, 2, 0]), { w: 3, h: 1 }, 0)], [1, 2, 0]);
		assert.deepEqual(lines, []);
		assert.deepEqual(
			[...decodeRLEData(Uint8Array.from([1, 2, 0]), { w: 4, h: 1 }, 0)],
			[1, 2, 0, 0],
		);
		assert.equal(lines.length, 1, "here a pixel is missing");
	} finally {
		removeLogWriter(writer);
	}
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

// ── RLEIterator (RLE.h:60–136) ──────────────────────────────────────────────

const mkIter = (xdir = Direction.Forward, ydir = Direction.Forward) =>
	new RLEIterator(Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]), xdir, ydir, { w: 4, h: 2 }, 0);

test("RLEIterator position init (RLE.h:55–60, Pixels.h:364–376)", () => {
	assert.deepEqual(mkIter().position(), { x: 0, y: 0 });
	assert.deepEqual(mkIter(Direction.Reverse, Direction.Reverse).position(), { x: 3, y: 1 });
});

test("RLEIterator advance navigation + wrap (RLE.h:66–92)", () => {
	const it = mkIter();
	it.advance(1);
	assert.equal(it.position().x, 1);
	it.advance(3);
	assert.deepEqual(it.position(), { x: 0, y: 1 }, "row wrap");
	it.advance(0);
	assert.deepEqual(it.position(), { x: 0, y: 1 }, "no-op");
	// NOTE: leftward advance over literal pixels loops in upstream too
	// (--pixelsToAdvance moves away from 0); only forward is exercised here.
});

test("RLEIterator advance across a colorKey run (RLE.h:93–122)", () => {
	// 8 transparent pixels (colorkey 0, count 7) then a literal.
	const it = new RLEIterator(
		Uint8Array.from([0, 7, 9]),
		Direction.Forward,
		Direction.Forward,
		{ w: 8, h: 1 },
		0,
	);
	it.advance(5);
	assert.equal(it.position().x, 5);
	assert.ok(it.transQueue > 0, "inside the run");
});

test("RLEIterator clone copies state (RLE.h:62–65)", () => {
	const it = mkIter();
	it.advance(2);
	const c = it.clone();
	assert.deepEqual(c.position(), it.position());
	assert.equal(c.dataPos, it.dataPos);
});
