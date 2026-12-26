// SPL v1 parser — synthetic fixtures mirroring the BG2 demo disc layout
// (SPIN938-like), signature gating, and the ResolveSpellName number helpers.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	importSpell,
	parseSpl,
	SPL_EFFECT_V1_SIZE,
	SPL_EXT_HEADER_SIZE,
	SPL_HEADER_SIZE,
	SPL_HEADER_SIZE_V2,
	spellNumberToResRef,
	spellResRefToNumber,
} from "../src/plugins/SPLImporter/SPLImporter.js";

function writeAscii(dv, offset, text, len) {
	for (let i = 0; i < len; i++) dv.setUint8(offset + i, i < text.length ? text.charCodeAt(i) : 0);
}

/**
 * Build a minimal but complete SPL v1 file: 114-byte header, then the
 * extended-header block, then the effect block (effects laid out in
 * 48-byte records starting at FeatureBlockOffset + 48*FeatureOffset).
 */
function buildSpl({
	signature = "SPL V1  ",
	flags = 0,
	spellType = 4,
	spellLevel = 0,
	spellDesc = 0x9abc,
	spellDescIdentified = 0xdef0,
	completionSound = "SPINHIT",
	extHeaders = [{ castingTime: 1, featureCount: 1 }],
	effects = [],
} = {}) {
	const extStart = SPL_HEADER_SIZE;
	const featureStart = extStart + SPL_EXT_HEADER_SIZE * extHeaders.length;
	const total = featureStart + SPL_EFFECT_V1_SIZE * Math.max(effects.length, 1);
	const bytes = new Uint8Array(total);
	const dv = new DataView(bytes.buffer);

	writeAscii(dv, 0, signature, 8);
	dv.setUint32(8, 0x1234, true); // spellName strref
	dv.setUint32(12, 0x5678, true); // spellNameIdentified strref
	dv.setUint32(80, spellDesc, true); // SpellDesc strref
	dv.setUint32(84, spellDescIdentified, true); // SpellDescIdentified strref
	writeAscii(dv, 16, completionSound, 8);
	dv.setUint32(24, flags, true);
	dv.setUint16(28, spellType, true);
	dv.setUint32(52, spellLevel, true);
	writeAscii(dv, 58, "SPIN938", 8); // spellbookIcon
	dv.setUint32(100, extStart, true); // ExtHeaderOffset
	dv.setUint16(104, extHeaders.length, true); // headerCount
	dv.setUint32(106, featureStart, true); // FeatureBlockOffset

	extHeaders.forEach((eh, i) => {
		const base = extStart + i * SPL_EXT_HEADER_SIZE;
		dv.setUint8(base + 0, eh.form ?? 1);
		dv.setUint8(base + 1, eh.hostile ?? 0);
		dv.setUint8(base + 2, eh.location ?? 2);
		dv.setUint8(base + 12, eh.target ?? 2);
		dv.setUint8(base + 13, eh.targetNumber ?? 0); // 0 → 1 normalization
		dv.setUint16(base + 14, eh.range ?? 9, true);
		dv.setUint16(base + 16, eh.requiredLevel ?? 0, true);
		dv.setUint32(base + 18, eh.castingTime ?? 0, true);
		dv.setUint16(base + 22, eh.diceSides ?? 0, true);
		dv.setUint16(base + 24, eh.diceThrown ?? 0, true);
		dv.setUint16(base + 26, eh.damageBonus ?? 0, true);
		dv.setUint16(base + 28, eh.damageType ?? 0, true);
		dv.setUint16(base + 30, eh.featureCount ?? 0, true);
		dv.setUint16(base + 32, eh.featureOffset ?? 0, true);
		dv.setUint16(base + 34, eh.charges ?? 0, true);
		dv.setUint16(base + 36, eh.chargeDepletion ?? 0, true);
		dv.setUint16(base + 38, eh.projectileAnimation ?? 0, true);
	});

	effects.forEach((fx, i) => {
		const base = featureStart + i * SPL_EFFECT_V1_SIZE;
		dv.setUint16(base + 0, fx.opcode ?? 0, true);
		dv.setUint8(base + 2, fx.target ?? 0);
		dv.setUint8(base + 3, fx.power ?? 0);
		dv.setInt32(base + 4, fx.parameter1 ?? 0, true);
		dv.setUint32(base + 8, fx.parameter2 ?? 0, true);
		dv.setUint8(base + 12, fx.timingMode ?? 0);
		dv.setUint8(base + 13, fx.resistance ?? 0);
		dv.setUint32(base + 14, fx.duration ?? 0, true);
		dv.setUint8(base + 18, fx.probabilityRangeMax ?? 100);
		dv.setUint8(base + 19, fx.probabilityRangeMin ?? 0);
		writeAscii(dv, base + 20, fx.resource ?? "", 8);
		dv.setUint32(base + 28, fx.diceThrown ?? 0, true);
		dv.setUint32(base + 32, fx.diceSides ?? 0, true);
		dv.setUint32(base + 36, fx.savingThrowType ?? 0, true);
		dv.setInt32(base + 40, fx.savingThrowBonus ?? 0, true);
		dv.setUint16(base + 44, fx.isVariable ?? 0, true);
		dv.setUint16(base + 46, fx.isSaveForHalfDamage ?? 0, true);
	});
	return bytes;
}

