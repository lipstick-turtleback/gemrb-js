// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * SPL (spell) parser for the "SPL V1  " format used by BG2 disc data.
 *
 * Port of GemRB's SPLImporter (plugins/SPLImporter/SPLImporter.cpp):
 * - header reads mirror SPLImporter::GetSpell (:93–134) in field order;
 * - extended-header reads mirror SPLImporter::GetExtHeader (:170–224),
 *   including its normalizations (TargetNumber 0→1, ProjectileAnimation
 *   0≡1 then minus one if nonzero) and the effect-block slicing
 *   `FeatureBlockOffset + 48 * eh.FeatureOffset` (:227);
 * - effect records follow the 48-byte V1 layout of
 *   EFFImporter::GetEffectV1 (plugins/EFFImporter/EFFImporter.cpp:76–112).
 *
 * The V2 ("SPL V2.0") and EE ("SPL V3") formats are rejected: nothing on
 * the supported discs uses them and GemRB's v1→v2 conversion has no
 * consumer here yet.
 */

import { BinaryFormatError, UnsupportedFormatError } from "../binary/errors.js";

/** SPL file header size in bytes (SPLImporter reads 114 bytes, V1/V2). */
export const SPL_HEADER_SIZE = 114;
/** Extended-header record size (SPLImporter::GetExtHeader seeks by 40, :154). */
export const SPL_EXT_HEADER_SIZE = 40;
/** V1 effect record size (EFFImporter.cpp:76–112; SPLImporter strides by 48). */
export const SPL_EFFECT_V1_SIZE = 48;

const SPELL_SUFFICES = ["SPIT", "SPPR", "SPWI", "SPIN", "SPCL"];

/** @returns {string} 8-char ResRef from ASCII, NUL-trimmed, upper-cased */
function readResRef(dv, offset) {
	let out = "";
	for (let i = 0; i < 8; i++) {
		const c = dv.getUint8(offset + i);
		if (c === 0) break;
		out += String.fromCharCode(c);
	}
	return out.toUpperCase();
}

function readAscii(dv, offset, len) {
	let out = "";
	for (let i = 0; i < len; i++) {
		const c = dv.getUint8(offset + i);
		if (c === 0) break;
		out += String.fromCharCode(c);
	}
	return out;
}

/**
 * One V1 effect record (EFFImporter::GetEffectV1, EFFImporter.cpp:76–112).
 * GemRB's v2-only fields (Duration high dword, SaveForHalf, …) exist where
 * the V1 stream defines them; everything keeps the raw file value except the
 * documented normalizations applied by the caller.
 * @param {DataView} dv
 * @param {number} offset record start
 */
