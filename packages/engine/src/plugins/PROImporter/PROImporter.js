// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/PROImporter/PROImporter.cpp plugins/PROImporter/PROImporter.h
// Purpose: PROImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Phase 2 (core-mirror-gemrb): the PRO byte decode now lives HERE, inside the
// engine plugin, reading through the faithful core/Streams DataStream — GemRB's
// PROImporter.cpp shape (Open + GetProjectile + GetAreaExtension off one stream).
// Replaces the invented @grb/core formats/pro.js (owner directive: mirror GemRB
// names/locations; absorb core into engine). The decode uses seek-per-field at the
// IESDP/GemRB offsets (equivalent to the upstream sequential read given the fixed
// layout); all normalizations are preserved (ExplProjIdx off-by-one :114–116,
// ConeWidth clamp :120–121, tileCoord 0→64 defaults). Deviations: a short record throws where
// GemRB reads and seeks past the end (PROJ16-F4, r2106); ResRefs decode exactly as
// `DataStream::ReadResRef` (`DataStream.h:36`, case preserved — the header used to claim they
// were upper-cased, PROJ16-F3). Error classes are shared core primitives.

import { BinaryFormatError, UnsupportedFormatError } from "@gemrb-js/formats/core/errors.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { GEM_STREAM_START } from "@gemrb-js/formats/core/Streams/DataStream.js";
import { MemoryStream } from "@gemrb-js/formats/core/Streams/MemoryStream.js";
import { ProjectileExtension } from "../../core/Projectile.js";
import { ProjectileMgr } from "../../core/ProjectileMgr.js";

/** Signature + version header size (PROImporter::Open reads 8+2). */
export const PRO_HEADER_SIZE = 10;
/** Base record size; the area extension follows at 0x200 (Seek(172) hops). */
export const PRO_BASE_SIZE = 0x200;
/** Canonical total record size with an extension (0x200 base + 76 B block + 180 reserved). */
export const PRO_EXTENSION_SIZE = 0x300;
/** Last byte the importer reads (tileCoord 0x248–0x24B); the reserved tail is skipped. */
export const PRO_EXTENSION_READ_SIZE = 0x24c;
/** AreaExtension value that enables the extension block (:99). */
export const PRO_AREA_EXTENSION = 3;
/** Bytes the base record actually reads: trailSpeed[2] ends at 0x153 (PROImporter.cpp:80–82).
 * `PRO_BASE_SIZE` is the format's record size, not a read limit — upstream seeks past EOF for
 * the rest (PROJ16-F4, r2106). */
export const PRO_MIN_READ_SIZE = 0x154;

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

/** Extended projectile flags, `Projectile.h:65–95` (ExtFlags @0x2C). */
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

/**
 * Decode a `.PRO V1.0` record (PROImporter::Open + GetProjectile + GetAreaExtension).
 * @param {ArrayBufferLike|Uint8Array} input bytes
 * @param {string} [name] for error attribution
 * @returns {object} ProProjectile record
 */
