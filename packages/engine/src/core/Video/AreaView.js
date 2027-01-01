// Area composition — ARE → WED → TIS floor layers, faithful to GemRB's
// TileOverlay::Draw draw order (base terrain tile, then per-bit overlay
// layers with a 50%-alpha pass and a secondary mask tile).
//
// What is baked here: the day or extended-night WED (`night` picks the `…N`
// tileset when the area sets AREA_TYPE.EXTENDED_NIGHT, falling back to day
// resources when a night file is missing), the static floor at frame 0, and the
// per-cell water frames the host re-composites at 15 fps (`waterFrames`,
// TileOverlay.cpp:78–95). What is not baked: per-frame animation playback for
// non-water overlays, and wall occlusion/stencils — the floor is opaque over the
// WED's wall polygons, so a wall never hides an actor standing behind it.
// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: core/TileOverlay.cpp (Draw) — the area floor/overlay composition below.

import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { LOG_LEVEL, mainLogger } from "@gemrb-js/formats/core/Logging/MainLogger.js";
import { Palette } from "@gemrb-js/formats/core/Palette.js";
import { SEARCHMAP_TILE_HEIGHT, SEARCHMAP_TILE_WIDTH } from "@gemrb-js/formats/core/Region.js";
import { TYPE_BY_EXT } from "@gemrb-js/formats/core/Resources/resource-types.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { decodeBmp } from "@gemrb-js/formats/plugins/BMPImporter/BMPImporter.js";
import {
	parseWed,
	readDoor,
	readTileCell,
	readTileIndices,
	TILE_SIZE,
} from "@gemrb-js/formats/plugins/WEDImporter/WEDImporter.js";
import { AREA_TYPE, parseAre, parseAreEntities } from "../../plugins/AREImporter/AREFormat.js";
import { createTilesetLoader } from "../Resources/tilesets.js";
import { parseSearchmap, readPathFinderCosts } from "../Searchmap.js";
import { RgbaSurface } from "./RgbaSurface.js";

/**
 * TileOverlay::DrawOverlay (TileOverlay.cpp:74–75) — the water layer draws with
 * BlitFlags::HALFTRANS only when the game has GFFlags::LAYERED_WATER_TILES (BG2/EE);
 * BG1/IWD/PST draw it opaque. The port's HALFTRANS equivalent is 0.5 alpha.
 */
const OVERLAY_ALPHA = 0.5;

/**
 * The two decisions TileOverlay::DrawOverlay makes for one overlay cell, as a pure
 * projection so both branches are testable without a baked surface: the water's alpha
 * (`HALFTRANS` only with LAYERED_WATER_TILES, :75) and the index of the tile blended over
 * the water afterwards — the tile's own secondary animation with the feature (:81–87),
 * the base animation without it (:88–92).
 *
 * @param {boolean} layeredWater GFFlags::LAYERED_WATER_TILES
 * @param {{secondary: number}} cell the WED tile cell
 * @param {number[]} indices the cell's base tile indices
 * @returns {{alpha: number, maskIndex: number|null}}
 */
export function overlayCellBlend(layeredWater, cell, indices) {
	const maskIndex = layeredWater ? cell.secondary : (indices[0] ?? 0xffff);
	return {
		alpha: layeredWater ? OVERLAY_ALPHA : 1,
		maskIndex: maskIndex === undefined || maskIndex === 0xffff ? null : maskIndex,
	};
}

/**
 * @typedef {object} AreaView
 * @property {import("../formats/are.js").Are} are
 * @property {import("../formats/wed.js").Wed} wed
 * @property {RgbaSurface} surface floor + overlay layers, wed.width*64 × wed.height*64
 * @property {ReturnType<typeof parseAreEntities>} entities decoded ARE entity sections
 * @property {{cells: Array<{x:number,y:number,base:number|null,layers:Array<{z:number,mask:number|null,alpha:number}>}>, tiles: Map<number, Uint8Array>, water: Map<number, Uint8Array[]>}} anim
 *   water cells for `floor: true` only (the live `floor: false` path nulls them): the bake's
 *   frame-0 descriptors; `TileOverlay.draw` cycles each cell's frame, nothing else composites.
 * @property {?ReturnType<typeof parseSearchmap>} searchmap PathMapFlags grid (null when the area ships no SR.bmp)
 * @property {Array<{name: string, closed: boolean, cells: Array<{x: number, y: number, secondary?: Uint8Array}>}>} doorArt
 *   WED door entries: `name` upper-case short name (ARE doors match on it,
 *   `closed` = BaseClosed; the secondary (anim[1]) art run shows iff
 *   `isDoorOpen() !== closed`, mechanics/world/doors.md §14), `cells` are overlay-0 tile
 *   coordinates with the anim[1] tile RGBA where the cell has a secondary.
 */

