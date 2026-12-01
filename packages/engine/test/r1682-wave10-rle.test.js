// SPDX-License-Identifier: GPL-2.0-or-later
// r1682 pin — W10-UIC-13: the RLE pixel path seeks its sprite instead of expanding it.
//
// Oracle: PixelFormatIterator::InitImp (Pixels.cpp:13–27) does NOT decode an RLE sprite.
// It moves the compressed pointer with `FindRLEPos(rledata, pitch, p, colorKey)`
// (RLE.h:39–50) — `p` being (clip.w-1, clip.h-1) on the reverse axes, clip.x/clip.y
// ignored — and wraps it in an `RLEIterator` (RLE.h:56–135) that decodes one pixel per
// advance through a `transQueue` run counter. The port expanded the WHOLE sprite with
// `decodeRLEData` and then indexed the buffer, so the seek never ran; and that expander
// read past the end of a short stream (JS gives `undefined` → NaN), where upstream
// simply over-reads its own buffer.
import assert from "node:assert/strict";
import test from "node:test";
import { PixelFormat, PixelFormatIterator } from "../src/core/Video/Pixels.js";
import { decodeRLEData, findRLEPos, RLEIterator } from "../src/core/Video/RLE.js";

/** A palette that maps an index to itself, so a read is easy to assert. */
const palette = {
	getColorAt: (idx) => ({ r: idx, g: idx, b: idx, a: 255 }),
};

/** RLE8Bit palette format with colorKey 0 (Pixels.h:64–74). */
function rleFormat() {
	const f = PixelFormat.rle8Bit(palette, 0);
	return f;
}

// A 4x2 sprite, colorKey 0:
//   row 0: 1 2 3 4
//   row 1: 5 0 0 6     — one transparent run of two pixels (0x00 count 1 means 2 pixels
//                        with `1 + count`, RLE.h:26)
const STREAM = Uint8Array.from([1, 2, 3, 4, 5, 0, 1, 6]);

test("W10-UIC-13: findRLEPos seeks the compressed stream to a pixel (RLE.h:39–50)", () => {
	// pixel (0,0) is the very first byte
	assert.equal(findRLEPos(STREAM, 4, { x: 0, y: 0 }, 0), 0);
	// pixel (3,0): skip 3 literals
	assert.equal(findRLEPos(STREAM, 4, { x: 3, y: 0 }, 0), 3);
	// pixel (0,1): skip 4 literals of row 0
	assert.equal(findRLEPos(STREAM, 4, { x: 0, y: 1 }, 0), 4);
	// pixel (3,1): skip 5 literals, then the run header + its count byte
	assert.equal(findRLEPos(STREAM, 4, { x: 3, y: 1 }, 0), 7);
});

test("W10-UIC-13: PixelFormatIterator over an RLE sprite reads through the seek", () => {
	const format = rleFormat();
	const it = new PixelFormatIterator(STREAM, 4, format, { x: 0, y: 0, w: 4, h: 2 });
	assert.ok(it.imp instanceof RLEIterator, "the RLE branch builds an RLEIterator");
	assert.equal(it.imp.dataPos, 0, "clip origin (0,0) seeks to the first byte");
	// mirror the row: 1 2 3 4 then 5 transparent transparent 6
	const row = [];
	for (let i = 0; i < 8; i++) {
		const c = it.readRGBA();
		row.push(c.a === 0 ? "t" : c.r);
		it.advance(1);
	}
	assert.deepEqual(row, [1, 2, 3, 4, 5, "t", "t", 6]);
});

test("W10-UIC-13: a clip inside the sprite starts at the matching stream offset", () => {
	const format = rleFormat();
	// BAM sprites hand a PixelFormatIterator the CLIP, not the whole sprite
	const it = new PixelFormatIterator(STREAM, 4, format, { x: 2, y: 1, w: 2, h: 1 });
	// the seek lands on the clip's linear pixel (row 1, col 2 = the second pixel of the
	// transparent run), which is exactly the position the old full-decode workaround got
	// by indexing the expanded buffer — the deviation that keeps clip.x/clip.y honoured
	// where upstream ignores them on the RLE branch (Pixels.cpp:15–26)
	assert.equal(it.imp.transQueue, 1, "one pixel of the two-pixel run is before the clip");
	assert.equal(it.readRGBA().a, 0, "inside the run: transparent");
	it.advance(1);
	assert.equal(it.readRGBA().r, 6, "the pixel after the run");
});

test("W10-UIC-13: a reverse-y RLE iterator seeks to the last row", () => {
	const format = rleFormat();
	const it = new PixelFormatIterator(
		STREAM,
		4,
		format,
		{ x: 0, y: 0, w: 4, h: 2 },
		-1, // xdir Reverse
		-1, // ydir Reverse
	);
	// p = clip origin + (clip.w-1, clip.h-1) = (3,1) → the sprite's last pixel
	assert.equal(it.readRGBA().r, 6, "the last pixel of the sprite");
});

test("W10-UIC-13: RLEIterator::advance walks runs without leaving the stream", () => {
	// start the walk on the run header (byte 5 = the colorkey of a two-pixel run)
	const it = new RLEIterator(STREAM, 1, 1, { w: 4, h: 2 }, 0, 5);
	assert.equal(it.transQueue, 2, "the run is open: 1 + count (RLE.h:26)");
	assert.equal(it.readByte(), 0, "a run pixel reads its colorkey byte");
	it.advance(1);
	assert.equal(it.transQueue, 1, "one transparent pixel left in the run");
	it.advance(1);
	assert.equal(it.transQueue, 0);
	assert.equal(it.dataPos, 7, "past the colorkey + count bytes");
	assert.equal(it.readByte(), 6, "the pixel after the run");
	// and back again: a leftward step re-seeks from the stream head (bounded, rule 21)
	it.advance(-2);
	assert.equal(it.pos.x, 0);
	assert.equal(it.readByte(), 1, "back at the first pixel of the stream");
});

test("W10-UIC-13: a short RLE stream decodes as transparent, never NaN", () => {
	// 4 pixels' worth of frame but only two bytes of stream
	const out = decodeRLEData(Uint8Array.from([7]), { w: 2, h: 2 }, 0);
	assert.equal(out.length, 4);
	assert.equal(out[0], 7, "the first literal survives");
	assert.deepEqual(Array.from(out.subarray(1)), [0, 0, 0], "the short tail is colorKey");
});
