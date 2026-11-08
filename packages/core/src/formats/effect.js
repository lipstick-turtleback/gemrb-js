// The shared 48-byte effect ("feature") record — the format GemRB decodes
// once per plugin via the EffectMgr (IE_EFF_CLASS_ID) and every importer
// reuses: EFF files (EFFImporter), SPL/ITM feature blocks and CRE effect
// lists all store this exact record. ITMImporter states it outright:
// "48 is the size of the feature block" (ITMImporter.cpp:245).
//
// Field offsets below cite EFFImporter.cpp:82–100 (identical read order in
// every importer); the sim normalizes only what its handlers need.
//
// SPDX-License-Identifier: GPL-2.0-or-later

/** Feature-block record size (ITMImporter.cpp:245). */
export const EFFECT_V1_SIZE = 48;

/** @returns {string} 8-char ResRef from ASCII, NUL-trimmed, upper-cased (same normalization as every format reader here) */
function readResRef(dv, offset) {
	let out = "";
	for (let i = 0; i < 8; i++) {
		const c = dv.getUint8(offset + i);
		if (c === 0) break;
		out += String.fromCharCode(c);
	}
	return out.toUpperCase();
}

/**
 * One decoded V1 effect record.
 * @typedef {object} EffectV1
 * @property {number} opcode @0 (EFFImporter.cpp:82)
 * @property {number} target @2
 * @property {number} power @3
 * @property {number} parameter1 @4 (signed view)
 * @property {number} parameter2 @8
 * @property {number} timingMode @12
 * @property {number} resistance @13
 * @property {number} duration @14
 * @property {number} probabilityRangeMax @18
 * @property {number} probabilityRangeMin @19
 * @property {string} resource @20 (upper-cased ResRef)
 * @property {number} diceThrown @28
 * @property {number} diceSides @32
 * @property {number} savingThrowType @36
 * @property {number} savingThrowBonus @40
 * @property {number} isVariable @44
 * @property {number} isSaveForHalfDamage @46
 */

/**
 * The 48-byte effect record (EFFImporter.cpp:82–100). Kept raw: timing and
 * parameter semantics belong to the sim's opcode handlers, not the reader.
 * @param {DataView} dv
 * @param {number} offset record start
 */
export function readEffectV1(dv, offset) {
	return {
		// Opcode @0 (EFFImporter.cpp:82)
		opcode: dv.getUint16(offset, true),
		// Target @2, Power @3 (:84–86)
		target: dv.getUint8(offset + 2),
		power: dv.getUint8(offset + 3),
		// Parameter1 @4, Parameter2 @8 (:87–88) — GemRB ieDword, signed view
		// kept for PrimaryType math (op12 carries p1 as raw + dice bonus).
		parameter1: dv.getInt32(offset + 4, true),
		parameter2: dv.getUint32(offset + 8, true),
		// TimingMode @12, Resistance @13 (:89–92)
		timingMode: dv.getUint8(offset + 12),
		resistance: dv.getUint8(offset + 13),
		// Duration @14 dword (:93)
		duration: dv.getUint32(offset + 14, true),
		// ProbabilityRangeMax @18, Min @19 (:94–97)
		probabilityRangeMax: dv.getUint8(offset + 18),
		probabilityRangeMin: dv.getUint8(offset + 19),
		// Resource @20 (:98)
		resource: readResRef(dv, offset + 20),
		// DiceThrown @28, DiceSides @32 (:99–100)
		diceThrown: dv.getUint32(offset + 28, true),
		diceSides: dv.getUint32(offset + 32, true),
		// SavingThrowType @36 (FixSaveFlags may rewrite it; not ported),
		// SavingThrowBonus @40, IsVariable @44, IsSaveForHalfDamage @46
		savingThrowType: dv.getUint32(offset + 36, true),
		savingThrowBonus: dv.getInt32(offset + 40, true),
		isVariable: dv.getUint16(offset + 44, true),
		isSaveForHalfDamage: dv.getUint16(offset + 46, true),
	};
}
