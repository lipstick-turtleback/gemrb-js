// SPDX-License-Identifier: GPL-2.0-or-later
// The two byte-layout laws of docs/engine/mechanics/magic/effects.md §1 and §2, as literal
// vectors rather than re-derivations:
//  - every field offset of the 264-byte V2 body and the 48-byte V1 record; the record sizes
//    themselves (264 embedded / 272 for a standalone ".eff" behind its 8-byte signature);
//  - the five compile-time timing tables, read through the port's own accessors, including
//    their out-of-range answers and the `ieByte` mask on the 0x1000 ABSOLUTE flag.
import assert from "node:assert/strict";
import test from "node:test";
import {
	delayType,
	isEquipped,
	isLive,
	isRemovable,
	needPrepare,
	TimingType,
	triggeredEffect,
} from "../../../packages/engine/src/core/EffectQueue.js";
import {
	CRE_EFFECT_V1_SIZE,
	CRE_EFFECT_V2_SIZE,
	decodeCreEffect,
	EFF_V2_FILE_SIZE,
} from "../../../packages/engine/src/plugins/EFFImporter/EFFImporter.js";

const enc = new TextEncoder();
const writeResRef = (view, bytes, at, text) => {
	bytes.fill(0, at, at + 8);
	bytes.set(enc.encode(text).subarray(0, 8), at);
};

/** The V2 body offsets, from the importer's read order (EFFImporter.cpp:117–175). */
const V2 = {
	opcode: 0x08,
	target: 0x0c,
	power: 0x10,
	parameter1: 0x14,
	parameter2: 0x18,
	timingMode: 0x1c,
	duration: 0x20,
	probabilityMax: 0x24,
	probabilityMin: 0x26,
	resource: 0x28,
	diceThrown: 0x30,
	diceSides: 0x34,
	savingThrowType: 0x38,
	savingThrowBonus: 0x3c,
	isVariable: 0x40,
	saveForHalf: 0x42,
	primaryType: 0x44,
	minAffectedLevel: 0x4c,
	maxAffectedLevel: 0x50,
	resistance: 0x54,
	parameter3: 0x58,
	parameter4: 0x5c,
	parameter5: 0x60,
	parameter6: 0x64,
	resource2: 0x68,
	resource3: 0x70,
	sourceX: 0x78,
	sourceY: 0x7c,
	posX: 0x80,
	posY: 0x84,
	sourceType: 0x88,
	sourceRef: 0x8c,
	sourceFlags: 0x94,
	projectile: 0x98,
	inventorySlot: 0x9c,
	casterLevel: 0xc0,
	firstApply: 0xc4,
	secondaryType: 0xc8,
};

test("the V2 body is 264 bytes, a standalone .eff 272, a V1 record 48", () => {
	assert.equal(CRE_EFFECT_V2_SIZE, 264);
	assert.equal(CRE_EFFECT_V1_SIZE, 48);
	assert.equal(EFF_V2_FILE_SIZE, 272, "8-byte signature + 8 bytes of blank header + 256");
	assert.throws(() => decodeCreEffect(new Uint8Array(88)), /unexpected CRE effect entry size/);
	assert.throws(() => decodeCreEffect(new Uint8Array(263)));
});

