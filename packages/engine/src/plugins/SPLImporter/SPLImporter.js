// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/SPLImporter/SPLImporter.cpp plugins/SPLImporter/SPLImporter.h
// Purpose: SPLImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// The byte-level decode lives in @grb/core parseSpl; this module maps the parsed
// record onto the engine Spell/SPLExtHeader classes, mirroring SPLImporter.cpp
// GetSpell (:90–168) / GetExtHeader (:171–220). The embedded feature blocks map
// through EFFImporter (the shared effect field map).

import { FX_TARGET } from "../../core/Effect.js";
import { BinaryFormatError, UnsupportedFormatError } from "./../../core/errors.js";
import { SpecialSpell } from "../../core/GameData.js";
import { GFFlags } from "../../core/globals.js";
import { SPLExtHeader, Spell } from "../../core/Spell.js";
import { GEM_STREAM_START } from "../../core/Streams/DataStream.js";
import { MemoryStream } from "../../core/Streams/MemoryStream.js";
import { EFFECT_V1_SIZE, importFeatures, readEffectV1 } from "../EFFImporter/EFFImporter.js";

/** GetExtHeader (SPLImporter.cpp:171–220) — one spell ability header. */
function importExtHeader(h, spell, gameData) {
	const spellName = spell.Name;
	const eh = new SPLExtHeader();
	eh.SpellForm = h.form;
	eh.Hostile = h.hostile; // PST uses this byte
	eh.Location = h.location;
	eh.unknown2 = h.unknown2;
	eh.memorisedIcon = h.memorisedIcon;
	eh.Target = h.target;
	// the dead/area-target hack (SPLImporter.cpp:184–191, splspec.2da)
	if (eh.Target === 1 && gameData) {
		const flags = gameData.getSpecialSpell(spellName);
		if (flags & SpecialSpell.DeadTarget) eh.Target = 3;
		else if (flags & SpecialSpell.AreaTarget) eh.Target = 4;
	}
	eh.TargetNumber = h.targetNumber || 1; // 0 → 1 (:193–195)
	eh.Range = h.range;
	eh.RequiredLevel = h.requiredLevel;
	eh.CastingTime = h.castingTime;
	eh.DiceSides = h.diceSides;
	eh.DiceThrown = h.diceThrown;
	eh.DamageBonus = h.damageBonus;
	eh.DamageType = h.damageType;
	eh.FeatureOffset = h.featureOffset;
	eh.Charges = h.charges;
	eh.ChargeDepletion = h.chargeDepletion;
	// "for some odd reasons 0 and 1 are the same" (:210–212)
	eh.ProjectileAnimation = h.projectileAnimation ? h.projectileAnimation - 1 : 0;
	eh.features = importFeatures(h.effects);
	// GetFeature (SPLImporter.cpp:226–230) stamps every SPL effect with the spell's
	// name, SourceType=2 and the spell's Primary/SecondaryType (school) — V1 records
	// carry no such fields, so PrimaryType-keyed logic (e.g. spell focus) reads them here.
	for (const fx of eh.features) {
		fx.SourceRef = spellName;
		fx.SourceType = 2;
		fx.PrimaryType = spell.PrimaryType;
		fx.SecondaryType = spell.SecondaryType;
	}
	return eh;
}

/**
 * GetCGSound (SPLImporter.cpp:43–62) — the casting-sound index for a spell's casting graphics,
 * from cgtable.2da, with the two sound features selecting the flavour:
 *   CASTING_SOUNDS and CASTING_SOUNDS2 → sound | 0x100 (BG2/BG2:EE set both; Spell::AddCastingGlow
 *     reads that bit to pick the "bg2 style" background-sound naming),
 *   CASTING_SOUNDS only → sound,
 *   CASTING_SOUNDS2 only → -1 (the enhanced sounds are the core's, the glow is silent),
 *   neither → sound (BG1's CAS_ naming).
 * An index past the table is -1, as upstream returns before touching the array.
 */
