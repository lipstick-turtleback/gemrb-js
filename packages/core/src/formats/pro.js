// SPDX-License-Identifier: GPL-2.0
// GemRB port metadata (generated)
// Upstream: plugins/PROImporter/PROImporter.cpp plugins/PROImporter/PROImporter.h
// Purpose: PROImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata


/**
 * PRO (projectile) parser for the "PRO V1.0" format used by BG2 disc data.
 *
 * Port of GemRB's PROImporter (plugins/PROImporter/PROImporter.cpp):
 * - header reads mirror PROImporter::GetProjectile (:36–91) in field order,
 *   including its two `Seek(172, GEM_CURRENT_POS)` hops (0x54 → 0x100 →
 *   0x200) that skip the original game's reserved space;
 * - the extension block mirrors PROImporter::GetAreaExtension (:93–131) with
 *   its normalizations: ExplProjIdx −− when nonzero, ConeWidth clamped to 359,
 *   tileCoord 0 → 64/64 (the latter applied by ProjectileExtension's ctor in
 *   core/Projectile.h, so it is applied here too).
 *
 * GemRB extension fields (ExtFlags/StrRef/RGB/… at 0x2C–0x53,
 * Spread/Secondary/AreaSound/APFlags/DiceCount/DiceSize/tileCoord in the
 * extension) are zero-filled on original BG2 data; we decode them anyway —
 * they carry behavior (§ Payload/ProcessEffects in
 * docs/engine/specs/projectiles.md).
 */

import { BinaryFormatError, UnsupportedFormatError } from "../binary/errors.js";

/** Signature + version header size (PROImporter::Open reads 8+2). */
export const PRO_HEADER_SIZE = 10;
/** Base record size; the area extension follows at 0x200 (Seek(172) hops). */
export const PRO_BASE_SIZE = 0x200;
/**
 * Canonical total record size with an extension: 0x200 base + the 76-byte
 * extension block (0x200–0x24B) + the 180 reserved bytes GemRB skips
 * (`PROImporter.cpp:141–143`). Every flagged record on the BG2 demo disc is
 * exactly this size.
 */
export const PRO_EXTENSION_SIZE = 0x300;
/**
 * Last byte the importer actually reads (`tileCoord` at 0x248–0x24B,
 * `PROImporter.cpp:131`); the 180-byte tail is skipped, never inspected.
 * The minimum accepted length, so a record with the reserved tail trimmed
 * still decodes.
 */
export const PRO_EXTENSION_READ_SIZE = 0x24c;
/** AreaExtension value that enables the extension block (:90). */
export const PRO_AREA_EXTENSION = 3;

/** Projectile draw/sound flags, `Projectile.h:55–62` (SFlags @0x0C). */
export const PSF_FLAGS = {
	SPARKS: 1,
	FLYING: 2,
	LOOPING: 4,
	LOOPING2: 8,
	IGNORE_CENTER: 16,
	BACKGROUND: 32,
	SOUND2: 0x8000_0000,
};

/**
 * Extended projectile flags, `Projectile.h:65–95` (ExtFlags @0x2C). The
 * GemRB extension bits; BG2 data uses a subset.
 */
export const PEF_FLAGS = {
	BOUNCE: 1,
	CONTINUE: 2,
	FREEZE: 4,
	NO_TRAVEL: 8,
	TRAIL: 16,
	CURVE: 32,
	RANDOM: 64,
	PILLAR: 128,
	HALFTRANS: 256,
	TINT: 512,
	ITERATION: 1024,
	DEFSPELL: 2048,
	FALLING: 4096,
	INCOMING: 8192,
	LINE: 16384,
	WALL: 32768,
	BACKGROUND: 0x10000,
	POP: 0x20000,
	UNPOP: 0x40000,
	FADE: 0x80000,
	TEXT: 0x100000,
	WANDERING: 0x200000,
	CYCLE: 0x400000,
	RGB: 0x800000,
	TOUCH: 0x1000000,
	NOTIDS: 0x2000000,
	NOTIDS2: 0x4000000,
	BOTH: 0x8000000,
	DELAY: 0x10000000,
};

/** Travel-data flags, `Projectile.h` TravelData::enum (flags @0x100). */
export const PTF_FLAGS = {
	COLOUR: 1,
	SMOKE: 2,
	TINT: 8,
	SHADOW: 32,
	LIGHT: 64,
	TRANS: 128,
	BRIGHTEN: 256,
	BLEND: 512,
	TRANS_BLEND: 128 | 512,
	TIMELESS: 0x4000,
};