test("every V2 field sits at its documented offset", () => {
	const bytes = new Uint8Array(CRE_EFFECT_V2_SIZE);
	const view = new DataView(bytes.buffer);
	// one distinct value per field, so a swapped offset cannot pass
	let next = 0x100;
	const u32 = (at) => view.setUint32(at, next++, true);
	const u16 = (at) => view.setUint16(at, next++, true);
	for (const at of [0x08, 0x0c, 0x10, 0x14, 0x18]) u32(at);
	u16(0x1c);
	view.setUint16(0x1e, 0xbeef, true); // the spare word must stay out of TimingMode
	u32(0x20);
	u16(0x24);
	u16(0x26);
	writeResRef(view, bytes, V2.resource, "RESONE");
	for (const at of [0x30, 0x34, 0x38, 0x3c]) u32(at);
	u16(0x40);
	u16(0x42);
	for (const at of [0x44, 0x48, 0x4c, 0x50, 0x54, 0x58, 0x5c, 0x60, 0x64]) u32(at);
	writeResRef(view, bytes, V2.resource2, "RESTWO");
	writeResRef(view, bytes, V2.resource3, "RESTHREE");
	for (const at of [0x78, 0x7c, 0x80, 0x84, 0x88]) u32(at);
	writeResRef(view, bytes, V2.sourceRef, "SOURCE");
	for (const at of [0x94, 0x98, 0x9c]) u32(at);
	// cast 0xcc..0xc7: variable name (32), then casterLevel/firstApply/secondaryType
	bytes.fill(0, 0xa0, 0xc0);
	for (const at of [0xc0, 0xc4, 0xc8]) u32(at);

	const fx = decodeCreEffect(bytes);
	const values = [0x100, 0x101, 0x102, 0x103, 0x104];
	assert.equal(fx.opcode, values[0], "0x08 opcode");
	assert.equal(fx.target, values[1], "0x0c target");
	assert.equal(fx.power, values[2], "0x10 power");
	assert.equal(fx.parameter1, values[3], "0x14 parameter1");
	assert.equal(fx.parameter2, values[4], "0x18 parameter2");
	assert.equal(fx.timingMode, 0x105, "0x1c timing");
	assert.equal(fx.duration, 0x106, "0x20 duration");
	assert.equal(fx.probabilityMax, 0x107, "0x24 probability MAX comes first");
	assert.equal(fx.probabilityMin, 0x108, "0x26 probability min");
	assert.equal(fx.resource, "RESONE", "0x28 resource");
	assert.equal(fx.diceThrown, 0x109, "0x30");
	assert.equal(fx.diceSides, 0x10a, "0x34");
	assert.equal(fx.savingThrowType, 0x10b, "0x38");
	assert.equal(fx.savingThrowBonus, 0x10c, "0x3c");
	assert.equal(fx.isVariable, 0x10d, "0x40");
	assert.equal(fx.saveForHalf, 0x10e, "0x42");
	assert.equal(fx.primaryType, 0x10f, "0x44 primary type");
	assert.equal(fx.minAffectedLevel, 0x111, "0x4c (0x48 is the unused word)");
	assert.equal(fx.maxAffectedLevel, 0x112, "0x50");
	assert.equal(fx.resistance, 0x113, "0x54 resistance — not 0x0c, which is V1");
	assert.equal(fx.parameter3, 0x114, "0x58");
	assert.equal(fx.parameter4, 0x115, "0x5c");
	assert.equal(fx.parameter5, 0x116, "0x60");
	assert.equal(fx.parameter6, 0x117, "0x64");
	assert.equal(fx.resource2, "RESTWO", "0x68");
	assert.equal(fx.resource3, "RESTHREE", "0x70 — the record has no fourth resref");
	assert.equal(fx.sourceX, 0x118, "0x78 source x");
	assert.equal(fx.sourceY, 0x119, "0x7c");
	assert.equal(fx.posX, 0x11a, "0x80 effect x");
	assert.equal(fx.posY, 0x11b, "0x84");
	assert.equal(fx.sourceType, 0x11c, "0x88");
	assert.equal(fx.sourceRef, "SOURCE", "0x8c");
	assert.equal(fx.sourceFlags, 0x11d, "0x94");
	assert.equal(fx.projectile, 0x11e, "0x98");
	assert.equal(fx.inventorySlot, 0x11f, "0x9c");
	assert.equal(fx.casterLevel, 0x120, "0xc0");
	assert.equal(fx.firstApply, 0x121, "0xc4");
	assert.equal(fx.secondaryType, 0x122, "0xc8");
});