function getCastingSound(castingGraphics, gameData, hasFeature) {
	if (!gameData) return -1; // no table source: nothing to index
	if (!gameData.castingGlows?.length) gameData.initCastingGraphics?.();
	const sounds = gameData.castingSounds ?? [];
	if (castingGraphics >= sounds.length) return -1;
	let ret = -1;
	if (hasFeature(GFFlags.CASTING_SOUNDS)) {
		ret = sounds[castingGraphics];
		if (hasFeature(GFFlags.CASTING_SOUNDS2)) ret |= 0x100;
	} else if (!hasFeature(GFFlags.CASTING_SOUNDS2)) {
		ret = sounds[castingGraphics];
	}
	return ret;
}

/**
 * GetSpell (SPLImporter.cpp:90–168) — build an engine Spell from a parsed SPL.
 * @param {object} parsed decoded SPL record
 * @param {object} [gameData] cgtable.2da owner (casting sounds); its `hasFeature` is used unless
 *   `options.hasFeature` overrides it
 * @param {{ hasFeature?: (flag: number) => boolean }} [options]
 */
export function importSpell(parsed, gameData = null, options = {}) {
	if (!parsed) return null;
	const spl = new Spell();
	const hasFeature =
		options.hasFeature ??
		(typeof gameData?.hasFeature === "function" ? gameData.hasFeature.bind(gameData) : () => false);
	spl.Name = parsed.name ?? "";
	spl.SpellName = parsed.spellName;
	spl.SpellNameIdentified = parsed.spellNameIdentified;
	spl.SpellDesc = parsed.spellDesc;
	spl.SpellDescIdentified = parsed.spellDescIdentified;
	spl.CompletionSound = parsed.completionSound;
	spl.Flags = parsed.flags;
	spl.SpellType = parsed.spellType;
	spl.ExclusionSchool = parsed.exclusionSchool;
	spl.PriestType = parsed.priestType;
	spl.CastingGraphics = parsed.castingGraphics;
	// GetCGSound (:100) — the sound index the casting glow plays; 0x100 marks the bg2 flavour.
	spl.CastingSound = getCastingSound(parsed.castingGraphics ?? 0, gameData, hasFeature);
	spl.unknown1 = parsed.unknown1;
	spl.PrimaryType = parsed.primaryType;
	spl.SecondaryType = parsed.secondaryType;
	// SPLImporter.cpp:136–152 — the simplified-duration pair: V2.0 reads the two bytes after
	// the casting-feature count, V1 with SF_SIMPLIFIED_DURATION (0x40, Spell.js:45) reuses
	// unknown2/unknown3's low bytes (GemRB's stand-in for PST projectiles), else zero.
	if (parsed.version === 20) {
		spl.TimePerLevel = parsed.timePerLevel ?? 0;
		spl.TimeConstant = parsed.timeConstant ?? 0;
	} else if (parsed.flags & 0x40) {
		spl.TimePerLevel = (parsed.unknown2 ?? 0) & 255;
		spl.TimeConstant = (parsed.unknown3 ?? 0) & 255;
	}
	spl.SpellLevel = parsed.spellLevel;
	// SPLImporter.cpp:109–114 — "this hack is needed in ToB at least": the spellbook icon resref's
	// last character becomes 'c'. BG2 and BG2:EE both set SpellBookIconHack, and their data does
	// carry the pre-hack letter (the demo's SPWI101 spells SPWI101B), so skipping it points the
	// spellbook at a resource that does not exist.
	let spellbookIcon = parsed.spellbookIcon ?? "";
	if (spellbookIcon.length && hasFeature(GFFlags.SPELLBOOKICONHACK))
		spellbookIcon = `${spellbookIcon.slice(0, -1)}c`;
	spl.SpellbookIcon = spellbookIcon;
	spl.ExtHeaderOffset = parsed.extHeaderOffset;
	spl.FeatureBlockOffset = parsed.featureBlockOffset;
	spl.CastingFeatureOffset = parsed.castingFeatureOffset;
	spl.CastingFeatureCount = parsed.castingFeatureCount;
	spl.ext_headers = (parsed.extHeaders ?? []).map((h) => importExtHeader(h, spl, gameData));
	// casting features: GetFeature stamp (:226–230) + preset targets become self (:160–163)
	spl.casting_features = importFeatures(parsed.castingFeatures).map((fx) => {
		fx.SourceRef = spl.Name;
		fx.SourceType = 2;
		fx.PrimaryType = spl.PrimaryType;
		fx.SecondaryType = spl.SecondaryType;
		if (fx.Target === FX_TARGET.PRESET) fx.Target = FX_TARGET.SELF;
		return fx;
	});
	return spl;
}

