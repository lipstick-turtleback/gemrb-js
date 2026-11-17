// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/AREImporter/AREImporter.cpp (Import/GetArea/GetActor/GetDoor/...)
// Purpose: ARE byte decode + writer (pure data; no Map/Scriptable deps to avoid cycles).
// Readiness: 100% (ported)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Phase 2 (core-mirror-gemrb): ARE decode/writer from @grb/core formats/are.js +
// are-writer.js. Kept separate from AREImporter.js (importArea mounts onto Map/
// Scriptable); AREA_TYPE lives here so Scriptable->AREA_TYPE does not cycle through
// Map. Core primitives imported transitionally; DataStream transport follows.

import { BinaryFormatError, UnsupportedFormatError } from "./../../core/errors.js";
import { BinaryReader } from "./../../core/Streams/BinaryReader.js";
import { ByteWriter, writeFixed as fixed } from "./../../core/Streams/ByteWriter.js";

// --- Phase 2 (core-mirror-gemrb): ARE byte decode + writer folded into this engine plugin ---
// Moved from @grb/core formats/are.js + are-writer.js (GemRB single-file importer
// location). parseAre/parseAreEntities/Are/AREA_TYPE + serializeAre/actorCreBytes.
// Core primitives (BinaryReader/ByteWriter/errors) imported transitionally; DataStream
// transport conversion follows. Record shape unchanged.
// ARE V1.0 / AREAV9.1 area headers ("AREAV1.0" container).
// Behavioral port of GemRB AREImporter::Import — header, section
// offsets/counts, metadata, and the entity blocks: actors, info points,
// doors, containers (with their ITEM contents) and spawns. See
// docs/engine/specs/containers.md for the container/pile semantics.
// SPDX-License-Identifier: GPL-2.0-or-later

const ARE_V1_0 = "AREAV1.0";
const ARE_V9_1 = "AREAV9.1";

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

// Door.h DOOR_* flag bit used at area load (AREImporter.cpp:827): outdoor
// areas force every door transparent. The full flag space lives with the
// Door model (sim/doors.js).
const DOOR_TRANSPARENT = 512; // <<9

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

/**
 * @param {{ name: string, bytes: Uint8Array }} resource
 * @returns {Are}
 */
export function parseAre(resource) {
	const { name, bytes } = resource;
	const reader = new BinaryReader(bytes, name);
	const version = reader.readText(8);
	if (version !== ARE_V1_0 && version !== ARE_V9_1) {
		throw new BinaryFormatError(`Unsupported ARE version ${JSON.stringify(version)}`, {
			file: name,
			offset: 0,
		});
	}
	const bigheader = version === ARE_V9_1;

	const header = { version };
	header.wedResRef = reader.readResRef();
	header.lastSave = reader.readU32(); // read to advance; unused
	header.areaFlags = reader.readU32();
	// BG1 area-connection fields are set but unused by the engine
	reader.seek(0x48);
	header.areaType = reader.readU16(); // MapEnv is an ieWord
	header.rainProbability = reader.readU16();
	header.snowProbability = reader.readU16();
	header.fogProbability = reader.readU16();
	header.lightningProbability = reader.readU16();
	reader.readU16(); // wind speed (EE repurposes for water alpha)

	if (bigheader) {
		reader.readU32(); // original area difficulty — entity filtering, phase C
		reader.seek(0x54 + 16); // AREVersion::V9_1 = 16
	}

	header.actorStubOffset = reader.readU32();
	header.actorCount = reader.readU16();
	header.infoPointsCount = reader.readU16();
	header.infoPointsOffset = reader.readU32();
	header.spawnOffset = reader.readU32();
	header.spawnCount = reader.readU32();
	header.entrancesOffset = reader.readU32();
	header.entrancesCount = reader.readU32();
	header.containersOffset = reader.readU32();
	header.containersCount = reader.readU16();
	header.itemsCount = reader.readU16();
	header.itemsOffset = reader.readU32();
	header.verticesOffset = reader.readU32();
	header.verticesCount = reader.readU16();
	header.ambientCount = reader.readU16();
	header.ambientOffset = reader.readU32();
	header.variablesOffset = reader.readU32();
	header.variablesCount = reader.readU32();
	reader.readU32(); // unused TiledObjectFlagCount/Offset
	header.scriptName = reader.readResRef();
	header.exploredBitmapSize = reader.readU32();
	header.exploredBitmapOffset = reader.readU32();
	header.doorsCount = reader.readU32();
	header.doorsOffset = reader.readU32();
	header.animationCount = reader.readU32();
	header.animationOffset = reader.readU32();
	header.tileCount = reader.readU32();
	header.tileOffset = reader.readU32();
	header.songHeader = reader.readU32();
	header.restHeader = reader.readU32();
	header.noteOffset = reader.readU32();
	header.noteCount = reader.readU32();
	header.trapOffset = reader.readU32();
	header.trapCount = reader.readU32();
	header.dream1 = reader.readResRef();
	header.dream2 = reader.readResRef();
	return new Are(name, header);
}

