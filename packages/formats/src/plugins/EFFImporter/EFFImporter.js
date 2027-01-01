// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/EFFImporter/EFFImporter.cpp plugins/EFFImporter/EFFImporter.h
// Purpose: EFFImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// --- Phase 2 (core-mirror-gemrb): EFF byte decode folded into this engine plugin ---
// Moved verbatim from @grb/core formats/eff.js (GemRB single-file importer
// location). Transport conversion to core/Streams DataStream is the next step; the
// decode logic + record shape are unchanged so the boot cache + engine mount are unaffected.

import { Effect, FX_DURATION, SF } from "../../core/Effect.js";
import { BinaryFormatError } from "../../core/errors.js";
import { GFFlags } from "../../core/globals.js";
import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";
import { Point } from "../../core/Region.js";
import { ByteWriter, writeFixed } from "../../core/Streams/ByteWriter.js";
import { GEM_STREAM_START } from "../../core/Streams/DataStream.js";
import { MemoryStream } from "../../core/Streams/MemoryStream.js";

export const CRE_EFFECT_V1_SIZE = 48;
export const CRE_EFFECT_V2_SIZE = 264;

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
/**
 * Standalone EFF V2 file: GetEffect() reads 8 bytes (and keeps the version it saw there),
 * then GetEffectV20() skips 8 more and reads the 256-byte V2 body (EFFImporter.cpp:66–73,
 * 117–135). 8 + 8 + 256 = 272 == 8 + CRE_EFFECT_V2_SIZE, so the constant's total is right;
 * only this decomposition names the two halves.
 */
export const EFF_V2_FILE_SIZE = 16 + 256;

/**
 * End of the last field GetEffectV20 reads in a standalone EFF V2 file: SecondaryType
 * (EFFImporter.cpp:182), before the 60 bytes of padding it seeks over (:183).
 */
export const EFF_V2_FIELDS_END = EFF_V2_FILE_SIZE - 60;

/** GetEffectV1/GetEffectV20 + FixSaveFlags (EFFImporter.cpp:43–194). */
export function importEffect(record, { hasFeature = () => false, useAsLibrary = false } = {}) {
	const fx = new Effect();
	for (const key of [
		"Opcode",
		"Target",
		"Power",
		"Parameter1",
		"Parameter2",
		"TimingMode",
		"Resistance",
		"Duration",
		"Resource",
		"DiceThrown",
		"DiceSides",
		"SavingThrowType",
		"SavingThrowBonus",
		"IsVariable",
	]) {
		const value = record[key[0].toLowerCase() + key.slice(1)];
		if (value !== undefined) fx[key] = value;
	}
	fx.ProbabilityRangeMax = record.probabilityRangeMax ?? record.probabilityMax ?? 0;
	fx.ProbabilityRangeMin = record.probabilityRangeMin ?? record.probabilityMin ?? 0;
	fx.IsSaveForHalfDamage = record.isSaveForHalfDamage ?? record.saveForHalf ?? 0;
	if (
		!hasFeature(GFFlags.HAS_EE_EFFECTS) &&
		fx.SavingThrowType & (SF.IGNORE_DIFFICULTY | SF.LIMIT_EFFECT_STACKING)
	)
		fx.SavingThrowType =
			((fx.SavingThrowType & ~SF.IGNORE_DIFFICULTY) | SF.LIMIT_EFFECT_STACKING) >>> 0;
	if (record.version === 2) {
		for (const key of [
			"PrimaryType",
			"JeremyIsAnIdiot",
			"MinAffectedLevel",
			"MaxAffectedLevel",
			"Parameter3",
			"Parameter4",
			"Parameter5",
			"Parameter6",
			"Resource2",
			"Resource3",
			"SourceType",
			"SourceRef",
			"SourceFlags",
			"Projectile",
			"CasterLevel",
			"SecondaryType",
		]) {
			const value = record[key[0].toLowerCase() + key.slice(1)];
			if (value !== undefined) fx[key] = value;
		}
		fx.unknown2 = record.unknown2 ?? 0;
		fx.Source = new Point(record.sourceX | 0, record.sourceY | 0);
		fx.Pos = new Point(record.posX | 0, record.posY | 0);
		fx.InventorySlot = record.inventorySlot | 0;
		if (fx.IsVariable || fx.Opcode === 187) fx.VariableName = record.variableName ?? "";
		// UNIONCOPY-1: a save of GemRB has the spell of an effect with a "special" number only in the variable's place
		if (fx.IsVariable && fx.Opcode !== 187 && !fx.Resource && fx.VariableName.length <= 8)
			fx.Resource = fx.VariableName;
		// EFFImporter.cpp:174–181 preserves the serialized FirstApply in
		// Parameter5 only for library tests; normal loading resets FirstApply.
		if (!fx.Parameter5 && useAsLibrary) fx.Parameter5 = record.firstApply ?? 0;
		const legacy = { 458: 0x24, 459: 0x25, 511: 0xc0, 396: 0x76, 398: 0x79 };
		fx.Opcode = legacy[fx.Opcode] ?? fx.Opcode;
	} else {
		if (fx.DiceSides > 0 || fx.DiceThrown > 0) {
			fx.MinAffectedLevel = fx.DiceSides;
			fx.MaxAffectedLevel = fx.DiceThrown;
		}
		fx.Pos.invalidate();
		fx.Source.invalidate();
	}
	return fx;
}

