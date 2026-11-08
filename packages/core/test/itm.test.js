// ITM weapon parsing against synthesized bytes: header fields, ability dice
// offsets, V2 stride. The real-disc side lives in itm-real-disc.test.js.
//
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { BinaryFormatError, ITM_V1, ITM_V2, parseItm, UnsupportedFormatError } from "@grb/core";

const AB_V1 = 28;

// 48-byte effect record writer mirroring readEffectV1 (EFFImporter.cpp:82–100).
function writeEffect(d, offset, fx) {
	d.setUint16(offset + 0, fx.opcode ?? 0, true);
	d.setUint8(offset + 2, fx.target ?? 0);
	d.setUint8(offset + 3, fx.power ?? 0);
	d.setInt32(offset + 4, fx.parameter1 ?? 0, true);
	d.setUint32(offset + 8, fx.parameter2 ?? 0, true);
	d.setUint8(offset + 12, fx.timingMode ?? 0);
	d.setUint8(offset + 13, fx.resistance ?? 0);
	d.setUint32(offset + 14, fx.duration ?? 0, true);
	d.setUint8(offset + 18, fx.probabilityRangeMax ?? 0);
	d.setUint8(offset + 19, fx.probabilityRangeMin ?? 0);
	for (let i = 0; i < (fx.resource ?? "").length; i++)
		d.setUint8(offset + 20 + i, fx.resource.charCodeAt(i));
	d.setUint32(offset + 28, fx.diceThrown ?? 0, true);
	d.setUint32(offset + 32, fx.diceSides ?? 0, true);
	d.setUint32(offset + 36, fx.savingThrowType ?? 0, true);
	d.setInt32(offset + 40, fx.savingThrowBonus ?? 0, true);
	d.setUint16(offset + 44, fx.isVariable ?? 0, true);
	d.setUint16(offset + 46, fx.isSaveForHalfDamage ?? 0, true);
}

function itmBytes({
	version = ITM_V1,
	itemType = 1,
	flags = 0x2c,
	price = 123456,
	stackAmount = 20,
	inventoryIcon = "ICONS01\u0000",
	groundIcon = "GROUN01\u0000",
	weight = 30,
	abilities = [],
	equippingOffset = 0,
	equipping = [],
	equippingCount = equipping.length,
}) {
	const abOff = 0x72;
	const fxOff = abOff + abilities.length * (version === ITM_V2 ? 48 : AB_V1);
	const fxCount = equipping.length + equippingOffset;
	const buf = new Uint8Array(fxOff + fxCount * 48);
	const d = new DataView(buf.buffer);
	const text = (off, s) => {
		for (let i = 0; i < s.length; i++) buf[off + i] = s.charCodeAt(i);
	};
	text(0, version);
	d.setUint32(0x18, flags, true);
	d.setUint16(0x1c, itemType, true);
	d.setUint32(0x34, price, true);
	d.setUint16(0x38, stackAmount, true);
	text(0x3a, inventoryIcon);
	text(0x44, groundIcon);
	d.setUint32(0x4c, weight, true);
	d.setUint32(0x64, abOff, true);
	d.setUint16(0x68, abilities.length, true);
	d.setUint32(0x6a, fxOff, true); // FeatureBlockOffset
	d.setUint16(0x6e, equippingOffset, true); // EquippingFeatureOffset (records)
	d.setUint16(0x70, equippingCount, true); // EquippingFeatureCount
	abilities.forEach((a, i) => {
		const o = abOff + i * (version === ITM_V2 ? 48 : AB_V1);
		d.setUint8(o + 0x00, a.type ?? 0);
		d.setUint8(o + 0x01, a.location ?? 1);
		d.setInt16(o + 0x14, a.thac0Bonus ?? 0, true);
		d.setUint8(o + 0x16, a.diceSides ?? 0);
		d.setUint8(o + 0x17, a.damageType ?? 0);
		d.setUint8(o + 0x18, a.diceThrown ?? 0);
		d.setInt16(o + 0x1a, a.damageBonus ?? 0, true);
	});
	equipping.forEach((fx, i) => {
		writeEffect(d, fxOff + (equippingOffset + i) * 48, fx);
	});
	return buf;
}

