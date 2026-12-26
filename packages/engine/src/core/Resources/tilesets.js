// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: shared tileset loader for the ported area chain. Upstream's
// TISImporter owns the parse (`Open`, plugins/TISImporter/TISImporter.cpp:36–90) and
// resolves PVRZ pages lazily through ResourceManager (`GetTilePVR`, :88–135); this
// module is the port's one place that does both for a synchronous draw path, so the
// AreaView compositor and any host driving `TileMap::DrawOverlays` read tilesets
// through the same implementation (r1685 W10-WORLD-5).
//
// Tileset loading for the ported area chain: one implementation of
// `TISImporter::Open`/`GetTilePVR` (plugins/TISImporter/TISImporter.cpp:36–135) plus
// the EE PVRZ page resolution GemRB does lazily inside `Blit`.
//
// r1685 W10-WORLD-5: lifted out of core/Video/AreaView.js so both the compositor and
// anything else driving the ported terrain path (`TileMap::DrawOverlays` →
// `TileOverlay::Draw`, TileMap.cpp:143–146 / TileOverlay.cpp:18–95) reads tilesets
// through the same loader. A tileset is parsed once per resref and its PVRZ pages
// once per page, so an area that shares a page between tilesets decodes it once —
// upstream's GetResourceHolder cache has the same effect.

import { LOG_LEVEL, mainLogger } from "@gemrb-js/formats/core/Logging/MainLogger.js";
import { TYPE_BY_EXT } from "@gemrb-js/formats/core/Resources/resource-types.js";
import { parsePvrz } from "@gemrb-js/formats/plugins/PVRZImporter/PVRZImporter.js";
import { parseTis } from "@gemrb-js/formats/plugins/TISImporter/TISImporter.js";

/**
 * TISImporter::Open + GetTilePVR (plugins/TISImporter/TISImporter.cpp:36–135) — the one
 * implementation of "parse a tileset and resolve its PVRZ pages". Both caches in the port
 * (this module's async loader and the boot cache's synchronous one) call it, so the
 * decode, the page-resolution rules and the missing-page dedup key exist once (r1702 J5;
 * the duplicate descendant was a rule-11 violation and made an area with a missing page
 * log two different warnings).
 *
 * @param {{ name: string, bytes: Uint8Array, getPage: (pageName: string) => Uint8Array|null,
 *   hasFeature?: (flag: number) => boolean, logger?: object, compression?: object }} options
 * @returns {import("@gemrb-js/formats/plugins/TISImporter/TISImporter.js").Tis | null}
 */
export function decodeTileset({
	name,
	bytes,
	getPage,
	hasFeature = () => false,
	logger = mainLogger,
	compression,
}) {
	let tis = null;
	try {
		tis = parseTis({ name, bytes, hasFeature });
	} catch (err) {
		logger.warning(
			"TISImporter",
			"tileset {} failed to parse ({} B) — tiles using it are skipped: {}",
			name,
			bytes.length,
			err.message,
		);
		return null;
	}
	resolveTilesetPages(tis, { name, getPage, logger, compression });
	return tis;
}

/** The PVRZ page half of GetTilePVR, shared by both caches (see decodeTileset).
 * `getPage` returns the page's **raw bytes**; `decodedPages` is an optional shared cache
 * so an area that reuses a page across tilesets decodes it once (GetResourceHolder's
 * effect upstream). */
export function resolveTilesetPages(
	tis,
	{ name = tis?.name ?? "", getPage, logger = mainLogger, compression, decodedPages = null },
) {
	if (!tis?.pvr) return tis;
	for (const page of tis.pvrPageList()) {
		// page 0xFFFFFFFF marks a blank tile: upstream's silent GetResourceHolder miss
		// (TISImporter.cpp:120) leaves it transparent.
		if (page > 0xffff) {
			tis.pvrPages.set(page, null);
			continue;
		}
		let pageName = tis.pvrzName(page);
		let raw = getPage(pageName);
		// A night tileset whose install ships no `…N`-page: upstream's literal `{:.4}` name
		// (which drops the night marker) is the day page, so that is the fallback — logged,
		// because a night tileset reading day art is a visible divergence (rule 12).
		if (!raw && tis.nightSuffix?.()) {
			const dayName = tis.pvrzDayName(page);
			const dayRaw = getPage(dayName);
			if (dayRaw) {
				logger.once?.(
					`tis-pvrz-night-fallback:${pageName}`,
					LOG_LEVEL.WARNING,
					"TISImporter",
					"night tileset {} has no PVRZ page {} — using the day page {} (TISImporter.cpp:112–121)",
					name,
					pageName,
					dayName,
				);
				pageName = dayName;
				raw = dayRaw;
			}
		}
		// A page already decoded by another tileset (the shared cache) is reused without a
		// second getPage/parse — the effect GetResourceHolder has upstream.
		if (decodedPages?.has(pageName)) {
			tis.pvrPages.set(page, decodedPages.get(pageName));
			continue;
		}
		if (!raw) {
			logger.once?.(
				`tis-pvrz-missing:${pageName}`,
				LOG_LEVEL.WARNING,
				"TISImporter",
				"tileset {} references missing PVRZ page {}",
				name,
				pageName,
			);
			tis.pvrPages.set(page, null);
			continue;
		}
		try {
			const decoded = parsePvrz(raw, { compression });
			decodedPages?.set(pageName, decoded);
			tis.pvrPages.set(page, decoded);
		} catch (err) {
			logger.once?.(
				`tis-pvrz-bad:${pageName}`,
				LOG_LEVEL.WARNING,
				"TISImporter",
				"PVRZ page {} of {} failed to decode: {}",
				pageName,
				name,
				err?.message ?? err,
			);
			tis.pvrPages.set(page, null);
		}
	}
	return tis;
}

