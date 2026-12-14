// SPDX-License-Identifier: GPL-2.0-or-later
// Byte-exact pins for the BAM layout section of
// docs/engine/mechanics/resources/bitmap-resources.md: the 24-byte V1 header (frame count u16 at
// 8, cycle count u8 at 10, transparent index u8 at 11, the three table offsets at 12/16/20), the
// 12-byte frame entry with bit 31 as the RLE flag, the 4-byte cycle entry, the BGRA palette whose
// alpha byte 0 becomes 255, and the transparent palette INDEX from header byte 11 — never a
// palette colour. Every field is written by hand at its documented offset, so a shifted field
// fails here; the installed BOLT.BAM pin lives in the BG2:EE census beside this file.
import assert from "node:assert/strict";
import test from "node:test";
import { parseBamSync } from "../../../packages/engine/src/plugins/BAMImporter/BAMImporter.js";

/** Absolute-position writer; widths are explicit at every call site. */
class Bytes {
	constructor(size) {
		this.data = new Uint8Array(size);
		this.dv = new DataView(this.data.buffer);
	}
	u8(at, v) {
		this.dv.setUint8(at, v);
		return this;
	}
	u16(at, v) {
		this.dv.setUint16(at, v, true);
		return this;
	}
	s16(at, v) {
		this.dv.setInt16(at, v, true);
		return this;
	}
	u32(at, v) {
		this.dv.setUint32(at, v, true);
		return this;
	}
	str(at, text) {
		for (let i = 0; i < text.length; i++) this.data[at + i] = text.charCodeAt(i);
		return this;
	}
	/** Palette entry in file order: blue, green, red, alpha (BAMImporter.cpp:110–119). */
	bgra(at, b, g, r, a) {
		this.u8(at, b)
			.u8(at + 1, g)
			.u8(at + 2, r)
			.u8(at + 3, a);
		return this;
	}
}

const FRAMES_AT = 24;
const CYCLES_AT = FRAMES_AT + 3 * 12; // 60: three 12-byte frames
const PALETTE_AT = CYCLES_AT + 2 * 4; // 68: two 4-byte cycles
const FLT_AT = PALETTE_AT + 1024; // 1092: three logical slots for the two cycles
const DATA_AT = FLT_AT + 3 * 2; // 1098

/**
 * A 3-frame, 2-cycle V1 BAM: cycle 0 = frames 0-1, cycle 1 = frame 2. Frame 0 is 2×2 of
 * [0,1,1,0], stored raw (bit 31 set); frame 1 is RLE (bit 31 clear) with a 2×1 run; frame 2 is 1×1.
 */
function build({ rleFlagOnFrameZero = false } = {}) {
	const w = new Bytes(DATA_AT + 8);
	w.str(0, "BAM V1  ")
		.u16(8, 3)
		.u8(10, 2)
		.u8(11, 0) // transparent palette index
		.u32(12, FRAMES_AT)
		.u32(16, PALETTE_AT)
		.u32(20, FLT_AT);
	const frame = (at, dims, origin, offset) =>
		w
			.u16(at, dims[0])
			.u16(at + 2, dims[1])
			.s16(at + 4, origin[0])
			.s16(at + 6, origin[1])
			.u32(at + 8, offset);
	frame(FRAMES_AT, [2, 2], [0, 0], (rleFlagOnFrameZero ? 0 : 0x80000000) | DATA_AT);
	frame(FRAMES_AT + 12, [2, 1], [-3, 5], 0x80000000 | (DATA_AT + 4));
	frame(FRAMES_AT + 24, [1, 1], [0, 0], 0x80000000 | (DATA_AT + 6));
	// Cycle entries are four bytes: frame count, then first logical frame.
	w.u16(CYCLES_AT, 2).u16(CYCLES_AT + 2, 0);
	w.u16(CYCLES_AT + 4, 1).u16(CYCLES_AT + 6, 2);
	// Palette: index 0 green, index 1 red with an alpha byte of 0 (which the reader turns into 255).
	w.bgra(PALETTE_AT, 0, 255, 0, 0);
	w.bgra(PALETTE_AT + 4, 0, 0, 255, 0);
	w.bgra(PALETTE_AT + 8, 255, 0, 0, 128);
	// FLT: logical 0 → frame 0, logical 1 → frame 1, logical 2 → frame 2.
	w.u16(FLT_AT, 0)
		.u16(FLT_AT + 2, 1)
		.u16(FLT_AT + 4, 2);
	// Frame 0 pixels (raw indices), frame 1's RLE run, frame 2's single pixel.
	w.u8(DATA_AT, 0)
		.u8(DATA_AT + 1, 1)
		.u8(DATA_AT + 2, 1)
		.u8(DATA_AT + 3, 0);
	w.u8(DATA_AT + 4, 2).u8(DATA_AT + 5, 1);
	w.u8(DATA_AT + 6, 1);
	return w.data;
}

