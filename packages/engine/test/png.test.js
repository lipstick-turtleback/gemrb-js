// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { deflateSync, inflateSync } from "node:zlib";
import { encodePng } from "../src/plugins/PNGImporter/PNGImporter.js";

/** RGBA 2×2: red, green (semi), blue, transparent. */
function sample2x2() {
	return {
		width: 2,
		height: 2,
		rgba: new Uint8Array([255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 255, 9, 9, 9, 0]),
	};
}

function expectPngStructure(bytes) {
	assert.deepEqual([...bytes.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
	const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	assert.equal(dv.getUint32(8), 13, "IHDR length");
	assert.equal(String.fromCharCode(...bytes.subarray(12, 16)), "IHDR");
	assert.equal(dv.getUint32(16), 2, "width");
	assert.equal(dv.getUint32(20), 2, "height");
	assert.equal(bytes[24], 8, "bit depth");
	assert.equal(bytes[25], 6, "color type RGBA");
}

test("PNG structure and pixel data round-trip (stored deflate)", async () => {
	const bytes = await encodePng(sample2x2());
	expectPngStructure(bytes);

	const idat = findIdat(bytes);
	const raw = inflateSync(idat);
	// Filter byte 0 + 2 RGBA pixels per row, ×2 rows.
	assert.equal(raw.length, 2 * (1 + 2 * 4));
	const src = sample2x2().rgba;
	assert.equal(raw[0], 0);
	assert.deepEqual([...raw.subarray(1, 9)], [...src.subarray(0, 8)]); // row 0
	assert.equal(raw[9], 0); // row 1 filter byte
	assert.deepEqual([...raw.subarray(10, 18)], [...src.subarray(8, 16)]); // row 1
});

test("PNG with injected deflate compressor is smaller and valid", async () => {
	const plain = await encodePng(sample2x2());
	const compressed = await encodePng(sample2x2(), {
		deflate: async (bytes) => new Uint8Array(deflateSync(bytes)),
	});
	expectPngStructure(compressed);
	// Real deflate beats stored blocks even on tiny images (header overhead aside,
	// the IDAT payload is strictly smaller); compare IDAT sizes only.
	assert.ok(findIdat(compressed).length < findIdat(plain).length);
});

function findIdat(bytes) {
	const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	let p = 8;
	while (p + 8 <= bytes.length) {
		const len = dv.getUint32(p);
		const type = String.fromCharCode(...bytes.subarray(p + 4, p + 8));
		if (type === "IDAT") return bytes.subarray(p + 8, p + 8 + len);
		p += 12 + len;
	}
	throw new Error("no IDAT chunk found");
}
