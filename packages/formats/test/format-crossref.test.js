// Format cross-reference suite: pins the binary layouts of the gameplay-critical
// records against the external authorities (AGENTS.md / reference-sources.md):
//   • NearInfinity  src/org/infinity/resource/effects/BaseOpcode.java (EffectEntry)
//   • IESDP         docs/refs/iesdp (EFF / ITM / SPL field tables)
//   • GemRB         plugins/ITMImporter/ITMImporter.cpp, EFFImporter.cpp
// Each field is written with a distinctive sentinel at its documented offset and
// read back through the GemRB.js parser, so a layout drift in either direction fails.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { MemoryStream } from "../src/core/Streams/MemoryStream.js";
import { readEffectV1 } from "../src/plugins/EFFImporter/EFFImporter.js";
import { parseItm } from "../src/plugins/ITMImporter/ITMImporter.js";
import { parseSpl } from "../src/plugins/SPLImporter/SPLImporter.js";

// ── Effect V1 (48 B) ─────────────────────────────────────────────────────────
// Offset map (NearInfinity BaseOpcode.EffectEntry / IESDP "EFF V1" / GemRB
// EFFImporter.cpp:82–100). Sentinels chosen so adjacent fields cannot alias.
const EFFECT_FIELDS = [
	// [offset, size, signed, sentinel, parser key]
	[0, 2, false, 0x0102, "opcode"],
	[2, 1, false, 0x03, "target"],
	[3, 1, false, 0x04, "power"],
	[4, 4, false, 0xfefdfcfc, "parameter1"], // ieDword (Effect.h:91)
	[8, 4, false, 0x05060708, "parameter2"],
	[12, 1, false, 0x09, "timingMode"],
	[13, 1, false, 0x0a, "resistance"],
	[14, 4, false, 0x0b0c0d0e, "duration"],
	[18, 1, false, 0x64, "probabilityRangeMax"],
	[19, 1, false, 0x14, "probabilityRangeMin"],
	[28, 4, false, 0x0f101112, "diceThrown"],
	[32, 4, false, 0x13141516, "diceSides"],
	[36, 4, false, 0x1718191a, "savingThrowType"],
	[40, 4, false, 0xe4e3e2e2, "savingThrowBonus"], // ieDword (Effect.h:113)
	[44, 2, false, 0x1f20, "isVariable"],
	[46, 2, false, 0x2122, "isSaveForHalfDamage"],
];

function buildEffect() {
	const buf = new Uint8Array(48);
	const d = new DataView(buf.buffer);
	for (const [off, size, signed, val] of EFFECT_FIELDS) {
		if (size === 1) d.setUint8(off, val);
		else if (size === 2) signed ? d.setInt16(off, val, true) : d.setUint16(off, val, true);
		else signed ? d.setInt32(off, val, true) : d.setUint32(off, val, true);
	}
	// resource @20 (8 B ResRef) — NearInfinity IDX_RESOURCE / IESDP "Resource".
	const res = "SPWI112";
	for (let i = 0; i < res.length; i++) buf[20 + i] = res.charCodeAt(i);
	return buf;
}

test("effect V1: every field reads at its NearInfinity/IESDP/GemRB offset", () => {
	const buf = buildEffect();
	const fx = readEffectV1(new MemoryStream("t", buf), 0);
	for (const [, , , val, key] of EFFECT_FIELDS) {
		assert.equal(fx[key], val, `effect field ${key}`);
	}
	assert.equal(fx.resource, "SPWI112", "resource ResRef @20");
});

test("effect V1: parameter1/savingThrowBonus stay ieDword; consumers take the signed view", () => {
	const buf = buildEffect();
	const fx = readEffectV1(new MemoryStream("t", buf), 0);
	// r1650 W10-OPC-6: Effect::Parameter1/SavingThrowBonus are ieDword (Effect.h:91,113),
	// so the reader must not pre-sign them — upstream converts at the use site
	// (`signed(fx.Parameter1)`, EffectQueue.cpp:1971).
	assert.ok(fx.parameter1 > 0x7fffffff, "parameter1 is the raw dword");
	assert.equal(fx.parameter1 | 0, -0x01020304, "the signed view is one |0 away at the use site");
	assert.ok(fx.savingThrowBonus > 0x7fffffff, "savingThrowBonus is the raw dword");
	assert.equal(fx.savingThrowBonus | 0, -0x1b1c1d1e);
});

// ── ITM extended header (56 B) ───────────────────────────────────────────────
// Offset map (NearInfinity resource/itm/Item.java / IESDP "ITM V1" extended
// header / GemRB ITMImporter.cpp:227 `i * 56`). The combat stats feed the hit
// chain, so a drift here silently changes weapon behavior.
const ITM_EXT_FIELDS = [
	// [offset, size, signed, sentinel, parser key]
	[0x00, 1, false, 1, "attackType"], // ITEM_AT_MELEE
	[0x01, 1, false, 0, "idReq"],
	[0x02, 1, false, 1, "location"], // ITEM_LOC_WEAPON
	[0x03, 1, false, 6, "altDiceSides"],
	[0x0c, 1, false, 1, "target"],
	[0x0d, 1, false, 0, "targetNumber"], // 0 ⇒ 1 (ITMImporter.cpp:276)
	[0x0e, 2, false, 30, "range"],
	[0x10, 1, false, 2, "projectileType"],
	[0x11, 1, false, 2, "altDiceThrown"],
	[0x12, 1, false, 5, "speed"],
	[0x13, 1, false, 1, "altDamageBonus"],
	[0x14, 2, false, 2, "thac0Bonus"], // ieWord, unsigned (Item.h:135)
	[0x16, 2, false, 8, "diceSides"],
	[0x18, 2, false, 1, "diceThrown"],
	[0x1a, 2, true, -3, "damageBonus"], // signed (Item.h:138)
	[0x1c, 2, false, 3, "damageType"],
	[0x1e, 2, false, 0, "featureCount"],
	[0x20, 2, false, 0, "featureOffset"],
	[0x22, 2, false, 10, "charges"],
	[0x24, 2, false, 1, "chargeDepletion"],
	[0x26, 4, false, 0x00010001, "rechargeFlags"], // USESTRENGTH | USESTRENGTH_HIT
	[0x2a, 2, false, 7, "projectileAnimation"],
];