/**
 * Load and composite the floor of an original-format area.
 *
 * @param {object} options
 * @param {import("../resources/scheduler.js").ResourceScheduler} options.scheduler
 * @param {string} options.name area resref (e.g. "AR0100")
 * @param {ReturnType<typeof import("@gemrb-js/formats/core/Logging/MainLogger.js").createLogger>} [options.logger]
 * @param {(flag: number) => boolean} [options.hasFeature] gemrb.ini feature table; it selects the
 *   ARE info points' INFOPOINT_DIALOGS tail (AREImporter.cpp:598–603)
 * @returns {Promise<AreaView>}
 */
export async function composeAreaView({
	scheduler,
	name,
	logger = mainLogger,
	night = false,
	compression,
	floor = true,
	hasFeature = () => false,
	loadTable = null,
}) {
	const ref = name.toUpperCase();
	const areBytes = await scheduler.getBytes(name, TYPE_BY_EXT.are);
	if (!areBytes) {
		logger.error("ARE", "{}: area resource not found anywhere in this install", ref);
		throw new Error(`Area resource ${name} not found`);
	}
	// AREImporter.cpp:346–348 — AUTOMAP_INI (PST) adds one header dword
	const are = parseAre({ name, bytes: areBytes }, { hasFeature });
	const entities = parseAreEntities(areBytes, are, { hasFeature });

	const wedName = are.wedResRef || name;
	// Night mode (AREImporter::GetMap/ChangeMap, AREImporter.cpp:1423–1427,361–372): an area
	// without AT_EXTENDED_NIGHT is forced to day. Night swaps in the `{wed:.7}N` tilemap and the
	// `LN` lightmap; searchmap/heightmap stay the day files. Missing night resources fall back to
	// day (GemRB's ChangeMap would fail and leave the day map; the web host prefers to keep going).
	const nightMode = Boolean(night) && Boolean(are.areaType & AREA_TYPE.EXTENDED_NIGHT);
	let wedFile = wedName;
	if (nightMode) {
		const nightWed = `${wedName.slice(0, 7)}N`;
		if (await scheduler.getBytes(nightWed, TYPE_BY_EXT.wed)) wedFile = nightWed;
	}
	const wedBytes = await scheduler.getBytes(wedFile, TYPE_BY_EXT.wed);
	if (!wedBytes) {
		logger.error(
			"ARE",
			"{}: tilemap {} (wed of {}) not found — floor cannot be built",
			ref,
			wedName,
			ref,
		);
		throw new Error(`Area tilemap ${wedName} (wed of ${name}) not found`);
	}
	const wed = parseWed({ name: wedFile, bytes: wedBytes });
	if (wed.overlays.length === 0) {
		logger.error("ARE", "WED {} has no overlay layers — not composable", wedName);
		throw new Error(`WED ${wedName} has no overlay layers`);
	}

	const searchmap = loadAreaSearchmap({
		scheduler,
		ref,
		wedName,
		wed,
		nightMode,
		logger,
		loadTable,
	});

	// `floor: false` — the engine draws the terrain from its TileMap (WEDImporter::GetTileMap,
	// draw-move milestone 4); the host only needs the records, walls and searchmap.
	if (!floor) {
		return {
			night: nightMode,
			are,
			wed,
			surface: null,
			entities,
			searchmap,
			doorArt: [],
			anim: null,
			size: { w: wed.width * TILE_SIZE, h: wed.height * TILE_SIZE },
		};
	}

	// Tilesets come from the shared loader (core/Resources/tilesets.js), the same one
	// `grb area` drives the ported TileMap chain through (r1685 W10-WORLD-5).
	const tilesets = createTilesetLoader({ scheduler, hasFeature, logger, compression });
	/** @type {Map<string, Map<number, Uint8Array>>} */
	const tileCache = new Map();
	const loadTis = tilesets.getTis;
	async function tileRgba(resRef, index) {
		const tis = await loadTis(resRef);
		if (!tis) return null;
		if (index >= tis.tileCount) {
			logger.once(
				`are-tile-oob:${ref}:${resRef}:${index}`,
				LOG_LEVEL.WARNING,
				"ARE",
				"{} tile cell references tile {} of {} which has only {} tiles — cell left blank",
				ref,
				index,
				resRef,
				tis.tileCount,
			);
			return null;
		}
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
	// WEDImporter::AddOverlay (WEDImporter.cpp:80–91): extended-night WEDs of 6-char tilesets
	// (BG1-style) reference the day TIS, so `…N` is used when it exists.
	const tisFor = async (tileset) => {
		if (
			nightMode &&
			tileset.length === 6 &&
			(await scheduler.getBytes(`${tileset}N`, TYPE_BY_EXT.tis))
		)
			return `${tileset}N`;
		return tileset;
	};
	const baseTisName = await tisFor(wed.overlays[0].tileset || wedName);
	if (!(await loadTis(baseTisName))) {
		logger.error(
			"ARE",
			"{}: tileset {} (overlay 0 of {}) not found — floor cannot be built",
			ref,
			baseTisName,
			wedName,
		);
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
	// TileOverlay::DrawOverlay gates BOTH the half-transparent water and the secondary
	// blend mask on this feature (:75, :81); the alternative (BG1) path blends the base.
	const layeredWater = Boolean(hasFeature(GFFlags.LAYERED_WATER_TILES));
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
		overlayTiles.push(
			indices.length > 0
				? { tis: await tisFor(overlay.tileset), index: indices[0], all: indices }
				: null,
		);
	}

	// Door art: ARE doors ↔ WED door table entries. TileMap::AddDoor resolves
	// WEDImporter::GetDoorIndices(shortName, BaseClosed) (AREImporter.cpp:903–906,
	// WEDImporter.cpp:223–259 — matched by short name, cells read from
	// DoorTilesOffset+DoorTileStart*2, BaseClosed = DoorClosed != 0), and
	// Door::ToggleTiles sets `tileIndex = State ? !closedIndex : closedIndex` on
	// every one of those overlay-0 cells (Scriptable/Door.cpp:103–124). GemRB
	// redraws overlay 0 wholesale every frame (TileMap::DrawOverlays →
	// Map.cpp:959; Tile::GetAnimation() = anim[tileIndex] ?: anim[0], Tile.h:18–50).
	// tileIndex 1 = the SECONDARY run (parallel single index per cell,
	// secondary == 0xffff means none — GemRB then keeps anim[0] forever, so
	// `closedIndex` is irrelevant to the swap and only picks WHICH run is the
	// closed art: on BG2's typical DoorClosed=1 doors the primary anim[0] run
	// we bake into the floor is the OPEN doorway and anim[1] is the closed
	// door — pinned on the AR0602/DOOR01 tile (54,19), mechanics/world/doors.md §14).
	// Net law for the renderer: blit the secondary over the baked floor iff
	// `isDoorOpen() !== closed`. Deviation (same phase scope as the missing
	// MOS background): the secondary composites over the baked primary tile,
	// where GemRB composites over the MOS floor.
	const doorArt = [];
	for (let i = 0; i < wed.doorsCount; i++) {
		const d = readDoor(wed, i);
		const cells = [];
		for (const t of d.tiles) {
			const x = t % wed.width;
			const y = Math.floor(t / wed.width);
			if (y >= wed.height) {
				logger.once(
					`are-door-cell:${ref}:${d.name}:${t}`,
					LOG_LEVEL.WARNING,
					"{}: door {} references overlay cell {} outside the tilemap",
					ref,
					d.name,
					t,
				);
				continue;
			}
			const cell = readTileCell(wed, 0, x, y);
			cells.push({
				x,
				y,
				secondary:
					cell.secondary !== 0xffff
						? ((await tileRgba(baseTisName, cell.secondary)) ?? undefined)
						: undefined,
			});
		}
		doorArt.push({ name: d.name.toUpperCase(), closed: d.closed, cells });
	}

	// Animated water (TileOverlay::DrawOverlay: the overlay tile is an Animation over ALL of
	// its indices, NextFrame() at 15 fps, TileOverlay.cpp:78–95). The floor is baked at frame 0;
	// this table lets the host re-composite just the water cells per frame.
	/** @type {Map<number, Uint8Array[]>} overlay layer z → decoded water frames */
	const waterFrames = new Map();
	for (let z = 1; z < overlayTiles.length; z++) {
		const water = overlayTiles[z];
		if (!water || water.all.length < 2) continue;
		const frames = [];
		for (const idx of water.all) {
			const rgba = await tileRgba(water.tis, idx);
			if (rgba) frames.push(rgba);
		}
		if (frames.length > 1) waterFrames.set(z, frames);
	}
	/** @type {Map<number, Uint8Array>} base-tis tile index → RGBA for cells re-composited per frame */
	const animTiles = new Map();
	/** @type {Array<{x:number,y:number,base:number|null,layers:Array<{z:number,mask:number|null}>}>} */
	const animCells = [];

	const surface = new RgbaSurface(wed.width * TILE_SIZE, wed.height * TILE_SIZE);
	let blankBaseTiles = 0;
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
					surface.blit({ width: TILE_SIZE, height: TILE_SIZE, rgba }, dx, dy);
				} else {
					blankBaseTiles++;
				}
			}

			// Overlay layers (water and friends) gated by the tile's mask bits.
			if (cell.overlayMask === 0) continue;
			/** @type {{x:number,y:number,base:number|null,layers:Array<{z:number,mask:number|null,alpha:number}>}|null} */
			let animCell = null;
			let mask = 2;
			for (let z = 1; z < activeOverlays.length; z++) {
				if (activeOverlays[z] && cell.overlayMask & mask) {
					const water = overlayTiles[z];
					// One feature-gated law for the static blit and the animated contract
					// (TileOverlay.cpp:74–92): the mask tile and the overlay's HALFTRANS alpha.
					const blend = overlayCellBlend(layeredWater, cell, indices);
					if (waterFrames.has(z)) {
						if (!animCell) {
							animCell = { x, y, base: indices.length > 0 ? indices[0] : null, layers: [] };
							animCells.push(animCell);
							if (animCell.base !== null && !animTiles.has(animCell.base)) {
								const b = await tileRgba(baseTisName, animCell.base);
								if (b) animTiles.set(animCell.base, b);
							}
						}
						// LAYERED_WATER_TILES picks anim[1] (the secondary) as the mask,
						// otherwise anim[0] — BG1's own terrain tile (TileOverlay.cpp:81–92);
						// the overlay frame is HALFTRANS only with the feature (:75, W15-16).
						const maskIdx = blend.maskIndex;
						if (maskIdx !== null && !animTiles.has(maskIdx)) {
							const m = await tileRgba(baseTisName, maskIdx);
							if (m) animTiles.set(maskIdx, m);
						}
						animCell.layers.push({ z, mask: maskIdx, alpha: blend.alpha });
					}
					if (water) {
						const rgba = await tileRgba(water.tis, water.index);
						if (rgba) {
							surface.blit(
								{ width: TILE_SIZE, height: TILE_SIZE, rgba },
								dx,
								dy,
								blend.alpha === 1 ? {} : { alpha: blend.alpha },
							);
						}
					}
					if (blend.maskIndex !== null) {
						const rgba = await tileRgba(baseTisName, blend.maskIndex);
						if (rgba) {
							surface.blit({ width: TILE_SIZE, height: TILE_SIZE, rgba }, dx, dy);
						}
					}
				}
				mask <<= 1;
			}
		}
	}

	if (blankBaseTiles > 0) {
		logger.warning(
			"ARE",
			"{}: {} of {} base tiles blank (tileset gaps) — see tileset warnings above",
			ref,
			blankBaseTiles,
			wed.width * wed.height,
		);
	}
	logger.message(
		"ARE",
		"composed {}: {}×{} px floor, {} active overlay layer(s) of {}, searchmap {}",
		ref,
		surface.width,
		surface.height,
		activeOverlays.filter((o) => o !== null).length,
		wed.overlays.length - 1,
		searchmap ? "loaded" : "absent",
	);

	return {
		night: nightMode,
		are,
		wed,
		surface,
		entities,
		searchmap,
		doorArt,
		anim: { cells: animCells, tiles: animTiles, water: waterFrames },
	};
}