// --- entity sections -------------------------------------------------------
// Port of AREImporter::Get* readers. Strides verified against ar0100.are
// (actor gap 816/3=272, ip 196, entrance 104, container 192, item 20,
// anim 76 — see docs/engine/specs/are-entities.md). Raw garbage fields the
// original engine round-trips are preserved verbatim.

export const MAX_RESCOUNT = 10; // core/Map.h:122
export const ARE_VARIABLE_SIZE = 84; // AREImporter.cpp:1586–1593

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
 */
export function parseAreEntities(bytes, are) {
	const r = new BinaryReader(bytes, are.name);
	/** Shared vertex pool: polygons reference VerticesOffset + i*4. */
	const vertices = [];
	r.seek(are.verticesOffset);
	for (let i = 0; i < are.verticesCount; i++) {
		vertices.push({ x: r.readI16(), y: r.readI16() });
	}
	const polygon = (first, count) => vertices.slice(first, first + count);

	const section = (offset, count, stride, decode) => {
		const out = [];
		for (let i = 0; i < count; i++) {
			r.seek(offset + i * stride);
			out.push(decode(r, i));
		}
		return out;
	};

	// Actors (GetActor, AREImporter.cpp:1041) — sequential, stride 272.
	const actors = section(are.actorStubOffset, are.actorCount, 272, (rd) => {
		const name = rd.readFixed(32);
		const pos = { x: rd.readI16(), y: rd.readI16() };
		const destination = { x: rd.readI16(), y: rd.readI16() };
		const flags = rd.readU32();
		const spawned = rd.readU16();
		const maybeStar = String.fromCharCode(rd.readU8());
		const difficultyMargin = rd.readU8();
		const animationID = rd.readU32(); // GetActor: AREImporter.cpp:1041
		const orientation = rd.readU32();
		const removalTime = rd.readU32();
		const maxDistance = rd.readU16(); // hunting range
		rd.skip(2); // follow range, unused
		const schedule = rd.readU32();
		const talkCount = rd.readU32();
		const dialog = rd.readResRef();
		// scrlev.ids order: OVERRIDE, GENERAL, CLASS, RACE, DEFAULT, SPECIFICS
		const scripts = [];
		for (let s = 0; s < 6; s++) scripts.push(rd.readResRef());
		const creResRef = rd.readResRef();
		const creOffset = rd.readU32();
		const creSize = rd.readU32();
		const altName = rd.readFixed(32); // iwd2: SCR_AREA slot instead
		rd.skip(96); // reserved (V1.0)
		const embedded = creOffset !== 0 && (flags & AF_CRE_NOT_LOADED) === 0;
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
			embedded,
		};
	});

	// InfoPoints (GetInfoPoint, AREImporter.cpp:545) — stride 0xC4.
	const infoPoints = section(are.infoPointsOffset, are.infoPointsCount, 0xc4, (rd) => {
		const name = rd.readFixed(32);
		const type = rd.readU16();
		const bboxOrigin = { x: rd.readI16(), y: rd.readI16() };
		// ReadRegion(asPoints): size holds the max corner, not extent
		const bboxMax = { x: rd.readI16(), y: rd.readI16() };
		const vertexCount = rd.readU16();
		const firstVertex = rd.readU32();
		const triggerValue = rd.readU32(); // "named triggerValue in the IE source"
		const cursor = rd.readU32();
		const destination = rd.readResRef();
		const entrance = rd.readFixed(32);
		const flags = rd.readU32();
		const overheadText = rd.readU32();
		const trapDetectionDifficulty = rd.readU16();
		const trapRemovalDifficulty = rd.readU16();
		const trapped = rd.readU16();
		const trapDetected = rd.readU16();
		const infoLaunchPoint = { x: rd.readI16(), y: rd.readI16() };
		const keyResRef = rd.readResRef();
		const script = rd.readResRef();
		const usePoint = { x: rd.readI16(), y: rd.readI16() }; // TransitionWalkTo
		rd.skip(36); // bg2 reserved (stride-padded to 0xC4)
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
		};
	});

	// Containers (GetContainer, AREImporter.cpp:703) — stride 0xC0.
	const containers = section(are.containersOffset, are.containersCount, 0xc0, (rd) => {
		const name = rd.readFixed(32);
		const pos = { x: rd.readI16(), y: rd.readI16() };
		const type = rd.readU16();
		const lockDifficulty = rd.readU16();
		const flags = rd.readU32();
		const trapDetectionDifficulty = rd.readU16();
		const trapRemovalDifficulty = rd.readU16();
		const trapped = rd.readU16();
		const trapDetected = rd.readU16();
		const launchPos = { x: rd.readI16(), y: rd.readI16() };
		const bboxOrigin = { x: rd.readI16(), y: rd.readI16() };
		const bboxMax = { x: rd.readI16(), y: rd.readI16() };
		const itemIndex = rd.readU32();
		const itemCount = rd.readU32();
		const script = rd.readResRef();
		const firstIndex = rd.readU32();
		const vertexCount = rd.readU16();
		const triggerRange = rd.readU16(); // "weird flag", usually 0/1
		rd.skip(32); // owner's scriptname (unused)
		const keyResRef = rd.readResRef();
		rd.skip(4); // break difficulty (unused)
		const openFailureText = rd.readU32();
		rd.skip(56); // 14 reserved dwords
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
	// verticesOffset 32308. The record layout is the AUTOMAP_INI variant
	// (GemRB's feature flag is on for all BG games: 24 B linkedInfo + an
	// 8 B tail seek; the non-automap variant's 32 B ieVariable sums to the
	// same 0xC8 stride, AREImporter.cpp:879–890).
	const doors = section(are.doorsOffset, are.doorsCount, 0xc8, (rd) => {
		const longName = rd.readFixed(32); // ieVariable (scripting name)
		const shortName = rd.readResRef(); // "ID" (display name)
		let flags = rd.readU32(); // doorFlags, Door.h DOOR_*
		// AREImporter.cpp:827: outdoor areas force DOOR_TRANSPARENT (512)
		// ("actually true only for fog-of-war, excluding other actors").
		if (are.areaType & AREA_TYPE.OUTDOOR) flags |= DOOR_TRANSPARENT;
		const openFirstVertex = rd.readU32();
		const openVerticesCount = rd.readU16();
		const closedVerticesCount = rd.readU16();
		const closedFirstVertex = rd.readU32();
		// ReadRegion(asPoints): the second corner is absolute (cf. info points).
		const openedBBox = { x: rd.readI16(), y: rd.readI16() };
		openedBBox.w = rd.readI16() - openedBBox.x;
		openedBBox.h = rd.readI16() - openedBBox.y;
		const closedBBox = { x: rd.readI16(), y: rd.readI16() };
		closedBBox.w = rd.readI16() - closedBBox.x;
		closedBBox.h = rd.readI16() - closedBBox.y;
		const openFirstImpeded = rd.readU32();
		const openImpededCount = rd.readU16();
		const closedImpededCount = rd.readU16();
		const closedFirstImpeded = rd.readU32();
		const hp = rd.readU16();
		const ac = rd.readU16();
		const openSound = rd.readResRef(); // openResRef (empty ⇒ default sound, unported)
		const closeSound = rd.readResRef();
		const cursor = rd.readU32();
		const trapDetectionDifficulty = rd.readU16();
		const trapRemovalDifficulty = rd.readU16();
		const trapped = rd.readU16();
		const trapDetected = rd.readU16();
		const trapLaunch = { x: rd.readI16(), y: rd.readI16() };
		const keyResRef = rd.readResRef();
		const script = rd.readResRef(); // script0
		const discoveryDifficulty = rd.readU32();
		const lockDifficulty = rd.readU32(); // lockRemoval → LockDifficulty (:990)
		const toOpen = [
			{ x: rd.readI16(), y: rd.readI16() },
			{ x: rd.readI16(), y: rd.readI16() },
		];
		let openFailureText = rd.readU32(); // openStrRef → LockedStrRef (:985)
		// Leave the default sound untouched; the 0→-1 rewrite is the
		// !UseAsLibrary branch (:986) — we never load areas as a library.
		// ieStrRef(-1) is unsigned, so the rewrite is 0xffffffff (keeps the
		// writer's u32 re-encode a stable fixed point; cf. ar0100's one door).
		if (openFailureText === 0) openFailureText = 0xffffffff;
		const linkedInfo = rd.readFixed(24); // linkedInfo (automap 24 B variant):
		// an InfoPoint NAME (24 chars, NUL-terminated at [24], AREImporter.cpp:874–877)
		// paired by Door::UpdateDoor via TileMap::GetInfoPoint(ieVariable)
		// (Door.cpp:91–98, TileMap.cpp:307–315).
		const nameStrRef = rd.readU32(); // trigger name
		const dialog = rd.readResRef();
		rd.skip(8); // AUTOMAP_INI tail seek, AREImporter.cpp:888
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
		const name = rd.readFixed(32);
		const pos = { x: rd.readI16(), y: rd.readI16() };
		const creatures = [];
		for (let c = 0; c < MAX_RESCOUNT; c++) creatures.push(rd.readResRef());
		const creatureCount = rd.readU16();
		const difficulty = rd.readU16();
		// used in a division; GemRB clamps 0 → 1 for save compat
		const frequency = rd.readU16() || 1;
		const method = rd.readU16();
		const spawnDuration = rd.readU32();
		const randomWalkDistance = rd.readU16(); // hunting range
		const otherWalkDistance = rd.readU16(); // follow range (inactive)
		const maximum = rd.readU16();
		const enabled = rd.readU16();
		const appearance = rd.readU32(); // schedule bits
		const dayChance = rd.readU16();
		const nightChance = rd.readU16();
		rd.skip(56);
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
		const name = rd.readFixed(32);
		const pos = { x: rd.readI16(), y: rd.readI16() };
		const face = rd.readU16();
		return { name, pos, face, ignoredGarbage: rd.readBytes(66) };
	});

	// Ground/container items (Interface::ReadItem, Interface.cpp:3229) — 20 B.
	const items = section(are.itemsOffset, are.itemsCount, 20, (rd) => {
		const resref = rd.readResRef();
		const expired = rd.readU16();
		const usages = [rd.readU16(), rd.readU16(), rd.readU16()];
		const flags = rd.readU32();
		return { resref, expired, usages, flags };
	});

	// Area animations (GetAreaAnimation, AREImporter.cpp:1184) — 76 B.
	const animations = section(are.animationOffset, are.animationCount, 76, (rd) => {
		const name = rd.readFixed(32);
		const pos = { x: rd.readI16(), y: rd.readI16() };
		const appearance = rd.readU32();
		const bamResRef = rd.readResRef();
		const sequence = rd.readU16();
		const frame = rd.readU16();
		const flags = rd.readU32();
		const height = rd.readI16();
		const transparency = rd.readU16();
		const startFrameRange = rd.readU16();
		const startChance = rd.readU8();
		const skipCycle = rd.readU8();
		const paletteRef = rd.readResRef();
		const unknown48 = rd.readU32();
		return {
			name,
			pos,
			appearance,
			bamResRef,
			sequence,
			frame,
			flags,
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
		const name = rd.readFixed(32);
		const origin = { x: rd.readI16(), y: rd.readI16() };
		const radius = rd.readU16();
		rd.skip(2); // alignment padding
		const pitchVariance = rd.readU32();
		const gainVariance = rd.readU16();
		const gain = rd.readU16();
		const sounds = [];
		for (let s = 0; s < MAX_RESCOUNT; s++) sounds.push(rd.readResRef());
		const soundCount = rd.readU16();
		rd.skip(2);
		const interval = rd.readU32() * 1000; // ms in the engine
		const intervalVariance = rd.readU32() * 1000;
		const appearance = rd.readU32(); // schedule bits
		const flags = rd.readU32();
		rd.skip(64); // reserved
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

	// Automap notes (GetAutomapNotes BG2 path, AREImporter.cpp:1262) — 52 B.
	const notes = section(are.noteOffset, are.noteCount, 52, (rd) => {
		const point = { x: rd.readI16(), y: rd.readI16() };
		const strref = rd.readU32();
		const location = rd.readU16(); // 0=external (TOH/TOT), 1=internal (TLK)
		const color = rd.readU16();
		rd.skip(40); // bg2 note ID + reserved
		return { point, strref, location, color };
	});

	// AREImporter.cpp:1581–1593: area locals occupy 84 bytes, including
	// the 40-byte tail. Defaults from var.var belong to the Game layer.
	const variables = section(are.variablesOffset, are.variablesCount, ARE_VARIABLE_SIZE, (rd) => {
		const name = rd.readFixed(32);
		rd.skip(8); // type + resreftype
		const value = rd.readU32();
		rd.skip(40);
		return { name, value };
	});

	// Song header block at SongHeader: 10 indices + day/night main ambients.
	let songs = null;
	if (are.songHeader !== 0) {
		r.seek(are.songHeader);
		const songList = [];
		for (let s = 0; s < MAX_RESCOUNT; s++) songList.push(r.readU32());
		const mainAmbients = () => ({
			ambient1: r.readResRef(),
			ambient2: r.readResRef(),
			volume: r.readU32(),
		});
		songs = {
			songList,
			dayAmbients: mainAmbients(),
			nightAmbients: mainAmbients(),
		};
	}

	// Rest encounter header at RestHeader (GetRestHeader, AREImporter.cpp:522).
	let restHeader = null;
	if (are.restHeader !== 0) {
		r.seek(are.restHeader);
		const strrefs = [];
		for (let s = 0; s < MAX_RESCOUNT; s++) strrefs.push(r.readU32());
		const creatureRefs = [];
		for (let c = 0; c < MAX_RESCOUNT; c++) creatureRefs.push(r.readResRef());
		restHeader = {
			strrefs,
			creatureRefs,
			creatureNum: r.readU16(),
			difficulty: r.readU16(),
			duration: r.readU32(),
			randomWalkDistance: r.readU16(),
			followDistance: r.readU16(),
			maximum: r.readU16(),
			enabled: r.readU16(),
			dayChance: r.readU16(),
			nightChance: r.readU16(),
		};
	}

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
		variables,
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

// ARE V1.0 writer — the mirror of parseAre/parseAreEntities. Round-tripping
// decoded entities byte-for-byte is what lets the savegame exporter (phase
// 9) re-emit ARE files and what makes the entity decoder testable against a
// synthetic fixture. Only V1.0/BG2 is supported; original layout quirks
// (garbage fields, max-corner bboxes, dword enums) are re-encoded exactly.
//
// Unused-by-decode fields (variable types, note ids, tile objects, traps) are emitted as zeros with zero counts; a later phase that
// decodes them will extend this writer in lockstep with the reader so
// decode(encode(x)) == x keeps holding. Doors (0xC8 records) landed in
// lockstep with their reader (round 69).
// SPDX-License-Identifier: GPL-2.0-or-later

/** Max-corner bbox → the stored (x, y, maxX, maxY) region form. */
const region = (w, bbox) => {
	w.i16(bbox.x)
		.i16(bbox.y)
		.i16(bbox.x + bbox.w)
		.i16(bbox.y + bbox.h);
};

/**
 * Serialize a V1.0 ARE (empty tiles and traps).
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
	const HEADER = 0x11c; // 0xe4 offset table + 56 reserved = observed actorStubOffset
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
	off.doors = place(e.doors.length * 0xc8);
	off.anim = place(e.animations.length * 76);
	off.tiles = p;
	off.song = place(e.songs ? 80 : 0);
	off.rest = place(e.restHeader ? 196 : 0);
	off.note = place(e.notes.length * 52);
	off.trap = p;

	const w = new ByteWriter();
	w.bytes(new TextEncoder().encode(ARE_V1_0));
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
	w.u32(off.actor).u16(e.actors.length);
	w.u16(e.infoPoints.length).u32(off.infoPoint);
	w.u32(off.spawn).u32(e.spawns.length);
	w.u32(off.entrance).u32(e.entrances.length);
	w.u32(off.container).u16(e.containers.length);
	w.u16(e.items.length).u32(off.item);
	w.u32(off.vertex).u16(e.vertices.length);
	w.u16(e.ambients.length).u32(off.ambient);
	w.u32(off.variable).u32(e.variables.length);
	w.u32(0); // unused TiledObjectFlagCount/Offset (reader consumes one dword)
	fixed(w, input.scriptName ?? "", 8);
	w.u32(exploredBitmap.length).u32(off.explored); // AREImporter.cpp:1858–1859
	w.u32(e.doors.length).u32(off.doors); // doors
	w.u32(e.animations.length).u32(off.anim);
	w.u32(0).u32(off.tiles); // tiles (count 0, offset kept for tidiness)
	w.u32(e.songs ? off.song : 0).u32(e.restHeader ? off.rest : 0);
	w.u32(off.note).u32(e.notes.length);
	w.u32(off.trap).u32(0);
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
		fixed(w, a.altName ?? "", 32);
		w.pad(96);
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
		w.pad(60); // 0xc4 stride tail, unread by the decoder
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
	at("doors", off.doors);
	for (const d of e.doors) {
		// 0xC8 record, the exact mirror of GetDoor (AREImporter.cpp:802–993).
		fixed(w, d.longName ?? "", 32); // ieVariable longName
		w.resRef(d.shortName ?? "").u32(d.flags ?? 0);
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
		fixed(w, d.linkedInfo ?? "", 24); // linkedInfo (automap 24 B variant)
		w.u32(d.nameStrRef ?? 0);
		w.resRef(d.dialog ?? "");
		w.pad(8); // AUTOMAP_INI tail seek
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
	at("songs", off.song);
	if (e.songs) {
		for (let i = 0; i < MAX_RESCOUNT; i++) w.u32(e.songs.songList[i] ?? 0xffffffff);
		for (const amb of [e.songs.dayAmbients, e.songs.nightAmbients]) {
			w.resRef(amb.ambient1 ?? "")
				.resRef(amb.ambient2 ?? "")
				.u32(amb.volume ?? 0);
		}
	}
	at("restHeader", off.rest);
	if (e.restHeader) {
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
		w.i16(n.point.x)
			.i16(n.point.y)
			.u32(n.strref ?? 0);
		w.u16(n.location ?? 0).u16(n.color ?? 0);
		w.pad(40);
	}
	return w.build();
}