function buildItm() {
	const exOff = 0x72;
	const buf = new Uint8Array(exOff + 56);
	const d = new DataView(buf.buffer);
	for (let i = 0; i < 8; i++) buf[i] = "ITM V1  ".charCodeAt(i);
	d.setUint32(0x64, exOff, true); // extHeadersOffset
	d.setUint16(0x68, 1, true); // extHeaderCount
	d.setUint32(0x6a, exOff + 56, true); // featuresOffset (none)
	for (const [off, size, signed, val] of ITM_EXT_FIELDS) {
		const o = exOff + off;
		if (size === 1) d.setUint8(o, val);
		else if (size === 2) signed ? d.setInt16(o, val, true) : d.setUint16(o, val, true);
		else signed ? d.setInt32(o, val, true) : d.setUint32(o, val, true);
	}
	return buf;
}

test("ITM extended header: combat stats read at their NearInfinity/IESDP offsets", () => {
	const itm = parseItm({ bytes: buildItm(), name: "SW1H01" });
	assert.equal(itm.extHeaders.length, 1);
	const h = itm.extHeaders[0];
	for (const [, , , val, key] of ITM_EXT_FIELDS) {
		const expected = key === "targetNumber" ? 1 : val; // 0 ⇒ 1 quirk
		assert.equal(h[key], expected, `ITM ext field ${key}`);
	}
});

test("ITM extended header: only damageBonus is signed (thac0Bonus is an ieWord)", () => {
	const h = parseItm({ bytes: buildItm(), name: "SW1H01" }).extHeaders[0];
	assert.equal(h.thac0Bonus, 2);
	assert.equal(h.damageBonus, -3, "Item.h:138 — this must be signed");
});

test("ITM extended header: a THAC0Bonus with bit 15 set stays positive", () => {
	// ITMImporter.cpp:288 ReadWord into `ieWord THAC0Bonus` (Item.h:135); the sign comes from
	// GetCombatDetails' ReverseToHit negation (Actor.cpp:6995), not from the file read.
	const bytes = buildItm();
	new DataView(bytes.buffer).setUint16(0x72 + 0x14, 0xffff, true);
	assert.equal(parseItm({ bytes, name: "SW1H01" }).extHeaders[0].thac0Bonus, 65535);
});

// ── SPL header + extended header (40 B) ──────────────────────────────────────
// Offset map (NearInfinity resource/spl/SplResource.java / IESDP "SPL V1" /
// GemRB SPLImporter.cpp:93–134 header, :172–219 extended header).
const SPL_EXT_FIELDS = [
	// [offset, size, sentinel, parser key]
	[0, 1, 1, "form"],
	[1, 1, 4, "hostile"],
	[2, 1, 2, "location"],
	[12, 1, 1, "target"],
	[13, 1, 0, "targetNumber"], // 0 ⇒ 1 (SPLImporter.cpp:201)
	[14, 2, 40, "range"],
	[16, 2, 5, "requiredLevel"],
	[18, 4, 3, "castingTime"],
	[22, 2, 6, "diceSides"],
	[24, 2, 2, "diceThrown"],
	[26, 2, 1, "damageBonus"],
	[28, 2, 8, "damageType"],
	[30, 2, 0, "featureCount"],
	[32, 2, 0, "featureOffset"],
	[34, 2, 1, "charges"],
	[36, 2, 0, "chargeDepletion"],
	[38, 2, 9, "projectileAnimation"], // raw at parse; importExtHeader applies 0/1-same −1 (:218)
];

function buildSpl() {
	const exOff = 114;
	const buf = new Uint8Array(exOff + 40);
	const d = new DataView(buf.buffer);
	for (let i = 0; i < 8; i++) buf[i] = "SPL V1  ".charCodeAt(i);
	d.setUint32(52, 3, true); // spellLevel
	d.setUint32(100, exOff, true); // extHeaderOffset
	d.setUint16(104, 1, true); // extHeaderCount
	d.setUint32(106, exOff + 40, true); // featureBlockOffset (none)
	for (const [off, size, val] of SPL_EXT_FIELDS) {
		const o = exOff + off;
		if (size === 1) d.setUint8(o, val);
		else d.setUint16(o, val, true);
	}
	return buf;
}

test("SPL: spellLevel + extended header read at NearInfinity/IESDP offsets", () => {
	const spl = parseSpl({ bytes: buildSpl(), name: "SPWI112" });
	assert.equal(spl.spellLevel, 3, "spellLevel @52");
	assert.equal(spl.extHeaders.length, 1);
	const eh = spl.extHeaders[0];
	for (const [, , val, key] of SPL_EXT_FIELDS) {
		let expected = val;
		if (key === "targetNumber") expected = 1; // 0 ⇒ 1
		// projectileAnimation: parseSpl keeps the raw word (the −1 lives in importExtHeader)
		assert.equal(eh[key], expected, `SPL ext field ${key}`);
	}
});
