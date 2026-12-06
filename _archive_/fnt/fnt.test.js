// ARCHIVED (r1743, wave-13 S5-04) with FNT.js — the module has no GemRB counterpart and no
// runtime consumer, so it left the engine; the codec pins stay here as reference.
// FNT (EE bitmap font) codec: header counts drive the section layout; char codes,
// size metrics, glyph metrics, kerning, and coordinate tables read per IESDP
// fnt_v1.txt.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { parseFnt } from "@grb/engine";
import { BinaryFormatError } from "../src/core/errors.js";

function buildFnt() {
	const G = 2;
	const S = 1;
	const K = 1;
	const size = 16 + G * 4 + S * 16 + S * G * 16 + K * 8 + S * G * 14;
	const buf = new Uint8Array(size);
	const d = new DataView(buf.buffer);
	d.setUint32(0, G, true);
	d.setUint16(4, S, true);
	d.setUint16(6, 1, true);
	d.setUint32(8, 1, true);
	d.setUint32(12, K, true);
	let o = 16;
	// char codes
	d.setUint32(o, 0x20, true);
	d.setUint32(o + 4, 0x41, true);
	o += G * 4;
	// size metrics
	d.setFloat32(o, 12, true);
	d.setFloat32(o + 4, 14, true);
	d.setFloat32(o + 8, 10, true);
	d.setFloat32(o + 12, 4, true);
	o += S * 16;
	// glyph metrics (2 glyphs)
	for (let g = 0; g < G; g++) {
		const b = o + g * 16;
		d.setFloat32(b, g, true); // leftBearing
		d.setFloat32(b + 4, 6 + g, true); // advance
		d.setFloat32(b + 8, 1, true); // topBearing
		d.setFloat32(b + 12, 0, true);
	}
	o += S * G * 16;
	// kerning
	d.setUint32(o, 0x42, true);
	d.setFloat32(o + 4, -1.5, true);
	o += K * 8;
	// coordinates (2 glyphs)
	for (let g = 0; g < G; g++) {
		const b = o + g * 14;
		d.setUint16(b, 0, true); // page
		d.setInt16(b + 2, -2, true); // verticalOffset
		d.setUint16(b + 4, 1, true); // horizontalOffset
		d.setUint16(b + 6, 10 + g, true); // x
		d.setUint16(b + 8, 20, true); // y
		d.setUint16(b + 10, 8, true); // width
		d.setUint16(b + 12, 12, true); // height
	}
	return buf;
}

test("FNT: header counts + all sections read at IESDP offsets", () => {
	const f = parseFnt(buildFnt(), "DIALOG");
	assert.equal(f.glyphCount, 2);
	assert.equal(f.sizeCount, 1);
	assert.equal(f.kerningCount, 1);
	assert.deepEqual(f.charCodes, [0x20, 0x41]);
	assert.equal(f.sizes[0].pointSize, 12);
	assert.equal(f.sizes[0].lineHeight, 14);
	assert.equal(f.sizes[0].ascent, 10);
	assert.equal(f.sizes[0].descent, 4);
	assert.equal(f.glyphMetrics[0][1].advance, 7);
	assert.equal(f.kerning[0].codePoint, 0x42);
	assert.equal(f.kerning[0].adjustment, -1.5);
	assert.equal(f.coordinates[0][0].x, 10);
	assert.equal(f.coordinates[0][0].verticalOffset, -2);
	assert.equal(f.coordinates[0][1].x, 11);
	assert.equal(f.coordinates[0][1].width, 8);
	assert.equal(f.coordinates[0][1].height, 12);
});

test("FNT: rejects a truncated header", () => {
	assert.throws(() => parseFnt(new Uint8Array(4)), BinaryFormatError);
});
