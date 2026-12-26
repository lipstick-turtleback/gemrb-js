// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/WEDImporter/WEDImporter.cpp plugins/WEDImporter/WEDImporter.h
// Purpose: WEDImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// --- Phase 2 (core-mirror-gemrb): folded into this engine plugin from @grb/core ---
// BinaryReader/errors imported from core transitionally; DataStream transport follows.

import { ANI_DEFAULT_FRAMERATE } from "../../core/Animation.js";
import { BinaryFormatError } from "../../core/errors.js";
import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";
import { WallPolygon } from "../../core/Polygon.js";
import { Point, Region } from "../../core/Region.js";
import { GEM_STREAM_START, StreamError } from "../../core/Streams/DataStream.js";
import { MemoryStream } from "../../core/Streams/MemoryStream.js";
import { stricmp } from "../../core/Strings/CString.js";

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
	const reader = new MemoryStream(name, bytes);
	if (!__checkSig(reader, 0, WED_SIGNATURE)) {
		throw new BinaryFormatError("Not a WED file (bad signature)", {
			file: name,
			offset: 0,
		});
	}
	reader.seek(8, GEM_STREAM_START);
	const overlaysCount = reader.readDword();
	const doorsCount = reader.readDword();
	const overlaysOffset = reader.readDword();
	const secHeaderOffset = reader.readDword();
	const doorsOffset = reader.readDword();
	const doorTilesOffset = reader.readDword();

	const overlays = [];
	reader.seek(overlaysOffset, GEM_STREAM_START);
	for (let i = 0; i < overlaysCount; i++) {
		if (reader.size - reader.Pos < OVERLAY_ENTRY_SIZE) {
			throw new BinaryFormatError(`Truncated WED overlay section (${i})`, {
				file: name,
				offset: reader.Pos,
			});
		}
		const w = reader.readWord();
		const h = reader.readWord();
		const tileset = reader.readResRef();
		const uniqueTileCount = reader.readWord();
		const movementType = reader.readWord();
		const tilemapOffset = reader.readDword();
		const tilOffset = reader.readDword();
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

	reader.seek(secHeaderOffset, GEM_STREAM_START);
	const secondary = {
		wallPolygonsCount: reader.readDword(),
		polygonsOffset: reader.readDword(),
		verticesOffset: reader.readDword(),
		wallGroupsOffset: reader.readDword(),
		pltOffset: reader.readDword(),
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
	const reader = new MemoryStream(wed.name, wed.bytes);
	reader.seek(
		overlay.tilemapOffset + (y * overlay.size.w + x) * TILEMAP_ENTRY_SIZE,
		GEM_STREAM_START,
	);
	const start = reader.readWord();
	const count = reader.readWord();
	const secondary = reader.readWord();
	const overlayMask = reader.readByte();
	const animSpeed = reader.readByte();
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
	const reader = new MemoryStream(wed.name, wed.bytes);
	reader.seek(overlay.tilOffset + cell.start * 2, GEM_STREAM_START);
	const out = new Uint16Array(cell.count);
	for (let i = 0; i < cell.count; i++) out[i] = reader.readWord();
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
	const reader = new MemoryStream(wed.name, wed.bytes);
	reader.seek(polygonsOffset + index * POLYGON_HEADER_SIZE, GEM_STREAM_START);
	const firstVertex = reader.readDword();
	const countVertex = reader.readDword();
	const flags = reader.readByte();
	const height = reader.readByte();
	// WEDImporter.cpp:289–296 — the bounding-rect words are ReadScalar<int, ieWord>
	// (unsigned word into int); only the vertices use ReadPoint (signed).
	const minX = reader.readWord();
	const maxX = reader.readWord();
	const minY = reader.readWord();
	const maxY = reader.readWord();

	if (countVertex < 3) return null; // GemRB: null table slot

	reader.seek(verticesOffset + firstVertex * 4, GEM_STREAM_START);
	let count = countVertex;
	let base0 = null;
	let base1 = null;
	if (flags & WALL_FLAGS.HOVER) {
		count -= 2;
		base0 = { x: reader.readWordSigned(), y: reader.readWordSigned() };
		base1 = { x: reader.readWordSigned(), y: reader.readWordSigned() };
	}
	const points = [];
	for (let i = 0; i < count; i++) {
		points.push({ x: reader.readWordSigned(), y: reader.readWordSigned() });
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
	const reader = new MemoryStream(wed.name, wed.bytes);
	reader.seek(wed.doorsOffset + index * DOOR_ENTRY_SIZE, GEM_STREAM_START);
	const name = reader.readResRef();
	const closed = reader.readWord() !== 0;
	const tileStart = reader.readWord();
	const tileCount = reader.readWord();
	const openPolyCount = reader.readWord();
	const closedPolyCount = reader.readWord();
	const openPolyOffset = reader.readDword();
	const closedPolyOffset = reader.readDword();

	reader.seek(wed.doorTilesOffset + tileStart * 2, GEM_STREAM_START);
	const tiles = new Uint16Array(tileCount);
	for (let i = 0; i < tileCount; i++) tiles[i] = reader.readWord();
	return { name, closed, openPolyCount, closedPolyCount, openPolyOffset, closedPolyOffset, tiles };
}

/**
 * GetDoorIndices (WEDImporter.cpp:219–252) — the WED entry matching an ARE door's short
 * name: its overlay-0 tile cells and `BaseClosed` (`DoorClosed != 0`). The name scan reads
 * only the 0x1A-byte headers (:229–235); a door with no WED entry logs upstream's ERROR
 * (:236–238) and yields null, so the caller keeps the door without cells.
 *
 * @param {Wed} wed
 * @param {string} resref door short name (ARE door's ID)
 * @returns {{ tiles: Uint16Array, baseClosed: boolean }|null}
 */
export function getDoorIndices(wed, resref) {
	const reader = new MemoryStream(wed.name, wed.bytes);
	for (let i = 0; i < (wed.doorsCount ?? 0); i++) {
		reader.seek(wed.doorsOffset + i * DOOR_ENTRY_SIZE, GEM_STREAM_START);
		if (stricmp(reader.readResRef(), resref) !== 0) continue;
		const entry = readDoor(wed, i);
		return { tiles: entry.tiles, baseClosed: entry.closed };
	}
	// WEDImporter.cpp:236 — "The door has no representation in the WED file".
	Log(LogLevel.ERROR, "WEDImporter", "Found door without WED entry!");
	return null;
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
	const reader = new MemoryStream(wed.name, wed.bytes);
	reader.seek(pltOffset, GEM_STREAM_START);
	const plt = new Uint16Array(pltSize);
	for (let i = 0; i < pltSize; i++) plt[i] = reader.readWord();

	// Bucket grid: ceil(w/10) columns × ceil(2h/15) rows (GemRB's
	// corrected integer form of the original float arithmetic).
	const w = wed.overlays[0].size.w;
	const h = wed.overlays[0].size.h * 2;
	const cols = Math.ceil(w / 10);
	const rows = Math.ceil(h / 15);
	const groupSize = cols * rows;

	const groups = [];
	reader.seek(wallGroupsOffset, GEM_STREAM_START);
	for (let i = 0; i < groupSize; i++) {
		const start = reader.readWord();
		const count = reader.readWord();
		const group = [];
		for (let j = start; j < start + count; j++) {
			const polyIndex = plt[j];
			if (polyIndex !== undefined) group.push(polyIndex);
		}
		groups.push(group);
	}
	return groups;
}

/**
 * Build the area's WallPolygon objects (ReadWallPolygons → WallPolygon), with
 * baseline + flags, for actor occlusion (Map::SetDrawingStencilForScriptedAnimation /
 * WallPolygon::PointBehind). Skips null table slots (<3 vertices).
 * @param {Wed} wed
 * @returns {WallPolygon[]}
 */
/** Build one WallPolygon from a readPolygon record (null for degenerate slots). */
export function wallPolygonFromRecord(p, pstStateFlags = false) {
	// The < 3 vertex rule is upstream's check on the AUTHORED count (WEDImporter.cpp:306–310),
	// which readPolygon already applied; a HOVER polygon that passes it then loses its two
	// leading baseline vertices (:314–320) and legitimately ends up with fewer, so no second
	// length test here (a 4-vertex HOVER polygon is a real 2-vertex wall).
	if (!p) return null;
	let wp;
	try {
		// ReadWallPolygons passes the authored WED bounds to WallPolygon
		// (WEDImporter.cpp:334–340), including for hover baselines.
		wp = new WallPolygon(
			p.points.map((pt) => new Point(pt.x, pt.y)),
			new Region(p.rect.x, p.rect.y, p.rect.w, p.rect.h),
			// a hover-decomposed wall can end up with two vertices; upstream's three-vertex
			// assertion is debug-only (Polygon.cpp:18) and such a wall is baseline-only.
			{ rasterize: p.points.length >= 3 },
		);
	} catch (err) {
		// Port addition (rule 12): upstream ignores invalid, zero-area polygons.
		Log(LogLevel.DEBUG, "WEDImporter", "Skipping invalid wall polygon: {}", err?.message ?? err);
		return null;
	}
	// ReadWallPolygons strips the on-disk HOVER marker, promotes its explicit
	// baseline, and forces COVERANIMS in PST (WEDImporter.cpp:314–346).
	wp.wallFlag = p.flags & ~(WALL_FLAGS.BASELINE | WALL_FLAGS.HOVER);
	if (p.base0 && p.base1) {
		wp.setBaseline(new Point(p.base0.x, p.base0.y), new Point(p.base1.x, p.base1.y));
		wp.wallFlag |= WALL_FLAGS.BASELINE;
	}
	if (pstStateFlags) wp.wallFlag |= WALL_FLAGS.COVERANIMS;
	return wp;
}

/** ReadWallPolygons / MakeGroupFromTableEntries (WEDImporter.cpp:192–217,255–275,352–359).
 * Door groups and spatial buckets must refer to the same polygon objects. */
export function buildPolygonTable(wed, pstStateFlags = false) {
	const base = wed.secondary.polygonsOffset;
	const doors = Array.from({ length: wed.doorsCount }, (_, i) => readDoor(wed, i));
	const maxCount = Math.floor((wed.bytes.length - base) / POLYGON_HEADER_SIZE);
	let count = wed.secondary.wallPolygonsCount;
	const groupStart = (offset, size, door) => {
		if (!size) return null;
		const delta = offset - base;
		const start = Math.floor(delta / POLYGON_HEADER_SIZE);
		if (delta < 0 || start + size > maxCount) {
			Log(
				LogLevel.WARNING,
				"WEDImporter",
				"Invalid wall polygon range for door {} in {}",
				door,
				wed.name,
			);
			return null;
		}
		if (delta % POLYGON_HEADER_SIZE) {
			Log(
				LogLevel.WARNING,
				"WEDImporter",
				"Found broken door polygon header for {} in {}",
				door,
				wed.name,
			);
		}
		// GetDoorPolygonCount rounds a malformed header up when sizing the table;
		// MakeGroupFromTableEntries still truncates the index (WEDImporter.cpp:194–215).
		count = Math.max(count, Math.ceil(delta / POLYGON_HEADER_SIZE) + size);
		return start;
	};
	// Per-door ranges, keyed by door name: a kept deviation (D19-F4, r2109) — see
	// `Map.setWallGeometry`, where the oracle's shared last-door range is described.
	const ranges = doors.map((d) => ({
		door: d,
		open: groupStart(d.openPolyOffset, d.openPolyCount, d.name),
		closed: groupStart(d.closedPolyOffset, d.closedPolyCount, d.name),
	}));
	if (count > maxCount) throw new BinaryFormatError(`WED ${wed.name}: polygon table out of range`);
	const polygons = Array.from({ length: count }, (_, i) =>
		wallPolygonFromRecord(readPolygon(wed, i), pstStateFlags),
	);
	const group = (start, size) =>
		start === null ? [] : polygons.slice(start, start + size).filter(Boolean);
	const doorGroups = new Map(
		ranges.map(({ door, open, closed }) => [
			door.name.toUpperCase(),
			{
				openWalls: group(open, door.openPolyCount),
				closedWalls: group(closed, door.closedPolyCount),
			},
		]),
	);
	return { polygons, doorGroups };
}

/** Dense list of the area's occluding WallPolygons (host painter pass). */
export function buildWallPolygons(wed) {
	const out = [];
	const count = wed.secondary?.wallPolygonsCount ?? 0;
	for (let i = 0; i < count; i++) {
		const wp = wallPolygonFromRecord(readPolygon(wed, i));
		if (wp) out.push(wp);
	}
	return out;
}

/**
 * AddOverlay (WEDImporter.cpp:76–149): one WED overlay as a TileOverlay — every tilemap
 * cell becomes a Tile from the overlay's TIS (its index list animating at the cell's
 * speed; the secondary tile, when present, as the alternate state), carrying the
 * cell's overlay mask. Extended-night areas try the `N` tileset, rain the `R` one, each
 * falling back to the plain name. Returns the OR of the cells' overlay masks, or -1
 * when the tileset is missing.
 *
 * Deviation: upstream hands `&secondary` (one word) to GetTile as the secondary index
 * array, reading past it for multi-frame cells (undefined behaviour); every frame of
 * the alternate animation repeats that one secondary tile here.
 * @param {Wed} wed
 * @param {import("@gemrb-js/engine/core/TileMap.js").TileMap} tm
 * @param {number} overlayIndex
 * @param {boolean} rain
 * @param {{ getTis: (resRef: string) => any, existsTis: (resRef: string) => boolean,
 *   makeOverlay: (size: {w:number,h:number}) => any, extendedNight?: boolean,
 *   getMilliseconds?: () => number }} svc
 */
export function addOverlay(wed, tm, overlayIndex, rain, svc) {
	const overlay = wed.overlays[overlayIndex];
	let res = overlay.tileset;
	// in BG1 extended night WEDs always reference the day TIS instead of the night one
	if (svc.extendedNight && res.length === 6 && svc.existsTis(`${res}N`)) res = `${res}N`;
	if (rain && res.length < 8 && svc.existsTis(`${res}R`)) res = `${res}R`;
	const tis = svc.getTis(res);
	if (!tis) return -1;
	let usedoverlays = 0;
	const over = svc.makeOverlay({ w: overlay.size.w, h: overlay.size.h });
	for (let y = 0; y < overlay.size.h; y++) {
		for (let x = 0; x < overlay.size.w; x++) {
			const cell = readTileCell(wed, overlayIndex, x, y);
			const animspeed = cell.animSpeed || ANI_DEFAULT_FRAMERATE;
			const indices = readTileIndices(wed, overlayIndex, cell);
			const tile =
				cell.secondary === 0xffff
					? tis.getTile(indices, null, svc)
					: tis.getTile(indices, Array(indices.length).fill(cell.secondary), svc);
			if (tile.anim[1]) tile.anim[1].fps = animspeed;
			tile.anim[0].fps = animspeed;
			tile.om = cell.overlayMask;
			usedoverlays |= cell.overlayMask;
			over.addTile(tile);
		}
	}
	if (rain) tm.addRainOverlay(over);
	else tm.addOverlay(over);
	return usedoverlays;
}

/**
 * The WED's cell counts — `TileMap::AddOverlay` keeps the max of the overlay sizes
 * (`core/TileMap.cpp:125–132`), `AddRainOverlay` repeats it (`:134–139`) and
 * `ClearOverlays` keeps the result (`:25–29`). `Map::FogMapSize` is derived from them
 * (`core/Map.cpp:711–717`), and `AREImporter::GetMap` builds the TileMap before the Map
 * (`AREImporter.cpp:1443`) for exactly that reason — so a map that starts from an
 * empty TileMap sizes its fog masks from a guess instead (FOG21-F2, r2138).
 *
 * @param {Wed | null | undefined} wed
 * @returns {{ w: number, h: number }}
 */
export function overlayCellCounts(wed) {
	let w = 0;
	let h = 0;
	for (const overlay of wed?.overlays ?? []) {
		w = Math.max(w, overlay.size.w);
		h = Math.max(h, overlay.size.h);
	}
	return { w, h };
}

/**
 * GetTileMap (WEDImporter.cpp:151–190): the base overlay, then each further overlay
 * (and its rain version) only when some base cell's mask uses it; unused slots stay null.
 * Returns the TileMap, or null when there are no overlays or the base tileset is missing.
 * @param {Wed} wed
 * @param {import("@gemrb-js/engine/core/TileMap.js").TileMap} tm
 * @param {Parameters<typeof addOverlay>[4]} svc
 */
export function getTileMap(wed, tm, svc) {
	if (!wed.overlays.length) return null;
	const usedoverlays = addOverlay(wed, tm, 0, false, svc);
	if (usedoverlays === -1) return null;
	tm.addRainOverlay(null); // rain_overlays[0] is never used
	let mask = 2;
	for (let i = 1; i < wed.overlays.length; i++) {
		if (!(mask & usedoverlays)) {
			// skipping unused overlays
			tm.addOverlay(null);
			tm.addRainOverlay(null);
		} else {
			// FIXME (upstream): should not load an overlay twice if there's no rain version
			addOverlay(wed, tm, i, false, svc);
			addOverlay(wed, tm, i, true, svc);
		}
		mask <<= 1;
	}
	return tm;
}
