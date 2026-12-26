// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/AREImporter/AREImporter.cpp
// Purpose: Decode area geometry, entities, encounters, and persistent exploration.
// Readiness: 100% (ported)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Phase 2 (core-mirror-gemrb): ARE decode/writer from @grb/core formats/are.js +
// are-writer.js. Kept separate from AREImporter.js (importArea mounts onto Map/
// Scriptable); AREA_TYPE lives here so Scriptable->AREA_TYPE does not cycle through
// Map. Core primitives imported transitionally; DataStream transport follows.

import { BinaryFormatError, UnsupportedFormatError } from "@gemrb-js/formats/core/errors.js";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ByteWriter, writeFixed as fixed } from "@gemrb-js/formats/core/Streams/ByteWriter.js";
import { GEM_STREAM_START, StreamError } from "@gemrb-js/formats/core/Streams/DataStream.js";
import { MemoryStream } from "@gemrb-js/formats/core/Streams/MemoryStream.js";
import { CRE_EFFECT_V2_SIZE } from "@gemrb-js/formats/plugins/EFFImporter/EFFImporter.js";
import { AreaAnimationFlags } from "../../core/AreaAnimation.js";
import { EFX_PROFILE_REVERB_INVALID } from "../../core/MapReverb.js";

// BinaryReader->MemoryStream adapters (faithful semantics): checkSignature reads at
// an absolute offset without moving the cursor; readText decodes windows-1252 with no
// NUL handling; slice is a zero-copy bounded window.
const __checkSig = (ms, offset, sig) => {
	if (offset < 0 || offset + sig.length > ms.size) return false;
	for (let i = 0; i < sig.length; i++) if (ms.data[offset + i] !== sig.charCodeAt(i)) return false;
	return true;
};
const __readText = (ms, n) => {
	const b = ms.read(n);
	return b === StreamError ? "" : new TextDecoder("windows-1252").decode(b);
};

// --- Phase 2 (core-mirror-gemrb): ARE byte decode + writer folded into this engine plugin ---
// Moved from @grb/core formats/are.js + are-writer.js (GemRB single-file importer
// location). parseAre/parseAreEntities/Are/AREA_TYPE + serializeAre/actorCreBytes.
// Core primitives (BinaryReader/ByteWriter/errors) imported transitionally; DataStream
// transport conversion follows. Record shape unchanged.
// ARE V1.0 / AREAV9.1 area headers ("AREAV1.0" container).
// Behavioral port of GemRB AREImporter::Import — header, section
// offsets/counts, metadata, and the entity blocks: actors, info points,
// doors, containers (with their ITEM contents) and spawns. See
// packages/engine-docs/mechanics/world/containers.md for the container/pile semantics.
// SPDX-License-Identifier: GPL-2.0-or-later

export const ARE_V1_0 = "AREAV1.0";
export const ARE_V9_1 = "AREAV9.1";

// MapEnv bitmask (GemRB Map.h) — a flag space, not a linear enum
export const AREA_TYPE = Object.freeze({
	UNINITIALIZED: 0,
	OUTDOOR: 1,
	DAYNIGHT: 2,
	WEATHER: 4,
	CITY: 8,
	FOREST: 0x10,
	DUNGEON: 0x20,
	EXTENDED_NIGHT: 0x40,
	CAN_REST_INDOORS: 0x80,
});

// Door.h DOOR_* flags: DOOR_TRANSPARENT forces outdoor doors see-through at area load
// (AREImporter.cpp:845); the rest feed FixIWD2DoorFlags below. Their one home is the Door
// model (core/Scriptable/Door.js:43–52). They are restated here, not imported, because
// Scriptable.js imports AREA_TYPE from this module: importing Door.js back closes the cycle
// Scriptable → AREFormat → Door → Highlightable → Scriptable and throws a TDZ error for
// every entry point but boot (wave-15 W15-31). door-flag-parity in r1763-wave15-rest pins
// the two copies equal.
export const DOOR_TRANSPARENT = 512; // <<9
// Door.h:22–35 — the iwd2-only door flags and their GemRB meanings.
export const DOOR_KEY = 1024;
export const DOOR_SLIDE = 2048;
export const DOOR_USEUPKEY = 0x4000;
export const DOOR_LOCKEDINFOTEXT = 0x8000;
export const DOOR_WARNINGINFOTEXT = 0x10000;
// AREImporter.cpp:434–455 — FixIWD2DoorFlags: IWD2's V9.1 door bits mean different things
// (DOOR_TRANSPARENT is its LOCKEDINFOTEXT, DOOR_KEY its SEETHROUGH, …). The reader remaps them
// into GemRB's meanings (`reverse == false`) and the writer maps back (`reverse == true`).
const GEMRB_DOOR_FLAGS = [
	DOOR_TRANSPARENT,
	DOOR_KEY,
	DOOR_SLIDE,
	DOOR_USEUPKEY,
	DOOR_LOCKEDINFOTEXT,
	DOOR_WARNINGINFOTEXT,
];
const IWD2_DOOR_FLAGS = [
	DOOR_LOCKEDINFOTEXT,
	DOOR_TRANSPARENT,
	DOOR_WARNINGINFOTEXT,
	DOOR_KEY,
	0,
	0,
];
function fixIwd2DoorFlags(flags, reverse) {
	let maskOff = 0;
	let maskOn = 0;
	for (let i = 0; i < 6; i++) {
		const bit = reverse ? IWD2_DOOR_FLAGS[i] : GEMRB_DOOR_FLAGS[i];
		const otherbit = reverse ? GEMRB_DOOR_FLAGS[i] : IWD2_DOOR_FLAGS[i];
		if (bit && flags & bit) {
			maskOff |= bit;
			maskOn |= otherbit;
		}
	}
	return ((flags & ~maskOff) | maskOn) >>> 0;
}

/**
 * Parsed area header. Offsets/counts are raw section pointers for later
 * section loaders; day/night and fog values are renderer metadata.
 */
export class Are {
	constructor(name, header) {
		this.name = name;
		/** @type {"AREAV1.0"|"AREAV9.1"} */
		this.version = header.version;
		/** @type {string} 8-char WED resref (tilemap + walls) */
		this.wedResRef = header.wedResRef;
		/** Header LastSave (AREImporter.cpp:285) → Map::LastSaveTime (:1487). */
		this.lastSave = header.lastSave ?? 0;
		this.areaFlags = header.areaFlags;
		this.areaType = header.areaType;
		this.rainProbability = header.rainProbability;
		this.snowProbability = header.snowProbability;
		this.fogProbability = header.fogProbability;
		this.lightningProbability = header.lightningProbability;
		this.actorStubOffset = header.actorStubOffset;
		this.actorCount = header.actorCount;
		this.infoPointsOffset = header.infoPointsOffset;
		this.infoPointsCount = header.infoPointsCount;
		this.spawnOffset = header.spawnOffset;
		this.spawnCount = header.spawnCount;
		this.entrancesOffset = header.entrancesOffset;
		this.entrancesCount = header.entrancesCount;
		this.containersOffset = header.containersOffset;
		this.containersCount = header.containersCount;
		this.itemsOffset = header.itemsOffset;
		this.itemsCount = header.itemsCount;
		this.verticesOffset = header.verticesOffset;
		this.verticesCount = header.verticesCount;
		this.ambientOffset = header.ambientOffset;
		this.ambientCount = header.ambientCount;
		this.variablesOffset = header.variablesOffset;
		this.variablesCount = header.variablesCount;
		this.scriptName = header.scriptName;
		this.exploredBitmapOffset = header.exploredBitmapOffset;
		this.exploredBitmapSize = header.exploredBitmapSize;
		this.doorsOffset = header.doorsOffset;
		this.doorsCount = header.doorsCount;
		this.animationOffset = header.animationOffset;
		this.animationCount = header.animationCount;
		this.tileCount = header.tileCount;
		this.tileOffset = header.tileOffset;
		this.songHeader = header.songHeader;
		this.restHeader = header.restHeader;
		// AREImporter.cpp:301–320 — V9.1 only. Anything else leaves it undefined: the importer
		// resets AreaDifficulty to 0 for a short header (:301) and only the V9_1 branch reads a
		// difficulty dword, so a `?? 0` here made every ARE V1.0 area look like a V9.1 area whose
		// thresholds were unmet (AreaDifficulty 1 instead of 0 — wave-13 S2-02).
		this.origAreaDifficulty = header.origAreaDifficulty;
		this.noteOffset = header.noteOffset;
		this.noteCount = header.noteCount;
		this.trapOffset = header.trapOffset;
		this.trapCount = header.trapCount;
		this.dream1 = header.dream1;
		this.dream2 = header.dream2;
	}

	/** GemRB checks AT_EXTENDED_NIGHT against AreaFlags in GetMap/ChangeMap. */
	get isExtendedNight() {
		return (this.areaFlags & AREA_TYPE.EXTENDED_NIGHT) !== 0;
	}

	/** Region where the ARE's embedded CRE blobs start (AREImporter.cpp:346). */
	get embeddedCreOffset() {
		return this.exploredBitmapOffset + this.exploredBitmapSize;
	}
}