// --- Phase 2 (core-mirror-gemrb): SPL byte decode folded into this engine plugin ---
// Moved verbatim from @grb/core formats/spl.js (GemRB single-file importer
// location). Transport conversion to core/Streams DataStream is the next step; the
// decode logic + record shape are unchanged so the boot cache + engine mount are unaffected.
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
 *   EFFImporter::GetEffectV1 (plugins/EFFImporter/EFFImporter.cpp:77–113).
 *
 * The V2 ("SPL V2.0") and EE ("SPL V3") formats are rejected: nothing on
 * the supported discs uses them and GemRB's v1→v2 conversion has no
 * consumer here yet.
 */

/** SPL V1 header size in bytes (SPLImporter reads 114 bytes before the features). */
export const SPL_HEADER_SIZE = 114;
/** SPL V2 header size: V1's 114 plus the 16-byte simplified-duration tail (SPLImporter.cpp:131–136). */
export const SPL_HEADER_SIZE_V2 = 130;
/** `char Signature[8]` (SPLImporter.cpp:74). */
export const SPL_SIGNATURE_SIZE = 8;
/** Extended-header record size (SPLImporter::GetExtHeader seeks by 40, :154). */
export const SPL_EXT_HEADER_SIZE = 40;
/** V1 effect record size (EFFImporter.cpp:76–112; SPLImporter strides by 48). */
export const SPL_EFFECT_V1_SIZE = EFFECT_V1_SIZE;

const SPELL_SUFFICES = ["SPIT", "SPPR", "SPWI", "SPIN", "SPCL"];

/** @returns {string} 8-char ResRef from ASCII, NUL-trimmed, upper-cased */
function readResRef(ms) {
	const b = ms.read(8);
	let out = "";
	for (let i = 0; i < 8; i++) {
		if (b[i] === 0) break;
		out += String.fromCharCode(b[i]);
	}
	return out.toUpperCase();
}

