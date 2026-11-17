// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/WEDImporter/WEDImporter.cpp plugins/WEDImporter/WEDImporter.h
// Purpose: WEDImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified) / 100% (ported)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// --- Phase 2 (core-mirror-gemrb): folded into this engine plugin from @grb/core ---
// BinaryReader/errors imported from core transitionally; DataStream transport follows.

import { BinaryFormatError } from "./../../core/errors.js";
import { BinaryReader } from "./../../core/Streams/BinaryReader.js";

// WED V1.3 — area tilemap, wall geometry, and door data.
// Behavioral port of GemRB WEDImporter: this commit covers the header,
// overlay/tilemap sections (enough to reconstruct the tile grid), and the
// secondary header offsets; wall polygons/doors decode with the geometry
// and entity work.
// SPDX-License-Identifier: GPL-2.0-or-later

const WED_SIGNATURE = "WED V1.3";

/** Size of one overlay section header entry. */
const OVERLAY_ENTRY_SIZE = 24;
/** Size of one tilemap cell: start, count, secondary, mask, fps. */
const TILEMAP_ENTRY_SIZE = 10;
/** Tile grid cell size in pixels (engine-wide constant). */
export const TILE_SIZE = 64;
/** Size of one wall polygon header: fv, cv, flags, height, 4 rect words. */
const POLYGON_HEADER_SIZE = 18;
/** Size of one WED door entry (GemRB uses 0x1A). */
const DOOR_ENTRY_SIZE = 0x1a;

/** Polygon flags (core/Polygon.h). */
export const WALL_FLAGS = Object.freeze({
	BASELINE: 1,
	DITHER: 2,
	HOVER: 4,
	COVERANIMS: 8,
	DISABLED: 0x80,
});

export class Wed {
	constructor(name, overlays, secondary) {
		this.name = name;
		/** @type {WedOverlay[]} */
		this.overlays = overlays;
		this.secondary = secondary;
		this.doorsCount = 0;
		this.doorsOffset = 0;
		this.doorTilesOffset = 0;
	}

	/** Base terrain layer (overlay 0) tile grid dimensions. */
	get width() {
		return this.overlays[0]?.size.w ?? 0;
	}

	get height() {
		return this.overlays[0]?.size.h ?? 0;
	}
}

/** One entry of the overlay section. */
export class WedOverlay {
	constructor(fields) {
		/** @type {{ w: number, h: number }} tile grid size of this layer */
		this.size = fields.size;
		/** @type {string} TIS resref backing this layer */
		this.tileset = fields.tileset;
		this.uniqueTileCount = fields.uniqueTileCount;
		this.movementType = fields.movementType;
		/** @type {number} absolute offset of the w*h tilemap cells */
		this.tilemapOffset = fields.tilemapOffset;
		/** @type {number} absolute offset of the u16 index pool */
		this.tilOffset = fields.tilOffset;
	}
}

/**
 * @param {{ name: string, bytes: Uint8Array }} resource
 * @returns {Wed}
 */
export function parseWed(resource) {
	const { name, bytes } = resource;
	const reader = new BinaryReader(bytes, name);
	if (!reader.checkSignature(0, WED_SIGNATURE)) {
		throw new BinaryFormatError("Not a WED file (bad signature)", {
			file: name,
			offset: 0,
		});
	}
	reader.seek(8);
	const overlaysCount = reader.readU32();
	const doorsCount = reader.readU32();
	const overlaysOffset = reader.readU32();
	const secHeaderOffset = reader.readU32();
	const doorsOffset = reader.readU32();
	const doorTilesOffset = reader.readU32();

	const overlays = [];
	reader.seek(overlaysOffset);
	for (let i = 0; i < overlaysCount; i++) {
		if (reader.remaining < OVERLAY_ENTRY_SIZE) {
			throw new BinaryFormatError(`Truncated WED overlay section (${i})`, {
				file: name,
				offset: reader.pos,
			});
		}
		const w = reader.readU16();
		const h = reader.readU16();
		const tileset = reader.readResRef();
		const uniqueTileCount = reader.readU16();
		const movementType = reader.readU16();
		const tilemapOffset = reader.readU32();
		const tilOffset = reader.readU32();
		overlays.push(
			new WedOverlay({
				size: { w, h },
				tileset,
				uniqueTileCount,
				movementType,
				tilemapOffset,
				tilOffset,
			}),
		);
	}

	reader.seek(secHeaderOffset);
	const secondary = {
		wallPolygonsCount: reader.readU32(),
		polygonsOffset: reader.readU32(),
		verticesOffset: reader.readU32(),
		wallGroupsOffset: reader.readU32(),
		pltOffset: reader.readU32(),
	};

	const wed = new Wed(name, overlays, secondary);
	wed.bytes = bytes; // kept for lazy tilemap/index reads
	wed.doorsCount = doorsCount;
	wed.doorsOffset = doorsOffset;
	wed.doorTilesOffset = doorTilesOffset;
	return wed;
}

