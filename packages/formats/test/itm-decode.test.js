// ITM parsing against synthesized bytes: header fields, 56-byte extended
// headers (the weapon combat stats), equipping feature block. The real-disc
// side lives in itm-real-disc.test.js.
//
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { BinaryFormatError, UnsupportedFormatError } from "../src/core/errors.js";
import { ITEM_AT, ITEM_LOC, Item } from "../src/core/Item.js";
import {
	findWeaponExtHeader,
	ITM_V1,
	ITM_V2,
	importItem,
	parseItm,
} from "../src/plugins/ITMImporter/ITMImporter.js";

// Extended header record size — ITMImporter.cpp:227 (`i * 56`), unconditional.
const EXT = 56;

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
	replacementItem = "REPL001\u0000",
	flags = 0x2c,
	animationType = "1\u0000",
	weaProf = 0,
	loreToID = 0,
	price = 123456,
	stackAmount = 20,
	inventoryIcon = "ICONS01\u0000",
	groundIcon = "GROUN01\u0000",
	weight = 30,
	extHeaders = [],
	equippingOffset = 0,
	equipping = [],
	equippingCount = equipping.length,
}) {
	const exOff = 0x72;
	const fxOff = exOff + extHeaders.length * EXT;
	const fxCount = equipping.length + equippingOffset;
	const buf = new Uint8Array(fxOff + fxCount * 48);
	const d = new DataView(buf.buffer);
	const text = (off, s) => {
		for (let i = 0; i < s.length; i++) buf[off + i] = s.charCodeAt(i);
	};
	text(0, version);
	text(0x10, replacementItem);
	d.setUint32(0x18, flags, true);
	d.setUint16(0x1c, itemType, true);
	text(0x22, animationType);
	d.setUint8(0x31, weaProf);
	d.setUint32(0x34, price, true);
	d.setUint16(0x38, stackAmount, true);
	text(0x3a, inventoryIcon);
	d.setUint16(0x42, loreToID, true);
	text(0x44, groundIcon);
	d.setUint32(0x4c, weight, true);
	d.setUint32(0x64, exOff, true); // ExtHeaderOffset (ITMImporter.cpp:183)
	d.setUint16(0x68, extHeaders.length, true); // number of ext headers (:185)
	d.setUint32(0x6a, fxOff, true); // FeatureBlockOffset
	d.setUint16(0x6e, equippingOffset, true); // EquippingFeatureOffset (records)
	d.setUint16(0x70, equippingCount, true); // EquippingFeatureCount
	// Extended header writer, fields at the GetExtHeader offsets
	// (ITMImporter.cpp:267–330).
	extHeaders.forEach((h, i) => {
		const o = exOff + i * EXT;
		d.setUint8(o + 0x00, h.attackType ?? 0);
		d.setUint8(o + 0x01, h.idReq ?? 0);
		d.setUint8(o + 0x02, h.location ?? 0);
		d.setUint8(o + 0x03, h.altDiceSides ?? 0);
		text(o + 0x04, h.useIcon ?? "");
		d.setUint8(o + 0x0c, h.target ?? 0);
		d.setUint8(o + 0x0d, h.targetNumber ?? 0);
		d.setUint16(o + 0x0e, h.range ?? 0, true);
		d.setUint8(o + 0x10, h.projectileType ?? 0);
		d.setUint8(o + 0x11, h.altDiceThrown ?? 0);
		d.setUint8(o + 0x12, h.speed ?? 0);
		d.setUint8(o + 0x13, h.altDamageBonus ?? 0);
		d.setUint16(o + 0x14, h.thac0Bonus ?? 0, true); // ieWord (Item.h:135)
		d.setUint16(o + 0x16, h.diceSides ?? 0, true);
		d.setUint16(o + 0x18, h.diceThrown ?? 0, true);
		d.setInt16(o + 0x1a, h.damageBonus ?? 0, true);
		d.setUint16(o + 0x1c, h.damageType ?? 0, true);
		d.setUint16(o + 0x1e, h.featureCount ?? 0, true);
		d.setUint16(o + 0x20, h.featureOffset ?? 0, true);
		d.setUint16(o + 0x22, h.charges ?? 0, true);
		d.setUint16(o + 0x24, h.chargeDepletion ?? 0, true);
		d.setUint32(o + 0x26, h.rechargeFlags ?? 0, true);
		d.setUint16(o + 0x2a, h.projectileAnimation ?? 0, true);
		// ITMImporter.cpp:314–325 — MeleeAnimation[3] at 0x2c–0x30, then the
		// projectile-qualifier words arrow/xbow/bullet at 0x32/0x34/0x36
		d.setUint16(o + 0x2c, h.meleeAnimation?.[0] ?? 0, true);
		d.setUint16(o + 0x2e, h.meleeAnimation?.[1] ?? 0, true);
		d.setUint16(o + 0x30, h.meleeAnimation?.[2] ?? 0, true);
		d.setUint16(o + 0x32, h.arrow ?? 0, true);
		d.setUint16(o + 0x34, h.xbow ?? 0, true);
		d.setUint16(o + 0x36, h.bullet ?? 0, true);
	});
	equipping.forEach((fx, i) => {
		writeEffect(d, fxOff + (equippingOffset + i) * 48, fx);
	});
	return buf;
}

