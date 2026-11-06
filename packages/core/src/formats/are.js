// ARE V1.0 / AREAV9.1 area headers ("AREAV1.0" container).
// Behavioral port of GemRB AREImporter::Import — this commit covers the
// header, section offsets/counts, and metadata; actor stubs, doors, and
// containers decode with their own sections in the entity work (C).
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
	}

	/** GemRB checks AT_EXTENDED_NIGHT against AreaFlags in GetMap/ChangeMap. */
	get isExtendedNight() {
		return (this.areaFlags & AREA_TYPE.EXTENDED_NIGHT) !== 0;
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
	return new Are(name, header);
}
