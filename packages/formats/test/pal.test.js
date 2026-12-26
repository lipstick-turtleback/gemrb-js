// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { BinaryFormatError } from "../src/core/errors.js";
import { parsePal } from "../src/plugins/PLTImporter/PLTImporter.js";

/** Build a synthetic PALE V1: signature + 232 reserved + 768 BGR + overlays. */
function buildPal(overlayCount = 5) {
	const bytes = new Uint8Array(8 + 232 + 768 + overlayCount * 256);
	const text = new TextEncoder();
	bytes.set(text.encode("PALE V1 "));
	for (let i = 0; i < 256; i++) {
		const o = 8 + 232 + i * 3;
		bytes[o] = i; // B
		bytes[o + 1] = 255 - i; // G
		bytes[o + 2] = (i * 2) & 0xff; // R
	}
	for (let v = 0; v < overlayCount; v++) {
		bytes.fill(v + 1, 8 + 232 + 768 + v * 256, 8 + 232 + 768 + (v + 1) * 256);
	}
	return bytes;
}

test("parses the PALE V1 palette and overlay maps", () => {
	const gp = parsePal({ name: "colors.pal", bytes: buildPal() });
	assert.equal(gp.name, "colors.pal");
	// Entry 40: B=40, G=215, R=80 → RGBA (80, 215, 40, 255).
	assert.deepEqual([...gp.palette.rgbaBytes().subarray(40 * 4, 40 * 4 + 4)], [80, 215, 40, 255]);
	assert.deepEqual(gp.palette.get(0), [0, 255, 0, 255]);
	assert.equal(gp.overlays.length, 5);
	assert.equal(gp.overlays[3].length, 256);
	assert.equal(gp.overlays[3][0], 4);
});

test("truncating overlays past the file end is tolerated", () => {
	const full = buildPal(5);
	const trimmed = full.subarray(0, 8 + 232 + 768 + 2 * 256 + 100);
	const gp = parsePal({ name: "fx.pal", bytes: trimmed });
	assert.equal(gp.overlays.length, 2);
});

test("rejects junk signatures and undersized files", () => {
	assert.throws(() => parsePal({ name: "x", bytes: new Uint8Array(1000) }), /Not a PAL file/);
	assert.throws(
		() => parsePal({ name: "x", bytes: buildPal(0).subarray(0, 500) }),
		BinaryFormatError,
	);
});