/**
 * The area's TileProps, read synchronously the way AREImporter::GetMap builds them
 * (AREImporter.cpp:183–259): the grid extent from the WED tilemap, then `<wedref>SR.bmp`
 * (terrain/PathMapFlags), `<wedref>HT.bmp` (elevation) and the `<wed:.6>LM` (day) / `LN`
 * (night) lightmap. Null when the area has no searchmap (actors will not pathfind there).
 * Engine data, shared by the host view and the engine's lazy area load.
 * @param {{
 *   scheduler: { getBytesSync(ref: string, type: number): Uint8Array|null },
 *   ref: string,
 *   wedName: string,
 *   wed?: any,
 *   nightMode?: boolean,
 *   logger?: any,
 * }} o `wed` = an already-parsed WED (composeArea has one); omitted → read `wedName`
 */
export function loadAreaSearchmap({
	scheduler,
	ref,
	wedName,
	wed = null,
	nightMode = false,
	logger = mainLogger,
	loadTable = null,
}) {
	// MakeTileProps (AREImporter.cpp:213–218) sizes the grid from the WED's tile
	// extent — `mapPixels = tm->GetMapSize()`, then
	// (w / SEARCHMAP_TILE_WIDTH, ceil(h / SEARCHMAP_TILE_HEIGHT)) — not from the
	// bitmaps: the shipped HT/SR/LM images are occasionally cropped, and the cells
	// they do not cover have to keep the channel defaults instead of shrinking the
	// grid (w9-WORLD-3). The WED is read here when the caller has not parsed it yet
	// (engine Map load), matching upstream's GetTileMap-before-MakeTileProps order.
	let tm = wed;
	if (!tm) {
		const wedBytes = scheduler.getBytesSync(wedName, TYPE_BY_EXT.wed);
		if (wedBytes) {
			try {
				tm = parseWed({ name: wedName, bytes: wedBytes });
			} catch (err) {
				logger.error("ARE", "{}: tilemap {} failed to parse: {}", ref, wedName, err.message);
			}
		}
	}
	const size = tm
		? {
				w: Math.trunc((tm.width * TILE_SIZE) / SEARCHMAP_TILE_WIDTH),
				h: Math.ceil((tm.height * TILE_SIZE) / SEARCHMAP_TILE_HEIGHT),
			}
		: null;

	// Search/terrain map: `<wedref>SR.bmp` (AREImporter buildTileProps).
	let searchmap = null;
	const srName = `${wedName}SR`;
	const srBytes = scheduler.getBytesSync(srName, TYPE_BY_EXT.bmp);
	if (!srBytes) {
		logger.message("ARE", "{}: no searchmap {} — pathfinding disabled for this area", ref, srName);
		return null;
	}
	if (!size)
		logger.error(
			"ARE",
			"{}: no tilemap {} for the searchmap extent — falling back to the {} grid",
			ref,
			wedName,
			srName,
		);

	// Heightmap `<wedref>HT` — the ELEVATION channel (AREImporter.cpp:206–211). Upstream
	// throws when it is missing; the lookup keeps the default elevation and says so.
	const htName = `${wedName.slice(0, 6)}HT`;
	let heightmap = null;
	const htBytes = scheduler.getBytesSync(htName, TYPE_BY_EXT.bmp);
	if (htBytes) {
		try {
			heightmap = loadImageAs8bit(decodeBmp({ name: htName, bytes: htBytes }));
		} catch (err) {
			logger.warning("ARE", "{}: heightmap {} failed to parse: {}", ref, htName, err.message);
		}
	} else {
		logger.error(
			"ARE",
			"{}: no heightmap {} — every cell keeps the default elevation",
			ref,
			htName,
		);
	}

	// Lightmap `<wed:.6>LM` (day) / `LN` (night) — MakeTileProps packs it as the per-cell
	// LIGHTING channel whose palette resolves GetLighting (Map.cpp:2279–2283).
	let lm = null;
	let lmName = `${wedName.slice(0, 6)}${nightMode ? "LN" : "LM"}`;
	let lmBytes = scheduler.getBytesSync(lmName, TYPE_BY_EXT.bmp);
	if (!lmBytes && nightMode) {
		lmName = `${wedName.slice(0, 6)}LM`;
		lmBytes = scheduler.getBytesSync(lmName, TYPE_BY_EXT.bmp);
	}
	if (lmBytes) {
		try {
			// LoadImageAs8bit (AREImporter.cpp:139–154, called at :193)
			lm = loadImageAs8bit(decodeBmp({ name: lmName, bytes: lmBytes }));
		} catch (err) {
			logger.warning("ARE", "{}: lightmap {} failed to parse: {}", ref, lmName, err.message);
		}
	} else {
		logger.error("ARE", "{}: no lightmap {} — actor lighting will fall back to black", ref, lmName);
	}

	try {
		// PathFinderCosts (AREImporter.cpp:60–102): the SR palette index is a terrain id and
		// the flag comes from terrain.2da, not from the built-in fallback array.
		const terrainTable = readPathFinderCosts(loadTable).passable;
		searchmap = parseSearchmap(
			{ name: srName, bytes: srBytes },
			{ terrainTable, size, elevation: heightmap, lighting: lm },
		);
		if (lm) searchmap.lightPalette = lm.palette;
	} catch (err) {
		// malformed / unexpected BMP variant — pathfinding simply absent
		logger.warning(
			"ARE",
			"{}: searchmap {} ({}) failed to parse — actors will not pathfind here: {}",
			ref,
			srName,
			srBytes.length,
			err.message,
		);
	}
	return searchmap;
}