/** AdjustPSTFlags (AREImporter.cpp:1637–1676) — PST map-animation flags mean something else
 * entirely (the comment there says mixing them "even tends to break things, like stopping
 * early, hiding under FoW"): clear everything, always sync, keep Active, and map PST's
 * BLEND (GemRB's Background bit) to BlendBlack and PST's NO_WALL (GemRB's Once bit) to
 * NoWall. `originalFlags` stays on the record because PutAnimations resaves it. */
function adjustPstFlags(originalFlags) {
	let flags = AreaAnimationFlags.Sync; // A_ANI_SYNC is default-on
	flags |= originalFlags & AreaAnimationFlags.Active;
	if (originalFlags & AreaAnimationFlags.Background) flags |= AreaAnimationFlags.BlendBlack;
	if (originalFlags & AreaAnimationFlags.Once) flags |= AreaAnimationFlags.NoWall;
	return flags >>> 0;
}

/**
 * @param {{ name: string, bytes: Uint8Array }} resource
 * @returns {Are}
 */
/**
 * @param {{name: string, bytes: Uint8Array}} resource
 * @param {{hasFeature?: (flag: number) => boolean}} [options] `hasFeature` selects the
 *   game-dependent header fields (AUTOMAP_INI's extra dword, AREImporter.cpp:355–357)
 */
export function parseAre(resource, options = {}) {
	const { name, bytes } = resource;
	const reader = new MemoryStream(name, bytes);
	const version = __readText(reader, 8);
	if (version !== ARE_V1_0 && version !== ARE_V9_1) {
		throw new BinaryFormatError(`Unsupported ARE version ${JSON.stringify(version)}`, {
			file: name,
			offset: 0,
		});
	}
	const bigheader = version === ARE_V9_1;

	const header = { version };
	header.wedResRef = reader.readResRef();
	header.lastSave = reader.readDword(); // AREImporter.cpp:285 → Map::LastSaveTime (:1487)
	header.areaFlags = reader.readDword();
	// BG1 area-connection fields are set but unused by the engine
	reader.seek(0x48, GEM_STREAM_START);
	header.areaType = reader.readWord(); // MapEnv is an ieWord
	header.rainProbability = reader.readWord();
	header.snowProbability = reader.readWord();
	header.fogProbability = reader.readWord();
	header.lightningProbability = reader.readWord();
	reader.readWord(); // wind speed (EE repurposes for water alpha)

	if (bigheader) {
		// AREImporter.cpp:301–320 — V9.1's `OrigAreaDifficulty` is a real header field: it
		// selects which of an area's per-difficulty actors/spawns are live (`AreaDifficulty`
		// 1/2/4 is derived from it against the average party level, and IniSpawn.2da /
		// AreaCheck read the result). Read here and carried on the header (an earlier port
		// skipped it; restored — wave-16 W16-S2-04 retired the stale "dropped" note).
		header.origAreaDifficulty = reader.readDword();
		reader.seek(0x54 + 16, GEM_STREAM_START); // AREVersion::V9_1 = 16
	}

	header.actorStubOffset = reader.readDword();
	header.actorCount = reader.readWord();
	header.infoPointsCount = reader.readWord();
	header.infoPointsOffset = reader.readDword();
	header.spawnOffset = reader.readDword();
	header.spawnCount = reader.readDword();
	header.entrancesOffset = reader.readDword();
	header.entrancesCount = reader.readDword();
	header.containersOffset = reader.readDword();
	header.containersCount = reader.readWord();
	header.itemsCount = reader.readWord();
	header.itemsOffset = reader.readDword();
	header.verticesOffset = reader.readDword();
	header.verticesCount = reader.readWord();
	header.ambientCount = reader.readWord();
	header.ambientOffset = reader.readDword();
	header.variablesOffset = reader.readDword();
	header.variablesCount = reader.readDword();
	reader.readDword(); // unused TiledObjectFlagCount/Offset
	header.scriptName = reader.readResRef();
	header.exploredBitmapSize = reader.readDword();
	header.exploredBitmapOffset = reader.readDword();
	header.doorsCount = reader.readDword();
	header.doorsOffset = reader.readDword();
	header.animationCount = reader.readDword();
	header.animationOffset = reader.readDword();
	header.tileCount = reader.readDword();
	header.tileOffset = reader.readDword();
	header.songHeader = reader.readDword();
	header.restHeader = reader.readDword();
	// AREImporter.cpp:355–357 — `if (core->HasFeature(GFFlags::AUTOMAP_INI)) str->ReadDword(tmp)`
	// ("skipping unknown in PST"): the PST header carries one extra dword between the rest
	// header and the note offset, so a PST area parsed without the skip shifted every later
	// offset by four bytes.
	if (options.hasFeature && hasPstMapNotes(options.hasFeature)) reader.readDword();
	header.noteOffset = reader.readDword();
	header.noteCount = reader.readDword();
	header.trapOffset = reader.readDword();
	header.trapCount = reader.readDword();
	header.dream1 = reader.readResRef();
	header.dream2 = reader.readResRef();
	return new Are(name, header);
}

// --- entity sections -------------------------------------------------------
// Port of AREImporter::Get* readers. Strides verified against ar0100.are
// (actor gap 816/3=272, ip 196, entrance 104, container 192, item 20,
// anim 76 — see packages/engine-docs/mechanics/resources/are-entities.md). Raw garbage fields the
// original engine round-trips are preserved verbatim.

export const MAX_RESCOUNT = 10; // core/Map.h:122

const PST_NOTE_SIZE = 0x214; // AREImporter.cpp:1796
const PST_NOTE_TEXT = 500; // :1307
const NOTE_SIZE = 0x34; // :1796

/**
 * Whether an area carries classic PST's map notes: the extra header dword (AREImporter.cpp:355)
 * and the 532-byte records with inline text (:1294–1316). Upstream asks AUTOMAP_INI alone.
 *
 * Port extension: PST:EE keeps the feature (its doors, animations and corpses are classic PST's)
 * but stores its notes as BG2 does, with no extra dword. All 208 of its areas do, 241 notes of
 * 52 bytes, and NearInfinity reads them that way (AreResource.java:726–741). GemRB has no PST:EE type.
 * @param {(feature: number) => boolean} hasFeature core->HasFeature
 */
export const hasPstMapNotes = (hasFeature) =>
	hasFeature(GFFlags.AUTOMAP_INI) && !hasFeature(GFFlags.HAS_EE_EFFECTS);
export const ARE_VARIABLE_SIZE = 84; // AREImporter.cpp:1586–1593
const ARE_TRAP_SIZE = 0x1c; // AREImporter.cpp:1350–1376

/** Flags&1 in an actor stub: the CRE is NOT embedded (loaded by resref). */
export const AF_CRE_NOT_LOADED = 1;

/**
 * @typedef {Object} Pointish
 * @property {number} x
 * @property {number} y
 */

/**
 * @param {Uint8Array} bytes whole ARE file
 * @param {Are} are parsed header
 * @param {{ hasFeature?: (flag: number) => boolean }} [options] `hasFeature` selects the
 *   INFOPOINT_DIALOGS tail (AREImporter.cpp:607–612)
 */