test("parseItm reads a full extended header from the V1 layout", () => {
	const itm = parseItm({
		bytes: itmBytes({
			extHeaders: [
				{
					attackType: ITEM_AT.MELEE,
					location: ITEM_LOC.WEAPON,
					useIcon: "IAXE17",
					target: 1,
					range: 1,
					speed: 4,
					thac0Bonus: 1,
					diceSides: 6,
					diceThrown: 1,
					damageBonus: 2,
					damageType: 2,
					featureCount: 1,
					featureOffset: 3,
					charges: 10,
					chargeDepletion: 1,
					rechargeFlags: 1,
					projectileAnimation: 78,
				},
			],
		}),
	});
	assert.equal(itm.version, ITM_V1);
	assert.equal(itm.itemType, 1);
	// Header fields outside the extended-header block (the sequential
	// ITMImporter::GetItem read order, ITMImporter.cpp:137–188).
	assert.equal(itm.flags, 0x2c);
	assert.equal(itm.price, 123456);
	assert.equal(itm.stackAmount, 20);
	assert.equal(itm.inventoryIcon, "ICONS01");
	assert.equal(itm.groundIcon, "GROUN01");
	assert.equal(itm.weight, 30);
	assert.equal(itm.extHeaders.length, 1);
	// targetNumber 0 is stored as 1 ("0 is one target", ITMImporter.cpp:276).
	assert.deepEqual(itm.extHeaders[0], {
		attackType: 1,
		idReq: 0,
		location: 1,
		altDiceSides: 0,
		useIcon: "IAXE17",
		target: 1,
		targetNumber: 1,
		range: 1,
		projectileType: 0,
		altDiceThrown: 0,
		speed: 4,
		altDamageBonus: 0,
		thac0Bonus: 1,
		diceSides: 6,
		diceThrown: 1,
		damageBonus: 2,
		damageType: 2,
		featureCount: 1,
		featureOffset: 3,
		// usage-effect block is out of bounds in this synthetic fixture
		effects: [],
		charges: 10,
		chargeDepletion: 1,
		rechargeFlags: 1,
		projectileAnimation: 78,
		meleeAnimation: [0, 0, 0],
		arrow: 0,
		xbow: 0,
		bullet: 0,
	});
});

test("ITM ext-header qualifier words land at 0x32/0x34/0x36, not the melee-animation slots", () => {
	const itm = parseItm({
		bytes: itmBytes({
			extHeaders: [
				{
					attackType: ITEM_AT.PROJECTILE,
					location: ITEM_LOC.WEAPON,
					meleeAnimation: [0x1111, 0x2222, 0x3333],
					arrow: 1,
					xbow: 0,
					bullet: 1,
				},
			],
		}),
	});
	const eh = itm.extHeaders[0];
	assert.deepEqual(eh.meleeAnimation, [0x1111, 0x2222, 0x3333], "0x2c–0x30 are MeleeAnimation");
	assert.equal(eh.arrow, 1, "arrow @0x32");
	assert.equal(eh.xbow, 0, "xbow @0x34");
	assert.equal(eh.bullet, 1, "bullet @0x36");
	// and the derived ProjectileQualifier uses them (importExtHeader, :316–333)
	const item = importItem(itm, {});
	assert.equal(item.extHeaders[0].ProjectileQualifier, 0b101, "PROJ_ARROW | PROJ_BULLET");
});