/** ITM/SPL feature records use GetEffectV1 as well (EFFImporter.cpp:77–114). */
export const importFeature = (record) => importEffect(record);
export const importFeatures = (records) => (records ?? []).map(importFeature);

/** ReadResRef (DataStream.h:36 = ReadRTrimString(8)): NUL-terminate at the
 * first NUL, rtrim "\n\t\r ", and never change case (String.h:21–22,89–98). */
function readResRef(ms) {
	return ms.readRTrimString(8);
}

/**
 * One decoded V1 effect record.
 * @typedef {object} EffectV1
 * @property {number} opcode @0 (EFFImporter.cpp:82)
 * @property {number} target @2
 * @property {number} power @3
 * @property {number} parameter1 @4 (unsigned, like ieDword)
 * @property {number} parameter2 @8
 * @property {number} timingMode @12
 * @property {number} resistance @13
 * @property {number} duration @14
 * @property {number} probabilityRangeMax @18
 * @property {number} probabilityRangeMin @19
 * @property {string} resource @20 (ResRef — ReadResRef keeps the file's case, DataStream.h:36)
 * @property {number} diceThrown @28
 * @property {number} diceSides @32
 * @property {number} savingThrowType @36
 * @property {number} savingThrowBonus @40
 * @property {number} isVariable @44
 * @property {number} isSaveForHalfDamage @46
 */

/**
 * The 48-byte effect record (EFFImporter.cpp:82–100), read sequentially from the
 * stream positioned at `offset`. Kept raw: timing and parameter semantics belong
 * to the engine's opcode handlers, not the reader.
 * @param {MemoryStream} ms
 * @param {number} offset record start
 */
export function readEffectV1(ms, offset) {
	ms.seek(offset, GEM_STREAM_START);
	return {
		// Opcode @0 (EFFImporter.cpp:82)
		opcode: ms.readWord(),
		// Target @2, Power @3 (:84–86)
		target: ms.readByte(),
		power: ms.readByte(),
		// Parameter1 @4, Parameter2 @8 (:87–88) — `ieDword fx->Parameter1`, so the
		// value stays UNSIGNED here like every other parameter. r1650 W10-OPC-6: the
		// signed read made `if (fx->Parameter1 < 1)` (an unsigned comparison upstream)
		// behave differently for any p1 >= 0x80000000 and fed negative Parameter1 into
		// effects that treat it as a raw dword (op12's PrimaryType math).
		parameter1: ms.readDword(),
		parameter2: ms.readDword(),
		// TimingMode @12, Resistance @13 (:89–92)
		timingMode: ms.readByte(),
		resistance: ms.readByte(),
		// Duration @14 dword (:93)
		duration: ms.readDword(),
		// ProbabilityRangeMax @18, Min @19 (:94–97)
		probabilityRangeMax: ms.readByte(),
		probabilityRangeMin: ms.readByte(),
		// Resource @20 (:98)
		resource: readResRef(ms),
		// DiceThrown @28, DiceSides @32 (:99–100)
		diceThrown: ms.readDword(),
		diceSides: ms.readDword(),
		// SavingThrowType @36 (raw here; importEffect applies FixSaveFlags,
		// EFFImporter.cpp:54–66,105 — rewrites only on non-EE games),
		// SavingThrowBonus @40, IsVariable @44, IsSaveForHalfDamage @46
		savingThrowType: ms.readDword(),
		// ieDword fx->SavingThrowBonus (Effect.h:113): unsigned here, signed at the
		// comparison sites (EffectQueue.cpp:1005/1034 use it as an int expression)
		savingThrowBonus: ms.readDword(),
		isVariable: ms.readWord(),
		isSaveForHalfDamage: ms.readWord(),
	};
}