export function parsePro(input, name = "<memory>") {
	if (!(input instanceof Uint8Array) && !(input instanceof ArrayBuffer)) {
		throw new BinaryFormatError(`PRO ${name}: expected Uint8Array or ArrayBuffer`, { name });
	}
	const bytes = input instanceof Uint8Array ? input : new Uint8Array(input, 0, input.byteLength);
	// PROImporter.cpp reads no field past `trailSpeed[2]` (:80–82, offset 0x152–0x153) and then
	// only seeks forward (:86), so a file shorter than the 0x200 the port used to require still
	// loads upstream. The only refusal there is the 8-byte signature check (:24–33); the record
	// length is validated by neither side (PROJ16-F4, r2106).
	if (bytes.length < PRO_MIN_READ_SIZE) {
		throw new BinaryFormatError(
			`PRO ${name}: truncated header, ${bytes.length} bytes (the last field read ends at ${PRO_MIN_READ_SIZE})`,
			{ name, byteLength: bytes.length },
		);
	}
	const s = new MemoryStream(name, bytes);
	// Seek-per-field at the fixed IESDP/GemRB offsets (faithful DataStream transport).
	const u16 = (o) => {
		s.seek(o, GEM_STREAM_START);
		return s.readWord();
	};
	const u32 = (o) => {
		s.seek(o, GEM_STREAM_START);
		return s.readDword();
	};
	const u8 = (o) => {
		s.seek(o, GEM_STREAM_START);
		return s.readByte();
	};
	const ref = (o) => {
		s.seek(o, GEM_STREAM_START);
		// DataStream.h:36 — ReadResRef keeps the file's case (rtrim law only).
		return s.readResRef();
	};
	const raw = (o, n) => {
		s.seek(o, GEM_STREAM_START);
		return s.read(n);
	};
	// PROImporter::Open checks the 8-byte signature "PRO V1.0" byte by byte.
	for (let i = 0; i < 8; i++) {
		const c = u8(i);
		if (String.fromCharCode(c) !== "PRO V1.0"[i]) {
			throw new UnsupportedFormatError(
				`PRO signature mismatch at byte ${i}: ${String.fromCharCode(c)}`,
				{ file: name },
			);
		}
	}
	const areaExtension = u16(0x08);
	if (areaExtension === PRO_AREA_EXTENSION && bytes.length < PRO_EXTENSION_READ_SIZE) {
		throw new BinaryFormatError(
			`PRO ${name}: area extension flagged but truncated (need ${PRO_EXTENSION_READ_SIZE} bytes to read the block, got ${bytes.length}; canonical record is ${PRO_EXTENSION_SIZE})`,
			{ name, byteLength: bytes.length },
		);
	}
	const rgb = u32(0x34);
	const trailBam = [ref(0x136), ref(0x13e), ref(0x146)];
	const trailSpeed = [u16(0x14e), u16(0x150), u16(0x152)];
	return {
		areaExtension,
		speed: u16(0x0a),
		sflags: u32(0x0c),
		firingSound: ref(0x10),
		arrivalSound: ref(0x18),
		vvc: ref(0x20),
		sparkColor: u32(0x28),
		extFlags: u32(0x2c),
		strRef: u32(0x30),
		// Color::FromABGR (includes/RGBAColor.h:83–86): R is the **low** byte, then G, then B,
		// alpha top — the port read it as ARGB, so every tint came out red/blue swapped
		// (r1702 I1). Projectile.cpp:52 assigns the result straight to s->RGB.
		rgb: { r: rgb & 0xff, g: (rgb >> 8) & 0xff, b: (rgb >> 16) & 0xff },
		colorSpeed: u16(0x38),
		shake: u16(0x3a),
		idsValue: u16(0x3c),
		idsType: u16(0x3e),
		idsValue2: u16(0x40),
		idsType2: u16(0x42),
		failureSpell: ref(0x44),
		successSpell: ref(0x4c),
		// PST:EE's own words at 0x54–0x63 (IESDP pro_v1 "[PSTEE]" rows; NearInfinity
		// ProResource.java:276–284). GemRB stops at 0x4c and reads none of them. Port deviation
		// (owner directive 2026-12-14, AGENTS.md rule 25; PSTEE-15): read for every file, since no
		// other game's data sets these bytes (0 of 846 BG:EE/BG2:EE/IWD:EE files, 0 of GemRB's 1,380).
		psteeFields: Object.freeze({
			angleMin: (u16(0x54) << 16) >> 16,
			angleMax: (u16(0x56) << 16) >> 16,
			curveMin: (u16(0x58) << 16) >> 16,
			curveMax: (u16(0x5a) << 16) >> 16,
			thac0Bonus: (u16(0x5c) << 16) >> 16,
			thac0BonusNonActor: (u16(0x5e) << 16) >> 16,
			radiusMin: (u16(0x60) << 16) >> 16,
			radiusMax: (u16(0x62) << 16) >> 16,
		}),
		travelFlags: u32(0x100),
		bamRes1: ref(0x104),
		bamRes2: ref(0x10c),
		seq1: u8(0x114),
		seq2: u8(0x115),
		lightZ: u16(0x116),
		lightX: u16(0x118),
		lightY: u16(0x11a),
		paletteRes: ref(0x11c),
		gradients: raw(0x124, 7),
		smokeSpeed: u8(0x12b),
		smokeGrad: raw(0x12c, 7),
		aim: u8(0x133),
		smokeAnimId: u16(0x134),
		trailBam,
		trailSpeed,
		extension:
			areaExtension === PRO_AREA_EXTENSION ? readExtension(s, 0x200, u16, u32, u8, ref) : null,
	};
}

/**
 * Area extension block (PROImporter::GetAreaExtension, :94–144). ExplProjIdx
 * off-by-one consolidation and ConeWidth clamp applied here.
 */
function readExtension(s, base, u16, u32, u8, ref) {
	// Port deviation (rule 25; PRORAYS-1): PROImporter.cpp:98 reads 32 bits of flags. The upper half is a field of its own
	// in the Enhanced Editions, the number of rays (IESDP, pro_v1, 0x202); no flag of GemRB lies there.
	const aflags = u16(base);
	let explProjIdx = u16(base + 0x1a);
	if (explProjIdx) explProjIdx -= 1; // :114–116 "off by one in the .pro files"
	let coneWidth = u16(base + 0x24);
	if (coneWidth > 359) coneWidth = 359; // :120–121
	// str->ReadPoint(e->tileCoord) — PROImporter.cpp:132: a Point is two SIGNED
	// words (DataStream.cpp:76–82), so a stored 0xFFFF is -1, not 65535 (SIGN-4).
	const tileX = (u16(base + 0x48) << 16) >> 16;
	const tileY = (u16(base + 0x4a) << 16) >> 16;
	return {
		aflags, // AFlags @0x200
		triggerRadius: u16(base + 0x4),
		explosionRadius: u16(base + 0x6),
		soundRes: ref(base + 0x8),
		delay: u16(base + 0x10),
		fragAnimId: u16(base + 0x12),
		fragProjIdx: u16(base + 0x14), // NOT adjusted (:108)
		explosionCount: u8(base + 0x16),
		explType: u8(base + 0x17),
		explColor: u16(base + 0x18),
		explProjIdx,
		vvcRes: ref(base + 0x1c),
		coneWidth,
		rayCount: u16(base + 0x2),
		rayTurn: u16(base + 0x26), // degrees, clockwise
		// GemRB extension fields; zero on original BG2 data (:125–131).
		spread: ref(base + 0x28),
		secondary: ref(base + 0x30),
		areaSound: ref(base + 0x38),
		apFlags: u32(base + 0x40),
		diceCount: u16(base + 0x44),
		diceSize: u16(base + 0x46),
		// ProjectileExtension ctor defaults 0 → 64/64 (core/Projectile.h).
		tileCoord: { x: tileX || 64, y: tileY || 64 },
	};
}