test("parseItm reads the weapon ability dice from the V1 layout", () => {
	const itm = parseItm({
		bytes: itmBytes({
			abilities: [
				{
					type: 0,
					thac0Bonus: -1,
					diceSides: 6,
					damageType: 2,
					diceThrown: 1,
					damageBonus: 2,
				},
			],
		}),
	});
	assert.equal(itm.version, ITM_V1);
	assert.equal(itm.itemType, 1);
	// Header fields outside the ability block (itm_v1.txt offsets, the
	// 0x10 region is the ReplacementItem resref — the old wrong offsets).
	assert.equal(itm.flags, 0x2c);
	assert.equal(itm.price, 123456);
	assert.equal(itm.stackAmount, 20);
	assert.equal(itm.inventoryIcon, "ICONS01");
	assert.equal(itm.groundIcon, "GROUN01");
	assert.equal(itm.weight, 30);
	assert.equal(itm.abilities.length, 1);
	assert.deepEqual(itm.abilities[0], {
		type: 0,
		location: 1,
		thac0Bonus: -1,
		diceSides: 6,
		damageType: 2,
		diceThrown: 1,
		damageBonus: 2,
	});
});

test("parseItm strides abilities by 48 in ITM V2.0 with the same dice offsets", () => {
	const itm = parseItm({
		bytes: itmBytes({
			version: ITM_V2,
			abilities: [
				{ diceSides: 4, diceThrown: 2 },
				{ diceSides: 8, diceThrown: 1, damageBonus: -1 },
			],
		}),
	});
	assert.equal(itm.version, ITM_V2);
	assert.equal(itm.abilities.length, 2);
	assert.equal(itm.abilities[1].diceSides, 8);
	assert.equal(itm.abilities[1].diceThrown, 1);
	assert.equal(itm.abilities[1].damageBonus, -1);
});

test("parseItm rejects unknown ITM versions", () => {
	assert.throws(
		() => parseItm({ bytes: itmBytes({ version: "ITM V3.0" }) }),
		UnsupportedFormatError,
	);
});

test("parseItm decodes the equipping feature block (ITMImporter.cpp:245–252)", () => {
	// One distractor record at the feature-block start, then equippingOffset=1
	// so the decode must seek to featuresOffset + 48*1 (vampreg-style items
	// use offset 0; the multiplication needs coverage separately).
	const itm = parseItm({
		bytes: itmBytes({
			equippingOffset: 1,
			equipping: [
				{
					opcode: 2,
					target: 1,
					power: 0,
					parameter1: -3,
					parameter2: 0xdeadbeef,
					timingMode: 2, // INSTANT_WHILE_EQUIPPED
					resistance: 1,
					duration: 0,
					probabilityRangeMax: 100,
					probabilityRangeMin: 0,
					resource: "lowerc", // normalized upper-case like every ResRef here
					diceThrown: 0,
					diceSides: 0,
					savingThrowType: 0,
					savingThrowBonus: -2,
					isVariable: 0,
					isSaveForHalfDamage: 0,
				},
				{ opcode: 98, parameter1: 2, parameter2: 3, timingMode: 2 },
			],
		}),
	});
	assert.equal(itm.equippingCount, 2);
	assert.equal(itm.equippingEffects.length, 2);
	assert.deepEqual(itm.equippingEffects[0], {
		opcode: 2,
		target: 1,
		power: 0,
		parameter1: -3,
		parameter2: 0xdeadbeef,
		timingMode: 2,
		resistance: 1,
		duration: 0,
		probabilityRangeMax: 100,
		probabilityRangeMin: 0,
		resource: "LOWERC",
		diceThrown: 0,
		diceSides: 0,
		savingThrowType: 0,
		savingThrowBonus: -2,
		isVariable: 0,
		isSaveForHalfDamage: 0,
	});
	assert.equal(itm.equippingEffects[1].opcode, 98);
	assert.equal(itm.equippingEffects[1].parameter1, 2);
	assert.equal(itm.equippingEffects[1].parameter2, 3);
});

test("parseItm exposes equipping header fields and an empty block when count is 0", () => {
	const itm = parseItm({ bytes: itmBytes({}) });
	assert.equal(itm.featuresOffset, 0x72);
	assert.equal(itm.equippingOffset, 0);
	assert.equal(itm.equippingCount, 0);
	assert.deepEqual(itm.equippingEffects, []);
});

test("parseItm throws on a V2 item with equipping effects (64-byte records, not ported)", () => {
	assert.throws(
		() =>
			parseItm({
				bytes: itmBytes({ version: ITM_V2, equipping: [{ opcode: 2 }] }),
			}),
		UnsupportedFormatError,
	);
});

test("parseItm throws when the equipping block runs past the file", () => {
	assert.throws(
		() =>
			parseItm({
				bytes: itmBytes({ equipping: [{ opcode: 2 }], equippingCount: 2 }),
			}),
		BinaryFormatError,
	);
});
