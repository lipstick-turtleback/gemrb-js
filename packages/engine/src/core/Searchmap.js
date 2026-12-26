// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/TileProps.h (PathMapFlags) + plugins/AREImporter/AREImporter.cpp (buildTileProps)
// Purpose: Area search/terrain map decode + PathMapFlags grid for the pathfinder.
// Readiness: 100% (ported)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Phase 2 (core-mirror-gemrb): searchmap decode + PATH_MAP_FLAGS moved from
// @grb/core formats/searchmap.js into engine core (TileProps.h:25-40 PathMapFlags;
// AREImporter.cpp:207-247 buildTileProps). decodeBmp imported from core
// transitionally (BMP absorption follows).

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { decodeBmp } from "@gemrb-js/formats/plugins/BMPImporter/BMPImporter.js";

// BG2 area search/terrain maps. The per-area `<wedref>SR.bmp` (day) /
// `…LN/SR` variants hold one pixel per searchmap cell (16×12 px), palette
// index = terrain id (AREImporter.cpp:207-247 buildTileProps). This module
// turns those indices into the PathMapFlags grid the pathfinder consumes
// (TileProps.h:25-40 PathMapFlags; AREImporter.cpp:59-77 PathFinderCosts).
// SPDX-License-Identifier: GPL-2.0-or-later

// Searchmap tile geometry (SEARCHMAP_TILE_WIDTH (Region.h:88–90)); re-exported for callers.
export {
	SEARCHMAP_TILE_DIAGONAL,
	SEARCHMAP_TILE_HEIGHT,
	SEARCHMAP_TILE_WIDTH,
} from "@gemrb-js/formats/core/Region.js";

/** PathMapFlags bits (TileProps.h:25-40). IMPASSABLE is the *absence* of PASSABLE. */
export const PATH_MAP_FLAGS = Object.freeze({
	UNMARKED: 0,
	IMPASSABLE: 0,
	PASSABLE: 1,
	TRAVEL: 2,
	NO_SEE: 4,
	SIDEWALL: 8,
	DOOR_OPAQUE: 16,
	DOOR_IMPASSABLE: 32,
	PC: 64,
	NPC: 128,
	ACTOR: 192, // PC | NPC (TileProps.h:37) — the stamped-actor mask the
	// GetBlockedTile fixup clears PASSABLE for (PathFinder.h:170)
});

/**
 * terrain id (SR palette index) → PathMapFlags: the *fallback* initialiser of
 * PathFinderCosts (AREImporter.cpp:61–77), used only when `terrain.2da` is absent.
 * The shipped table overrides ids 0, 11 and 13 — see readPathFinderCosts below.
 */
export const DEFAULT_TERRAIN_FLAGS = Object.freeze([
	4, // 0 NO_SEE
	1,
	1,
	1,
	1,
	1,
	1,
	1, // 1-7 PASSABLE
	0, // 8 IMPASSABLE
	1, // 9 PASSABLE
	8, // 10 SIDEWALL
	0,
	0,
	0, // 11-13 IMPASSABLE
	3, // 14 PASSABLE|TRAVEL (roads)
	1, // 15 PASSABLE
]);

/** PathFinderCosts' cost defaults (AREImporter.cpp:79–80). No upstream limb reads them
 * yet — the struct carries them and nothing else does — so they are surfaced for parity
 * and for the future path cost model. */
export const DEFAULT_PATH_COSTS = Object.freeze({ normalCost: 10, additionalCost: 4 });

/**
 * PathFinderCosts (plugins/AREImporter/AREImporter.cpp:60–111) — the SR palette index →
 * PathMapFlags table, read from `terrain.2da` row 0 (`PASSABLE`) with `*` meaning "keep
 * the built-in default" (:100–102), plus row 1 (`COST`) for NormalCost/AdditionalCost
 * (:104–110). The defaults above are the C++ initialiser (:61–80), i.e. the fallback used
 * only when the table is absent; the shipped `unhardcoded/bg2ee/terrain.2da` overrides
 * three of them (ids 0, 11 and 13), which is why the table must be consulted.
 *
 * @param {?(name: string) => any} loadTable GameData's table loader (null → defaults)
 * @returns {{ passable: number[], normalCost: number, additionalCost: number }}
 */
export function readPathFinderCosts(loadTable) {
	const costs = {
		passable: [...DEFAULT_TERRAIN_FLAGS],
		normalCost: DEFAULT_PATH_COSTS.normalCost,
		additionalCost: DEFAULT_PATH_COSTS.additionalCost,
	};
	if (!loadTable) {
		// Rule 12: a caller that cannot reach GameData gets the C++ fallback, but says so.
		Log(LogLevel.DEBUG, "Searchmap", "terrain.2da not consulted: no table loader supplied");
		return costs;
	}
	const tm = loadTable("terrain", true);
	if (!tm) {
		Log(LogLevel.DEBUG, "Searchmap", "terrain.2da missing — PathFinderCosts built-in defaults");
		return costs;
	}
	for (let i = 0; i < 16; i++) {
		const poi = String(tm.queryField(0, i) ?? "");
		if (poi[0] !== "*") costs.passable[i] = atoi(poi);
	}
	const normal = String(tm.queryField(1, 0) ?? "");
	if (normal[0] !== "*") costs.normalCost = atoi(normal);
	const additional = String(tm.queryField(1, 1) ?? "");
	if (additional[0] !== "*") costs.additionalCost = atoi(additional);
	return costs;
}

