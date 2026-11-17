import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { UnsupportedFormatError } from "../../engine/src/core/errors.js";
import { decodeBmp } from "../../engine/src/plugins/BMPImporter/BMPImporter.js";

function load(name) {
	return readFileSync(new URL(`./fixtures/gemrb-demo/override/${name}`, import.meta.url));
}

test("decodes an 8-bit area lightmap BMP (AR0100LM.BMP)", () => {
	const { width, height, rgba } = decodeBmp({ name: "ar0100lm.bmp", bytes: load("AR0100LM.BMP") });
	assert.equal(width, 100);
	assert.equal(height, 96);
	assert.equal(rgba.length, 100 * 96 * 4);
	for (let i = 3; i < rgba.length; i += 16) assert.equal(rgba[i], 255);
});

test("decodes a 4-bit heightmap BMP (AR0100HT.BMP)", () => {
	const { width, height, rgba } = decodeBmp({ name: "ar0100ht.bmp", bytes: load("AR0100HT.BMP") });
	assert.equal(width, 100);
	assert.equal(height, 96);
	// 16-color palette → at most 16 distinct RGBA colors present.
	const seen = new Set();
	for (let i = 0; i < rgba.length; i += 4) {
		seen.add(`${rgba[i]},${rgba[i + 1]},${rgba[i + 2]}`);
	}
	assert.ok(seen.size <= 16, `4-bit BMP should use ≤16 colors, got ${seen.size}`);
});

test("flips bottom-up rows and honors 4-byte row padding", () => {
	// Synthetic 3×2 8-bit BMP, pitch = 4 (3 px + 1 pad). Bottom row is
	// palette[1]=red, top row is palette[2]=green (BGR palette order).
	const bytes = new Uint8Array(54 + 1024 + 8);
	const dv = new DataView(bytes.buffer);
	bytes.set([0x42, 0x4d]); // "BM"
	dv.setUint32(10, 54 + 1024, true); // data offset
	dv.setUint32(14, 40, true); // BITMAPINFOHEADER
	dv.setInt32(18, 3, true); // width
	dv.setInt32(22, 2, true); // height (positive → bottom-up)
	dv.setUint16(26, 1, true); // planes
	dv.setUint16(28, 8, true); // bpp
	// palette: index 1 red, index 2 green (B,G,R,X quadruples)
	bytes.fill(0, 54, 54 + 1024);
	bytes[54 + 4 + 2] = 255; // entry 1: R position → red
	bytes[54 + 8 + 1] = 255; // entry 2: G position → green
	// raster: stored bottom row first
	bytes[1078] = 1;
	bytes[1079] = 1;
	bytes[1080] = 1;
	bytes[1081] = 0;
	bytes[1082] = 2;
	bytes[1083] = 2;
	bytes[1084] = 2;

	const { width, height, rgba } = decodeBmp({ name: "synth.bmp", bytes });
	assert.equal(width, 3);
	assert.equal(height, 2);
	// Top output row = file's *last* raster row = green.
	assert.deepEqual([...rgba.subarray(0, 4)], [0, 255, 0, 255]);
	// Bottom output row = file's first raster row = red.
	assert.deepEqual([...rgba.subarray(4 * 3, 4 * 3 + 4)], [255, 0, 0, 255]);
});

test("rejects junk and unsupported headers", () => {
	assert.throws(() => decodeBmp({ name: "junk", bytes: new Uint8Array(100) }), /Not a BMP file/);
	const bad = new Uint8Array(100);
	bad.set([0x42, 0x4d]);
	new DataView(bad.buffer).setUint32(14, 12, true); // OS/2 core header
	assert.throws(() => decodeBmp({ name: "os2.bmp", bytes: bad }), UnsupportedFormatError);
});
