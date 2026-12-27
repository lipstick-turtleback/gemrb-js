// SPDX-License-Identifier: GPL-2.0-or-later
// The `.PRO V1.0` byte layout of packages/engine-docs/mechanics/magic/projectiles.md §3, pinned row by row.
// Three field classes:
//  - offsets/widths from the page's table (PROImporter.cpp:36–144) — each decoded value must equal
//    the value written at exactly that offset and width;
//  - the four importer normalizations (ExplProjIdx −1, ConeWidth clamp, tileCoord 0 → 64, the
//    `AreaExtension == 3` gate);
//  - the size contract (0x200 base, 0x24C readable extension, 0x300 canonical record).
import assert from "node:assert/strict";
import test from "node:test";
import {
	PRO_AREA_EXTENSION,
	PRO_BASE_SIZE,
	PRO_EXTENSION_READ_SIZE,
	PRO_EXTENSION_SIZE,
	parsePro,
} from "@gemrb-js/engine/plugins/PROImporter/PROImporter.js";

/**
 * One page row: `[offset, width, field-path]`, in the table's own order. Widths are
 * `u8`/`u16`/`u32`/`ref` (8-byte resref)/`bytes7` (the two 7-byte gradient arrays).
 */
const BASE = [
	[0x0a, "u16", "speed"],
	[0x0c, "u32", "sflags"],
	[0x10, "ref", "firingSound"],
	[0x18, "ref", "arrivalSound"],
	[0x20, "ref", "vvc"],
	[0x28, "u32", "sparkColor"],
	[0x2c, "u32", "extFlags"],
	[0x30, "u32", "strRef"],
	[0x38, "u16", "colorSpeed"],
	[0x3a, "u16", "shake"],
	[0x3c, "u16", "idsValue"],
	[0x3e, "u16", "idsType"],
	[0x40, "u16", "idsValue2"],
	[0x42, "u16", "idsType2"],
	[0x44, "ref", "failureSpell"],
	[0x4c, "ref", "successSpell"],
	[0x100, "u32", "travelFlags"],
	[0x104, "ref", "bamRes1"],
	[0x10c, "ref", "bamRes2"],
	[0x114, "u8", "seq1"],
	[0x115, "u8", "seq2"],
	[0x116, "u16", "lightZ"],
	[0x118, "u16", "lightX"],
	[0x11a, "u16", "lightY"],
	[0x11c, "ref", "paletteRes"],
	[0x124, "bytes7", "gradients"],
	[0x12b, "u8", "smokeSpeed"],
	[0x12c, "bytes7", "smokeGrad"],
	[0x133, "u8", "aim"],
	[0x134, "u16", "smokeAnimId"],
	[0x136, "ref", "trailBam.0"],
	[0x13e, "ref", "trailBam.1"],
	[0x146, "ref", "trailBam.2"],
	[0x14e, "u16", "trailSpeed.0"],
	[0x150, "u16", "trailSpeed.1"],
	[0x152, "u16", "trailSpeed.2"],
];

/** The area-extension rows, relative to 0x200 (`GetAreaExtension`, PROImporter.cpp:94–144). */
const EXT = [
	[0x00, "u16", "aflags"],
	[0x02, "u16", "rayCount"], // PRORAYS-1
	[0x26, "u16", "rayTurn"],
	[0x04, "u16", "triggerRadius"],
	[0x06, "u16", "explosionRadius"],
	[0x08, "ref", "soundRes"],
	[0x10, "u16", "delay"],
	[0x12, "u16", "fragAnimId"],
	[0x14, "u16", "fragProjIdx"],
	[0x16, "u8", "explosionCount"],
	[0x17, "u8", "explType"],
	[0x18, "u16", "explColor"],
	[0x1a, "u16", "explProjIdx"],
	[0x1c, "ref", "vvcRes"],
	[0x24, "u16", "coneWidth"],
	[0x28, "ref", "spread"],
	[0x30, "ref", "secondary"],
	[0x38, "ref", "areaSound"],
	[0x40, "u32", "apFlags"],
	[0x44, "u16", "diceCount"],
	[0x46, "u16", "diceSize"],
	[0x48, "u16", "tileCoord.x"],
	[0x4a, "u16", "tileCoord.y"],
];

/** A resref unique per row and safe for the 8-byte slot. */
const ref = (i) => `R${String(i).padStart(2, "0")}AAAAA`;
/** A value unique per row, inside the field's width. */
const value = (kind, i) =>
	kind === "u32" ? 0x1000000 + i * 3 : kind === "u16" ? 0x2000 + i * 3 : 0x10 + i;
/** Seven unique bytes per row. */
const bytes7 = (i) => Array.from({ length: 7 }, (_, k) => 0x20 + ((i + k) % 0x60));

/** Write one page row at `base + offset`; return the value the decoder must report. */
function put(dv, base, [off, kind], i) {
	const at = base + off;
	if (kind === "ref") {
		const v = ref(i);
		for (let k = 0; k < 8; k++) dv.setUint8(at + k, k < v.length ? v.charCodeAt(k) : 0);
		return v;
	}
	if (kind === "bytes7") {
		const v = bytes7(i);
		for (let k = 0; k < v.length; k++) dv.setUint8(at + k, v[k]);
		return v;
	}
	const v = value(kind, i);
	if (kind === "u8") dv.setUint8(at, v);
	if (kind === "u16") dv.setUint16(at, v, true);
	if (kind === "u32") dv.setUint32(at, v, true);
	return v;
}

