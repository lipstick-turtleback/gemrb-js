// Wave 18 W18-S5-06 — PVRZ examines the rawFormat HIGH half.
//
// Upstream reads `rawFormat` as one `uint64_t` in the stream's endianness and refuses any
// value whose upper four bytes are non-zero, even when the low half says 7 (DXT1) or 11
// (DXT5) — the comment says why: "if upper 4B are non-zero, it's some customization;
// ignored" (PVRZImporter.cpp:34–49):
//
//	uint64_t rawFormat = 0;
//	str->ReadScalar<uint64_t>(rawFormat);
//	if ((rawFormat & (0xFFFFFFFFULL << 32)) == 0) {
//		switch (rawFormat & 0xFFFFFFFF) { case 7: …DXT1; case 11: …DXT5; default: UNSUPPORTED; }
//	}
//	if (format == PVRZFormat::UNSUPPORTED) { Log(ERROR, …, "Unsupported texture format"); return false; }
//
// The port's little-endian branch hard-coded the high half to 0, so a customised file
// decoded as DXT1/DXT5 and produced garbage pixels instead of being refused. Big-endian mode
// already read the high half first; both halves are read for real now.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { PVRZFormat, parsePvrz } from "../src/plugins/PVRZImporter/PVRZImporter.js";

/** A PVRv3 header (little-endian) with an explicit rawFormat u64. */
function pvrz({ hi = 0, lo = 7, width = 4, height = 4, padding = 0 } = {}) {
	const bytes = new Uint8Array(52 + padding + 8);
	const dv = new DataView(bytes.buffer);
	dv.setUint32(0, 0x03525650, true); // PVRv3 signature, LE
	dv.setUint32(4, 0, true); // flags
	dv.setUint32(8, lo, true); // rawFormat low half
	dv.setUint32(12, hi, true); // rawFormat high half
	dv.setUint32(16, 0, true); // colour space
	dv.setUint32(20, 0, true); // channel type
	dv.setInt32(24, height, true); // h before w
	dv.setInt32(28, width, true);
	dv.setUint32(32, 1, true);
	dv.setUint32(36, 1, true);
	dv.setUint32(40, 1, true);
	dv.setUint32(44, 1, true);
	dv.setUint32(48, padding, true); // metaDataSize
	return bytes;
}

/** The same header with the signature that flips the stream to big-endian (PVRZImporter.cpp:20). */
function pvrzBE({ hi = 0, lo = 7, width = 4, height = 4 } = {}) {
	const bytes = pvrz({ hi, lo, width, height });
	const dv = new DataView(bytes.buffer);
	dv.setUint32(0, 0x50565203, true); // bytes 03 52 56 50 → read BE as 0x03525650
	dv.setUint32(4, 0, false); // flags
	dv.setUint32(8, hi, false); // u64 BE: high half first
	dv.setUint32(12, lo, false);
	dv.setUint32(16, 0, false); // colour space
	dv.setUint32(20, 0, false); // channel type
	dv.setInt32(24, height, false);
	dv.setInt32(28, width, false);
	for (let i = 32; i < 48; i += 4) dv.setUint32(i, 1, false);
	dv.setUint32(48, 0, false);
	return bytes;
}

test("a non-zero rawFormat high half is UNSUPPORTED, not DXT1 (PVRZImporter.cpp:38–49)", () => {
	assert.throws(
		() => parsePvrz(pvrz({ hi: 1, lo: 7 })),
		/unsupported texture format/,
		"lo = 7 (DXT1) with a customisation in the upper half must be refused",
	);
	// and the reverse check, so the refusal is about the high half and not about DXT1:
	const dxt5 = parsePvrz(pvrz({ hi: 0, lo: 11 }));
	assert.equal(dxt5.format, PVRZFormat.DXT5, "hi = 0, lo = 11 stays DXT5");
});

// PVRZImporter.cpp:44–50 — the low half still binds 7 to DXT1 and 11 to DXT5.
test("the low half still binds 7 and 11 to DXT1/DXT5", () => {
	const dxt1 = parsePvrz(pvrz({ lo: 7 }));
	assert.equal(dxt1.format, PVRZFormat.DXT1);
	assert.equal(dxt1.width, 4);
	assert.equal(dxt1.height, 4);
	assert.throws(() => parsePvrz(pvrz({ lo: 99 })), /unsupported texture format/);
});

test("big-endian mode reads the same two halves in the other order (PVRZImporter.cpp:20,35)", () => {
	const ok = parsePvrz(pvrzBE({ hi: 0, lo: 11 }));
	assert.equal(ok.format, PVRZFormat.DXT5, "BE hi = 0, lo = 11 → DXT5");
	assert.throws(
		() => parsePvrz(pvrzBE({ hi: 0x00010001, lo: 7 })),
		/unsupported texture format/,
		"BE hi != 0 → refused",
	);
});

test("the cursor still lands on the first data byte after the metadata (52 + metaDataSize)", () => {
	// rawFormat is a u64 either way: reading both halves must not shift the rest of the header.
	const parsed = parsePvrz(pvrz({ lo: 7, padding: 8 }));
	assert.equal(parsed.format, PVRZFormat.DXT1);
	assert.equal(parsed.data.length, 8, "the payload starts after the 8-byte metadata");
});
