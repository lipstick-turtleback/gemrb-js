// Area composition — ARE → WED → TIS floor layers, faithful to GemRB's
// TileOverlay::Draw draw order (base terrain tile, then per-bit overlay
// layers with a 50%-alpha pass and a secondary mask tile).
//
// Phase scope: day tilesets only, frame 0 of every animation (animated
// tiles are static for now — sequence playback lands with the animation
// work), wall occlusion/stencils deferred with the WED geometry commit.
// SPDX-License-Identifier: GPL-2.0-or-later

import { parseAre, parseAreEntities } from "../formats/are.js";
import { parseSearchmap } from "../formats/searchmap.js";
import { parseTis } from "../formats/tis.js";
import { parseWed, readTileCell, readTileIndices, TILE_SIZE } from "../formats/wed.js";
import { RgbaCanvas } from "../render/canvas.js";
import { TYPE_BY_EXT } from "../resources/resource-types.js";

/** GemRB: HALFTRANS — overlay water draws at half opacity on BG2. */
const OVERLAY_ALPHA = 0.5;

/**
 * @typedef {object} AreaView
 * @property {import("../formats/are.js").Are} are
 * @property {import("../formats/wed.js").Wed} wed
 * @property {RgbaCanvas} canvas floor + overlay layers, wed.width*64 × wed.height*64
 * @property {ReturnType<typeof parseAreEntities>} entities decoded ARE entity sections
 * @property {?ReturnType<typeof parseSearchmap>} searchmap PathMapFlags grid (null when the area ships no SR.bmp)
 */

/**
 * Load and composite the floor of an original-format area.
 *
 * @param {object} options
 * @param {import("../resources/scheduler.js").ResourceScheduler} options.scheduler
 * @param {string} options.name area resref (e.g. "AR0100")
 * @returns {Promise<AreaView>}
 */