export function parseAreEntities(bytes, are, { hasFeature = () => false } = {}) {
	const r = new MemoryStream(are.name, bytes);
	/** Shared vertex pool: polygons reference VerticesOffset + i*4. */
	const vertices = [];
	r.seek(are.verticesOffset, GEM_STREAM_START);
	for (let i = 0; i < are.verticesCount; i++) {
		vertices.push({ x: r.readWordSigned(), y: r.readWordSigned() });
	}
	const polygon = (first, count) => vertices.slice(first, first + count);

	const section = (offset, count, stride, decode) => {
		const out = [];
		for (let i = 0; i < count; i++) {
			r.seek(offset + i * stride, GEM_STREAM_START);
			out.push(decode(r, i));
		}
		return out;
	};

	// Actors (GetActor, AREImporter.cpp:1041) — sequential, stride 272.
	const actors = section(are.actorStubOffset, are.actorCount, 272, (rd) => {
		const name = rd.readRTrimString(32);
		const pos = { x: rd.readWordSigned(), y: rd.readWordSigned() };
		const destination = { x: rd.readWordSigned(), y: rd.readWordSigned() };
		const flags = rd.readDword();
		const spawned = rd.readWord();
		const maybeStar = String.fromCharCode(rd.readByte());
		const difficultyMargin = rd.readByte();
		const animationID = rd.readDword(); // GetActor: AREImporter.cpp:1041
		const orientation = rd.readDword();
		const removalTime = rd.readDword();
		const maxDistance = rd.readWord(); // hunting range
		rd.seek(rd.Pos + 2, GEM_STREAM_START); // follow range, unused
		const schedule = rd.readDword();
		const talkCount = rd.readDword();
		const dialog = rd.readResRef();
		// scrlev.ids order: OVERRIDE, GENERAL, CLASS, RACE, DEFAULT, SPECIFICS
		const scripts = [];
		for (let s = 0; s < 6; s++) scripts.push(rd.readResRef());
		const creResRef = rd.readResRef();
		const creOffset = rd.readDword();
		const creSize = rd.readDword();
		// AREImporter.cpp:1090–1099 — iwd2's V9.1 stub carries the area script (SCR_AREA) and a
		// 120-byte tail; everywhere else the slot is the alternate name (32 B) + 96 reserved.
		const altName = are.version === ARE_V9_1 ? "" : rd.readRTrimString(32);
		const areaScript = are.version === ARE_V9_1 ? rd.readResRef() : "";
		rd.seek(rd.Pos + (are.version === ARE_V9_1 ? 120 : 96), GEM_STREAM_START);
		// Port deviation (owner directive, rule 25; ARE-CRESIZE-1): AREImporter.cpp:1101 ignores the
		// size. OH8100's "Lounge Guard 1" has an offset and size 0; its creature is the named CRE.
		const embedded = creOffset !== 0 && creSize !== 0 && (flags & AF_CRE_NOT_LOADED) === 0;
		return {
			name,
			pos,
			destination,
			flags,
			spawned,
			maybeStar,
			difficultyMargin,
			animationID,
			orientation,
			removalTime,
			maxDistance,
			schedule,
			talkCount,
			dialog,
			scripts: Object.assign(Object.create(null), {
				override: scripts[0],
				general: scripts[1],
				class: scripts[2],
				race: scripts[3],
				default: scripts[4],
				specifics: scripts[5],
			}),
			creResRef,
			creOffset, // absolute file offset when embedded
			creSize,
			altName,
			...(areaScript ? { areaScript } : {}),
			embedded,
		};
	});

	// InfoPoints (GetInfoPoint, AREImporter.cpp:545) — stride 0xC4.
	const infoPoints = section(are.infoPointsOffset, are.infoPointsCount, 0xc4, (rd) => {
		const name = rd.readRTrimString(32);
		const type = rd.readWord();
		const bboxOrigin = { x: rd.readWordSigned(), y: rd.readWordSigned() };
		// ReadRegion(asPoints) — DataStream.cpp:99–108: the origin is a ReadPoint
		// (signed word pair), the second corner is a ReadSize, whose two words are
		// UNSIGNED (ReadScalar<int, ieWord>). Reading it signed turned a stored
		// 0xFFFF corner into -1 here but 65535 upstream (r2085 SIGN-1).
		const bboxMax = { x: rd.readWord(), y: rd.readWord() };
		const vertexCount = rd.readWord();
		const firstVertex = rd.readDword();
		const triggerValue = rd.readDword(); // "named triggerValue in the IE source"
		const cursor = rd.readDword();
		const destination = rd.readResRef();
		const entrance = rd.readRTrimString(32);
		const flags = rd.readDword();
		const overheadText = rd.readDword();
		const trapDetectionDifficulty = rd.readWord();
		const trapRemovalDifficulty = rd.readWord();
		const trapped = rd.readWord();
		const trapDetected = rd.readWord();
		const infoLaunchPoint = { x: rd.readWordSigned(), y: rd.readWordSigned() };
		const keyResRef = rd.readResRef();
		const script = rd.readResRef();
		const usePoint = { x: rd.readWordSigned(), y: rd.readWordSigned() }; // TransitionWalkTo
		// AREImporter.cpp:592–600 — the iwds ("all iwds have the alt point") store the
		// AlternatePoint as two scalars right after UsePoint and then skip only 26 bytes;
		// every other game skips the whole 36-byte tail. The stride stays 0xC4 either way,
		// so the two layouts only disagree about where the INFOPOINT_DIALOGS fields start
		// (which no iwd game sets). ReadScalar is a dword: AlternatePoint is a Point, not a
		// word pair, so its x/y are full ieDwords here.
		let altPoint;
		if (hasFeature(GFFlags.IWD2_SCRIPTNAME)) {
			altPoint = { x: rd.readDwordSigned(), y: rd.readDwordSigned() };
			rd.seek(rd.Pos + 26, GEM_STREAM_START);
		}
		// AREImporter.cpp:603–612 — bg2 seeks the 36 reserved bytes FIRST, then reads the
		// four INFOPOINT_DIALOGS fields (PST and, per its gemrb.ini, BG2:EE) at 0xAC–0xC4,
		// the LAST 24 bytes of the 60-byte tail. The record stride is 0xC4 either way.
		if (!hasFeature(GFFlags.IWD2_SCRIPTNAME)) rd.seek(rd.Pos + 36, GEM_STREAM_START);
		let enterWav;
		let talkPos;
		let dialogName;
		let dialog;
		if (hasFeature(GFFlags.INFOPOINT_DIALOGS)) {
			enterWav = rd.readResRef(); // wavResRef
			talkPos = { x: rd.readWordSigned(), y: rd.readWordSigned() };
			dialogName = rd.readDword(); // ieStrRef
			dialog = rd.readResRef(); // SetDialog when IsASCII (AREImporter.cpp:689–695)
		}
		// Port of the vertex/bbox handling at AREImporter.cpp:615-644.
		const bbox = {
			x: bboxOrigin.x,
			y: bboxOrigin.y,
			w: bboxMax.x - bboxOrigin.x,
			h: bboxMax.y - bboxOrigin.y,
		};
		let poly = null;
		let bogus = false;
		if (vertexCount <= 1) {
			if (bbox.w <= 0 || bbox.h <= 0) {
				// originals approximate a small clickable radius
				bbox.x = usePoint.x - 7;
				bbox.y = usePoint.y - 5;
				bbox.w = 16;
				bbox.h = 12;
			}
		} else if (vertexCount === 2) {
			bogus = true; // GemRB aborts loading this record
		} else {
			poly = polygon(firstVertex, vertexCount);
		}
		return {
			name,
			type,
			bbox,
			vertexCount,
			firstVertex,
			polygon: poly,
			bogus,
			triggerValue,
			cursor,
			destination,
			entrance,
			flags,
			overheadText,
			trapDetectionDifficulty,
			trapRemovalDifficulty,
			trapped,
			trapDetected,
			infoLaunchPoint,
			keyResRef,
			script,
			usePoint,
			// Present only with IWD2_SCRIPTNAME (AREImporter.cpp:594–597); the writer emits
			// it again at :2150–2153.
			...(altPoint ? { altPoint } : {}),
			// Present only with INFOPOINT_DIALOGS (AREImporter.cpp:607–612, 686–695).
			...(talkPos ? { enterWav, talkPos, dialogName, dialog } : {}),
		};
	});

	// Containers (GetContainer, AREImporter.cpp:703) — stride 0xC0.
	const containers = section(are.containersOffset, are.containersCount, 0xc0, (rd) => {
		const name = rd.readRTrimString(32);
		const pos = { x: rd.readWordSigned(), y: rd.readWordSigned() };
		const type = rd.readWord();
		const lockDifficulty = rd.readWord();
		const flags = rd.readDword();
		const trapDetectionDifficulty = rd.readWord();
		const trapRemovalDifficulty = rd.readWord();
		const trapped = rd.readWord();
		const trapDetected = rd.readWord();
		const launchPos = { x: rd.readWordSigned(), y: rd.readWordSigned() };
		const bboxOrigin = { x: rd.readWordSigned(), y: rd.readWordSigned() };
		// ReadRegion(asPoints): ReadPoint origin + UNSIGNED ReadSize corner
		// (DataStream.cpp:99–108; AREImporter.cpp:736) — see SIGN-2.
		const bboxMax = { x: rd.readWord(), y: rd.readWord() };
		const itemIndex = rd.readDword();
		const itemCount = rd.readDword();
		const script = rd.readResRef();
		const firstIndex = rd.readDword();
		const vertexCount = rd.readWord();
		const triggerRange = rd.readWord(); // "weird flag", usually 0/1
		rd.seek(rd.Pos + 32, GEM_STREAM_START); // owner's scriptname (unused)
		const keyResRef = rd.readResRef();
		rd.seek(rd.Pos + 4, GEM_STREAM_START); // break difficulty (unused)
		const openFailureText = rd.readDword();
		rd.seek(rd.Pos + 56, GEM_STREAM_START); // 14 reserved dwords
		// AREImporter.cpp:748-774: piles (no polygon) get an approximate bbox.
		const bbox = {
			x: bboxOrigin.x,
			y: bboxOrigin.y,
			w: bboxMax.x - bboxOrigin.x,
			h: bboxMax.y - bboxOrigin.y,
		};
		let poly = null;
		if (vertexCount === 0) {
			if (bbox.w <= 0 || bbox.h <= 0) {
				bbox.x = pos.x - 7;
				bbox.y = pos.y - 5;
				bbox.w = 16;
				bbox.h = 12;
			}
		} else {
			poly = polygon(firstIndex, vertexCount);
		}
		return {
			name,
			pos,
			type,
			lockDifficulty,
			flags,
			trapDetectionDifficulty,
			trapRemovalDifficulty,
			trapped,
			trapDetected,
			launchPos,
			bbox,
			itemIndex,
			itemCount,
			script,
			firstIndex,
			vertexCount,
			triggerRange,
			polygon: poly,
			keyResRef,
			openFailureText,
		};
	});

	// Doors (GetDoor, AREImporter.cpp:802–993) — stride 0xC8 (200 B).
	// Disc-confirmed on BG2-demo AR0700: doorsOffset 30708 + 8*200 ==
	// verticesOffset 32308. The linkedInfo variant is gated per-record below:
	// AUTOMAP_INI || V9_1 → 24 B + 8 B tail; otherwise 32 B ieVariable, no tail
	// (both sum to the same 0xC8 stride, AREImporter.cpp:874–890).
	const doors = section(are.doorsOffset, are.doorsCount, 0xc8, (rd) => {
		const longName = rd.readRTrimString(32); // ieVariable (scripting name)
		const shortName = rd.readResRef(); // "ID" (display name)
		let flags = rd.readDword(); // doorFlags, Door.h DOOR_*
		// AREImporter.cpp:842–844 — a V9.1 file stores iwd2's bit meanings.
		if (are.version === ARE_V9_1) flags = fixIwd2DoorFlags(flags, false);
		// AREImporter.cpp:845: outdoor areas force DOOR_TRANSPARENT (512)
		// ("actually true only for fog-of-war, excluding other actors").
		if (are.areaType & AREA_TYPE.OUTDOOR) flags |= DOOR_TRANSPARENT;
		const openFirstVertex = rd.readDword();
		const openVerticesCount = rd.readWord();
		const closedVerticesCount = rd.readWord();
		const closedFirstVertex = rd.readDword();
		// ReadRegion(asPoints): the second corner is absolute (cf. info points), and
		// it comes from ReadSize — two UNSIGNED words (DataStream.cpp:99–108,
		// AREImporter.cpp:851–852). Only the `w -= x` / `h -= y` fold is signed
		// (Region::w is an int), which the subtraction below already gives — SIGN-3.
		const openedBBox = { x: rd.readWordSigned(), y: rd.readWordSigned() };
		openedBBox.w = rd.readWord() - openedBBox.x;
		openedBBox.h = rd.readWord() - openedBBox.y;
		const closedBBox = { x: rd.readWordSigned(), y: rd.readWordSigned() };
		closedBBox.w = rd.readWord() - closedBBox.x;
		closedBBox.h = rd.readWord() - closedBBox.y;
		const openFirstImpeded = rd.readDword();
		const openImpededCount = rd.readWord();
		const closedImpededCount = rd.readWord();
		const closedFirstImpeded = rd.readDword();
		const hp = rd.readWord();
		const ac = rd.readWord();
		// openResRef — an empty value falls back to defsound.2da DEF_OPEN/DEF_HOPEN in
		// importArea (AREImporter.cpp:970–983).
		const openSound = rd.readResRef();
		const closeSound = rd.readResRef();
		const cursor = rd.readDword();
		const trapDetectionDifficulty = rd.readWord();
		const trapRemovalDifficulty = rd.readWord();
		const trapped = rd.readWord();
		const trapDetected = rd.readWord();
		const trapLaunch = { x: rd.readWordSigned(), y: rd.readWordSigned() };
		const keyResRef = rd.readResRef();
		const script = rd.readResRef(); // script0
		const discoveryDifficulty = rd.readDword();
		const lockDifficulty = rd.readDword(); // lockRemoval → LockDifficulty (:990)
		const toOpen = [
			{ x: rd.readWordSigned(), y: rd.readWordSigned() },
			{ x: rd.readWordSigned(), y: rd.readWordSigned() },
		];
		let openFailureText = rd.readDword(); // openStrRef → LockedStrRef (:985)
		// Leave the default sound untouched; the 0→-1 rewrite is the
		// !UseAsLibrary branch (:986) — we never load areas as a library.
		// ieStrRef(-1) is unsigned, so the rewrite is 0xffffffff (keeps the
		// writer's u32 re-encode a stable fixed point; cf. ar0100's one door).
		if (openFailureText === 0) openFailureText = 0xffffffff;
		// AREImporter.cpp:874–890 — the 24 B linkedInfo variant applies when
		// AUTOMAP_INI || version == V9_1; otherwise linkedInfo is a 32 B ieVariable
		// (ReadVariable) and there is NO 8 B tail (the tail seek is AUTOMAP_INI-only).
		// BG2:EE has AutomapINI = 0, so its V1.0 doors use the 32 B layout.
		const automapIni = hasFeature(GFFlags.AUTOMAP_INI);
		const linkedInfo = rd.readRTrimString(automapIni || are.version === ARE_V9_1 ? 24 : 32);
		// an InfoPoint NAME paired by Door::UpdateDoor via TileMap::GetInfoPoint(ieVariable)
		// (Door.cpp:91–98, TileMap.cpp:307–315).
		const nameStrRef = rd.readDword(); // trigger name
		const dialog = rd.readResRef();
		if (automapIni) rd.seek(rd.Pos + 8, GEM_STREAM_START); // AUTOMAP_INI tail seek, :885–886
		// Open/closed polygons are world-coordinate vertices of the shared
		// pool (Gem_Polygon, :900–920); the impeded blocks index the same
		// pool but hold SearchmapPoint CELL coordinates stamped onto the
		// searchmap by the door (:941–955, Door::UpdateDoor Door.cpp:65–99).
		// Raw first/count fields ride along for the writer's round-trip, as
		// with containers.
		return {
			longName,
			shortName,
			flags,
			openedBBox,
			closedBBox,
			openFirstVertex,
			openVerticesCount,
			closedFirstVertex,
			closedVerticesCount,
			openFirstImpeded,
			openImpededCount,
			closedFirstImpeded,
			closedImpededCount,
			openPolygon: polygon(openFirstVertex, openVerticesCount),
			closedPolygon: polygon(closedFirstVertex, closedVerticesCount),
			openImpeded: polygon(openFirstImpeded, openImpededCount),
			closedImpeded: polygon(closedFirstImpeded, closedImpededCount),
			hp,
			ac,
			openSound,
			closeSound,
			cursor,
			trapDetectionDifficulty,
			trapRemovalDifficulty,
			trapped,
			trapDetected,
			trapLaunch,
			keyResRef,
			script,
			discoveryDifficulty,
			lockDifficulty,
			toOpen,
			openFailureText,
			linkedInfo,
			nameStrRef,
			dialog,
		};
	});

	// Spawn points (GetSpawnPoint, AREImporter.cpp:996) — stride 0xC8.
	const spawns = section(are.spawnOffset, are.spawnCount, 0xc8, (rd) => {
		const name = rd.readRTrimString(32);
		const pos = { x: rd.readWordSigned(), y: rd.readWordSigned() };
		const creatures = [];
		for (let c = 0; c < MAX_RESCOUNT; c++) creatures.push(rd.readResRef());
		const creatureCount = rd.readWord();
		const difficulty = rd.readWord();
		// used in a division; GemRB clamps 0 → 1 for save compat
		const frequency = rd.readWord() || 1;
		const method = rd.readWord();
		const spawnDuration = rd.readDword();
		const randomWalkDistance = rd.readWord(); // hunting range
		const otherWalkDistance = rd.readWord(); // follow range (inactive)
		const maximum = rd.readWord();
		const enabled = rd.readWord();
		const appearance = rd.readDword(); // schedule bits
		const dayChance = rd.readWord();
		const nightChance = rd.readWord();
		rd.seek(rd.Pos + 56, GEM_STREAM_START);
		creatures.length = creatureCount;
		return {
			name,
			pos,
			creatures,
			difficulty,
			frequency,
			method,
			spawnDuration,
			randomWalkDistance,
			otherWalkDistance,
			maximum,
			enabled,
			appearance,
			dayChance,
			nightChance,
		};
	});

	// Entrances (inline loop, AREImporter.cpp:1567) — stride 104.
	const entrances = section(are.entrancesOffset, are.entrancesCount, 104, (rd) => {
		const name = rd.readRTrimString(32);
		const pos = { x: rd.readWordSigned(), y: rd.readWordSigned() };
		const face = rd.readWord();
		return { name, pos, face, ignoredGarbage: rd.read(66) };
	});

	// Ground/container items (Interface::ReadItem, Interface.cpp:3229) — 20 B.
	const items = section(are.itemsOffset, are.itemsCount, 20, (rd) => {
		const resref = rd.readResRef();
		const expired = rd.readWord();
		const usages = [rd.readWord(), rd.readWord(), rd.readWord()];
		const flags = rd.readDword();
		return { resref, expired, usages, flags };
	});

	// Area animations (GetAreaAnimation, AREImporter.cpp:1184) — 76 B.
	const animations = section(are.animationOffset, are.animationCount, 76, (rd) => {
		const name = rd.readRTrimString(32);
		const pos = { x: rd.readWordSigned(), y: rd.readWordSigned() };
		const appearance = rd.readDword();
		const bamResRef = rd.readResRef();
		const sequence = rd.readWord();
		const frame = rd.readWord();
		const originalFlags = rd.readDword();
		// AREImporter.cpp:1215–1222 — PST remaps the map-animation bits on load.
		const flags = hasFeature(GFFlags.AUTOMAP_INI) ? adjustPstFlags(originalFlags) : originalFlags;
		const height = rd.readWordSigned();
		const transparency = rd.readWord();
		const startFrameRange = rd.readWord();
		const startChance = rd.readByte();
		const skipCycle = rd.readByte();
		const paletteRef = rd.readResRef();
		const unknown48 = rd.readDword();
		return {
			name,
			pos,
			appearance,
			bamResRef,
			sequence,
			frame,
			flags,
			// only a remapped (PST) record needs the raw bits kept for the resave merge
			...(flags !== originalFlags ? { originalFlags } : {}),
			height,
			transparency,
			startFrameRange,
			startChance,
			skipCycle,
			paletteRef,
			unknown48,
		};
	});

	// Ambients (GetAmbient, AREImporter.cpp:1225) — 212 B.
	const ambients = section(are.ambientOffset, are.ambientCount, 212, (rd) => {
		const name = rd.readRTrimString(32);
		const origin = { x: rd.readWordSigned(), y: rd.readWordSigned() };
		const radius = rd.readWord();
		rd.seek(rd.Pos + 2, GEM_STREAM_START); // alignment padding
		const pitchVariance = rd.readDword();
		const gainVariance = rd.readWord();
		const gain = rd.readWord();
		const sounds = [];
		for (let s = 0; s < MAX_RESCOUNT; s++) sounds.push(rd.readResRef());
		const soundCount = rd.readWord();
		rd.seek(rd.Pos + 2, GEM_STREAM_START);
		// AREImporter.cpp:1245,1247 — `ambient->interval = interval * 1000` in `tick_t`
		// (32-bit): the product wraps before it is stored, so 4294968 ms becomes 704, not
		// 4294968000 (SCENE23-F4). Math.imul gives that low 32 bits.
		const interval = Math.imul(rd.readDword(), 1000) >>> 0; // ms in the engine
		const intervalVariance = Math.imul(rd.readDword(), 1000) >>> 0;
		const appearance = rd.readDword(); // schedule bits
		const flags = rd.readDword();
		rd.seek(rd.Pos + 64, GEM_STREAM_START); // reserved
		sounds.length = Math.min(soundCount, MAX_RESCOUNT);
		return {
			name,
			origin,
			radius,
			pitchVariance,
			gainVariance,
			gain,
			sounds,
			interval,
			intervalVariance,
			appearance,
			flags,
		};
	});

	// Automap notes (GetAutomapNotes, AREImporter.cpp:1262–1316). PST's coordinates stay in
	// small-map space and its text stays raw here: both conversions need the live map.
	const readPstNote = (rd) => {
		const px = rd.readDword(); // :1297–1300, two plain dwords; readPoint is 16-bit
		const py = rd.readDword();
		const text = rd.read(PST_NOTE_TEXT);
		const zero = text.indexOf(0); // StringView(bytes) stops at the terminator (:1311)
		return {
			smallPoint: { x: px, y: py },
			text: zero < 0 ? text : text.subarray(0, zero),
			readonly: rd.readDword() !== 0,
			unknowns: [rd.readDword(), rd.readDword(), rd.readDword(), rd.readDword(), rd.readDword()],
		};
	};
	const readNote = (rd) => {
		const point = { x: rd.readWordSigned(), y: rd.readWordSigned() };
		const strref = rd.readDword();
		const location = rd.readWord(); // 0=external (TOH/TOT), 1=internal (TLK)
		const color = rd.readWord();
		rd.seek(rd.Pos + 40, GEM_STREAM_START); // bg2 note ID + reserved
		return { point, strref, location, color };
	};
	const notes = hasPstMapNotes(hasFeature)
		? section(are.noteOffset, are.noteCount, PST_NOTE_SIZE, readPstNote)
		: section(are.noteOffset, are.noteCount, NOTE_SIZE, readNote);

	// AREImporter.cpp:1581–1593: area locals occupy 84 bytes, including
	// the 40-byte tail. Defaults from var.var belong to the Game layer.
	const variables = section(are.variablesOffset, are.variablesCount, ARE_VARIABLE_SIZE, (rd) => {
		const name = rd.readRTrimString(32);
		rd.seek(rd.Pos + 8, GEM_STREAM_START); // type + resreftype
		const value = rd.readDword();
		rd.seek(rd.Pos + 40, GEM_STREAM_START);
		return { name, value };
	});

	// GetTrap (AREImporter.cpp:1350–1385). A bad payload invalidates only its trap.
	if (
		are.trapCount &&
		(are.trapOffset < 0xcc || are.trapOffset + are.trapCount * ARE_TRAP_SIZE > bytes.length)
	)
		throw new BinaryFormatError("ARE projectile trap table is outside the file", {
			file: are.name,
		});
	const traps = section(are.trapOffset ?? 0, are.trapCount ?? 0, ARE_TRAP_SIZE, (rd) => {
		const resref = rd.readResRef();
		const effectOffset = rd.readDword();
		const effectSize = rd.readWord();
		// AREImporter.cpp:1366–1370: a trap size that isn't a whole number of
		// 0x108 effect records logs an ERROR and drops the trap (return false).
		const trapEffectCount = Math.trunc(effectSize / CRE_EFFECT_V2_SIZE);
		if (trapEffectCount * CRE_EFFECT_V2_SIZE !== effectSize) {
			Log(
				LogLevel.ERROR,
				"AREImporter",
				"TrapEffectSize in game: {} != {}. Clearing it",
				effectSize,
				trapEffectCount * CRE_EFFECT_V2_SIZE,
			);
			return null;
		}
		if (effectSize && (effectOffset < 0xcc || effectOffset + effectSize > bytes.length))
			return null;
		const projectileId = rd.readWord();
		const frequency = rd.readWord();
		const duration = rd.readWord();
		const pos = { x: rd.readWordSigned(), y: rd.readWordSigned() };
		const z = rd.readWord();
		const targetType = rd.readByte();
		const owner = rd.readByte();
		const effects = [];
		for (
			let offset = effectOffset;
			offset < effectOffset + effectSize;
			offset += CRE_EFFECT_V2_SIZE
		)
			effects.push(bytes.slice(offset, offset + CRE_EFFECT_V2_SIZE));
		return { resref, projectileId, frequency, duration, pos, z, targetType, owner, effects };
	}).filter(Boolean);

	// Song header block at SongHeader: 10 indices + day/night main ambients.
	let songs = null;
	if (are.songHeader !== 0) {
		r.seek(are.songHeader, GEM_STREAM_START);
		const songList = [];
		for (let s = 0; s < MAX_RESCOUNT; s++) songList.push(r.readDword());
		const mainAmbients = () => ({
			ambient1: r.readResRef(),
			ambient2: r.readResRef(),
			volume: r.readDword(),
		});
		songs = {
			songList,
			dayAmbients: mainAmbients(),
			nightAmbients: mainAmbients(),
			reverbID: r.readDword(), // :1518–1521 — at SongHeader+80; 0 = NO_REVERB
		};
	}

	// Rest encounter header at RestHeader (GetRestHeader, AREImporter.cpp:522).
	let restHeader = null;
	if (are.restHeader !== 0) {
		r.seek(are.restHeader + 32, GEM_STREAM_START); // skip the name (:1525)
		const strrefs = [];
		for (let s = 0; s < MAX_RESCOUNT; s++) strrefs.push(r.readDword());
		const creatureRefs = [];
		for (let c = 0; c < MAX_RESCOUNT; c++) creatureRefs.push(r.readResRef());
		restHeader = {
			strrefs,
			creatureRefs,
			// AREImporter.cpp:535–537 — CreatureNum is clamped to MAX_RESCOUNT.
			creatureNum: Math.min(r.readWord(), MAX_RESCOUNT),
			difficulty: r.readWord(),
			duration: r.readDword(),
			randomWalkDistance: r.readWord(),
			followDistance: r.readWord(),
			maximum: r.readWord(),
			enabled: r.readWord(),
			dayChance: r.readWord(),
			nightChance: r.readWord(),
		};
	}

	// Tiled objects (GetTile, AREImporter.cpp:1406–1428) — 104-byte (0x68) disc records:
	// name 32, tileset 8, flags dword, openIndex dword, openCount word, closedCount word,
	// closedIndex dword, 48 reserved (NI TiledObject.java:120–128 agrees). GemRB's own
	// PutTiles writer emits 108-byte records (all-dword split) — an upstream writer/reader
	// asymmetry; the writer side keeps PutTiles' 0x6c layout below.
	const tiles = section(are.tileOffset, are.tileCount, 0x68, (rd) => {
		const name = rd.readRTrimString(32);
		const tileset = rd.readResRef();
		const flags = rd.readDword();
		const openIndex = rd.readDword(); // :1416 dword ("PrimarySearchSquareStart")
		const openCount = rd.readWord(); // :1417 word
		const closedCount = rd.readWord(); // :1418 word
		const closedIndex = rd.readDword(); // :1419 dword
		rd.seek(rd.Pos + 48, GEM_STREAM_START); // 12 reserved dwords, :1422
		return { name, tileset, flags, openIndex, openCount, closedCount, closedIndex };
	});

	return {
		vertices,
		actors,
		infoPoints,
		containers,
		doors,
		spawns,
		entrances,
		items,
		animations,
		ambients,
		notes,
		traps,
		variables,
		tiles,
		// AREImporter.cpp:1621–1624. AreaMap clips these bytes to its fog dimensions.
		exploredBitmap: bytes.slice(
			are.exploredBitmapOffset,
			are.exploredBitmapOffset + are.exploredBitmapSize,
		),
		songs,
		restHeader,
	};
}

