// Synthetic `.PRO V1.0` records — offsets and normalizations follow
// plugins/PROImporter/PROImporter.cpp (see packages/engine-docs/mechanics/magic/projectiles.md §3
// for the byte layout and every cited line).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { BinaryFormatError } from "@gemrb-js/formats/core/errors.js";
import {
	PRO_AREA_EXTENSION,
	PRO_BASE_SIZE,
	PRO_EXTENSION_READ_SIZE,
	PRO_EXTENSION_SIZE,
	PRO_HEADER_SIZE,
	parsePro,
} from "../src/plugins/PROImporter/PROImporter.js";

/** Build a zero-filled .PRO record with the signature and a few fields set. */
const proBytes = (ext = {}, { withExtension = false } = {}) => {
	// Canonical record: 0x200 base + extension through 0x24B + 180 reserved
	// bytes (PROImporter.cpp:141–143) = 0x300. Real flagged BG2 records are
	// exactly this size (94/94 on the demo disc).
	const size = withExtension ? PRO_EXTENSION_SIZE : PRO_BASE_SIZE;
	const buf = new ArrayBuffer(size);
	const dv = new DataView(buf);
	for (let i = 0; i < "PRO V1.0".length; i++) {
		dv.setUint8(i, "PRO V1.0".charCodeAt(i));
	}
	assert.equal(PRO_HEADER_SIZE, 10); // header = 8-byte sig + version space
	dv.setUint16(0x08, ext.areaExtension ?? 0, true);
	if (ext.speed !== undefined) dv.setUint16(0x0a, ext.speed, true);
	if (ext.sflags !== undefined) dv.setUint32(0x0c, ext.sflags, true);
	const put = (off, s) => {
		for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i));
	};
	if (ext.firingSound) put(0x10, ext.firingSound);
	if (ext.vvc) put(0x20, ext.vvc);
	if (ext.extFlags !== undefined) dv.setUint32(0x2c, ext.extFlags, true);
	if (ext.rgb !== undefined) dv.setUint32(0x34, ext.rgb, true); // ABGR
	if (ext.failureSpell) put(0x44, ext.failureSpell);
	if (ext.successSpell) put(0x4c, ext.successSpell);
	if (ext.travelFlags !== undefined) dv.setUint32(0x100, ext.travelFlags, true);
	if (ext.bam1) put(0x104, ext.bam1);
	if (ext.palette) put(0x11c, ext.palette);
	if (ext.aim !== undefined) dv.setUint8(0x133, ext.aim);
	if (ext.smokeAnimId !== undefined) dv.setUint16(0x134, ext.smokeAnimId, true);
	if (ext.trail0) put(0x136, ext.trail0);
	if (ext.trailSpeed0 !== undefined) dv.setUint16(0x14e, ext.trailSpeed0, true);
	if (withExtension && ext.area) {
		const base = 0x200;
		const a = ext.area;
		if (a.aflags !== undefined) dv.setUint32(base, a.aflags, true);
		if (a.triggerRadius !== undefined) dv.setUint16(base + 0x04, a.triggerRadius, true);
		if (a.explosionRadius !== undefined) dv.setUint16(base + 0x06, a.explosionRadius, true);
		if (a.fragProjIdx !== undefined) dv.setUint16(base + 0x14, a.fragProjIdx, true);
		if (a.explProjIdx !== undefined) dv.setUint16(base + 0x1a, a.explProjIdx, true);
		if (a.vvc) {
			for (let i = 0; i < a.vvc.length; i++) dv.setUint8(base + 0x1c + i, a.vvc.charCodeAt(i));
		}
		if (a.coneWidth !== undefined) dv.setUint16(base + 0x24, a.coneWidth, true);
		if (a.tileX !== undefined) dv.setUint16(base + 0x48, a.tileX, true);
	}
	return new Uint8Array(buf);
};

