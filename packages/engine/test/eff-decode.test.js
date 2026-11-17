// Standalone EFF V2.0 file: 8-byte header + 264-byte V2 body. Field offsets per
// IESDP eff_v2.txt / GemRB EFFImporter.cpp:29–73 (GetEffectV20).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { EFF_V2_FILE_SIZE, parseEff } from "../src/plugins/EFFImporter/EFFImporter.js";

function buildEff() {
	const buf = new Uint8Array(EFF_V2_FILE_SIZE);
	const d = new DataView(buf.buffer);
	const text = (off, s) => {
		for (let i = 0; i < s.length; i++) buf[off + i] = s.charCodeAt(i);
	};
	text(0, "EFF V2.0"); // header
	// body starts at 8; first 8 body bytes echo the signature (skipped by decoder)
	text(8, "EFF V2.0");
	// IESDP body offsets (file offset = body offset + 8):
	d.setUint32(0x10, 12, true); // opcode (Damage)
	d.setUint32(0x14, 2, true); // target (projectile target)
	d.setUint32(0x18, 3, true); // power
	d.setInt32(0x1c, -5, true); // parameter1 (signed)
	d.setUint32(0x20, 0x00000008, true); // parameter2
	d.setUint16(0x24, 1, true); // timingMode (instant/permanent)
	d.setUint32(0x28, 60, true); // duration
	d.setUint16(0x2c, 100, true); // probability1
	d.setUint16(0x2e, 0, true); // probability2
	text(0x30, "SPWI112"); // resource
	d.setUint32(0x38, 2, true); // diceThrown
	d.setUint32(0x3c, 6, true); // diceSides
	d.setUint32(0x40, 0x00000004, true); // savingThrowType (wands)
	d.setInt32(0x44, -2, true); // saveBonus (signed)
	d.setUint32(0x4c, 5, true); // primaryType (school)
	d.setUint32(0x5c, 1, true); // dispel/resistance
	d.setUint32(0x60, 7, true); // parameter3
	d.setUint32(0x64, 8, true); // parameter4
	d.setUint32(0x68, 9, true); // parameter5
	text(0x70, "VVC01"); // resource2 (VVC)
	text(0x94, "SPWI112"); // parentResource
	d.setUint32(0xc8, 10, true); // casterLevel
	return buf;
}

test("EFF V2: header + body fields read at IESDP/GemRB offsets", () => {
	const fx = parseEff(buildEff(), "TEST");
	assert.equal(fx.signature, "EFF ");
	assert.equal(fx.fileVersion, "V2.0");
	assert.equal(fx.version, 2);
	assert.equal(fx.opcode, 12);
	assert.equal(fx.target, 2);
	assert.equal(fx.power, 3);
	assert.equal(fx.parameter1, -5 >>> 0); // V2 body reads p1 unsigned (decodeCreEffect)
	assert.equal(fx.parameter2, 8);
	assert.equal(fx.timingMode, 1);
	assert.equal(fx.duration, 60);
	assert.equal(fx.probabilityMax, 100);
	assert.equal(fx.probabilityMin, 0);
	assert.equal(fx.resource, "SPWI112");
	assert.equal(fx.diceThrown, 2);
	assert.equal(fx.diceSides, 6);
	assert.equal(fx.savingThrowType, 4);
	assert.equal(fx.savingThrowBonus, -2 >>> 0); // V2 body reads save bonus unsigned
});

test("EFF: rejects a bad signature and a truncated file", () => {
	const bad = buildEff();
	bad[0] = 0x58;
	assert.throws(() => parseEff(bad));
	assert.throws(() => parseEff(new Uint8Array(4)));
	assert.throws(() => parseEff(new Uint8Array(16)));
});