/**
 * Embedded CRE blob for one decoded actor stub (null when the CRE is
 * loaded from its own resource instead). SliceStream semantics: absolute.
 * @param {Uint8Array} bytes
 * @param {ReturnType<typeof parseAreEntities>["actors"][number]} actor
 */
export function actorCreBytes(bytes, actor) {
	if (!actor.embedded) return null;
	return bytes.subarray(actor.creOffset, actor.creOffset + actor.creSize);
}

// ARE writer — the mirror of parseAre/parseAreEntities (PutArea, AREImporter.cpp:1655–2614).
// Round-tripping decoded entities is what lets the savegame exporter re-emit ARE files and what
// makes the entity decoder testable against a synthetic fixture. Original layout quirks (garbage
// fields, max-corner bboxes, dword enums) are re-encoded exactly.
//
// Both formats upstream writes are supported: `AREAV1.0` (BG/PST) and the V9.1/IWD2 body, whose
// header is 16 bytes longer and whose actor-stub tail and door flags differ (:1690, :1825–1830,
// :2272–2280, :1893–1896). Tiles, notes, variables, doors, traps, ambients, songs, the rest
// header and the explored bitmap are all written; the two tile *index* fields stay 0 exactly as
// PutTiles writes them (:2493–2506). Every section the reader decodes is written back, so
// decode(encode(x)) == x holds for the fields the port models.
// SPDX-License-Identifier: GPL-2.0-or-later