/** C `atoi` (:101–109): parse a leading integer, anything else is 0. */
function atoi(text) {
	const n = Number.parseInt(text, 10);
	return Number.isNaN(n) ? 0 : n;
}

/** TileProps channel defaults (TileProps.h:36–39) — the out-of-bounds fill AREImporter
 * uses when the shipped bitmaps are a few pixels smaller than the tile extent. */
export const DEFAULT_ELEVATION = 128; // TileProps::defaultElevation
export const DEFAULT_LIGHTING = 0; // TileProps::defaultLighting

/**
 * Copy one decoded bitmap's palette indices into a grid cell block with upstream's
 * iterator law (AREImporter.cpp:222–268): the source advances only when the cell is
 * inside the image, so a cropped bitmap leaves the remaining cells at their defaults
 * instead of shearing the rows.
 * @param {{ width: number, height: number, indices: Uint8Array }} bmp
 * @param {Uint8Array} dst row-major grid of `width` × `height` cells
 * @returns {Uint8Array} 1 per cell the image covered, 0 for the defaulted rest
 */
function copyClipped(bmp, dst, width, height) {
	let si = 0;
	const max = bmp.indices.length;
	const covered = new Uint8Array(width * height);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			if (x < bmp.width && y < bmp.height && si < max) {
				dst[y * width + x] = bmp.indices[si++];
				covered[y * width + x] = 1;
			}
		}
	}
	return covered;
}

/**
 * Decode a `<wedref>SR` searchmap BMP into a cell grid (AREImporter.cpp:192–268
 * MakeTileProps): terrain/PathMapFlags from `SR`, elevation from `HT` (through the
 * image's palette red channel, `hmpal->GetColorAt(*hmit).r`), lighting index from
 * `LM`/`LN`. The grid is `size` when the caller knows the WED's tile extent — upstream
 * sizes it from `tm->GetMapSize()` — otherwise the bitmap's own size.
 *
 * @param {{ name: string, bytes: Uint8Array }} resource the `<wedref>SR` BMP
 * @param {{
 *   terrainTable?: number[],
 *   size?: { w: number, h: number } | null,
 *   elevation?: { width: number, height: number, indices: Uint8Array, palette: any } | null,
 *   lighting?: { width: number, height: number, indices: Uint8Array } | null,
 * }} [opts] terrain.2da override (flags per terrain id) + the HT/LM channels
 * @returns {{
 *   width: number, height: number,
 *   terrain: Uint8Array, // palette index per cell (row-major, top-left origin)
 *   flags: Uint8Array, // PathMapFlags per cell
 *   elevation: Uint8Array, // HT palette red per cell (TileProps ELEVATION channel)
 *   lighting: Uint8Array, // LM index per cell (TileProps LIGHTING channel)
 * }}
 */
export function parseSearchmap(
	resource,
	{ terrainTable = DEFAULT_TERRAIN_FLAGS, size = null, elevation = null, lighting = null } = {},
) {
	const { name, bytes } = resource;
	const bmp = decodeBmp({ name, bytes });
	if (!bmp.indices) {
		throw new Error(`searchmap ${name} is not a palettized BMP`);
	}
	const width = size?.w ?? bmp.width;
	const height = size?.h ?? bmp.height;
	const n = width * height;
	// decodeBmp flips bottom-up rows, so `indices` is already top-left.
	const terrain = new Uint8Array(n);
	const covered = copyClipped(bmp, terrain, width, height);
	const flags = new Uint8Array(n);
	// Cells the (possibly cropped) SR image does not cover keep
	// TileProps::defaultSearchMap (IMPASSABLE), exactly as upstream's `r` default —
	// reading them through terrainTable[0] would re-open the map's off-image void.
	for (let i = 0; i < n; i++) {
		flags[i] = covered[i] ? (terrainTable[terrain[i]] ?? 0) : PATH_MAP_FLAGS.IMPASSABLE;
	}
	const elev = new Uint8Array(n).fill(DEFAULT_ELEVATION);
	if (elevation?.indices) {
		const indices = new Uint8Array(n);
		const coveredHt = copyClipped(elevation, indices, width, height);
		const palette = elevation.palette?.getColorAt ? elevation.palette : null;
		// Cells the (possibly cropped) HT does not cover keep defaultElevation — the
		// palette's entry 0 is a real colour, not "no data".
		for (let i = 0; i < n; i++) {
			if (!coveredHt[i]) continue;
			// AreaView's loadImageAs8bit always supplies a palette (AREImporter.cpp:148–163);
			// a bare-index caller (tests) keeps the index.
			elev[i] = palette ? palette.getColorAt(indices[i]).r : indices[i];
		}
	}
	const light = new Uint8Array(n).fill(DEFAULT_LIGHTING);
	if (lighting?.indices) copyClipped(lighting, light, width, height);
	return { width, height, terrain, flags, elevation: elev, lighting: light };
}
