// SPDX-License-Identifier: GPL-2.0-or-later
// Byte-exact pins for docs/engine/mechanics/resources/bitmap-resources.md: the
// MOS V1 palette/offset tables and their green colour key, the MOS V2 28-byte
// block record with PVRZ page reuse and later-block-wins, the PVRv3 DXT1 header
// it names, and the BAM V1 frame-lookup table's 0xffff hole. Every offset is
// written by hand from the page, so a shifted field fails here.
import assert from "node:assert/strict";
import test from "node:test";
import { BinaryFormatError } from "../../../packages/engine/src/core/errors.js";
import { parseBamSync } from "../../../packages/engine/src/plugins/BAMImporter/BAMImporter.js";
import { parseMosSync } from "../../../packages/engine/src/plugins/MOSImporter/MOSImporter.js";
import {
	decodePvrzRgba,
	parsePvrz,
} from "../../../packages/engine/src/plugins/PVRZImporter/PVRZImporter.js";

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
	/** MOS V1 palette entry: b, g, r, a in file order (MOSImporter.cpp:164–167). */
	color(at, r, g, b, a = 0) {
		this.u8(at, b)
			.u8(at + 1, g)
			.u8(at + 2, r)
			.u8(at + 3, a);
		return this;
	}
}

test("MOS V1: per-block palettes and the block-offset table sit where the page says", () => {
	// 128×64 = two 64×64 blocks. Header 24 B, then palette 0, palette 1, two
	// offsets, then the indexed pixels.
	const w = new Bytes(24 + 2 * 1024 + 2 * 4 + 2 * 4096);
	w.str(0, "MOS V1  ").u16(8, 128).u16(10, 64).u16(12, 2).u16(14, 1).u32(16, 64).u32(20, 24);
	w.color(24, 0, 255, 0); // index 0: pure green, the colour key
	w.color(28, 255, 0, 0); // index 1: red
	w.color(24 + 1024, 0, 0, 255); // block 1 index 0: blue
	w.u32(24 + 2048, 0).u32(24 + 2052, 4096);
	const pixels = 24 + 2048 + 8;
	w.u8(pixels, 1); // block 0, first pixel = red
	w.u8(pixels + 4096, 0); // block 1, blue
	const mos = parseMosSync({ name: "synthetic.mos", bytes: w.data });
	assert.equal(mos.version, "V1");
	assert.deepEqual([mos.width, mos.height, mos.cols, mos.rows], [128, 64, 2, 1]);
	const { rgba } = mos.decode();
	const at = (x, y) => Array.from(rgba.subarray((y * 128 + x) * 4, (y * 128 + x) * 4 + 4));
	assert.deepEqual(at(0, 0), [255, 0, 0, 255], "index 1 through block 0's palette");
	assert.deepEqual(at(1, 0), [0, 255, 0, 0], "green is the key: alpha 0, RGB kept");
	assert.deepEqual(at(64, 0), [0, 0, 255, 255], "block 1 uses its own palette");
});

test("MOS V1: the last column's block is only w % 64 wide", () => {
	// 65×64: block 1 is one pixel wide, so its pixel run is 1×64 bytes.
	const w = new Bytes(24 + 2 * 1024 + 8 + 4096 + 64);
	w.str(0, "MOS V1  ").u16(8, 65).u16(10, 64).u16(12, 2).u16(14, 1).u32(16, 64).u32(20, 24);
	w.color(24, 0, 255, 0);
	w.color(24 + 1024, 255, 0, 0);
	w.u32(24 + 2048, 0).u32(24 + 2052, 4096);
	w.u8(24 + 2056 + 4096, 0); // block 1's single column, red index 0
	const { rgba } = parseMosSync({ name: "edge.mos", bytes: w.data }).decode();
	const at = (x, y) => Array.from(rgba.subarray((y * 65 + x) * 4, (y * 65 + x) * 4 + 4));
	assert.deepEqual(at(64, 0), [255, 0, 0, 255], "the 65th column comes from block 1");
	assert.deepEqual(at(63, 63), [0, 255, 0, 0], "block 0 stays 64 wide");
	assert.equal(rgba.length, 65 * 64 * 4);
});

/** A raw PVRv3 DXT1 page holding one 4×4 block of a single colour. */
function dxt1Page(color565) {
	const w = new Bytes(52 + 8);
	w.u32(0, 0x03525650).u32(4, 0); // signature, flags
	w.u32(8, 0x7).u32(12, 0); // pixel format: DXT1 in the low half
	w.u32(16, 0).u32(20, 0); // colour space, channel type
	w.u32(24, 4).u32(28, 4); // height, width
	for (let i = 0; i < 4; i++) w.u32(32 + i * 4, 1); // depth, faces, surfaces, mipmaps
	w.u32(48, 0); // metadata size
	w.u16(52, color565).u16(54, 0); // colour0, colour1 (indices stay 0)
	return w.data;
}