/** Max-corner bbox → the stored (x, y, maxX, maxY) region form. */
const region = (w, bbox) => {
	w.i16(bbox.x)
		.i16(bbox.y)
		.i16(bbox.x + bbox.w)
		.i16(bbox.y + bbox.h);
};

/**
 * Serialize an ARE (V1.0 or V9.1 — see the class comment; `version` picks the body).
 *
 * @param {object} input
 * @param {string} [input.name] logical resource name
 * @param {string} input.wedResRef
 * @param {number} [input.areaFlags]
 * @param {number} [input.areaType] MapEnv bitmask
 * @param {number} [input.rainProbability]
 * @param {number} [input.snowProbability]
 * @param {number} [input.fogProbability]
 * @param {number} [input.lightningProbability]
 * @param {string} [input.scriptName]
 * @param {string} [input.dream1]
 * @param {string} [input.dream2]
 * @param {object} input.entities sections as produced by parseAreEntities.
 *   Supply an `embeddedCre` Uint8Array on each actor whose CRE travels in
 *   the area file. Its offset and size are generated by this writer.
 * @returns {Uint8Array}
 */
export function serializeAre(input) {
	const e = input.entities;
	// GetInfoPoint's INFOPOINT_DIALOGS tail (AREImporter.cpp:2149–2160) exists only for games that
	// set the feature (PST, BG2:EE); the caller passes it in (top-level or under entities).
	const writeInfopointDialogs =
		input.hasInfopointDialogs === true || e.hasInfopointDialogs === true;
	// PutInfoPoint's IWD2 tail (AREImporter.cpp:2150–2153): the game writes the AlternatePoint
	// back as two dwords plus 28 reserved bytes instead of the 36-byte fill. Note what upstream
	// does NOT do: the reader skips 26 bytes there (:594–597) while the writer emits 28, so an
	// iwd area's INFOPOINT_DIALOGS tail would sit two bytes early — no iwd game sets that
	// feature, and the port reproduces both halves rather than reconciling them.
	const writeIwd2InfoPoint = input.hasIwd2Scriptname === true || e.hasIwd2Scriptname === true;
	// PutDoors' linkedInfo variant is AUTOMAP_INI-only on the writer side
	// (AREImporter.cpp:885–891 — the reader also admits V9_1, the writer does not).
	const writeAutomapIni = input.hasAutomapIni === true;
	const writePstNotes = input.hasPstMapNotes === true;
	const areVersion = input.version === ARE_V9_1 ? ARE_V9_1 : ARE_V1_0;
	const traps = e.traps ?? [];
	for (const [k, arr] of Object.entries({
		actors: e.actors,
		infoPoints: e.infoPoints,
		spawns: e.spawns,
		entrances: e.entrances,
		containers: e.containers,
		doors: e.doors,
		items: e.items,
		animations: e.animations,
		ambients: e.ambients,
		notes: e.notes,
		variables: e.variables,
	})) {
		if (!Array.isArray(arr)) throw new BinaryFormatError(`entities.${k} missing`);
	}
	if (e.vertices.some((v) => !Number.isInteger(v.x) || !Number.isInteger(v.y))) {
		throw new BinaryFormatError("vertex pool must be integer points");
	}

	// Layout: header (0x11c, incl. 56 B reserved tail), then sections in
	// order; section offsets computed here and patched into the header after.
	// AREImporter.cpp:1690 — `headersize = static_cast<int>(map->version) + 0x11c`:
	// AREVersion::V9_1 is 16, so an IWD2 header carries 16 extra bytes (the OrigAreaDifficulty
	// dword + 12 fill, PutHeader :1825–1830) and every section moves down by them.
	const writeV91 = areVersion === ARE_V9_1;
	const HEADER = 0x11c + (writeV91 ? 16 : 0);
	const off = {};
	let p = HEADER;
	const place = (size) => {
		const at = p;
		p += size;
		return at;
	};
	// GemRB writes the embedded CREs together before the actor stubs
	// (AREImporter.cpp:2208–2224). Absolute offsets make the remaining
	// section order independent of GemRB's save writer.
	const creOffset = p;
	for (const actor of e.actors) {
		if (actor.embedded && !actor.embeddedCre?.length) {
			throw new BinaryFormatError(`Embedded ARE actor ${actor.name} has no CRE bytes`);
		}
		p += actor.embeddedCre?.length ?? 0;
	}
	off.actor = place(e.actors.length * 272);
	off.infoPoint = place(e.infoPoints.length * 0xc4);
	off.spawn = place(e.spawns.length * 0xc8);
	off.entrance = place(e.entrances.length * 104);
	off.container = place(e.containers.length * 0xc0);
	off.item = place(e.items.length * 20);
	off.vertex = place(e.vertices.length * 4);
	off.ambient = place(e.ambients.length * 212);
	off.variable = place(e.variables.length * ARE_VARIABLE_SIZE);
	const exploredBitmap = e.exploredBitmap ?? new Uint8Array();
	off.explored = place(exploredBitmap.length);
	// PutEffects (AREImporter.cpp:2413–2443) / PutTraps (AREImporter.cpp:2445–2485).
	const trapEffects = traps.map(({ effects }) => {
		const size = effects.length * CRE_EFFECT_V2_SIZE;
		if (size > 0xffff || effects.some((effect) => effect.length !== CRE_EFFECT_V2_SIZE))
			throw new BinaryFormatError("Invalid ARE projectile trap effect payload");
		return { offset: place(size), size };
	});
	off.trap = place(traps.length * ARE_TRAP_SIZE);
	off.doors = place(e.doors.length * 0xc8);
	off.anim = place(e.animations.length * 76);
	off.tiles = place((e.tiles?.length ?? 0) * 0x6c);
	// SongHeader is ALWAYS the header size (AREImporter.cpp:1689); the block is
	// SongList*4 + 0x68 = 144 B (PutMapAmbients :2520–2536: ambients + reverb + 60 fill)
	off.song = place(144);
	// RestHeader block is 0xe4 = 228 B and always exists — `RestHeader = headersize;
	// headersize += 0xe4` runs unconditionally (AREImporter.cpp:1696–1697), and PutHeader
	// writes that offset without a count test (:1867–1868; wave-14 S3-04).
	off.rest = place(228);
	off.note = place(e.notes.length * (writePstNotes ? PST_NOTE_SIZE : NOTE_SIZE)); // :1796

	const w = new ByteWriter();
	w.bytes(new TextEncoder().encode(areVersion));
	fixed(w, input.wedResRef ?? "", 8);
	w.u32(input.lastSave ?? 0);
	w.u32(input.areaFlags ?? 0);
	w.pad(0x48 - w.size); // BG1 link fields: zeros
	w.u16(input.areaType ?? 0);
	w.u16(input.rainProbability ?? 0);
	w.u16(input.snowProbability ?? 0);
	w.u16(input.fogProbability ?? 0);
	w.u16(input.lightningProbability ?? 0);
	w.u16(0); // wind speed
	if (w.size !== 0x54) throw new Error(`header cursor drift at ${w.size}`);
	if (writeV91) {
		// PutHeader :1825–1830 — iwd2's OrigAreaDifficulty then 12 reserved bytes.
		w.u32(input.origAreaDiff ?? 0);
		w.pad(12); // WriteFilling(12), PutHeader :1830
	}
	// empty sections write offset 0 (PutHeader: `Count ? Offset : 0`)
	w.u32(e.actors.length ? off.actor : 0).u16(e.actors.length);
	// InfoPointsOffset/EntrancesOffset/VerticesOffset are written unconditionally
	// (PutHeader :1830,1832,1838) — unlike the counts that precede/follow them (:1828,1829).
	// The written EntrancesOffset is still the computed value, and CalculateHeaderSize
	// computes it as `EntrancesCount ? headersize : 0` (:1786–1788), so an area without
	// entrances stores 0 there (wave-15 W15-15).
	w.u16(e.infoPoints.length).u32(off.infoPoint);
	w.u32(e.spawns.length ? off.spawn : 0).u32(e.spawns.length);
	w.u32(e.entrances.length ? off.entrance : 0).u32(e.entrances.length);
	w.u32(e.containers.length ? off.container : 0).u16(e.containers.length);
	w.u16(e.items.length).u32(e.items.length ? off.item : 0);
	w.u32(off.vertex).u16(e.vertices.length);
	w.u16(e.ambients.length).u32(e.ambients.length ? off.ambient : 0);
	w.u32(e.variables.length ? off.variable : 0).u32(e.variables.length);
	w.u32(0); // unused TiledObjectFlagCount/Offset (reader consumes one dword)
	fixed(w, input.scriptName ?? "", 8);
	w.u32(exploredBitmap.length).u32(off.explored); // AREImporter.cpp:1858–1859
	w.u32(e.doors.length).u32(e.doors.length ? off.doors : 0); // doors
	w.u32(e.animations.length).u32(e.animations.length ? off.anim : 0);
	// TileCount/TileOffset — Count ? Offset : 0 (PutHeader :1865–1866)
	w.u32(e.tiles?.length ?? 0).u32(e.tiles?.length ? off.tiles : 0);
	w.u32(off.song).u32(off.rest); // SongHeader/RestHeader always written (:1867–1868)
	// PST's automap fill: an extra 0xffffffff dword *before* the note table, which shrinks the
	// reserved tail to 52 bytes (:1869–1874). Only games with the feature carry it — without one
	// the notes follow RestHeader directly, so writing it unconditionally would shift them.
	// Without it a PST area cannot round-trip (wave-14 S3-03).
	if (writePstNotes) w.u32(0xffffffff);
	w.u32(e.notes.length ? off.note : 0).u32(e.notes.length);
	w.u32(traps.length ? off.trap : 0).u32(traps.length);
	fixed(w, input.dream1 ?? "", 8);
	fixed(w, input.dream2 ?? "", 8);
	w.pad(HEADER - w.size); // 56 B reserved tail → sections start at HEADER
	if (w.size !== HEADER) throw new Error(`header is ${w.size}, expected ${HEADER}`);
	/** @param {string} name @param {number} expected */
	const at = (name, expected) => {
		if (w.size !== expected) {
			throw new Error(`section ${name}: writer at ${w.size}, layout says ${expected}`);
		}
	};

	at("embedded creatures", creOffset);
	for (const actor of e.actors) {
		if (actor.embeddedCre) w.bytes(actor.embeddedCre);
	}
	at("actors", off.actor);
	let nextCre = creOffset;
	for (const a of e.actors) {
		const creSize = a.embeddedCre?.length ?? 0;
		fixed(w, a.name, 32);
		w.i16(a.pos.x).i16(a.pos.y).i16(a.destination.x).i16(a.destination.y);
		w.u32(creSize ? a.flags & ~AF_CRE_NOT_LOADED : a.flags).u16(a.spawned);
		w.u8(a.maybeStar ? a.maybeStar.charCodeAt(0) : 0);
		// "actor animation" dword (AREImporter.cpp:1041): GemRB ignores it
		// ("unused", AREImporter.cpp:1066), but the parser keeps it, so the
		// writer must echo it for exact round-trips.
		w.u8(a.difficultyMargin ?? 0).u32(a.animationID ?? 0);
		w.u32(a.orientation).u32(a.removalTime).u16(a.maxDistance).pad(2);
		w.u32(a.schedule).u32(a.talkCount);
		w.resRef(a.dialog);
		for (const slot of ["override", "general", "class", "race", "default", "specifics"]) {
			w.resRef(a.scripts[slot] ?? "");
		}
		w.resRef(a.creResRef)
			.u32(creSize ? nextCre : a.creOffset)
			.u32(creSize || a.creSize);
		nextCre += creSize;
		if (writeV91) {
			// AREImporter.cpp:2272–2276 — iwd2 writes the area script then 120 reserved bytes,
			// in the slot that is the alternate name elsewhere (:2277–2280).
			w.resRef(a.areaScript ?? "");
			w.pad(120);
		} else {
			fixed(w, a.altName ?? "", 32);
			w.pad(96);
		}
	}
	at("infoPoints", off.infoPoint);
	for (const ip of e.infoPoints) {
		fixed(w, ip.name, 32);
		w.u16(ip.type);
		region(w, ip.bbox);
		w.u16(ip.vertexCount)
			.u32(ip.firstVertex)
			.u32(ip.triggerValue ?? 0);
		w.u32(ip.cursor ?? 0);
		w.resRef(ip.destination ?? "");
		fixed(w, ip.entrance ?? "", 32); // EntranceName is varchar32
		w.u32(ip.flags ?? 0).u32(ip.overheadText ?? 0);
		w.u16(ip.trapDetectionDifficulty ?? 0).u16(ip.trapRemovalDifficulty ?? 0);
		w.u16(ip.trapped ?? 0).u16(ip.trapDetected ?? 0);
		w.i16(ip.infoLaunchPoint?.x ?? 0).i16(ip.infoLaunchPoint?.y ?? 0);
		w.resRef(ip.keyResRef ?? "").resRef(ip.script ?? "");
		w.i16(ip.usePoint?.x ?? 0).i16(ip.usePoint?.y ?? 0);
		// PutRegions (AREImporter.cpp:2149–2163): WriteFilling(36) FIRST, then with
		// INFOPOINT_DIALOGS the wav/talkPos/dialogName/dialog fields, else WriteFilling(24).
		if (writeIwd2InfoPoint) {
			w.u32(ip.altPoint?.x ?? 0)
				.u32(ip.altPoint?.y ?? 0)
				.pad(28);
		} else {
			w.pad(36);
		}
		if (writeInfopointDialogs) {
			w.resRef(ip.enterWav ?? "")
				.i16(ip.talkPos?.x ?? 0)
				.i16(ip.talkPos?.y ?? 0)
				.u32(ip.dialogName ?? 0xffffffff) // ieStrRef(-1)
				.resRef(ip.dialog ?? "");
		} else {
			w.pad(24);
		}
	}
	at("spawns", off.spawn);
	for (const s of e.spawns) {
		fixed(w, s.name, 32);
		w.i16(s.pos.x).i16(s.pos.y);
		for (let i = 0; i < MAX_RESCOUNT; i++) w.resRef(s.creatures[i] ?? "");
		w.u16(s.creatures.length).u16(s.difficulty ?? 0);
		w.u16(s.frequency ?? 1).u16(s.method ?? 0);
		w.u32(s.spawnDuration ?? 0);
		w.u16(s.randomWalkDistance ?? 0).u16(s.otherWalkDistance ?? 0);
		w.u16(s.maximum ?? 0).u16(s.enabled ?? 0);
		w.u32(s.appearance ?? 0)
			.u16(s.dayChance ?? 0)
			.u16(s.nightChance ?? 0);
		w.pad(56);
	}
	at("entrances", off.entrance);
	for (const en of e.entrances) {
		fixed(w, en.name, 32);
		w.i16(en.pos.x)
			.i16(en.pos.y)
			.u16(en.face ?? 0);
		const g = en.ignoredGarbage ?? new Uint8Array(66);
		if (g.length !== 66) throw new BinaryFormatError("entrance garbage must be 66 B");
		w.bytes(g);
	}
	at("containers", off.container);
	for (const c of e.containers) {
		fixed(w, c.name, 32);
		w.i16(c.pos.x).i16(c.pos.y);
		w.u16(c.type).u16(c.lockDifficulty ?? 0);
		w.u32(c.flags ?? 0);
		w.u16(c.trapDetectionDifficulty ?? 0).u16(c.trapRemovalDifficulty ?? 0);
		w.u16(c.trapped ?? 0).u16(c.trapDetected ?? 0);
		w.i16(c.launchPos?.x ?? 0).i16(c.launchPos?.y ?? 0);
		region(w, c.bbox);
		w.u32(c.itemIndex ?? 0).u32(c.itemCount ?? 0);
		w.resRef(c.script ?? "");
		w.u32(c.firstIndex ?? 0)
			.u16(c.vertexCount ?? 0)
			.u16(c.triggerRange ?? 0);
		w.pad(32); // owner name: unused
		w.resRef(c.keyResRef ?? "");
		w.pad(4); // break difficulty: unused
		w.u32(c.openFailureText ?? 0);
		w.pad(56);
	}
	at("items", off.item);
	for (const it of e.items) {
		w.resRef(it.resref);
		w.u16(it.expired ?? 0);
		for (const u of it.usages ?? [0, 0, 0]) w.u16(u);
		w.u32(it.flags ?? 0);
	}
	at("vertices", off.vertex);
	for (const v of e.vertices) w.i16(v.x).i16(v.y);
	at("ambients", off.ambient);
	for (const a of e.ambients) {
		fixed(w, a.name, 32);
		w.i16(a.origin.x)
			.i16(a.origin.y)
			.u16(a.radius ?? 0)
			.pad(2);
		w.u32(a.pitchVariance ?? 0)
			.u16(a.gainVariance ?? 0)
			.u16(a.gain ?? 0);
		for (let i = 0; i < MAX_RESCOUNT; i++) w.resRef(a.sounds[i] ?? "");
		w.u16(Math.min(a.sounds.length, MAX_RESCOUNT)).pad(2);
		w.u32(Math.round((a.interval ?? 0) / 1000));
		w.u32(Math.round((a.intervalVariance ?? 0) / 1000));
		w.u32(a.appearance ?? 0).u32(a.flags ?? 0);
		w.pad(64);
	}
	at("variables", off.variable);
	for (const v of e.variables) {
		fixed(w, v.name, 32);
		w.pad(8)
			.u32(v.value ?? 0)
			.pad(40); // AREImporter.cpp:2328–2337
	}
	at("explored", off.explored);
	w.bytes(exploredBitmap); // AREImporter.cpp:2489–2490
	for (const [i, { effects }] of traps.entries()) {
		at("projectile trap effects", trapEffects[i].offset);
		for (const effect of effects) w.bytes(effect);
	}
	at("projectile traps", off.trap);
	for (const [i, trap] of traps.entries()) {
		const { offset, size } = trapEffects[i];
		w.resRef(trap.resref).u32(offset).u16(size).u16(trap.projectileId);
		w.u16(trap.frequency).u16(trap.duration).i16(trap.pos.x).i16(trap.pos.y);
		w.u16(trap.z).u8(trap.targetType).u8(trap.owner);
	}
	at("doors", off.doors);
	for (const d of e.doors) {
		// 0xC8 record, the exact mirror of GetDoor (AREImporter.cpp:802–993).
		fixed(w, d.longName ?? "", 32); // ieVariable longName
		// AREImporter.cpp:1893–1896 — a V9.1 door stores iwd2's bit meanings.
		w.resRef(d.shortName ?? "").u32(
			(writeV91 ? fixIwd2DoorFlags(d.flags >>> 0, true) : (d.flags ?? 0)) >>> 0,
		);
		w.u32(d.openFirstVertex ?? 0)
			.u16(d.openVerticesCount ?? 0)
			.u16(d.closedVerticesCount ?? 0)
			.u32(d.closedFirstVertex ?? 0);
		region(w, d.openedBBox ?? { x: 0, y: 0, w: 0, h: 0 });
		region(w, d.closedBBox ?? { x: 0, y: 0, w: 0, h: 0 });
		w.u32(d.openFirstImpeded ?? 0)
			.u16(d.openImpededCount ?? 0)
			.u16(d.closedImpededCount ?? 0)
			.u32(d.closedFirstImpeded ?? 0);
		w.u16(d.hp ?? 0).u16(d.ac ?? 0);
		w.resRef(d.openSound ?? "").resRef(d.closeSound ?? "");
		w.u32(d.cursor ?? 0);
		w.u16(d.trapDetectionDifficulty ?? 0)
			.u16(d.trapRemovalDifficulty ?? 0)
			.u16(d.trapped ?? 0)
			.u16(d.trapDetected ?? 0);
		w.i16(d.trapLaunch?.x ?? 0).i16(d.trapLaunch?.y ?? 0);
		w.resRef(d.keyResRef ?? "").resRef(d.script ?? "");
		w.u32(d.discoveryDifficulty ?? 0).u32(d.lockDifficulty ?? 0);
		w.i16(d.toOpen?.[0]?.x ?? 0)
			.i16(d.toOpen?.[0]?.y ?? 0)
			.i16(d.toOpen?.[1]?.x ?? 0)
			.i16(d.toOpen?.[1]?.y ?? 0);
		w.u32(d.openFailureText ?? 0);
		if (writeAutomapIni) {
			fixed(w, d.linkedInfo ?? "", 24); // WriteString(_, 24), PutDoors :886
			w.u32(d.nameStrRef ?? 0);
			w.resRef(d.dialog ?? "");
			w.pad(8); // AUTOMAP_INI tail, PutDoors :892
		} else {
			fixed(w, d.linkedInfo ?? "", 32); // WriteVariable, PutDoors :887–888
			w.u32(d.nameStrRef ?? 0);
			w.resRef(d.dialog ?? "");
		}
	}
	at("animations", off.anim);
	for (const an of e.animations) {
		fixed(w, an.name, 32);
		w.i16(an.pos.x).i16(an.pos.y);
		w.u32(an.appearance ?? 0);
		w.resRef(an.bamResRef);
		w.u16(an.sequence ?? 0)
			.u16(an.frame ?? 0)
			.u32(an.flags ?? 0);
		w.i16(an.height ?? 0)
			.u16(an.transparency ?? 0)
			.u16(an.startFrameRange ?? 0);
		w.u8(an.startChance ?? 0).u8(an.skipCycle ?? 0);
		w.resRef(an.paletteRef ?? "").u32(an.unknown48 ?? 0);
	}
	at("tiles", off.tiles);
	for (const t of e.tiles ?? []) {
		// PutTiles (AREImporter.cpp:2493–2507) — 0x6c/108-byte tile object (upstream's
		// all-dword writer layout; the disc/reader stride is 0x68, see the reader above).
		fixed(w, t.name ?? "", 32); // WriteVariable: 32-byte name
		w.resRef(t.tileset ?? "");
		// WriteDword(flags), WriteDword(openCount), WriteDword(0), WriteDword(closedCount),
		// WriteDword(0) — "can't write tiles, otherwise now we should write a tile index"
		// (:2496–2502). The index fields are dropped, not relocated.
		w.u32(t.flags ?? 0)
			.u32(t.openCount ?? 0)
			.u32(0);
		w.u32(t.closedCount ?? 0).u32(0);
		w.pad(48);
	}
	at("songs", off.song);
	// PutArea songs (AREImporter.cpp:2566–2569) then PutMapAmbients (:2520–2536): song list,
	// day/night ambients, reverb dword (0 when invalid), 60 B fill — always written. A missing
	// entry is 0: `std::array<ieDword, MAX_RESCOUNT> SongList {}` is zero-initialised
	// (Map.h:470); the old 0xffffffff filler invented a value (wave-16 W16-S2-03).
	{
		const songs = e.songs ?? {};
		for (let i = 0; i < MAX_RESCOUNT; i++) w.u32(songs.songList?.[i] ?? 0);
		for (const amb of [songs.dayAmbients, songs.nightAmbients]) {
			w.resRef(amb?.ambient1 ?? "")
				.resRef(amb?.ambient2 ?? "")
				.u32(amb?.volume ?? 0);
		}
		w.u32(songs.reverbID && songs.reverbID !== EFX_PROFILE_REVERB_INVALID ? songs.reverbID : 0);
		w.pad(60); // "lots of empty crap (15x4)"
	}
	at("restHeader", off.rest);
	// PutRestHeader always writes the 0xe4 block (:2538–2566); with no rest header the bytes
	// are the zero/0xffffffff defaults a fresh area carries.
	if (!e.restHeader) w.pad(228);
	if (e.restHeader) {
		w.pad(32); // empty label — "skip the name" on load (:1525, :2540)
		for (let i = 0; i < MAX_RESCOUNT; i++) w.u32(e.restHeader.strrefs[i] ?? 0xffffffff);
		for (let i = 0; i < MAX_RESCOUNT; i++) w.resRef(e.restHeader.creatureRefs[i] ?? "");
		w.u16(e.restHeader.creatureNum ?? 0).u16(e.restHeader.difficulty ?? 0);
		w.u32(e.restHeader.duration ?? 0);
		w.u16(e.restHeader.randomWalkDistance ?? 0).u16(e.restHeader.followDistance ?? 0);
		w.u16(e.restHeader.maximum ?? 0).u16(e.restHeader.enabled ?? 0);
		w.u16(e.restHeader.dayChance ?? 0).u16(e.restHeader.nightChance ?? 0);
		w.pad(56); // reserved
	}
	at("notes", off.note);
	for (const n of e.notes) {
		if (writePstNotes) {
			// PutMapnotes' PST arm (:2376–2399): at most 500 bytes of text, zero padded
			const text = n.text.subarray(0, PST_NOTE_TEXT);
			w.u32(n.smallPoint.x).u32(n.smallPoint.y);
			w.bytes(text).pad(PST_NOTE_TEXT - text.length);
			w.u32(n.readonly ? 1 : 0);
			for (const unknown of n.unknowns) w.u32(unknown);
			continue;
		}
		w.i16(n.point.x)
			.i16(n.point.y)
			.u32(n.strref ?? 0);
		w.u16(n.location ?? 0).u16(n.color ?? 0);
		w.u32(n.id ?? 0).pad(36); // PutMapnotes writes 11 + i here (AREImporter.cpp:2401–2405)
	}
	return w.build();
}