test("decodes the base record fields at their documented offsets", () => {
	const pro = parsePro(
		proBytes({
			speed: 60,
			sflags: 2,
			firingSound: "GAT01",
			vvc: "SPFEA01",
			extFlags: 0x40,
			rgb: 0x00ffffff, // ABGR white
			failureSpell: "SPWIR19",
			successSpell: "SPHIN02",
			travelFlags: 9, // PTF_COLOUR | PTF_HEADING? (§3 flags, decoded raw)
			bam1: "ARROWA",
			palette: "GRAY",
			aim: 5,
			smokeAnimId: 0,
			trail0: "PROJTR01",
			trailSpeed0: 7,
		}),
		"arrow.pro",
	);
	assert.equal(pro.areaExtension, 0);
	assert.equal(pro.speed, 60);
	assert.equal(pro.sflags, 2);
	assert.equal(pro.firingSound, "GAT01");
	assert.equal(pro.vvc, "SPFEA01");
	assert.equal(pro.extFlags, 0x40);
	assert.deepEqual(pro.rgb, { r: 255, g: 255, b: 255 }); // FromABGR: R=low byte, G, B (RGBAColor.h:83–86)
	assert.equal(pro.failureSpell, "SPWIR19");
	assert.equal(pro.successSpell, "SPHIN02");
	assert.equal(pro.travelFlags, 9);
	assert.equal(pro.bamRes1, "ARROWA");
	assert.equal(pro.paletteRes, "GRAY");
	assert.equal(pro.aim, 5);
	assert.deepEqual(pro.trailBam, ["PROJTR01", "", ""]);
	assert.deepEqual(pro.trailSpeed, [7, 0, 0]);
	assert.equal(pro.extension, null); // areaExtension 2/0 never gets a block
});

test("extension block decodes with the GemRB normalizations", () => {
	const pro = parsePro(
		proBytes(
			{
				areaExtension: PRO_AREA_EXTENSION,
				area: {
					aflags: 0x1234,
					triggerRadius: 10,
					explosionRadius: 30,
					fragProjIdx: 5, // NOT decremented (PROImporter.cpp:108)
					explProjIdx: 9, // IS decremented (:114–116)
					coneWidth: 400, // clamped to 359 (:120–121)
					vvc: "SPFBALL",
				},
			},
			{ withExtension: true },
		),
		"fireball.pro",
	);
	assert.ok(pro.extension);
	assert.equal(pro.extension.aflags, 0x1234);
	assert.equal(pro.extension.triggerRadius, 10);
	assert.equal(pro.extension.explosionRadius, 30);
	assert.equal(pro.extension.fragProjIdx, 5);
	assert.equal(pro.extension.explProjIdx, 8); // off-by-one fixup
	assert.equal(pro.extension.coneWidth, 359);
	assert.equal(pro.extension.vvcRes, "SPFBALL");
	// tileCoord 0 → 64/64 (ProjectileExtension ctor, core/Projectile.h)
	assert.deepEqual(pro.extension.tileCoord, { x: 64, y: 64 });
});

test("canonical 0x300-byte records decode; the reserved tail is never read", () => {
	const full = proBytes(
		{
			areaExtension: PRO_AREA_EXTENSION,
			area: { triggerRadius: 12, explosionRadius: 40, tileX: 32 },
		},
		{ withExtension: true },
	);
	// The BG2 disc's flagged records are 0x300 bytes (94/94 on the demo):
	// 0x200 base + the 76-byte block + the 180-byte reserved tail GemRB
	// skips (PROImporter.cpp:141–143). The old 0x400 guard rejected all of
	// them while the importer only ever reads through 0x24B.
	assert.equal(full.length, PRO_EXTENSION_SIZE);
	const pro = parsePro(full, "arowex.pro");
	assert.equal(pro.extension.triggerRadius, 12);
	assert.equal(pro.extension.explosionRadius, 40);
	assert.deepEqual(pro.extension.tileCoord, { x: 32, y: 64 });

	// A record trimmed right after tileCoord still decodes: the tail is
	// skipped, not inspected.
	const trimmed = full.slice(0, PRO_EXTENSION_READ_SIZE);
	assert.equal(trimmed.length, PRO_EXTENSION_READ_SIZE);
	assert.equal(parsePro(trimmed, "trimmed.pro").extension.triggerRadius, 12);
});

test("bad signature is UnsupportedFormatError", () => {
	const bad = proBytes({});
	bad[4] = 0x58; // "PRO XV1.0"
	assert.throws(() => parsePro(bad, "bad.pro"), /signature mismatch at byte 4/);
});

test("short records and wrong input types throw BinaryFormatError", () => {
	assert.throws(() => parsePro(new Uint8Array(0x100), "tiny.pro"), BinaryFormatError);
	assert.throws(() => parsePro(null, "null.pro"), BinaryFormatError);
	// Extension flagged but the readable block is cut short (one byte before
	// tileCoord's last byte).
	const bytes = proBytes({ areaExtension: PRO_AREA_EXTENSION }, { withExtension: true }).slice(
		0,
		PRO_EXTENSION_READ_SIZE - 1,
	);
	assert.throws(() => parsePro(bytes, "noext.pro"), /truncated/);
});