/**
 * Standalone `.EFF` file parser. `EFFImporter::Open` sniffs the 8-byte prefix
 * (EFFImporter.cpp:28–33): `"EFF V2.0"` selects version 2, ANYTHING ELSE is version 1,
 * and the stream is rewound so the body is decoded from offset 0. `GetEffect`
 * (:75–84) then dispatches to `GetEffectV20` (264-byte body after an 8-byte skip) or
 * `GetEffectV1` (the 48-byte BG1-era record read from the very start).
 *
 * r1688 W10-OPC-7: the port threw on any other signature, so legacy `.EFF` files could
 * not be loaded at all.
 * @param {Uint8Array|ArrayBuffer} input
 * @param {string} [name]
 * @returns {object} the decoded effect with the file's own signature bytes
 */
export function parseEff(input, name = "<memory>") {
	const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
	if (bytes.length < 8) {
		throw new Error(`EFF ${name}: truncated header (${bytes.length} bytes)`);
	}
	const sigBytes = bytes.subarray(0, 8);
	let signature = "";
	let version = "";
	for (let i = 0; i < 4; i++) signature += String.fromCharCode(sigBytes[i]);
	for (let i = 4; i < 8; i++) version += String.fromCharCode(sigBytes[i]);
	const header = `${signature}${version}`;
	if (header !== "EFF V2.0") {
		// version 1: the record starts at offset 0 (the seek-back in Open, :32)
		if (bytes.length < CRE_EFFECT_V1_SIZE) {
			throw new Error(
				`EFF ${name}: truncated version-1 body (${bytes.length}, need ${CRE_EFFECT_V1_SIZE})`,
			);
		}
		const body = decodeCreEffect(bytes.subarray(0, CRE_EFFECT_V1_SIZE));
		return { name, signature: header, fileVersion: "V1.0", ...body };
	}
	let source = bytes;
	if (bytes.length < EFF_V2_FILE_SIZE) {
		// GetEffectV20 never checks the size: it reads every field through SecondaryType
		// (EFFImporter.cpp:182) and seeks over 60 bytes of padding (:183), so a file short only
		// in that padding still yields a whole effect (BG:EE's SPANDEAD is 271 bytes). The port
		// zero-fills the missing padding and says so (rule 12); a file short of a real field is
		// refused, where upstream would leave that field at its zero default.
		if (bytes.length < EFF_V2_FIELDS_END) {
			Log(
				LogLevel.ERROR,
				"EFFImporter",
				`EFF ${name}: truncated body (${bytes.length}, need ${EFF_V2_FIELDS_END} for its fields)`,
			);
			throw new Error(`EFF ${name}: truncated body (${bytes.length}, need ${EFF_V2_FIELDS_END})`);
		}
		Log(
			LogLevel.WARNING,
			"EFFImporter",
			`EFF ${name}: ${EFF_V2_FILE_SIZE - bytes.length} padding byte(s) missing (${bytes.length} of ${EFF_V2_FILE_SIZE}); zero-filled`,
		);
		source = new Uint8Array(EFF_V2_FILE_SIZE);
		source.set(bytes);
	}
	// Skip over Signature1 (:79–80), then GetEffectV20
	const body = decodeCreEffect(source.subarray(8, 8 + CRE_EFFECT_V2_SIZE));
	return { name, signature, fileVersion: version, ...body };
}

