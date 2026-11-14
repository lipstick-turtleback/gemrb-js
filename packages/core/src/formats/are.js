// GemRB port metadata (generated)
// Upstream: plugins/AREImporter/AREImporter.cpp plugins/AREImporter/AREImporter.h
// Purpose: Decode area geometry, entities, encounters, and persistent exploration.
// Readiness: 100% (ported)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// ARE V1.0 / AREAV9.1 area headers ("AREAV1.0" container).
// Behavioral port of GemRB AREImporter::Import — header, section
// offsets/counts, metadata, and the entity blocks: actors, info points,
// doors, containers (with their ITEM contents) and spawns. See
// docs/engine/specs/containers.md for the container/pile semantics.
// SPDX-License-Identifier: GPL-2.0-or-later

import { BinaryFormatError } from "../binary/errors.js";
import { BinaryReader } from "../binary/reader.js";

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