test("the V1 record packs target, power and timing into single bytes", () => {
	const bytes = new Uint8Array(CRE_EFFECT_V1_SIZE);
	const view = new DataView(bytes.buffer);
	view.setUint16(0x00, 174, true); // opcode
	bytes[0x02] = 6; // target
	bytes[0x03] = 9; // power
	view.setUint32(0x04, 0x11223344, true); // parameter1
	view.setUint32(0x08, 0x55667788, true); // parameter2
	bytes[0x0c] = 1; // timing
	bytes[0x0d] = 3; // resistance
	view.setUint32(0x0e, 30, true); // duration
	bytes[0x12] = 100; // probability max
	bytes[0x13] = 5; // probability min
	writeResRef(view, bytes, 0x14, "SPWI304");
	view.setUint32(0x1c, 2, true); // dice thrown
	view.setUint32(0x20, 6, true); // dice sides
	view.setUint32(0x24, 0b100, true); // save vs death
	view.setUint32(0x28, 0xfffffffe, true); // -2 as a dword
	view.setUint16(0x2c, 0, true);
	view.setUint16(0x2e, 1, true);

	const fx = decodeCreEffect(bytes);
	assert.deepEqual(
		[fx.opcode, fx.target, fx.power, fx.parameter1, fx.parameter2],
		[174, 6, 9, 0x11223344, 0x55667788],
	);
	assert.deepEqual([fx.timingMode, fx.resistance, fx.duration], [1, 3, 30]);
	assert.deepEqual([fx.probabilityMax, fx.probabilityMin], [100, 5], "max is read before min");
	assert.equal(fx.resource, "SPWI304");
	assert.deepEqual([fx.diceThrown, fx.diceSides, fx.savingThrowType], [2, 6, 4]);
	assert.equal(fx.savingThrowBonus, 0xfffffffe, "kept unsigned in the record");
	assert.deepEqual([fx.isVariable, fx.saveForHalf], [0, 1]);
});

test("the five timing tables, row by row (EffectQueue.cpp:259–300,1299)", () => {
	const modes = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
	// fx_relative → NeedPrepare
	assert.deepEqual(
		modes.map((m) => needPrepare(m)),
		[true, false, false, true, true, true, false, false, false, false, true, false],
	);
	// fx_prepared → DelayType
	assert.deepEqual(
		modes.map((m) => delayType(m)),
		[
			TimingType.Duration,
			TimingType.Permanent,
			TimingType.Permanent,
			TimingType.Delayed,
			TimingType.Delayed,
			TimingType.Delayed,
			TimingType.Delayed,
			TimingType.Delayed,
			TimingType.Permanent,
			TimingType.Permanent,
			TimingType.Duration,
			TimingType.Permanent,
		],
	);
	// fx_triggered → TriggeredEffect
	assert.deepEqual(
		modes.map((m) => triggeredEffect(m)),
		[11, 1, 2, 0, 1, 8, 0, 11, 8, 9, 11, 11],
	);
	// fx_removable → IsRemovable
	assert.deepEqual(
		modes.map((m) => isRemovable(m)),
		[true, true, false, true, true, false, true, true, false, false, true, true],
	);
	// fx_live → IsLive
	assert.deepEqual(
		modes.map((m) => isLive(m)),
		[true, true, true, false, false, false, false, false, true, true, true, false],
	);
	// fx_equipped → IsEquipped
	assert.deepEqual(
		modes.map((m) => isEquipped(m)),
		[false, false, true, false, false, true, false, false, true, false, false, false],
	);
});

test("out-of-range answers differ per table, and 0x1000 is masked to a byte", () => {
	assert.equal(needPrepare(12), false, "NeedPrepare: out of range → false");
	assert.equal(delayType(12), TimingType.Invalid);
	assert.equal(isRemovable(12), true, "IsRemovable: out of range → true (the odd one)");
	assert.equal(triggeredEffect(12), false);
	assert.equal(isLive(12), false);
	assert.equal(isEquipped(12), false);
	// ABSOLUTE (0x1000) is dropped by the ieByte parameter of TriggeredEffect/IsLive
	assert.equal(triggeredEffect(0x1000), 11, "0x1000 & 0xff = 0 → fx_triggered[0] = JUST_EXPIRED");
	assert.equal(isLive(0x1000), true, "…and fx_live[0] is live");
	assert.equal(
		needPrepare(0x1000),
		false,
		"NeedPrepare sees the full word: 0x1000 is not relative",
	);
});