export async function composeAreaView({ scheduler, name }) {
	const areBytes = await scheduler.getBytes(name, TYPE_BY_EXT.are);
	if (!areBytes) {
		throw new Error(`Area resource ${name} not found`);
	}
	const are = parseAre({ name, bytes: areBytes });
	const entities = parseAreEntities(areBytes, are);

	const wedName = are.wedResRef || name;
	const wedBytes = await scheduler.getBytes(wedName, TYPE_BY_EXT.wed);
	if (!wedBytes) {
		throw new Error(`Area tilemap ${wedName} (wed of ${name}) not found`);
	}
	const wed = parseWed({ name: wedName, bytes: wedBytes });
	if (wed.overlays.length === 0) {
		throw new Error(`WED ${wedName} has no overlay layers`);
	}

	// Search/terrain map: `<wedref>SR.bmp` (AREImporter buildTileProps).
	// Optional — areas without it cannot pathfind; the caller gets null.
	let searchmap = null;
	const srName = `${wedName}SR`;
	const srBytes = await scheduler.getBytes(srName, TYPE_BY_EXT.bmp);
	if (srBytes) {
		try {
			searchmap = parseSearchmap({ name: srName, bytes: srBytes });
		} catch {
			// malformed / unexpected BMP variant — pathfinding simply absent
		}
	}

	// Tilesets, parsed once and cached by resref (day variants).
	/** @type {Map<string, import("../formats/tis.js").Tis | null>} */
	const tilesets = new Map();
	/** @type {Map<string, Map<number, Uint8Array>>} */
	const tileCache = new Map();
	async function loadTis(resRef) {
		if (tilesets.has(resRef)) return tilesets.get(resRef);
		const bytes = await scheduler.getBytes(resRef, TYPE_BY_EXT.tis);
		let tis = null;
		if (bytes) {
			try {
				tis = parseTis({ name: resRef, bytes });
			} catch {
				tis = null; // PVR-page tilesets: metadata-only for now
			}
		}
		tilesets.set(resRef, tis);
		return tis;
	}
	async function tileRgba(resRef, index) {
		const tis = await loadTis(resRef);
		if (!tis || index >= tis.tileCount) return null;
		let cache = tileCache.get(resRef);
		if (!cache) {
			cache = new Map();
			tileCache.set(resRef, cache);
		}
		let rgba = cache.get(index);
		if (rgba === undefined) {
			rgba = tis.decodeTile(index).rgba;
			cache.set(index, rgba);
		}
		return rgba;
	}

	// Base-layer pass must succeed in GemRB (GetTileMap returns null and the
	// map fails); mirror that by requiring overlay 0's tileset.
	const baseTisName = wed.overlays[0].tileset || wedName;
	if (!(await loadTis(baseTisName))) {
		throw new Error(`Area tileset ${baseTisName} (overlay 0 of ${wedName}) not found`);
	}

	// WEDImporter::GetTileMap: layers beyond the base are loaded only for
	// mask bits the base layer actually references (usedoverlays).
	let usedOverlays = 0;
	for (let y = 0; y < wed.height; y++) {
		for (let x = 0; x < wed.width; x++) {
			usedOverlays |= readTileCell(wed, 0, x, y).overlayMask;
		}
	}
	/** @type {Array<import("../formats/wed.js").WedOverlay | null>} */
	const activeOverlays = [null];
	{
		let mask = 2;
		for (let i = 1; i < wed.overlays.length; i++) {
			if (usedOverlays & mask) {
				activeOverlays.push(wed.overlays[i]);
			} else {
				activeOverlays.push(null);
			}
			mask <<= 1;
		}
	}
	// Pre-resolve each active overlay's tile (TileOverlay::DrawOverlay uses
	// tiles[0]: the first cell of the layer's own tilemap).
	const overlayTiles = [];
	for (let z = 0; z < activeOverlays.length; z++) {
		const overlay = activeOverlays[z];
		if (!overlay) {
			overlayTiles.push(null);
			continue;
		}
		const cell = readTileCell(wed, z, 0, 0);
		const indices = readTileIndices(wed, z, cell);
		overlayTiles.push(indices.length > 0 ? { tis: overlay.tileset, index: indices[0] } : null);
	}

	const canvas = new RgbaCanvas(wed.width * TILE_SIZE, wed.height * TILE_SIZE);
	for (let y = 0; y < wed.height; y++) {
		for (let x = 0; x < wed.width; x++) {
			const cell = readTileCell(wed, 0, x, y);
			const indices = readTileIndices(wed, 0, cell);
			const dx = x * TILE_SIZE;
			const dy = y * TILE_SIZE;

			// Base terrain: animation slot 0, first frame.
			if (indices.length > 0) {
				const rgba = await tileRgba(baseTisName, indices[0]);
				if (rgba) {
					canvas.blit({ width: TILE_SIZE, height: TILE_SIZE, rgba }, dx, dy);
				}
			}

			// Overlay layers (water and friends) gated by the tile's mask bits.
			if (cell.overlayMask === 0) continue;
			let mask = 2;
			for (let z = 1; z < activeOverlays.length; z++) {
				if (activeOverlays[z] && cell.overlayMask & mask) {
					const water = overlayTiles[z];
					if (water) {
						const rgba = await tileRgba(water.tis, water.index);
						if (rgba) {
							canvas.blit({ width: TILE_SIZE, height: TILE_SIZE, rgba }, dx, dy, {
								alpha: OVERLAY_ALPHA,
							});
						}
					}
					// BG2 (LAYERED_WATER_TILES): the tile's own secondary index
					// is the blend mask drawn over the water.
					if (cell.secondary !== 0xffff) {
						const rgba = await tileRgba(baseTisName, cell.secondary);
						if (rgba) {
							canvas.blit({ width: TILE_SIZE, height: TILE_SIZE, rgba }, dx, dy);
						}
					}
				}
				mask <<= 1;
			}
		}
	}

	return { are, wed, canvas, entities, searchmap };
}