/**
 * One tilemap cell: which TIS indices this tile animates through, its
 * overlay mask, and animation speed. Faithful to WEDImporter::AddOverlay.
 *
 * @param {Wed} wed
 * @param {number} overlayIndex
 * @param {number} x tile column
 * @param {number} y tile row
 * @returns {{ start: number, count: number, secondary: number, overlayMask: number, animSpeed: number }}
 */
export function readTileCell(wed, overlayIndex, x, y) {
	const overlay = wed.overlays[overlayIndex];
	if (!overlay) {
		throw new BinaryFormatError(`No WED overlay ${overlayIndex}`, { file: wed.name });
	}
	if (x < 0 || x >= overlay.size.w || y < 0 || y >= overlay.size.h) {
		throw new BinaryFormatError(
			`Tile (${x},${y}) outside ${overlay.size.w}x${overlay.size.h} tilemap`,
			{
				file: wed.name,
			},
		);
	}
	const reader = new BinaryReader(wed.bytes, wed.name);
	reader.seek(overlay.tilemapOffset + (y * overlay.size.w + x) * TILEMAP_ENTRY_SIZE);
	const start = reader.readU16();
	const count = reader.readU16();
	const secondary = reader.readU16();
	const overlayMask = reader.readU8();
	const animSpeed = reader.readU8();
	return { start, count, secondary, overlayMask, animSpeed };
}

/**
 * Resolve the u16 index pool slice referenced by a tilemap cell —
 * WEDImporter::AddOverlay reads `count` words at `tilOffset + start*2`.
 *
 * @param {Wed} wed
 * @param {number} overlayIndex
 * @param {{ start: number, count: number }} cell
 * @returns {Uint16Array} TIS tile indices for animation slot 0
 */
export function readTileIndices(wed, overlayIndex, cell) {
	const overlay = wed.overlays[overlayIndex];
	const reader = new BinaryReader(wed.bytes, wed.name);
	reader.seek(overlay.tilOffset + cell.start * 2);
	const out = new Uint16Array(cell.count);
	for (let i = 0; i < cell.count; i++) out[i] = reader.readU16();
	return out;
}

/**
 * One wall polygon — WEDImporter::ReadWallPolygons. Header layout note:
 * the bounding rectangle is stored minX, maxX, minY, maxY (not min/min).
 * HOVER polygons store their baseline as two leading vertices.
 *
 * The table continues past `wallPolygonsCount` with the door open/closed
 * polygons; entries with fewer than three vertices are the empty
 * placeholders GemRB keeps as null table slots (returned here as null).
 *
 * @param {Wed} wed
 * @param {number} index polygon number within the secondary section
 * @returns {{
 *   flags: number, height: number,
 *   rect: { x: number, y: number, w: number, h: number },
 *   base0: { x: number, y: number } | null,
 *   base1: { x: number, y: number } | null,
 *   points: Array<{ x: number, y: number }>,
 * } | null}
 */