const DAMAGE_FX = {
	opcode: 12,
	target: 2, // FX_TARGET_PRESET
	power: 0,
	parameter1: 4,
	parameter2: 0x80000, // MOD_ADDITIVE, damage type 0x8 (MAGICAL)
	timingMode: 1, // INSTANT_PERMANENT
	resistance: 1,
	probabilityRangeMax: 100,
	diceThrown: 0,
	diceSides: 4,
};

test("parseSpl reads header, extended header and effect fields at disc offsets", () => {
	const bytes = buildSpl({
		flags: 0x10000,
		spellType: 4,
		spellLevel: 1,
		extHeaders: [{ castingTime: 1, featureCount: 1, targetNumber: 0, projectileAnimation: 5 }],
		effects: [DAMAGE_FX],
	});
	const spl = parseSpl({ name: "SPIN938", bytes });
	assert.equal(spl.name, "SPIN938");
	assert.equal(spl.spellName, 0x1234);
	assert.equal(spl.spellNameIdentified, 0x5678);
	assert.equal(spl.spellDesc, 0x9abc);
	assert.equal(spl.spellDescIdentified, 0xdef0);
	assert.equal(spl.completionSound, "SPINHIT");
	assert.equal(spl.flags, 0x10000);
	assert.equal(spl.spellType, 4);
	assert.equal(spl.spellLevel, 1);
	assert.equal(spl.extHeaderCount, 1);
	assert.equal(spl.extHeaders.length, 1);

	const eh = spl.extHeaders[0];
	assert.equal(eh.form, 1);
	assert.equal(eh.location, 2);
	assert.equal(eh.target, 2);
	assert.equal(eh.targetNumber, 1, "SPLImporter.cpp:202-204 0→1");
	assert.equal(eh.range, 9);
	assert.equal(eh.castingTime, 1);
	assert.equal(eh.featureCount, 1);
	assert.equal(
		eh.projectileAnimation,
		5,
		"parseSpl keeps the raw word; the single 0/1-same decrement lives in importExtHeader (SPLImporter.cpp:218–223)",
	);

	assert.equal(eh.effects.length, 1);
	const fx = eh.effects[0];
	assert.deepEqual(fx, {
		opcode: 12,
		target: 2,
		power: 0,
		parameter1: 4,
		parameter2: 0x80000,
		timingMode: 1,
		resistance: 1,
		duration: 0,
		probabilityRangeMax: 100,
		probabilityRangeMin: 0,
		resource: "",
		diceThrown: 0,
		diceSides: 4,
		savingThrowType: 0,
		savingThrowBonus: 0,
		isVariable: 0,
		isSaveForHalfDamage: 0,
	});
	assert.deepEqual(spl.castingFeatures, []);

	const engineSpell = importSpell(spl);
	assert.equal(engineSpell.SpellDesc, 0x9abc);
	assert.equal(engineSpell.SpellDescIdentified, 0xdef0);
});

test("parseSpl keeps Parameter1/SavingThrowBonus as ieDword, signed at the use site", () => {
	const spl = parseSpl({
		name: "SPWIX",
		bytes: buildSpl({
			extHeaders: [{ featureCount: 1 }],
			effects: [{ ...DAMAGE_FX, parameter1: -3, savingThrowBonus: -2 }],
		}),
	});
	// r1650 W10-OPC-6: Effect::Parameter1/SavingThrowBonus are ieDword
	// (Effect.h:91,113) — the reader keeps the raw dword, consumers take `| 0`
	assert.equal(spl.extHeaders[0].effects[0].parameter1, 0xfffffffd);
	assert.equal(spl.extHeaders[0].effects[0].parameter1 | 0, -3);
	assert.equal(spl.extHeaders[0].effects[0].savingThrowBonus, 0xfffffffe);
	assert.equal(spl.extHeaders[0].effects[0].savingThrowBonus | 0, -2);
});