test("PVRv3 DXT1: the page's header words and the decoded colour", () => {
	const red = parsePvrz(dxt1Page(0xf800)); // RGB565 red
	assert.deepEqual([red.format, red.width, red.height], [0x7, 4, 4]);
	assert.deepEqual(Array.from(decodePvrzRgba(red).subarray(0, 4)), [248, 0, 0, 255]);
	assert.deepEqual(Array.from(decodePvrzRgba(red).subarray(60, 64)), [248, 0, 0, 255], "4×4 solid");
});

test("MOS V2: 28-byte block records reuse a PVRZ page, and later blocks win", () => {
	// 8×4 bitmap: page 0 red at (0,0), then page 1 blue over it and at (4,0).
	const w = new Bytes(24 + 3 * 28);
	w.str(0, "MOS V2  ").u32(8, 8).u32(12, 4).u32(16, 3).u32(20, 24);
	const block = (at, page, sx, sy, bw, bh, dx, dy) =>
		w
			.u32(at, page)
			.u32(at + 4, sx)
			.u32(at + 8, sy)
			.u32(at + 12, bw)
			.u32(at + 16, bh)
			.u32(at + 20, dx)
			.u32(at + 24, dy);
	block(24, 0, 0, 0, 4, 4, 0, 0);
	block(52, 1, 0, 0, 4, 4, 0, 0);
	block(80, 1, 0, 0, 4, 4, 4, 0);
	const pages = { mos0000: dxt1Page(0xf800), mos0001: dxt1Page(0x001f) };
	const mos = parseMosSync(
		{ name: "page.mos", bytes: w.data },
		{ scheduler: { getBytesSync: (ref) => pages[ref] ?? null } },
	);
	const { rgba } = mos.decode();
	const at = (x, y) => Array.from(rgba.subarray((y * 8 + x) * 4, (y * 8 + x) * 4 + 4));
	assert.deepEqual(at(0, 0), [0, 0, 248, 255], "page 1 overwrites page 0's pixels");
	assert.deepEqual(at(4, 0), [0, 0, 248, 255], "the third block lands at destination x 4");
	assert.deepEqual(at(7, 3), [0, 0, 248, 255]);
	// A missing page is an import error, not a blank rectangle (rule 12).
	assert.throws(
		() =>
			parseMosSync(
				{ name: "gap.mos", bytes: w.data },
				{ scheduler: { getBytesSync: () => null } },
			).decode(),
		(err) => err instanceof BinaryFormatError && /Missing PVRZ page/.test(err.message),
	);
});

test("BAM V1: an FLT slot of 0xffff is a hole, not a frame offset", () => {
	// 2 frames of 2×2 indices, 2 cycles of 2 frames, an FLT of 4 slots, then pixels.
	const build = (slots) => {
		const w = new Bytes(64 + 8);
		w.str(0, "BAM V1  ").u16(8, 2).u8(10, 2).u8(11, 0).u32(12, 24).u32(16, 0).u32(20, 56);
		const frame = (at, offset) =>
			w
				.u16(at, 2)
				.u16(at + 2, 2)
				.s16(at + 4, 0)
				.s16(at + 6, 0)
				.u32(at + 8, offset);
		frame(24, 0x80000000 + 64);
		frame(36, 0x80000000 + 68);
		w.u16(48, 0).u16(50, 2).u16(52, 2).u16(54, 2);
		for (const [i, slot] of slots.entries()) w.u16(56 + i * 2, slot);
		w.u8(64, 7).u8(65, 7).u8(66, 7).u8(67, 7);
		w.u8(68, 9).u8(69, 9).u8(70, 9).u8(71, 9);
		return w.data;
	};
	const bam = parseBamSync({ name: "holes.bam", bytes: build([0, 1, 0xffff, 1]) });
	assert.deepEqual(Array.from(bam.decodeFrameIndices(0).indices), [7, 7, 7, 7]);
	assert.deepEqual(
		Array.from(bam.decodeFrameIndices(3).indices),
		[9, 9, 9, 9],
		"slot 3 aliases frame 1",
	);
	assert.equal(bam.decodeFrameIndices(2), null, "0xffff is index_t(-1), an empty frame");
	assert.equal(bam.decodeFrame(2), null, "decodeFrame follows the same law");
	// A slot that is not a hole is corruption: 9 is past the two-frame table.
	const broken = parseBamSync({ name: "stray.bam", bytes: build([0, 1, 0xffff, 9]) });
	assert.throws(
		() => broken.decodeFrameIndices(3),
		(err) => err instanceof BinaryFormatError && /No frame 3/.test(err.message),
	);
});
