// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/EFFImporter/EFFImporter.cpp plugins/EFFImporter/EFFImporter.h
// Purpose: EFFImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified) / 100% (ported)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// --- Phase 2 (core-mirror-gemrb): EFF byte decode folded into this engine plugin ---
// Moved verbatim from @grb/core formats/eff.js (GemRB single-file importer
// location). Transport conversion to core/Streams DataStream is the next step; the
// decode logic + record shape are unchanged so the boot cache + engine mount are unaffected.

import { CRE_EFFECT_V2_SIZE, decodeCreEffect } from "../CREImporter/CREImporter.js";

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
/** Standalone EFF V2 file: 8-byte header + 264-byte V2 body (EFFImporter.cpp:29–73). */
export const EFF_V2_FILE_SIZE = 8 + CRE_EFFECT_V2_SIZE;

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

/**
 * Standalone `.EFF` file parser. EFF V2.0 is an 8-byte header ("EFF " + "V2.0")
 * followed by the 264-byte V2 effect body (the same record embedded in CRE/SPL/
 * ITM, whose leading 8 bytes echo the signature). EFFImporter.cpp:29–73 reads the
 * signature, seeks past the header, and decodes the body via GetEffectV20.
 * @param {Uint8Array|ArrayBuffer} input
 * @param {string} [name]
 * @returns {object} the decoded effect (version 2) with the file signature
 */
export function parseEff(input, name = "<memory>") {
	const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
	if (bytes.length < 8) {
		throw new Error(`EFF ${name}: truncated header (${bytes.length} bytes)`);
	}
	const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	let signature = "";
	let version = "";
	for (let i = 0; i < 4; i++) signature += String.fromCharCode(dv.getUint8(i));
	for (let i = 4; i < 8; i++) version += String.fromCharCode(dv.getUint8(i));
	if (signature !== "EFF " || version !== "V2.0") {
		throw new Error(`EFF ${name}: unsupported signature "${signature}${version}" (V2.0 only)`);
	}
	if (bytes.length < EFF_V2_FILE_SIZE) {
		throw new Error(`EFF ${name}: truncated body (${bytes.length}, need ${EFF_V2_FILE_SIZE})`);
	}
	const body = decodeCreEffect(bytes.subarray(8, 8 + CRE_EFFECT_V2_SIZE));
	return { name, signature, fileVersion: version, ...body };
}