/** Area (extension) flags, `Projectile.h:98–114` (AFlags @0x200). */
export const PAF_FLAGS = {
	VISIBLE: 1,
	INANIMATE: 2,
	TRIGGER: 4,
	DELAYED: 8,
	SECONDARY: 16,
	FRAGMENT: 32,
	ENEMY: 64,
	PARTY: 128,
	TARGET: 64 | 128,
	LEV_MAGE: 256,
	LEV_CLERIC: 512,
	VVC: 1024,
	CONE: 2048,
	NO_WALL: 0x1000,
	TRIGGER_D: 0x2000,
	DELAY: 0x4000,
	AFFECT_ONE: 0x8000,
};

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

function readBytes(dv, offset, len) {
	return new Uint8Array(dv.buffer.slice(dv.byteOffset + offset, dv.byteOffset + offset + len));
}

/**
 * Area extension block (PROImporter::GetAreaExtension, :93–131). Present when
 * `areaExtension === PRO_AREA_EXTENSION`; `null` otherwise. GemRB's
 * ExplProjIdx off-by-one consolidation and ConeWidth clamp applied here.
 * @param {DataView} dv
 * @param {number} base 0x200
 */
function readExtension(dv, base) {
	const aflags = dv.getUint32(base, true);
	let explProjIdx = dv.getUint16(base + 0x1a, true);
	if (explProjIdx) explProjIdx -= 1; // :114–116 "off by one in the .pro files"
	let coneWidth = dv.getUint16(base + 0x24, true);
	if (coneWidth > 359) coneWidth = 359; // :120–121
	const tileX = dv.getUint16(base + 0x48, true);
	const tileY = dv.getUint16(base + 0x4a, true);
	return {
		aflags, // AFlags @0x200
		triggerRadius: dv.getUint16(base + 0x4, true),
		explosionRadius: dv.getUint16(base + 0x6, true),
		soundRes: readResRef(dv, base + 0x8),
		delay: dv.getUint16(base + 0x10, true),
		fragAnimId: dv.getUint16(base + 0x12, true),
		fragProjIdx: dv.getUint16(base + 0x14, true), // NOT adjusted (:108)
		explosionCount: dv.getUint8(base + 0x16),
		explType: dv.getUint8(base + 0x17),
		explColor: dv.getUint16(base + 0x18, true),
		explProjIdx,
		vvcRes: readResRef(dv, base + 0x1c),
		coneWidth,
		// GemRB extension fields; zero on original BG2 data (:125–131).
		spread: readResRef(dv, base + 0x28),
		secondary: readResRef(dv, base + 0x30),
		areaSound: readResRef(dv, base + 0x38),
		apFlags: dv.getUint32(base + 0x40, true),
		diceCount: dv.getUint16(base + 0x44, true),
		diceSize: dv.getUint16(base + 0x46, true),
		// ProjectileExtension ctor defaults 0 → 64/64 (core/Projectile.h).
		tileCoord: { x: tileX || 64, y: tileY || 64 },
	};
}

/**
 * @typedef {object} ProProjectile
 * @property {number} areaExtension @0x08; 3 = extension block present
 * @property {number} speed horizontal pixels/tick @0x0A (Projectile.cpp:746)
 * @property {number} sflags @0x0C PSF_FLAGS
 * @property {string} firingSound @0x10
 * @property {string} arrivalSound @0x18
 * @property {string} vvc @0x20 travelData.VVC
 * @property {number} sparkColor @0x28
 * @property {number} extFlags @0x2C PEF_FLAGS
 * @property {number} strRef @0x30
 * @property {{ r: number, g: number, b: number }} rgb @0x34 (ABGR, Color::FromABGR)
 * @property {number} colorSpeed @0x38
 * @property {number} shake @0x3A
 * @property {number} idsValue @0x3C
 * @property {number} idsType @0x3E
 * @property {number} idsValue2 @0x40
 * @property {number} idsType2 @0x42
 * @property {string} failureSpell @0x44
 * @property {string} successSpell @0x4C
 * @property {number} travelFlags @0x100 PTF_FLAGS
 * @property {string} bamRes1 @0x104
 * @property {string} bamRes2 @0x10C
 * @property {number} seq1 @0x114
 * @property {number} seq2 @0x115
 * @property {number} lightZ @0x116
 * @property {number} lightX @0x118
 * @property {number} lightY @0x11A
 * @property {string} paletteRes @0x11C
 * @property {Uint8Array} gradients @0x124 (7 bytes)
 * @property {number} smokeSpeed @0x12B
 * @property {Uint8Array} smokeGrad @0x12C (7 bytes)
 * @property {number} aim @0x133 direction model {1,5,9}
 * @property {number} smokeAnimId @0x134
 * @property {string[]} trailBam @0x136 (3 resrefs)
 * @property {number[]} trailSpeed @0x14E (3 words)
 * @property {object|null} extension extension block, null when areaExtension !== 3
 */