// Embedded CRE effects use the same EFF reader/writer as standalone effects.
/**
 * Decode one effect entry from its raw bytes without owning them.
 * V1 (BG1-style, 48 B) per EFFImporter::GetEffectV1 (EFFImporter.cpp:77);
 * V2 (264 B, totSCEFF=1) per GetEffectV20 (EFFImporter.cpp:117) — the
 * conditional variable name and the trailing 60 B of padding are returned
 * raw; the opcode ≥ 396 fix and save-flag fixes stay in the fx layer.
 *
 * @param {Uint8Array} bytes exact effect entry (48 or 264 bytes)
 * @returns {object} typed view; fields mirror GemRB's Effect struct
 */
export function decodeCreEffect(bytes) {
	const ms = new MemoryStream("cre-effect", bytes);
	if (bytes.length === CRE_EFFECT_V1_SIZE) {
		return {
			version: 1,
			opcode: ms.readWord(),
			target: ms.readByte(),
			power: ms.readByte(),
			parameter1: ms.readDword(),
			parameter2: ms.readDword(),
			timingMode: ms.readByte(),
			resistance: ms.readByte(),
			duration: ms.readDword(),
			probabilityMax: ms.readByte(),
			probabilityMin: ms.readByte(),
			resource: decodeFixed(ms.read(8)),
			diceThrown: ms.readDword(),
			diceSides: ms.readDword(),
			savingThrowType: ms.readDword(),
			savingThrowBonus: ms.readDword(),
			isVariable: ms.readWord(),
			saveForHalf: ms.readWord(),
		};
	}
	if (bytes.length !== CRE_EFFECT_V2_SIZE) {
		throw new BinaryFormatError(`unexpected CRE effect entry size ${bytes.length}`);
	}
	ms.read(8); // signature/padding echo the standalone "EFF V2.0" file header
	const out = {
		version: 2,
		opcode: ms.readDword(),
		target: ms.readDword(),
		power: ms.readDword(),
		parameter1: ms.readDword(),
		parameter2: ms.readDword(),
		timingMode: ms.readWord(),
		unknown2: ms.readWord(), // high half of the timing-mode dword
		duration: ms.readDword(),
		probabilityMax: ms.readWord(),
		probabilityMin: ms.readWord(),
		resource: decodeFixed(ms.read(8)),
		diceThrown: ms.readDword(),
		diceSides: ms.readDword(),
		savingThrowType: ms.readDword(),
		savingThrowBonus: ms.readDword(),
		isVariable: ms.readWord(),
		saveForHalf: ms.readWord(),
		primaryType: ms.readDword(),
		jeremyIsAnIdiot: ms.readDword(), // GemRB's name for the unused field at 0x48 (EFFImporter.cpp:137)
		minAffectedLevel: ms.readDword(),
		maxAffectedLevel: ms.readDword(),
		resistance: ms.readDword(),
		parameter3: ms.readDword(),
		parameter4: ms.readDword(),
		parameter5: ms.readDword(),
		parameter6: ms.readDword(), // IESDP: gametime ticks at first application
		resource2: decodeFixed(ms.read(8)),
		resource3: decodeFixed(ms.read(8)),
		sourceX: ms.readDword(),
		sourceY: ms.readDword(),
		posX: ms.readDword(),
		posY: ms.readDword(),
		sourceType: ms.readDword(),
		sourceRef: decodeFixed(ms.read(8)),
		sourceFlags: ms.readDword(),
		projectile: ms.readDword(),
		inventorySlot: ms.readDword(),
	};
	// FAKE_VARIABLE_OPCODE 187 forces the variable name even when the flag is off.
	const hasVariable = out.isVariable !== 0 || out.opcode === 187;
	const varStart = ms.Pos;
	out.variableRaw = ms.read(32); // view — caller owns `bytes`
	ms.seek(varStart, GEM_STREAM_START);
	out.variableName = hasVariable ? decodeFixed(ms.read(32)) : "";
	ms.seek(varStart + 32, GEM_STREAM_START);
	out.casterLevel = ms.readDword();
	out.firstApply = ms.readDword(); // GemRB re-reads this as parameter5 in library mode
	out.secondaryType = ms.readDword();
	out.trailingRaw = ms.read(60); // padding, uninterpreted
	return out;
}