function readAscii(ms, len) {
	const b = ms.read(len);
	let out = "";
	for (let i = 0; i < len; i++) {
		if (b[i] === 0) break;
		out += String.fromCharCode(b[i]);
	}
	return out;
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
 * @property {number} spellDesc strref @80 (SPLImporter.cpp:119)
 * @property {number} spellDescIdentified strref @84 (SPLImporter.cpp:120)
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
	// The signature is the first read (SPLImporter.cpp:74–85), so a file shorter than it
	// is truncated rather than a signature mismatch; the version's own header size is
	// checked once the version is known (below), exactly where upstream's field reads
	// would run off the end (SPL-1).
	if (bytes.byteLength < SPL_SIGNATURE_SIZE) {
		throw new BinaryFormatError(`SPL ${name}: truncated header`, { name });
	}
	const ms = new MemoryStream(name, bytes);
	const u32 = (o) => {
		ms.seek(o, GEM_STREAM_START);
		return ms.readDword();
	};
	const u16 = (o) => {
		ms.seek(o, GEM_STREAM_START);
		return ms.readWord();
	};
	const u8 = (o) => {
		ms.seek(o, GEM_STREAM_START);
		return ms.readByte();
	};
	const ref = (o) => {
		ms.seek(o, GEM_STREAM_START);
		return readResRef(ms);
	};
	const ascii = (o, len) => {
		ms.seek(o, GEM_STREAM_START);
		return readAscii(ms, len);
	};
	// `strncmp(Signature, "SPL V1  ", 8)` compares all eight bytes, padding spaces
	// included (SPLImporter.cpp:76–79), so the raw slice is compared — a tab or any
	// other padding is a bad signature, not an accepted one (SPL-1).
	const signature = ascii(0, SPL_SIGNATURE_SIZE);
	// SPLImporter.cpp:76–85 — two accepted signatures: "SPL V1  " (1) and "SPL V2.0" (20,
	// IWD2). V2.0 was rejected outright, so no IWD2 spell could load (r1702 I5).
	const version = signature === "SPL V1  " ? 1 : signature === "SPL V2.0" ? 20 : 0;
	if (!version) {
		if (signature.startsWith("SPL V3")) {
			throw new UnsupportedFormatError(`SPL ${name}: ${signature} spells are not supported yet`);
		}
		throw new BinaryFormatError(`SPL ${name}: bad signature "${signature}"`, {
			name,
			signature,
		});
	}

	// The header's own size per version: V1's fields end at 114, V2 adds the 16-byte
	// simplified-duration tail (:131–136). A V2 file shorter than that used to reach the
	// field reads and surface as an invalid seek instead of a truncated header (SPL-1).
	const headerSize = version === 20 ? SPL_HEADER_SIZE_V2 : SPL_HEADER_SIZE;
	if (bytes.byteLength < headerSize) {
		throw new BinaryFormatError(`SPL ${name}: truncated header`, { name, version, headerSize });
	}

	// Field order mirrors SPLImporter::GetSpell (SPLImporter.cpp:93–134).
	const spell = {
		name,
		spellName: u32(8),
		spellNameIdentified: u32(12),
		spellDesc: u32(80),
		spellDescIdentified: u32(84),
		completionSound: ref(16),
		flags: u32(24),
		spellType: u16(28),
		exclusionSchool: u16(30),
		priestType: u16(32),
		castingGraphics: u16(34),
		// CastingSound comes from GetCGSound(castingGraphics) (table, absent)
		unknown1: u8(36),
		primaryType: u16(37),
		secondaryType: u8(39),
		// :104–105 — unknown2/unknown3 dwords; their low bytes feed the V1
		// SF_SIMPLIFIED_DURATION hack (:142–146)
		unknown2: u32(40),
		unknown3: u32(44),
		spellLevel: u32(52),
		spellbookIcon: ref(58),
		extHeaderOffset: u32(100),
		extHeaderCount: u16(104),
		featureBlockOffset: u32(106),
		castingFeatureOffset: u16(110),
		castingFeatureCount: u16(112),
		// SPLImporter.cpp:136–152 — V2.0 stores the simplified-duration pair right after the
		// casting-feature count (114/115) and a 14-byte unknown block; V1 reuses unknown2/3.
		timePerLevel: version === 20 ? u8(114) : 0,
		timeConstant: version === 20 ? u8(115) : 0,
		version,
		extHeaders: [],
	};
	// SPLImporter.cpp:144–146 — V2.0 keeps its own bit positions: the IWD2 bits 0x4000/0x8000
	// move into the low byte's 0x40/0x80 slots and the high bits are cleared.
	if (version === 20) {
		spell.flags = (spell.flags | ((spell.flags >> 8) & 0xc0)) & ~0xc000;
	}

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
			form: u8(base + 0),
			hostile: u8(base + 1),
			location: u8(base + 2),
			unknown2: u8(base + 3),
			memorisedIcon: ref(base + 4),
			target: u8(base + 12),
			// :201–204: "if (!eh->TargetNumber) eh->TargetNumber = 1;"
			targetNumber: u8(base + 13) || 1,
			range: u16(base + 14),
			requiredLevel: u16(base + 16),
			castingTime: u32(base + 18),
			diceSides: u16(base + 22),
			diceThrown: u16(base + 24),
			damageBonus: u16(base + 26),
			damageType: u16(base + 28),
			featureCount: u16(base + 30),
			featureOffset: u16(base + 32),
			charges: u16(base + 34),
			chargeDepletion: u16(base + 36),
			// raw word — the single decrement lives in importExtHeader (GetExtHeader
			// :218–223 "0 and 1 are the same"); decrementing here too would double it
			projectileAnimation: u16(base + 38),
			effects: [],
		};
		const blockBase = spell.featureBlockOffset + SPL_EFFECT_V1_SIZE * eh.featureOffset;
		need(blockBase, SPL_EFFECT_V1_SIZE * eh.featureCount);
		for (let j = 0; j < eh.featureCount; j++) {
			eh.effects.push(readEffectV1(ms, blockBase + j * SPL_EFFECT_V1_SIZE));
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
		spell.castingFeatures.push(readEffectV1(ms, castBase + i * SPL_EFFECT_V1_SIZE));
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