/**
 * Decode a `.PRO V1.0` record.
 * @param {ArrayBufferLike|Uint8Array} input bytes
 * @param {string} [name] for error attribution
 * @returns {ProProjectile}
 */
export function parsePro(input, name = "<memory>") {
	if (!(input instanceof Uint8Array) && !(input instanceof ArrayBuffer)) {
		throw new BinaryFormatError(`PRO ${name}: expected Uint8Array or ArrayBuffer`, { name });
	}
	const bytes = input instanceof Uint8Array ? input : new Uint8Array(input, 0, input.byteLength);
	const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (dv.byteLength < PRO_BASE_SIZE) {
		throw new BinaryFormatError(
			`PRO ${name}: truncated header, ${dv.byteLength} bytes (base record is ${PRO_BASE_SIZE})`,
			{ name, byteLength: dv.byteLength },
		);
	}
	// PROImporter::Open checks the 8-byte signature "PRO V1.0" (version 10 is
	// not stored as a separate word — the signature IS the version gate).
	for (let i = 0; i < 8; i++) {
		const c = dv.getUint8(i);
		if (String.fromCharCode(c) !== "PRO V1.0"[i]) {
			throw new UnsupportedFormatError(
				`PRO signature mismatch at byte ${i}: ${String.fromCharCode(c)}`,
				{ file: name },
			);
		}
	}
	const areaExtension = dv.getUint16(0x08, true);
	if (areaExtension === PRO_AREA_EXTENSION && dv.byteLength < PRO_EXTENSION_READ_SIZE) {
		throw new BinaryFormatError(
			`PRO ${name}: area extension flagged but truncated (need ${PRO_EXTENSION_READ_SIZE} bytes to read the block, got ${dv.byteLength}; canonical record is ${PRO_EXTENSION_SIZE})`,
			{ name, byteLength: dv.byteLength },
		);
	}
	const rgb = dv.getUint32(0x34, true);
	const trailBam = [];
	for (let i = 0; i < 3; i++) trailBam.push(readResRef(dv, 0x136 + i * 8));
	const trailSpeed = [
		dv.getUint16(0x14e, true),
		dv.getUint16(0x150, true),
		dv.getUint16(0x152, true),
	];
	return {
		areaExtension,
		speed: dv.getUint16(0x0a, true),
		sflags: dv.getUint32(0x0c, true),
		firingSound: readResRef(dv, 0x10),
		arrivalSound: readResRef(dv, 0x18),
		vvc: readResRef(dv, 0x20),
		sparkColor: dv.getUint32(0x28, true),
		extFlags: dv.getUint32(0x2c, true),
		strRef: dv.getUint32(0x30, true),
		// Color::FromABGR (core/Projectile.cpp:53): B@0-7 G@8-15 R@16-23.
		rgb: { r: (rgb >> 16) & 0xff, g: (rgb >> 8) & 0xff, b: rgb & 0xff },
		colorSpeed: dv.getUint16(0x38, true),
		shake: dv.getUint16(0x3a, true),
		idsValue: dv.getUint16(0x3c, true),
		idsType: dv.getUint16(0x3e, true),
		idsValue2: dv.getUint16(0x40, true),
		idsType2: dv.getUint16(0x42, true),
		failureSpell: readResRef(dv, 0x44),
		successSpell: readResRef(dv, 0x4c),
		travelFlags: dv.getUint32(0x100, true),
		bamRes1: readResRef(dv, 0x104),
		bamRes2: readResRef(dv, 0x10c),
		seq1: dv.getUint8(0x114),
		seq2: dv.getUint8(0x115),
		lightZ: dv.getUint16(0x116, true),
		lightX: dv.getUint16(0x118, true),
		lightY: dv.getUint16(0x11a, true),
		paletteRes: readResRef(dv, 0x11c),
		gradients: readBytes(dv, 0x124, 7),
		smokeSpeed: dv.getUint8(0x12b),
		smokeGrad: readBytes(dv, 0x12c, 7),
		aim: dv.getUint8(0x133),
		smokeAnimId: dv.getUint16(0x134, true),
		trailBam,
		trailSpeed,
		extension: areaExtension === PRO_AREA_EXTENSION ? readExtension(dv, 0x200) : null,
	};
}
