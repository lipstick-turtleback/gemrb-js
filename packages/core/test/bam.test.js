import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { inflateSync } from "node:zlib";
import { UnsupportedFormatError } from "../../engine/src/core/errors.js";
import { parseBam } from "../../engine/src/plugins/BAMImporter/BAMImporter.js";

const compression = { inflate: async (bytes) => new Uint8Array(inflateSync(bytes)) };

function load(name) {
	return readFileSync(new URL(`./fixtures/gemrb-demo/override/${name}`, import.meta.url));
}

test("parses a zlib-compressed BAMCV1 (btnsqr.bam) and decodes its frames", async () => {
	const bam = await parseBam({ name: "btnsqr.bam", bytes: load("btnsqr.bam") }, { compression });
	assert.equal(bam.version, "V1");
	assert.equal(bam.frames.length, 2);
	assert.equal(bam.cycles.length, 1);
	assert.deepEqual(bam.cycles[0], { framesCount: 2, firstFrame: 0 });
	assert.ok(bam.palette, "embedded palette expected");
	assert.equal(bam.compressedColorIndex, 0);

	for (let i = 0; i < bam.frames.length; i++) {
		const f = bam.decodeFrame(i);
		assert.equal(f.w, 84);
		assert.equal(f.h, 84);
		assert.equal(f.rgba.length, 84 * 84 * 4);
	}

	// The color key (0) must be transparent, and the frame must be mostly
	// opaque stone/button artwork — a cheap sanity check on the palette.
	const f0 = bam.decodeFrame(0);
	let opaque = 0;
	for (let i = 3; i < f0.rgba.length; i += 4) if (f0.rgba[i] === 255) opaque++;
	assert.ok(opaque > 84 * 84 * 0.9, `expected mostly opaque, got ${opaque}`);
	let transparent = 0;
	for (let i = 3; i < f0.rgba.length; i += 4) if (f0.rgba[i] === 0) transparent++;
	assert.ok(transparent < 84 * 84 * 0.1, `expected few colorkey pixels, got ${transparent}`);
});

test("decodes an uncompressed BAM V1 container (carot.bam)", async () => {
	const bam = await parseBam({ name: "carot.bam", bytes: load("carot.bam") });
	assert.equal(bam.version, "V1");
	assert.equal(bam.frames.length, 1);
	assert.ok(bam.frames[0].rle, "carot frame data is RLE-compressed");
	const f = bam.decodeFrame(0);
	assert.equal(f.rgba.length, f.w * f.h * 4);
});

test("BAM V2 metadata parses; pixels report unsupported (PVRZ pages)", async () => {
	const bam = await parseBam({ name: "swirl.bam", bytes: load("swirl.bam") });
	assert.equal(bam.version, "V2");
	assert.equal(bam.frames.length, 46);
	assert.equal(bam.cycles.length, 1);
	assert.deepEqual(bam.cycles[0], { framesCount: 46, firstFrame: 0 });
	// V2 frame sizes still come from the frame table.
	for (const f of bam.frames.slice(0, 5)) assert.ok(f.w > 0 && f.h > 0);
	assert.throws(() => bam.decodeFrame(0), UnsupportedFormatError);
});

test("parses the FLT (frame lookup table); V1 cycles index it, not frames (CacheFLT BAMImporter.cpp:233)", async () => {
	// btnsqr ships a 2-entry identity FLT.
	const btnsqr = await parseBam({ name: "btnsqr.bam", bytes: load("btnsqr.bam") }, { compression });
	assert.deepEqual(Array.from(btnsqr.flt ?? []), [0, 1]);
	assert.equal(btnsqr.logicalFrameCount, 2);

	// Synthetic V1 with a non-identity FLT: cycle {ff:0,fc:2} with FLT [1,0]
	// must decode logical frame 0 as physical frame 1 (AnimationFactory.cpp:36).
	// Layout: header(24) frames 2×12(24..48) cycle(48..52) FLT(52..56) pixels(56..64).
	const data = new Uint8Array(64);
	const dv = new DataView(data.buffer);
	for (let i = 0; i < 8; i++) dv.setUint8(i, "BAM V1  ".charCodeAt(i));
	dv.setUint16(8, 2, true); // frameCount
	dv.setUint8(10, 1); // cycleCount
	dv.setUint8(11, 0); // compressedColorIndex
	dv.setUint32(12, 24, true); // framesOffset
	dv.setUint32(16, 0, true); // paletteOffset (none)
	dv.setUint32(20, 52, true); // fltOffset
	for (let i = 0; i < 2; i++) {
		const base = 24 + i * 12;
		dv.setUint16(base, 2, true); // w
		dv.setUint16(base + 2, 2, true); // h
		dv.setUint16(base + 4, 0, true); // x
		dv.setUint16(base + 6, 0, true); // y
		// Bit 31 set = uncompressed; data at 56/60.
		dv.setUint32(base + 8, 0x80000000 | (56 + i * 4), true);
	}
	dv.setUint16(48, 2, true); // cycle framesCount
	dv.setUint16(50, 0, true); // cycle firstFrame
	dv.setUint16(52, 1, true); // FLT: logical 0 → physical 1
	dv.setUint16(54, 0, true); // FLT: logical 1 → physical 0
	for (let i = 0; i < 4; i++) {
		data[56 + i] = 0xaa; // physical frame 0 pixels
		data[60 + i] = 0x55; // physical frame 1 pixels
	}
	const bam = await parseBam({ name: "flt-synth.bam", bytes: data });
	assert.deepEqual(Array.from(bam.flt), [1, 0]);
	assert.equal(bam.logicalFrameCount, 2);
	assert.deepEqual(Array.from(bam.decodeFrameIndices(0).indices), [0x55, 0x55, 0x55, 0x55]);
	assert.deepEqual(Array.from(bam.decodeFrameIndices(1).indices), [0xaa, 0xaa, 0xaa, 0xaa]);
});

test("rejects non-BAM data", async () => {
	await assert.rejects(parseBam({ name: "junk", bytes: new Uint8Array(100) }), /Not a BAM file/);
});