export function readPolygon(wed, index) {
	const { polygonsOffset, verticesOffset } = wed.secondary;
	if (index < 0 || polygonsOffset + (index + 1) * POLYGON_HEADER_SIZE > wed.bytes.length) {
		throw new BinaryFormatError(`WED polygon ${index} out of range`, { file: wed.name });
	}
	const reader = new BinaryReader(wed.bytes, wed.name);
	reader.seek(polygonsOffset + index * POLYGON_HEADER_SIZE);
	const firstVertex = reader.readU32();
	const countVertex = reader.readU32();
	const flags = reader.readU8();
	const height = reader.readU8();
	const minX = reader.readI16();
	const maxX = reader.readI16();
	const minY = reader.readI16();
	const maxY = reader.readI16();

	if (countVertex < 3) return null; // GemRB: null table slot

	reader.seek(verticesOffset + firstVertex * 4);
	let count = countVertex;
	let base0 = null;
	let base1 = null;
	if (flags & WALL_FLAGS.HOVER) {
		count -= 2;
		base0 = { x: reader.readI16(), y: reader.readI16() };
		base1 = { x: reader.readI16(), y: reader.readI16() };
	}
	const points = [];
	for (let i = 0; i < count; i++) {
		points.push({ x: reader.readI16(), y: reader.readI16() });
	}
	if (!base0 && flags & WALL_FLAGS.BASELINE) {
		base0 = points[0];
		base1 = points[1];
	}
	return {
		flags,
		height,
		rect: { x: minX, y: minY, w: maxX - minX, h: maxY - minY },
		base0,
		base1,
		points,
	};
}

/**
 * One WED door entry — WEDImporter::GetDoorTiles. The open/closed polygon
 * offsets are relative to DoorsOffset (as used by ReadWallPolygons).
 *
 * @param {Wed} wed
 * @param {number} index
 * @returns {{
 *   name: string, closed: boolean,
 *   openPolyCount: number, closedPolyCount: number,
 *   openPolyOffset: number, closedPolyOffset: number,
 *   tiles: Uint16Array,
 * }}
 */
export function readDoor(wed, index) {
	const reader = new BinaryReader(wed.bytes, wed.name);
	reader.seek(wed.doorsOffset + index * DOOR_ENTRY_SIZE);
	const name = reader.readResRef();
	const closed = reader.readU16() !== 0;
	const tileStart = reader.readU16();
	const tileCount = reader.readU16();
	const openPolyCount = reader.readU16();
	const closedPolyCount = reader.readU16();
	const openPolyOffset = reader.readU32();
	const closedPolyOffset = reader.readU32();

	reader.seek(wed.doorTilesOffset + tileStart * 2);
	const tiles = new Uint16Array(tileCount);
	for (let i = 0; i < tileCount; i++) tiles[i] = reader.readU16();
	return { name, closed, openPolyCount, closedPolyCount, openPolyOffset, closedPolyOffset, tiles };
}

/**
 * Wall polygon groups (spatial buckets for occlusion checks) —
 * WEDImporter::GetWallGroups. Each group maps to PLT entries which are
 * polygon indices; resolved here into plain index arrays.
 *
 * @param {Wed} wed
 * @returns {number[][]} one polygon-index list per grid bucket
 */
export function readWallGroups(wed) {
	const { pltOffset, verticesOffset, wallGroupsOffset } = wed.secondary;
	const pltSize = Math.abs(verticesOffset - pltOffset) / 2;
	const reader = new BinaryReader(wed.bytes, wed.name);
	reader.seek(pltOffset);
	const plt = new Uint16Array(pltSize);
	for (let i = 0; i < pltSize; i++) plt[i] = reader.readU16();

	// Bucket grid: ceil(w/10) columns × ceil(2h/15) rows (GemRB's
	// corrected integer form of the original float arithmetic).
	const w = wed.overlays[0].size.w;
	const h = wed.overlays[0].size.h * 2;
	const cols = Math.ceil(w / 10);
	const rows = Math.ceil(h / 15);
	const groupSize = cols * rows;

	const groups = [];
	reader.seek(wallGroupsOffset);
	for (let i = 0; i < groupSize; i++) {
		const start = reader.readU16();
		const count = reader.readU16();
		const group = [];
		for (let j = start; j < start + count; j++) {
			const polyIndex = plt[j];
			if (polyIndex !== undefined) group.push(polyIndex);
		}
		groups.push(group);
	}
	return groups;
}
