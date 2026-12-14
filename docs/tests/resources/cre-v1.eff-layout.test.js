// SPDX-License-Identifier: GPL-2.0-or-later
// The embedded effect record's byte layout (docs/engine/mechanics/resources/cre-v1.md,
// "Effects — 48 B (TotSCEFF=0) or 264 B (TotSCEFF=1)"): V1's 48 bytes per
// EFFImporter::GetEffectV1 (EFFImporter.cpp:77-115) and V2's 264 per GetEffectV20
// (:117-183), at the offsets of IESDP's EFF V2 body table
// (_blobs_/iesdp-master/file_formats/ie_formats/eff_v2.htm#effv2_Body) minus its
// 8-byte file header. Every sentinel is written at a literal offset here, so a field
// that moves in the reader fails the test, and the page's own arithmetic
// (8 + 152 + 32 + 4 + 4 + 4 + 60 = 264) is asserted as a literal sum.
import assert from "node:assert/strict";
import test from "node:test";
import {
	CRE_EFFECT_V1_SIZE,
	CRE_EFFECT_V2_SIZE,
	decodeCreEffect,
	EFF_V2_FILE_SIZE,
} from "../../../packages/engine/src/plugins/EFFImporter/EFFImporter.js";

/** Sentinel whose value names its own offset, so a misread is legible. */
const at = (offset) => 0x01000000 + offset;

class Bytes {
	constructor(size) {
		this.data = new Uint8Array(size);
		this.dv = new DataView(this.data.buffer);
	}
	u8(o, v) {
		this.dv.setUint8(o, v);
		return this;
	}
	u16(o, v) {
		this.dv.setUint16(o, v, true);
		return this;
	}
	u32(o, v) {
		this.dv.setUint32(o, v, true);
		return this;
	}
	str(o, s, n = 8) {
		for (let i = 0; i < n; i++) this.data[o + i] = i < s.length ? s.charCodeAt(i) : 0;
		return this;
	}
}

test("EFF V1: 48 bytes, every field at its IESDP offset", () => {
	assert.equal(CRE_EFFECT_V1_SIZE, 48);
	const b = new Bytes(48)
		.u16(0x00, 0x0012) // opcode (word)
		.u8(0x02, 1) // target
		.u8(0x03, 3) // power
		.u32(0x04, at(0x04)) // parameter1
		.u32(0x08, at(0x08)) // parameter2
		.u8(0x0c, 4) // timing mode
		.u8(0x0d, 5) // resistance
		.u32(0x0e, at(0x0e)) // duration
		.u8(0x12, 9) // probability max
		.u8(0x13, 10) // probability min
		.str(0x14, "EFTEST01")
		.u32(0x1c, at(0x1c)) // dice thrown
		.u32(0x20, at(0x20)) // dice sides
		.u32(0x24, at(0x24)) // saving throw type
		.u32(0x28, at(0x28)) // saving throw bonus
		.u16(0x2c, 1) // is variable
		.u16(0x2e, 1); // save for half
	const fx = decodeCreEffect(b.data);
	assert.equal(fx.version, 1);
	assert.equal(fx.opcode, 0x0012);
	assert.equal(fx.target, 1);
	assert.equal(fx.power, 3);
	assert.equal(fx.parameter1, at(0x04));
	assert.equal(fx.parameter2, at(0x08));
	assert.equal(fx.timingMode, 4);
	assert.equal(fx.resistance, 5);
	assert.equal(fx.duration, at(0x0e));
	assert.equal(fx.probabilityMax, 9);
	assert.equal(fx.probabilityMin, 10);
	assert.equal(fx.resource, "EFTEST01");
	assert.equal(fx.diceThrown, at(0x1c));
	assert.equal(fx.diceSides, at(0x20));
	assert.equal(fx.savingThrowType, at(0x24));
	assert.equal(fx.savingThrowBonus, at(0x28));
	assert.equal(fx.isVariable, 1);
	assert.equal(fx.saveForHalf, 1);
});