/** PROImporter (PROImporter.h:15–30). */
export class PROImporter extends ProjectileMgr {
	constructor() {
		super();
		this.record = null;
		this.version = 0;
	}

	/** Open (PROImporter.cpp:17–35) — signature/size validation via the decode. */
	open(stream) {
		if (!stream?.bytes) return false;
		try {
			this.record = parsePro(stream.bytes, stream.name ?? "PRO");
			this.version = 10;
			return true;
		} catch (error) {
			// "This file is not a valid PRO File" (PROImporter.cpp:29–32) — upstream logs the
			// resref; the port also names the parse failure, since a bare `catch {` threw the
			// decoder's own message away (rule 12, wave-7 F-11).
			Log(
				LogLevel.ERROR,
				"PROImporter",
				`This file is not a valid PRO File: ${stream?.name ?? "?"} (${error?.message ?? error})`,
			);
			return false;
		}
	}

	/** GetProjectile (PROImporter.cpp:37–92) — fill the holder from the record. */
	getProjectile(s) {
		const r = this.record;
		s.Speed = r.speed;
		s.SFlags = r.sflags; // spark, ignore center, looping sound etc
		s.FiringSound = r.firingSound;
		s.ArrivalSound = r.arrivalSound;
		s.travelData.VVC = r.vvc; // no original game data uses this feature
		s.SparkColor = r.sparkColor; // enabled by PSF_SPARK
		s.ExtFlags = r.extFlags; // gemrb extension flags
		s.StrRef = r.strRef; // gemrb extension strref
		s.RGB = new Color(r.rgb.r, r.rgb.g, r.rgb.b); // FromABGR already resolved in the header
		s.ColorSpeed = r.colorSpeed;
		s.Shake = r.shake;
		s.IDSValue = r.idsValue;
		s.IDSType = r.idsType;
		s.IDSValue2 = r.idsValue2;
		s.IDSType2 = r.idsType2;
		s.failureSpell = r.failureSpell; // gemrb extension fail effect
		s.successSpell = r.successSpell; // gemrb extension implicit effect
		s.psteeFields = r.psteeFields; // PST:EE 0x54–0x63 (PSTEE-15 port deviation), frozen
		s.travelData.flags = r.travelFlags; // other projectile flags (0x100)
		s.BAMRes1 = r.bamRes1;
		s.BAMRes2 = r.bamRes2;
		s.Seq1 = r.seq1;
		s.Seq2 = r.seq2;
		s.LightZ = r.lightZ;
		s.LightX = r.lightX;
		s.LightY = r.lightY;
		s.PaletteRes = r.paletteRes;
		s.Gradients = Array.from(r.gradients);
		s.SmokeSpeed = r.smokeSpeed;
		s.SmokeGrad = Array.from(r.smokeGrad);
		s.Aim = r.aim;
		s.SmokeAnimID = r.smokeAnimId;
		s.travelData.trailBAM = [...r.trailBam];
		s.travelData.trailSpeed = [...r.trailSpeed];
		if (!r.extension) return;
		const e = new ProjectileExtension();
		const x = r.extension;
		e.AFlags = x.aflags;
		e.TriggerRadius = x.triggerRadius;
		e.ExplosionRadius = x.explosionRadius;
		e.SoundRes = x.soundRes;
		e.Delay = x.delay;
		e.FragAnimID = x.fragAnimId;
		e.FragProjIdx = x.fragProjIdx; // NOT adjusted (PROImporter.cpp:108)
		e.ExplosionCount = x.explosionCount;
		e.ExplType = x.explType;
		e.ExplColor = x.explColor;
		e.ExplProjIdx = x.explProjIdx; // off-by-one consolidated in decode
		e.VVCRes = x.vvcRes;
		e.ConeWidth = x.coneWidth; // clamped to 359 in decode
		e.RayCount = x.rayCount;
		e.RayTurn = x.rayTurn;
		e.Spread = x.spread;
		e.Secondary = x.secondary;
		e.AreaSound = x.areaSound;
		e.APFlags = x.apFlags;
		e.DiceCount = x.diceCount;
		e.DiceSize = x.diceSize;
		e.tileCoord.x = x.tileCoord.x; // 0 → 64 defaults applied in decode
		e.tileCoord.y = x.tileCoord.y;
		s.Extension = e;
	}
}