test("parseSpl rejects the EE V3 signature and garbage; V2.0 is IWD2 and now accepted", () => {
	// SPLImporter.cpp:76–88 accepts exactly "SPL V1  " and "SPL V2.0"; V3 (EE) is neither,
	// and the port used to reject V2.0 with it (r1702 I5).
	assert.throws(
		() => parseSpl({ name: "EE", bytes: buildSpl({ signature: "SPL V3  " }) }),
		/not supported/,
	);
	const v2 = parseSpl({ name: "IWD2", bytes: buildSpl({ signature: "SPL V2.0" }) });
	assert.equal(v2.name, "IWD2");
	assert.equal(v2.version, 20);
	assert.throws(
		() => parseSpl({ name: "JUNK", bytes: new Uint8Array(SPL_HEADER_SIZE) }),
		/bad signature/,
	);
	// The signature is the first read, so only a file shorter than it is truncated; 16
	// zero bytes are a bad signature, which is what upstream reports (SPLImporter.cpp:74–85).
	assert.throws(() => parseSpl({ name: "SHORT", bytes: new Uint8Array(16) }), /bad signature/);
	assert.throws(() => parseSpl({ name: "TINY", bytes: new Uint8Array(4) }), /truncated header/);
	assert.throws(() => parseSpl({ name: "NOTAARRAY", bytes: "nope" }), /expected Uint8Array/);
});

test("parseSpl bounds-checks extended headers and effect blocks", () => {
	// Feature block truncated by one record.
	const bytes = buildSpl({ extHeaders: [{ featureCount: 2 }], effects: [DAMAGE_FX] });
	assert.throws(() => parseSpl({ name: "TRUNC", bytes }), /truncated record/);
});

test("spellNumberToResRef mirrors ResolveSpellName (GSUtils.cpp:151-165)", () => {
	assert.equal(spellNumberToResRef(3938), "SPIN938");
	assert.equal(spellNumberToResRef(3926), "SPIN926");
	assert.equal(spellNumberToResRef(2006), "SPWI006");
	assert.equal(spellNumberToResRef(0), "SPIT000");
	assert.equal(spellNumberToResRef(1100), "SPPR100");
	assert.equal(spellNumberToResRef(4001), "SPCL001");
	// `if (type > 4) return false` and the negatives/floats.
	assert.equal(spellNumberToResRef(5001), null);
	assert.equal(spellNumberToResRef(-1), null);
	assert.equal(spellNumberToResRef(3938.5), null);
	assert.equal(spellNumberToResRef(undefined), null);
});

test("spellResRefToNumber is the inverse used by CastSpellEnd triggers", () => {
	assert.equal(spellResRefToNumber("SPIN938"), 3938);
	assert.equal(spellResRefToNumber("spin943"), 3943);
	assert.equal(spellResRefToNumber("SPWI206"), 2206); // type*1000 + index
	assert.equal(spellResRefToNumber("FOO001"), null);
	assert.equal(spellResRefToNumber("SPIN93"), null);
	assert.equal(spellResRefToNumber(null), null);
	for (const n of [0, 1000, 2006, 3938, 4999]) {
		assert.equal(spellResRefToNumber(spellNumberToResRef(n)), n);
	}
});

test("importSpell applies the single 0/1-same ProjectileAnimation decrement exactly once (SPLImporter.cpp:218–223)", () => {
	const two = importSpell(
		parseSpl({
			name: "SPIN938",
			bytes: buildSpl({
				extHeaders: [{ castingTime: 1, featureCount: 0, projectileAnimation: 2 }],
			}),
		}),
	);
	assert.equal(
		two.ext_headers[0].ProjectileAnimation,
		1,
		"raw 2 → 1: decremented once at import, not at parse (no double decrement)",
	);
	const zero = importSpell(
		parseSpl({
			name: "SPWI101",
			bytes: buildSpl({
				extHeaders: [{ castingTime: 1, featureCount: 0, projectileAnimation: 0 }],
			}),
		}),
	);
	assert.equal(
		zero.ext_headers[0].ProjectileAnimation,
		0,
		"raw 0 stays 0 ('0 and 1 are the same')",
	);
});

test("SPL-1: the signature compares all eight bytes and V2 needs its own header size", () => {
	// `strncmp(Signature, "SPL V1  ", 8)` — a tab in the padding is not an accepted file
	// (SPLImporter.cpp:76–79), and the port used to accept it after trimEnd().
	assert.throws(
		() => parseSpl({ name: "TAB", bytes: buildSpl({ signature: "SPL V1\t " }) }),
		/bad signature/,
	);
	// V2's header is 130 bytes (114 + the 16-byte simplified-duration tail, :131–136):
	// 129 must fail as truncated rather than as a seek inside the field reads.
	assert.equal(SPL_HEADER_SIZE_V2, 130);
	const v2 = buildSpl({ signature: "SPL V2.0" });
	assert.throws(
		() => parseSpl({ name: "V2SHORT", bytes: v2.subarray(0, SPL_HEADER_SIZE_V2 - 1) }),
		/truncated header/,
	);
	// The full fixture still parses: only the short one is refused, so the new gate does
	// not narrow what a real V2 file may contain.
	assert.equal(parseSpl({ name: "V2OK", bytes: v2 }).version, 20);
	// The V1 minimum stays 114: the fixture's own header plus its records still parses.
	assert.equal(SPL_HEADER_SIZE, 114);
	assert.equal(parseSpl({ name: "V1OK", bytes: buildSpl({}) }).version, 1);
});
