// ITM weapon parsing against synthesized bytes: header fields, ability dice
// offsets, V2 stride. The real-disc side lives in itm-real-disc.test.js.
//
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { ITM_V1, ITM_V2, parseItm, UnsupportedFormatError } from "@grb/core";

const AB_V1 = 28;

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
}) {
	const abOff = 0x72;
	const buf = new Uint8Array(abOff + abilities.length * (version === ITM_V2 ? 48 : AB_V1));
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