function readEffectV1(dv, offset) {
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
 * @typedef {object} SplExtHeader
 * @property {number} form SpellForm @0 (SPLImporter.cpp:172)
 * @property {number} hostile Hostile @1 (PST-only meaning, :174)
 * @property {number} location Location @2
 * @property {number} target Target @12 (GemRB's special-spell Target 1→3/4
 *   remap needs GetSpecialSpell tables; left raw)
 * @property {number} targetNumber TargetNumber @13, normalized 0→1 (:202–204)
 * @property {number} range Range @14
 * @property {number} requiredLevel RequiredLevel @16
 * @property {number} castingTime CastingTime @18 dword
 * @property {number} diceSides DiceSides @22
 * @property {number} diceThrown DiceThrown @24
 * @property {number} damageBonus DamageBonus @26
 * @property {number} damageType DamageType @28
 * @property {number} featureCount featureCount @30
 * @property {number} featureOffset FeatureOffset @32 (48-byte units)
 * @property {number} projectileAnimation ProjectileAnimation @38, normalized
 *   0≡1 then −1 if nonzero (:221–223)
 * @property {object[]} effects effect records sliced from the feature block
 */

/**
 * @typedef {object} Spell
 * @property {string} name caller-provided resource name (GemRB SourceRef)
 * @property {number} spellName strref @8
 * @property {number} spellNameIdentified strref @12
 * @property {string} completionSound ResRef @16 (Scriptable::CastSpellEnd
 *   plays it, Scriptable.cpp:1021ff)
 * @property {number} flags @24 (SF_SIMPLIFIED_DURATION = 0x10000 etc.)
 * @property {number} spellType @28 (IE_SPL_* 1..7; Scriptable.cpp:1346+)
 * @property {number} exclusionSchool @30
 * @property {number} priestType @32
 * @property {number} castingGraphics @34
 * @property {number} primaryType @37 (Spell::GetEffectBlock passes it to fx)
 * @property {number} spellLevel @52 (fx.SpellLevel, Spell.cpp:242)
 * @property {string} spellbookIcon @58
 * @property {number} extHeaderOffset @100
 * @property {number} extHeaderCount @104
 * @property {number} featureBlockOffset @106
 * @property {number} castingFeatureOffset @110 (48-byte units)
 * @property {number} castingFeatureCount @112
 * @property {SplExtHeader[]} extHeaders
 */

/**
 * Parse a V1 spell file.
 * @param {{ name?: string, bytes: Uint8Array }} input
 * @returns {Spell}
 */
export function parseSpl({ name = "<memory>", bytes } = {}) {
	if (!(bytes instanceof Uint8Array)) {
		throw new BinaryFormatError(`SPL ${name}: expected Uint8Array`);
	}
	// GemRB reads the whole header first (SPLImporter.cpp GetSpell →
	// ReadBuffer fails before the signature branch), so a short file is a
	// truncated header, not a signature mismatch.
	if (bytes.byteLength < SPL_HEADER_SIZE) {
		throw new BinaryFormatError(`SPL ${name}: truncated header`, { name });
	}
	const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const signature = readAscii(dv, 0, 8).trimEnd(); // "SPL V1  " / "SPL V3  " carry padding spaces
	if (signature === "SPL V3" || signature === "SPL V2.0") {
		throw new UnsupportedFormatError(`SPL ${name}: ${signature} spells are not supported yet`);
	}
	if (signature !== "SPL V1") {
		throw new BinaryFormatError(`SPL ${name}: bad signature "${signature}"`, {
			name,
			signature,
		});
	}

	// Field order mirrors SPLImporter::GetSpell (SPLImporter.cpp:93–134).
	const spell = {
		name,
		spellName: dv.getUint32(8, true),
		spellNameIdentified: dv.getUint32(12, true),
		completionSound: readResRef(dv, 16),
		flags: dv.getUint32(24, true),
		spellType: dv.getUint16(28, true),
		exclusionSchool: dv.getUint16(30, true),
		priestType: dv.getUint16(32, true),
		castingGraphics: dv.getUint16(34, true),
		// CastingSound comes from GetCGSound(castingGraphics) (table, absent)
		unknown1: dv.getUint8(36),
		primaryType: dv.getUint16(37, true),
		secondaryType: dv.getUint8(39),
		spellLevel: dv.getUint32(52, true),
		spellbookIcon: readResRef(dv, 58),
		extHeaderOffset: dv.getUint32(100, true),
		extHeaderCount: dv.getUint16(104, true),
		featureBlockOffset: dv.getUint32(106, true),
		castingFeatureOffset: dv.getUint16(110, true),
		castingFeatureCount: dv.getUint16(112, true),
		extHeaders: [],
	};

	const need = (offset, len) => {
		if (offset + len > bytes.byteLength) {
			throw new BinaryFormatError(`SPL ${name}: truncated record`, { name, offset });
		}
	};

	for (let i = 0; i < spell.extHeaderCount; i++) {
		const base = spell.extHeaderOffset + i * SPL_EXT_HEADER_SIZE;
		need(base, SPL_EXT_HEADER_SIZE);
		// Read order mirrors SPLImporter::GetExtHeader (SPLImporter.cpp:172–219).
		const eh = {
			form: dv.getUint8(base + 0),
			hostile: dv.getUint8(base + 1),
			location: dv.getUint8(base + 2),
			unknown2: dv.getUint8(base + 3),
			memorisedIcon: readResRef(dv, base + 4),
			target: dv.getUint8(base + 12),
			// :201–204: "if (!eh->TargetNumber) eh->TargetNumber = 1;"
			targetNumber: dv.getUint8(base + 13) || 1,
			range: dv.getUint16(base + 14, true),
			requiredLevel: dv.getUint16(base + 16, true),
			castingTime: dv.getUint32(base + 18, true),
			diceSides: dv.getUint16(base + 22, true),
			diceThrown: dv.getUint16(base + 24, true),
			damageBonus: dv.getUint16(base + 26, true),
			damageType: dv.getUint16(base + 28, true),
			featureCount: dv.getUint16(base + 30, true),
			featureOffset: dv.getUint16(base + 32, true),
			charges: dv.getUint16(base + 34, true),
			chargeDepletion: dv.getUint16(base + 36, true),
			// :218–223: "for some odd reasons 0 and 1 are the same"
			projectileAnimation:
				dv.getUint16(base + 38, true) === 0 ? 0 : dv.getUint16(base + 38, true) - 1,
			effects: [],
		};
		const blockBase = spell.featureBlockOffset + SPL_EFFECT_V1_SIZE * eh.featureOffset;
		need(blockBase, SPL_EFFECT_V1_SIZE * eh.featureCount);
		for (let j = 0; j < eh.featureCount; j++) {
			eh.effects.push(readEffectV1(dv, blockBase + j * SPL_EFFECT_V1_SIZE));
		}
		spell.extHeaders.push(eh);
	}

	// Casting features (SPLImporter.cpp:157–166). GemRB forces PRESET→SELF
	// here (the PST tint-screen quirk); that remap is PST-only and is left
	// raw, matching GemRB for a non-PST build.
	spell.castingFeatures = [];
	const castBase = spell.featureBlockOffset + SPL_EFFECT_V1_SIZE * spell.castingFeatureOffset;
	need(castBase, SPL_EFFECT_V1_SIZE * spell.castingFeatureCount);
	for (let i = 0; i < spell.castingFeatureCount; i++) {
		spell.castingFeatures.push(readEffectV1(dv, castBase + i * SPL_EFFECT_V1_SIZE));
	}

	return spell;
}

/**
 * ResolveSpellName / ResolveSpellNumber helpers (GSUtils.cpp:147–165): a
 * spell number encodes `type * 1000 + id` where the type selects the four-
 * letter suffix table {SPIT, SPPR, SPWI, SPIN, SPCL}; the id is zero-padded
 * to three digits. `type > 4` (or negative) has no suffix entry, so the
 * number resolves to nothing and the cast action is released.
 * @param {number} spellNumber e.g. 3943 → SPIN943
 * @returns {string|null} upper-case ResRef or null ("return false")
 */
export function spellNumberToResRef(spellNumber) {
	if (!Number.isInteger(spellNumber)) return null;
	const type = Math.trunc(spellNumber / 1000);
	if (type < 0 || type > 4) return null; // GSUtils.cpp:155 `if (type > 4) return false`
	const id = spellNumber % 1000;
	if (id < 0) return null;
	return SPELL_SUFFICES[type] + String(id).padStart(3, "0");
}

/**
 * ResolveSpellNumber inverse helper (GSUtils.cpp:174ff): "SPIN943" → 3943.
 * @param {string} resRef
 * @returns {number|null} spell number or null when the prefix is unknown
 */
export function spellResRefToNumber(resRef) {
	if (typeof resRef !== "string" || resRef.length !== 7) return null;
	const prefix = resRef.slice(0, 4).toUpperCase();
	const digits = resRef.slice(4);
	if (!/^\d{3}$/.test(digits)) return null;
	const type = SPELL_SUFFICES.indexOf(prefix);
	if (type < 0) return null;
	return type * 1000 + Number(digits);
}