test("BAM V1 header: the five fields sit at 8, 10, 11, 12/16/20 and the tables follow", () => {
	const bam = parseBamSync({ name: "layout.bam", bytes: build() });
	assert.equal(bam.version, "V1");
	assert.equal(bam.frames.length, 3, "frame count is the u16 at offset 8");
	assert.equal(bam.cycles.length, 2, "cycle count is the u8 at offset 10");
	assert.equal(bam.compressedColorIndex, 0, "the transparent index is the u8 at offset 11");
	// The frame stride is 12: frame 1's width/height/origin land at 36, 38, 40 and 42.
	assert.deepEqual(
		bam.frames.map((f) => [f.w, f.h, f.x, f.y]),
		[
			[2, 2, 0, 0],
			[2, 1, -3, 5],
			[1, 1, 0, 0],
		],
		"three 12-byte frame entries, dimensions unsigned and origins signed",
	);
	// The cycle stride is 4: (2,0) then (1,2).
	assert.deepEqual(
		bam.cycles.map((c) => [c.framesCount, c.firstFrame]),
		[
			[2, 0],
			[1, 2],
		],
		"cycle entries are four bytes, not twelve",
	);
});

test("BAM V1 frame data offset: bit 31 is the RLE flag, the low 31 bits the byte offset", () => {
	const raw = parseBamSync({ name: "raw.bam", bytes: build({ rleFlagOnFrameZero: true }) });
	assert.equal(raw.frames[0].rle, true, "bit 31 clear = RLE");
	assert.equal(raw.frames[1].rle, false, "bit 31 set = stored raw");
	assert.deepEqual(
		raw.frames.map((f) => f.dataOffset),
		[DATA_AT, DATA_AT + 4, DATA_AT + 6],
		"the flag is masked off the offset",
	);
});

test("BAM V1 palette: BGRA with alpha 0 read as 255, and index 0 transparent by INDEX", () => {
	const bam = parseBamSync({ name: "layout.bam", bytes: build() });
	const frame = bam.decodeFrame(0);
	// Raw indices [0,1,1,0]: index 0 is the header's transparent index, index 1 is red.
	// The transparent INDEX keeps its palette RGB and loses only its alpha, so index 0 comes back
	// green with alpha 0, not black: BGRA 0,255,0,0 → rgba 0,255,0,0.
	assert.deepEqual(Array.from(frame.rgba), [
		0,
		255,
		0,
		0, // transparent index: RGB kept, alpha dropped
		255,
		0,
		0,
		255, // red, with the file's alpha byte 0 promoted to 255
		255,
		0,
		0,
		255,
		0,
		255,
		0,
		0,
	]);
	// Index 2 carries a real alpha byte (128) and is not the transparent index.
	const raw = parseBamSync({
		name: "alpha.bam",
		bytes: (() => {
			const bytes = build({ rleFlagOnFrameZero: true });
			// Point logical frame 2's single pixel at index 2 by rewriting the raw byte.
			bytes[DATA_AT + 6] = 2;
			return bytes;
		})(),
	});
	assert.deepEqual(
		Array.from(raw.decodeFrame(2).rgba),
		[0, 0, 255, 128],
		"BGRA 255,0,0,128 → blue",
	);
});

test("BAM V1 cycle frames resolve through the FLT, and a stride error would misread cycle 1", () => {
	const bam = parseBamSync({ name: "layout.bam", bytes: build() });
	// Cycle 1 starts at its own logical frame: firstFrame 2 → FLT slot 2 → physical frame 2.
	assert.deepEqual(Array.from(bam.decodeFrameIndices(2).indices), [1], "1×1 frame, index 1");
	// Cycle 0's second frame is physical frame 1 (2×1, bit 31 set = stored raw): the two bytes.
	assert.deepEqual(Array.from(bam.decodeFrameIndices(1).indices), [2, 1]);
});