test("ITM item-data fields survive fixed-width decode and Item mapping", () => {
	assert.equal(
		new Item().AnimationType,
		"",
		"Item.h initializes AnimationType as an empty AnimRef",
	);
	const parsed = parseItm({
		bytes: itmBytes({
			replacementItem: "BROKEN1\t",
			animationType: "A ",
			weaProf: 0xab,
			loreToID: 321,
		}),
	});
	assert.equal(parsed.replacementItem, "BROKEN1", "ReadResRef right-trims whitespace");
	assert.equal(parsed.animationType, "A", "AnimationType is a two-byte AnimRef");
	assert.equal(parsed.weaProf, 0xab);
	assert.equal(parsed.loreToID, 321);

	const item = importItem(parsed, {
		name: "TEST01",
		itemMgr: {
			exclusionTable: {
				getRowIndex(name) {
					assert.equal(name, "TEST01", "GameData sets Name before GetItem runs");
					return 7;
				},
				queryFieldUnsigned(row, column) {
					assert.equal(row, 7);
					assert.equal(column, 0);
					return 0x2a;
				},
			},
		},
		loadTable: () => assert.fail("explicit WeaProf bypasses proftype.2da"),
	});
	assert.equal(item.Name, "TEST01");
	assert.equal(item.ReplacementItem, "BROKEN1");
	assert.equal(item.AnimationType, "A");
	assert.equal(item.WeaProf, 0xab);
	assert.equal(item.LoreToID, 321);
	assert.equal(item.ItemExcl, 0x2a);

	const nulTerminated = parseItm({
		bytes: itmBytes({ replacementItem: "AB\u0000CD   ", animationType: "\u0000X" }),
	});
	assert.equal(nulTerminated.replacementItem, "AB", "FixedSizeString stops at the first NUL");
	assert.equal(nulTerminated.animationType, "", "bytes after an embedded NUL are not data");
});

test("GetProficiency lazily loads proftype.2da and narrows its result to ieByte", () => {
	let loads = 0;
	const values = [0x101, 0x1ff, -1];
	const loadTable = (ref, silent) => {
		assert.equal(ref, "proftype");
		assert.equal(silent, true);
		loads++;
		return {
			getRowCount: () => values.length,
			queryFieldSigned(row, column) {
				assert.equal(column, 0);
				return values[row];
			},
		};
	};
	assert.equal(importItem({ itemType: 0 }, { loadTable }).WeaProf, 1);
	assert.equal(importItem({ itemType: 1 }, { loadTable }).WeaProf, 0xff);
	assert.equal(importItem({ itemType: 2 }, { loadTable }).WeaProf, 0xff);
	assert.equal(importItem({ itemType: 3 }, { loadTable }).WeaProf, 0, "missing row defaults to 0");
	assert.equal(
		importItem({ itemType: -1 }, { loadTable }).WeaProf,
		0,
		"negative row defaults to 0",
	);
	assert.equal(loads, 1, "the loaded proficiency rows are cached");

	const otherLoader = () => ({
		getRowCount: () => 1,
		queryFieldSigned: () => 9,
	});
	assert.equal(importItem({ itemType: 0 }, { loadTable: otherLoader }).WeaProf, 9);
	assert.equal(
		importItem({ itemType: 0 }, { loadTable: () => null }).WeaProf,
		0,
		"missing proftype.2da leaves the default and logs",
	);
});