/**
 * LoadImageAs8bit (AREImporter.cpp:139–154) for a decoded BMP. A paletted image passes through.
 *
 * Port deviation (rule 25; TRUELIGHT-1): a truecolour one keeps its colours. Upstream converts it with
 * `SDL_ConvertSurfaceFormat(…, SDL_PIXELFORMAT_INDEX8)` (SDLSurfaceSprite2D.cpp:115–124), whose fresh palette is white
 * in all 256 entries, so the whole map becomes entry 0: figures stand fully lit in the dark, and the ground is of one
 * height. That hits the city of Baldur's Gate at night, where every `LN` map is truecolour.
 * @param {{width:number,height:number,indices?:Uint8Array,palette?:any,rgba?:Uint8Array}} image
 */
export function loadImageAs8bit(image) {
	if (image.indices && image.palette) return image;
	const { width, height, rgba } = image;
	const { indices, colors } = reduceColors(rgba, width * height);
	const palette = new Palette();
	palette.rgba.set(colors);
	palette.updateVersion();
	return { width, height, indices, palette };
}

/**
 * The 256 colours that stand best for a picture, by median cut: the group with the widest channel is halved until there
 * are 256 groups or each holds one colour. Up to 256 different colours stay exactly as they are.
 */
function reduceColors(rgba, count) {
	const counts = new Map();
	const at = (i) => (rgba[i * 4] << 16) | (rgba[i * 4 + 1] << 8) | rgba[i * 4 + 2];
	for (let i = 0; i < count; i++) counts.set(at(i), (counts.get(at(i)) ?? 0) + 1);
	const channel = (color, shift) => (color >> shift) & 0xff;
	const measure = (list) => {
		let widest = { list, shift: 0, range: 0 };
		for (const shift of [16, 8, 0]) {
			let low = 255;
			let high = 0;
			for (const color of list) {
				low = Math.min(low, channel(color, shift));
				high = Math.max(high, channel(color, shift));
			}
			if (high - low > widest.range) widest = { list, shift, range: high - low };
		}
		return widest;
	};
	const groups = [measure([...counts.keys()])];
	while (groups.length < 256) {
		const next = groups.reduce((a, b) => (b.range > a.range ? b : a));
		if (next.range === 0) break; // every group is one colour
		const sorted = next.list.sort((a, b) => channel(a, next.shift) - channel(b, next.shift));
		const middle = sorted.length >> 1;
		groups.splice(
			groups.indexOf(next),
			1,
			measure(sorted.slice(0, middle)),
			measure(sorted.slice(middle)),
		);
	}
	const colors = new Uint8Array(256 * 4);
	const indexOf = new Map();
	for (const [index, { list }] of groups.entries()) {
		const total = list.reduce((sum, color) => sum + counts.get(color), 0);
		for (const [byte, shift] of [16, 8, 0].entries()) {
			const sum = list.reduce((all, color) => all + channel(color, shift) * counts.get(color), 0);
			colors[index * 4 + byte] = total ? Math.round(sum / total) : 0;
		}
		colors[index * 4 + 3] = 255;
		for (const color of list) indexOf.set(color, index);
	}
	const indices = new Uint8Array(count);
	for (let i = 0; i < count; i++) indices[i] = indexOf.get(at(i));
	return { indices, colors };
}