test("EFF V2: 264 bytes — the prefix through inventorySlot ends at 0x9c+4, not 0xc4", () => {
	assert.equal(CRE_EFFECT_V2_SIZE, 264);
	assert.equal(EFF_V2_FILE_SIZE, 8 + CRE_EFFECT_V2_SIZE, "standalone .EFF = 8 B header + body");
	// The page's arithmetic: echo 8 + fields 152 + name 32 + 4 + 4 + 4 + padding 60.
	assert.equal(8 + 152 + 32 + 4 + 4 + 4 + 60, CRE_EFFECT_V2_SIZE);
	const b = new Bytes(264)
		.u32(0x08, 233) // opcode — IESDP body 0x10 minus the 8 B header
		.u32(0x0c, 2) // target
		.u32(0x10, 1) // power
		.u32(0x14, at(0x14)) // parameter1
		.u32(0x18, at(0x18)) // parameter2
		.u16(0x1c, 1) // timing mode
		.u16(0x1e, 0) // unknown2 (high half of the timing dword)
		.u32(0x20, at(0x20)) // duration
		.u16(0x24, 100) // probability max
		.u16(0x26, 5) // probability min
		.str(0x28, "SPWI304")
		.u32(0x30, at(0x30)) // dice thrown
		.u32(0x34, at(0x34)) // dice sides
		.u32(0x38, at(0x38)) // saving throw type
		.u32(0x3c, at(0x3c)) // saving throw bonus
		.u16(0x40, 0) // is variable
		.u16(0x42, 1) // save for half
		.u32(0x44, at(0x44)) // primary type
		.u32(0x48, at(0x48)) // unused ("JeremyIsAnIdiot")
		.u32(0x4c, at(0x4c)) // min affected level
		.u32(0x50, at(0x50)) // max affected level
		.u32(0x54, at(0x54)) // resistance
		.u32(0x58, at(0x58)) // parameter3
		.u32(0x5c, at(0x5c)) // parameter4
		.u32(0x60, 0) // parameter5 — 0 so firstApply stays the serialized field
		.u32(0x64, at(0x64)) // parameter6
		.str(0x68, "RES20001")
		.str(0x70, "RES30001")
		.u32(0x78, at(0x78)) // source x
		.u32(0x7c, at(0x7c)) // source y
		.u32(0x80, at(0x80)) // pos x
		.u32(0x84, at(0x84)) // pos y
		.u32(0x88, at(0x88)) // source type
		.str(0x8c, "SRCREF01")
		.u32(0x94, at(0x94)) // source flags
		.u32(0x98, at(0x98)) // projectile
		.u32(0x9c, at(0x9c)) // inventory slot — the last prefix field
		.u32(0xc0, at(0xc0)) // caster level
		.u32(0xc4, at(0xc4)) // first apply
		.u32(0xc8, at(0xc8)); // secondary type
	const fx = decodeCreEffect(b.data);
	assert.equal(fx.version, 2);
	assert.equal(fx.opcode, 233);
	assert.equal(fx.target, 2);
	assert.equal(fx.unknown2, 0);
	assert.equal(fx.duration, at(0x20));
	assert.equal(fx.probabilityMax, 100);
	assert.equal(fx.probabilityMin, 5);
	assert.equal(fx.resource, "SPWI304");
	assert.equal(fx.primaryType, at(0x44));
	assert.equal(fx.jeremyIsAnIdiot, at(0x48));
	assert.equal(fx.parameter5, 0);
	assert.equal(fx.resource2, "RES20001");
	assert.equal(fx.resource3, "RES30001");
	assert.equal(fx.sourceX, at(0x78));
	assert.equal(fx.posY, at(0x84));
	assert.equal(fx.sourceType, at(0x88));
	assert.equal(fx.sourceRef, "SRCREF01");
	assert.equal(fx.projectile, at(0x98));
	assert.equal(fx.inventorySlot, at(0x9c), "inventorySlot at 0x9c, not in the 0xc4 tail");
	assert.equal(fx.casterLevel, at(0xc0));
	assert.equal(fx.firstApply, at(0xc4));
	assert.equal(fx.secondaryType, at(0xc8));
	assert.equal(fx.trailingRaw.length, 60);
	// No variable: the name view is empty but the 32 bytes stay reachable.
	assert.equal(fx.variableName, "");
	assert.equal(fx.variableRaw.length, 32);
});

test("EFF V2: the 32-byte name is read only for isVariable or the fake variable opcode", () => {
	const base = () => new Bytes(264).u16(0x40, 0).u32(0xc0, at(0xc0));
	const flagged = base().u16(0x40, 1).str(0xa0, "MYVAR");
	assert.equal(decodeCreEffect(flagged.data).variableName, "MYVAR");
	const fake = base().u32(0x08, 187).str(0xa0, "OP187");
	assert.equal(decodeCreEffect(fake.data).variableName, "OP187");
	const plain = base().u32(0x08, 12).str(0xa0, "HIDDEN");
	const fx = decodeCreEffect(plain.data);
	assert.equal(fx.variableName, "", "neither flag nor opcode 187 → no name");
	assert.equal(String.fromCharCode(...fx.variableRaw.subarray(0, 6)), "HIDDEN");
	assert.equal(fx.casterLevel, at(0xc0), "the tail still reads past the 32 bytes");
});

test("EFF: a record of any other size is refused, never half-decoded", () => {
	assert.throws(
		() => decodeCreEffect(new Uint8Array(CRE_EFFECT_V2_SIZE - 1)),
		/unexpected CRE effect entry size/,
	);
	assert.throws(() => decodeCreEffect(new Uint8Array(0)), /unexpected CRE effect entry size/);
});