/**
 * Write an embedded EFF V2 record (EFFImporter.cpp:197–284, PutEffectV2).
 *
 * `signature` writes the real `"EFF V2.0"` prefix where the default leaves the 8 bytes
 * blank — upstream's `HasFeature(GFFlags::RULES_3ED)` branch (:198–202), so an
 * IWD2-written record carries its signature. r1688 W10-OPC-8.
 * @param {object} effect the flat field bag
 * @param {{signature?: boolean}} [opts]
 */
export function encodeCreEffectV2(effect, { signature = false } = {}) {
	const w = new ByteWriter();
	const u32s = (...names) => {
		for (const name of names) w.u32(effect[name] ?? 0);
	};
	if (signature) w.bytes(new TextEncoder().encode("EFF V2.0"));
	else w.pad(8); // non-3E records leave the standalone EFF signature fields blank (:200–202)
	u32s("opcode", "target", "power", "parameter1", "parameter2");
	w.u16(effect.timingMode ?? 0).u16(effect.unknown2 ?? 0);
	u32s("duration");
	w.u16(effect.probabilityMax ?? 100).u16(effect.probabilityMin ?? 0);
	w.resRef(effect.resource ?? "");
	u32s("diceThrown", "diceSides", "savingThrowType", "savingThrowBonus");
	w.u16(effect.isVariable ?? 0).u16(effect.saveForHalf ?? 0);
	u32s(
		"primaryType",
		"jeremyIsAnIdiot",
		"minAffectedLevel",
		"maxAffectedLevel",
		"resistance",
		"parameter3",
		"parameter4",
		"parameter5",
		"parameter6",
	);
	w.resRef(effect.resource2 ?? "").resRef(effect.resource3 ?? "");
	u32s("sourceX", "sourceY", "posX", "posY", "sourceType");
	w.resRef(effect.sourceRef ?? "");
	u32s("sourceFlags", "projectile", "inventorySlot");
	if (effect.variableRaw) w.bytes(effect.variableRaw);
	else writeFixed(w, effect.variableName ?? "", 32);
	u32s("casterLevel", "firstApply", "secondaryType");
	if (effect.trailingRaw) w.bytes(effect.trailingRaw);
	else w.pad(60);
	if (w.size !== CRE_EFFECT_V2_SIZE) throw new BinaryFormatError("Invalid embedded EFF V2 size");
	return { version: /** @type {const} */ (2), bytes: w.build() };
}

/**
 * PutEffectV2 (EFFImporter.cpp:197–284) for a live effect inside a CRE: the 8 signature
 * bytes are blank outside 3E rules, the affected-level pair and save-for-half are
 * written blank, and FixSaveFlags is reversed, as upstream.
 *
 * r1688 W10-OPC-9: the `core->config.UseAsLibrary` branches are back — an
 * `FX_DURATION_JUST_EXPIRED` effect is un-expired to `INSTANT_PERMANENT(_AFTER_BONUSES)`
 * (:212–222), `Parameter5` is forced to 0 (:241) and the FirstApply marker is written as
 * `Parameter5 ? 1 : 0` instead of blank padding (:262–266).
 * @param {import("../../core/Effect.js").Effect} fx
 * @param {{hasFeature?: (flag: number) => boolean, useAsLibrary?: boolean}} [opts]
 * @returns {Uint8Array} the 264-byte record
 */