/**
 * @param {object} options
 * @param {import("../resources/scheduler.js").ResourceScheduler} options.scheduler
 * @param {(flag: number) => boolean} [options.hasFeature] gemrb.ini feature table
 *   (TISImporter::Open:44–48 — an EE game reads headerless tilesets as PVRZ refs)
 * @param {ReturnType<typeof import("@gemrb-js/formats/core/Logging/MainLogger.js").createLogger>} [options.logger]
 * @param {import("../resources/contracts.js").CompressionService} [options.compression]
 * @returns {{ existsTis: (ref: string) => Promise<boolean>, getTis: (ref: string) => Promise<import("@gemrb-js/formats/plugins/TISImporter/TISImporter.js").Tis | null> }}
 */
export function createTilesetLoader({
	scheduler,
	hasFeature = () => false,
	logger = mainLogger,
	compression,
}) {
	/** @type {Map<string, import("@gemrb-js/formats/plugins/TISImporter/TISImporter.js").Tis | null>} */
	const tilesets = new Map();
	/** @type {Map<string, Uint8Array>} page bytes, fetched once */
	const pvrBytes = new Map();
	/** @type {Map<string, ReturnType<typeof parsePvrz> | null>} decoded pages, shared */
	const decodedPages = new Map();

	// EE PVRZ tilesets: every referenced page's bytes are fetched up front (GemRB
	// resolves them lazily inside GetTilePVR; a synchronous host decode needs them
	// loaded). The **decode** is the shared resolveTilesetPages, so a page reused by
	// several tilesets is parsed once, exactly like GetResourceHolder's cache.
	async function loadPvrBytes(pageName) {
		if (pvrBytes.has(pageName)) return pvrBytes.get(pageName);
		const raw = await scheduler.getBytes(pageName, TYPE_BY_EXT.pvrz);
		if (raw) pvrBytes.set(pageName, raw);
		return raw ?? null;
	}

	async function loadTis(resRef) {
		const key = resRef.toUpperCase();
		if (tilesets.has(key)) return tilesets.get(key);
		let tis = null;
		const bytes = await scheduler.getBytes(key, TYPE_BY_EXT.tis);
		if (!bytes) {
			logger.warning("TISImporter", "tileset {} not found", key);
		} else {
			// The shared decoder owns the parse and the page rules (decodeTileset /
			// resolveTilesetPages above); an async scheduler only has to fetch each page's
			// bytes first, so the parse result is resolved in a second pass.
			try {
				tis = parseTis({ name: key, bytes, hasFeature });
			} catch (err) {
				tis = null;
				logger.warning(
					"TISImporter",
					"tileset {} failed to parse ({} B) — tiles using it are skipped: {}",
					key,
					bytes.length,
					err.message,
				);
			}
			if (tis?.pvr) {
				for (const page of tis.pvrPageList()) {
					if (page > 0xffff) continue;
					// Preload the page the resolution will read: the night page when the tileset
					// is a night variant, else the day page it falls back to (r2208).
					if (!(await loadPvrBytes(tis.pvrzName(page))) && tis.nightSuffix?.()) {
						await loadPvrBytes(tis.pvrzDayName(page));
					}
				}
				resolveTilesetPages(tis, {
					name: key,
					getPage: (pageName) => pvrBytes.get(pageName) ?? null,
					logger,
					compression,
					decodedPages,
				});
			}
		}
		tilesets.set(key, tis);
		return tis;
	}

	return {
		getTis: loadTis,
		/** True when the tileset resource exists (GetTileMap's `existsTis` probe). */
		async existsTis(ref) {
			if (tilesets.has(ref.toUpperCase())) return tilesets.get(ref.toUpperCase()) !== null;
			return (await loadTis(ref)) !== null;
		},
	};
}
