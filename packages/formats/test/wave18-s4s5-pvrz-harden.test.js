// Wave 18 W18-S5-07 — the negative-dimension refusal is a marked deviation, not a silent one.
//
// Upstream logs and CARRIES ON (PVRZImporter.cpp:75–78):
//
//	str->ReadScalar<int, ieDword>(size.h);
//	str->ReadScalar<int, ieDword>(size.w);
//	if (size.h < 0 || size.w < 0) {
//		Log(ERROR, "PVRZImporter", "Negative or overflown rectangular dimension");
//	}
//
// The port refuses with `BinaryFormatError`. The deviation is kept deliberately and now
// marked per AGENTS.md rule 1 (the comment carries the reason and points at the decisions
// entry): the dimension arrives as the `int` view of an `ieDword`, so 0xFFFFFFFF is -1, and
// `decodePvrz`'s first allocation (`new Uint32Array(w * h)`) would throw an unlogged
// RangeError — or, for a merely huge value, allocate until the heap dies (rule 21, the
// owner's 1 GB heap cap). Upstream's own bounds check lives in `GetSprite2D`, one layer
// later; refusing here is that same refusal, with a message its callers log
// (core/Resources/tilesets.js:99–110).
//
// Chosen: keep the hardening, marked. Matching upstream literally means deleting the only
// guard between a 0xFFFFFFFF dimension and an unbounded allocation.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { PVRZFormat, parsePvrz } from "@gemrb-js/formats/plugins/PVRZImporter/PVRZImporter.js";

const SRC = new URL("../src/", import.meta.url).pathname;
const FILE = "plugins/PVRZImporter/PVRZImporter.js";

function pvrz({ height = 4, width = 4, asUint = false } = {}) {
	const bytes = new Uint8Array(60);
	const dv = new DataView(bytes.buffer);
	dv.setUint32(0, 0x03525650, true); // PVRv3 LE signature
	dv.setUint32(8, 7, true); // rawFormat lo = DXT1
	dv.setUint32(12, 0, true); // rawFormat hi
	dv.setUint32(16, 0, true); // colour space
	dv.setUint32(20, 0, true); // channel type
	if (asUint) {
		dv.setUint32(24, height >>> 0, true);
		dv.setUint32(28, width >>> 0, true);
	} else {
		dv.setInt32(24, height, true);
		dv.setInt32(28, width, true);
	}
	for (let i = 32; i < 48; i += 4) dv.setUint32(i, 1, true);
	dv.setUint32(48, 0, true);
	return bytes;
}

test("a negative height is refused with a message that names it (PVRZImporter.cpp:76–78)", () => {
	assert.throws(() => parsePvrz(pvrz({ height: -1 })), /pvrz: negative dimension/);
	assert.throws(() => parsePvrz(pvrz({ width: -1 })), /pvrz: negative dimension/);
});

test("an overflown dimension (0xFFFFFFFF read as int) is refused too", () => {
	// `ieDword` on the wire, `int` in the reader — upstream's own comment says "overflown".
	assert.throws(() => parsePvrz(pvrz({ height: 0xffffffff, asUint: true })), /negative dimension/);
	assert.throws(() => parsePvrz(pvrz({ width: 0xffffffff, asUint: true })), /negative dimension/);
});

test("a sane header still parses — the guard does not touch the normal path", () => {
	const parsed = parsePvrz(pvrz({ height: 4, width: 8 }));
	assert.equal(parsed.format, PVRZFormat.DXT1);
	assert.equal(parsed.height, 4);
	assert.equal(parsed.width, 8);
});

test("the deviation is marked in code: cite, reason, decisions entry (AGENTS.md rule 1)", () => {
	const text = readFileSync(join(SRC, FILE), "utf8");
	const at = text.indexOf('"pvrz: negative dimension"');
	assert.ok(at > 0, "the refusal site exists");
	const block = text.slice(Math.max(0, at - 1400), at);
	assert.match(block, /PVRZImporter\.cpp:76–78/u, "the oracle cite names the log-and-continue");
	assert.match(block, /DELIBERATE DEVIATION/u, "the marker rule 1 asks for");
	assert.match(block, /W18-S5-07/u, "the row, so a later sweep can find it");
	assert.match(block, /docs\/engine\/decisions\.md/u, "and where its entry lives");
	assert.match(block, /rule 21/u, "the OOM reason the deviation exists");
});