export function putEffectV2(fx, { hasFeature = () => false, useAsLibrary = false } = {}) {
	// iwd2 test save has actors with local var fx attached without fx->IsVariable set
	const isVariable = Boolean(fx.IsVariable) || fx.Opcode === 187; // FAKE_VARIABLE_OPCODE
	// Port deviation (rule 25; UNIONCOPY-1): the variable's place is the resources' in memory, and upstream writes only the
	// variable. An effect of the Enhanced Editions has a "special" number and resources: they are written in both places.
	const resources = !isVariable || !fx.VariableName || fx.VariableName === fx.Resource;
	const variable = (fx.VariableName || (fx.IsVariable ? fx.Resource : "")) ?? "";
	let flags = 0;
	// FixSaveFlags(fx, false) (EFFImporter.cpp:54–64)
	if (
		fx.SavingThrowType & (SF.IGNORE_DIFFICULTY | SF.LIMIT_EFFECT_STACKING) &&
		!hasFeature(GFFlags.HAS_EE_EFFECTS)
	)
		flags = ((fx.SavingThrowType & ~SF.LIMIT_EFFECT_STACKING) | SF.IGNORE_DIFFICULTY) >>> 0;
	const source = fx.Source ?? { x: 0, y: 0 };
	const pos = fx.Pos ?? { x: 0, y: 0 };
	const is3ED = hasFeature(GFFlags.RULES_3ED) === true;
	// EFFImporter.cpp:211–222 — library mode un-expires an effect that is mid-expiry
	let timingMode = fx.TimingMode & 0xffff;
	if (useAsLibrary && timingMode === FX_DURATION.JUST_EXPIRED) {
		timingMode = is3ED
			? FX_DURATION.INSTANT_PERMANENT
			: FX_DURATION.INSTANT_PERMANENT_AFTER_BONUSES;
	}
	// EFFImporter.cpp:262–266 — the first-apply marker survives only in library mode
	const firstApply = useAsLibrary ? (fx.Parameter5 ? 1 : 0) : 0;
	return encodeCreEffectV2(
		{
			opcode: fx.Opcode,
			target: fx.Target,
			power: fx.Power,
			parameter1: fx.Parameter1,
			parameter2: fx.Parameter2,
			timingMode,
			unknown2: fx.unknown2 ?? 0,
			duration: fx.Duration,
			probabilityMax: fx.ProbabilityRangeMax,
			probabilityMin: fx.ProbabilityRangeMin,
			resource: resources ? (fx.Resource ?? "") : "",
			diceThrown: fx.DiceThrown,
			diceSides: fx.DiceSides,
			savingThrowType: flags || fx.SavingThrowType,
			savingThrowBonus: fx.SavingThrowBonus,
			isVariable: fx.IsVariable ?? 0,
			primaryType: fx.PrimaryType,
			jeremyIsAnIdiot: fx.JeremyIsAnIdiot,
			resistance: fx.Resistance,
			parameter3: fx.Parameter3,
			parameter4: fx.Parameter4,
			parameter5: useAsLibrary ? 0 : fx.Parameter5, // EFFImporter.cpp:241
			parameter6: fx.Parameter6,
			resource2: resources ? (fx.Resource2 ?? "") : "",
			resource3: resources ? (fx.Resource3 ?? "") : "",
			sourceX: source.x >>> 0,
			sourceY: source.y >>> 0,
			posX: pos.x >>> 0,
			posY: pos.y >>> 0,
			sourceType: fx.SourceType,
			sourceRef: fx.SourceRef ?? "",
			sourceFlags: fx.SourceFlags,
			projectile: fx.Projectile,
			inventorySlot: fx.InventorySlot >>> 0,
			// resource1-4 are used as a continuous memory
			variableName: isVariable ? variable.toUpperCase() : "",
			casterLevel: fx.CasterLevel,
			firstApply,
			secondaryType: fx.SecondaryType,
		},
		{ signature: is3ED },
	).bytes;
}

function decodeFixed(raw) {
	// ReadRTrimString law (DataStream.h:149–154): NUL-terminate, then rtrim
	// "\n\t\r " — no case change.
	return new TextDecoder("windows-1252")
		.decode(raw)
		.split("\0", 1)[0]
		.replace(/[\n\t\r ]+$/, "");
}