const read = (obj, path) => path.split(".").reduce((o, k) => o[k], obj);
/** Uint8Array fields (the two gradient arrays) compare as plain arrays. */
const plain = (v) => (v instanceof Uint8Array ? Array.from(v) : v);

/** Build a record from the page's table and the values `put` derives. */
function record(withExtension) {
	const buf = new ArrayBuffer(withExtension ? PRO_EXTENSION_SIZE : PRO_BASE_SIZE);
	const dv = new DataView(buf);
	for (let i = 0; i < 8; i++) dv.setUint8(i, "PRO V1.0".charCodeAt(i));
	dv.setUint16(0x08, withExtension ? PRO_AREA_EXTENSION : 0, true);
	const expected = {};
	const ext = {};
	BASE.forEach((row, i) => {
		expected[row[2]] = put(dv, 0, row, i);
	});
	if (withExtension) {
		EXT.forEach((row, i) => {
			ext[row[2]] = put(dv, PRO_BASE_SIZE, row, i + 0x40);
		});
	}
	// a deliberate RGB dword: ABGR 0x00BBGGRR (Color::FromABGR, RGBAColor.h:83–86)
	dv.setUint32(0x34, 0x00112233, true);
	return { bytes: new Uint8Array(buf), expected, ext, dv };
}

test("every base-record row decodes at its documented offset and width (§3)", () => {
	const { bytes, expected } = record(false);
	const pro = parsePro(bytes, "table.pro");
	assert.equal(pro.areaExtension, 0);
	assert.equal(pro.extension, null, "AreaExtension != 3 opens no extension block");
	for (const [path, want] of Object.entries(expected)) {
		assert.deepEqual(plain(read(pro, path)), want, `field ${path}`);
	}
	// 0x34 RGB is decoded through Projectile.cpp:52 → Color::FromABGR
	assert.deepEqual(pro.rgb, { r: 0x33, g: 0x22, b: 0x11 });
});

test("every extension row decodes at its documented offset, after normalization (§3)", () => {
	const { bytes, ext, dv } = record(true);
	// the two documented normalizations: ConeWidth clamped to 359, ExplProjIdx -1
	dv.setUint16(PRO_BASE_SIZE + 0x24, 400, true);
	dv.setUint16(PRO_BASE_SIZE + 0x1a, 9, true);
	const pro = parsePro(bytes, "ext.pro");
	assert.ok(pro.extension, "AreaExtension == 3 opens the block");
	assert.equal(read(pro.extension, "coneWidth"), 359, "400 → 359 (PROImporter.cpp:119–121)");
	assert.equal(read(pro.extension, "explProjIdx"), 8, "9 → 8 (PROImporter.cpp:113–116)");
	for (const [path, want] of Object.entries(ext)) {
		if (path === "coneWidth" || path === "explProjIdx" || path.startsWith("tileCoord")) continue;
		assert.deepEqual(plain(read(pro.extension, path)), want, `extension field ${path}`);
	}
	assert.equal(read(pro.extension, "fragProjIdx"), ext.fragProjIdx, "FragProjIdx is NOT adjusted");
	assert.deepEqual(read(pro.extension, "tileCoord"), {
		x: ext["tileCoord.x"],
		y: ext["tileCoord.y"],
	});
});

test("the off-by-one fixup skips zero, and tileCoord 0 falls back to 64/64 (§3)", () => {
	// a flagged record whose extension block is entirely zero
	const buf = new ArrayBuffer(PRO_EXTENSION_SIZE);
	const dv = new DataView(buf);
	for (let i = 0; i < 8; i++) dv.setUint8(i, "PRO V1.0".charCodeAt(i));
	dv.setUint16(0x08, PRO_AREA_EXTENSION, true);
	const zero = parsePro(new Uint8Array(buf), "zero.pro");
	assert.equal(zero.extension.explProjIdx, 0, "0 stays 0 — the fixup is guarded");
	assert.deepEqual(zero.extension.tileCoord, { x: 64, y: 64 }, "0/0 → 64/64");
	// one axis alone falls back on its own (the two guards are separate)
	dv.setUint16(PRO_BASE_SIZE + 0x48, 8, true);
	const half = parsePro(new Uint8Array(buf), "half.pro");
	assert.deepEqual(half.extension.tileCoord, { x: 8, y: 64 });
});

test("the size contract: 0x200 base, 0x24C readable extension, 0x300 canonical (§3)", () => {
	assert.equal(PRO_BASE_SIZE, 0x200);
	assert.equal(PRO_EXTENSION_READ_SIZE, 0x24c, "the reserved 180-byte tail is never read");
	assert.equal(PRO_EXTENSION_SIZE, 0x300);
	// a flagged record trimmed to exactly the readable size still decodes
	const { bytes: full, ext } = record(true);
	assert.equal(full.length, PRO_EXTENSION_SIZE);
	const trimmed = full.slice(0, PRO_EXTENSION_READ_SIZE);
	assert.equal(trimmed.length, PRO_EXTENSION_READ_SIZE);
	assert.equal(parsePro(trimmed, "trim.pro").extension.delay, ext.delay);
	// one byte short of it is refused, never decoded partially
	assert.throws(
		() => parsePro(full.slice(0, PRO_EXTENSION_READ_SIZE - 1), "short.pro"),
		/truncated/,
	);
});

test("a non-PRO signature is refused before any field is read (§3)", () => {
	const bad = record(false).bytes.slice();
	bad[4] = "V".charCodeAt(0);
	bad[5] = "9".charCodeAt(0);
	assert.throws(() => parsePro(bad, "bad.pro"), /signature mismatch/);
});
