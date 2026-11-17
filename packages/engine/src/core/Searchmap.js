// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/TileProps.h (PathMapFlags) + plugins/AREImporter/AREImporter.cpp (buildTileProps)
// Purpose: Area search/terrain map decode + PathMapFlags grid for the pathfinder.
// Readiness: 100% (ported)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Phase 2 (core-mirror-gemrb): searchmap decode + PATH_MAP_FLAGS moved from
// @grb/core formats/searchmap.js into engine core (TileProps.h:25-40 PathMapFlags;
// AREImporter.cpp:207-247 buildTileProps). decodeBmp imported from core
// transitionally (BMP absorption follows).

import { decodeBmp } from "../plugins/BMPImporter/BMPImporter.js";

// BG2 area search/terrain maps. The per-area `<wedref>SR.bmp` (day) /
// `…LN/SR` variants hold one pixel per searchmap cell (16×12 px), palette
// index = terrain id (AREImporter.cpp:207-247 buildTileProps). This module
// turns those indices into the PathMapFlags grid the pathfinder consumes
// (TileProps.h:25-40 PathMapFlags; AREImporter.cpp:59-77 PathFinderCosts).
// SPDX-License-Identifier: GPL-2.0-or-later

// Searchmap tile geometry lives in Region (Region.h:88–90); re-exported for callers.
export { SEARCHMAP_TILE_DIAGONAL, SEARCHMAP_TILE_HEIGHT, SEARCHMAP_TILE_WIDTH } from "./Region.js";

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
 * terrain id (SR palette index) → PathMapFlags; GemRB defaults from
 * PathFinderCosts (AREImporter.cpp:60-75), overridable by `terrain.2da`
 * column 0 (host can pass `terrainTable: string[]` of flag bitmasks).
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

/**
 * Decode a `<wedref>SR` searchmap BMP into a cell grid.
 *
 * @param {{ name: string, bytes: Uint8Array }} resource
 * @param {{ terrainTable?: number[] }} [opts] terrain.2da override (flags per terrain id)
 * @returns {{
 *   width: number, height: number,
 *   terrain: Uint8Array, // palette index per cell (row-major, top-left origin)
 *   flags: Uint8Array, // PathMapFlags per cell
 * }}
 */
export function parseSearchmap(resource, { terrainTable = DEFAULT_TERRAIN_FLAGS } = {}) {
	const { name, bytes } = resource;
	const bmp = decodeBmp({ name, bytes });
	if (!bmp.indices) {
		throw new Error(`searchmap ${name} is not a palettized BMP`);
	}
	const n = bmp.width * bmp.height;
	const terrain = bmp.indices; // already top-left (decodeBmp flips bottom-up rows)
	const flags = new Uint8Array(n);
	for (let i = 0; i < n; i++) flags[i] = terrainTable[terrain[i]] ?? 0;
	return { width: bmp.width, height: bmp.height, terrain, flags };
}
