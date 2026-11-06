// WED V1.3 — area tilemap, wall geometry, and door data.
// Behavioral port of GemRB WEDImporter: this commit covers the header,
// overlay/tilemap sections (enough to reconstruct the tile grid), and the
// secondary header offsets; wall polygons/doors decode with the geometry
// and entity work.
// SPDX-License-Identifier: GPL-2.0-or-later

import { BinaryFormatError } from "../binary/errors.js";
import { BinaryReader } from "../binary/reader.js";

const WED_SIGNATURE = "WED V1.3";

/** Size of one overlay section header entry. */
const OVERLAY_ENTRY_SIZE = 24;
/** Size of one tilemap cell: start, count, secondary, mask, fps. */
const TILEMAP_ENTRY_SIZE = 10;
/** Tile grid cell size in pixels (engine-wide constant). */
export const TILE_SIZE = 64;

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