test("parseItm strides extended headers by 56 in every version", () => {
	// The GetExtHeader loop is unconditional (ITMImporter.cpp:226–234), so a
	// V2.0 item's second header sits at +56 — a 28/48-byte stride would read
	// garbage here.
	const itm = parseItm({
		bytes: itmBytes({
			version: ITM_V2,
			extHeaders: [
				{ attackType: ITEM_AT.MELEE, location: ITEM_LOC.WEAPON, diceSides: 4, diceThrown: 2 },
				{
					attackType: ITEM_AT.MELEE,
					location: ITEM_LOC.WEAPON,
					diceSides: 8,
					diceThrown: 1,
					damageBonus: -1,
				},
			],
		}),
	});
	assert.equal(itm.version, ITM_V2);
	assert.equal(itm.extHeaders.length, 2);
	assert.equal(itm.extHeaders[0].diceSides, 4);
	assert.equal(itm.extHeaders[1].diceSides, 8);
	assert.equal(itm.extHeaders[1].diceThrown, 1);
	assert.equal(itm.extHeaders[1].damageBonus, -1);
});

test("findWeaponExtHeader picks the first weapon+melee header (Item.cpp:119–138)", () => {
	const itm = parseItm({
		bytes: itmBytes({
			extHeaders: [
				// Distractors: a spell-like usage (location 6/ITEM_AT_MAGIC 3)
				// and a ranged weapon header (AttackType 4).
				{ attackType: 3, location: 6, diceSides: 6, diceThrown: 1 },
				{
					attackType: 4,
					location: ITEM_LOC.WEAPON,
					diceSides: 6,
					diceThrown: 1,
					damageBonus: 1,
				},
				{
					attackType: ITEM_AT.MELEE,
					location: ITEM_LOC.WEAPON,
					thac0Bonus: 1,
					diceSides: 8,
					diceThrown: 1,
					damageBonus: 1,
					damageType: 4,
				},
				{ attackType: ITEM_AT.MELEE, location: ITEM_LOC.WEAPON, diceSides: 2 },
			],
		}),
	});
	const w = findWeaponExtHeader(itm);
	assert.equal(w?.diceSides, 8); // the first match, not the last
	assert.equal(w?.thac0Bonus, 1);
	assert.equal(w?.damageType, 4);
});

test("findWeaponExtHeader returns null for non-weapons (fists fallback)", () => {
	const itm = parseItm({
		bytes: itmBytes({ extHeaders: [{ attackType: 3, location: 6, diceSides: 6 }] }),
	});
	assert.equal(findWeaponExtHeader(itm), null);
	assert.equal(findWeaponExtHeader(parseItm({ bytes: itmBytes({}) })), null);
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
					resource: "lowerc", // ReadResRef keeps the file's case (DataStream.h:36)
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
		parameter1: 0xfffffffd, // ieDword: -3 stays unsigned in the record (r1650 W10-OPC-6)
		parameter2: 0xdeadbeef,
		timingMode: 2,
		resistance: 1,
		duration: 0,
		probabilityRangeMax: 100,
		probabilityRangeMin: 0,
		resource: "lowerc",
		diceThrown: 0,
		diceSides: 0,
		savingThrowType: 0,
		savingThrowBonus: 0xfffffffe, // ieDword (Effect.h:113)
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
	assert.deepEqual(itm.extHeaders, []);
});

test("the equipping effects of a V2.0 item are read like all others (ITMImporter.cpp:245–252; IWD2ITEM-1)", () => {
	const itm = parseItm({
		bytes: itmBytes({ version: ITM_V2, equipping: [{ opcode: 2, parameter1: 7 }, { opcode: 98 }] }),
	});
	assert.deepEqual(
		itm.equippingEffects.map(({ opcode, parameter1 }) => [opcode, parameter1]),
		[
			[2, 7],
			[98, 0],
		],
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

test("an item that itemdial.2da does not list has no dialogue, whatever the table answers", () => {
	// `*` in BG2:EE and IWD:EE, `-1` in BG1:EE
	for (const [answer, dialog] of [
		["-1", ""],
		["*", "*"],
		["SW2H14", "SW2H14"],
	]) {
		const item = importItem(
			{ itemType: 0 },
			{
				name: "SCRL2W",
				itemMgr: {
					dialogTable: {
						getRowIndex: () => 0,
						queryFieldAsStrRef: () => 0xffffffff,
						queryField: () => answer,
					},
				},
			},
		);
		assert.equal(item.Dialog, dialog);
	}
});
