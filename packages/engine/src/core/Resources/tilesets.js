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

import { parsePvrz } from "../../plugins/PVRZImporter/PVRZImporter.js";
import { parseTis } from "../../plugins/TISImporter/TISImporter.js";
import { LOG_LEVEL, mainLogger } from "../Logging/MainLogger.js";
import { TYPE_BY_EXT } from "../Resources/resource-types.js";

/**
 * @param {object} options
 * @param {import("../resources/scheduler.js").ResourceScheduler} options.scheduler
 * @param {(flag: number) => boolean} [options.hasFeature] gemrb.ini feature table
 *   (TISImporter::Open:44–48 — an EE game reads headerless tilesets as PVRZ refs)
 * @param {ReturnType<typeof import("../Logging/MainLogger.js").createLogger>} [options.logger]
 * @param {import("../resources/contracts.js").CompressionService} [options.compression]
 * @returns {{ existsTis: (ref: string) => Promise<boolean>, getTis: (ref: string) => Promise<import("../../plugins/TISImporter/TISImporter.js").Tis | null> }}
 */
export function createTilesetLoader({
	scheduler,
	hasFeature = () => false,
	logger = mainLogger,
	compression,
}) {
	/** @type {Map<string, import("../../plugins/TISImporter/TISImporter.js").Tis | null>} */
	const tilesets = new Map();
	/** @type {Map<string, ReturnType<typeof parsePvrz> | null>} PVRZ pages, shared */
	const pvrPages = new Map();

	// EE PVRZ tilesets: every referenced page is resolved up front (GemRB resolves
	// them lazily inside GetTilePVR; a synchronous host decode needs them loaded).
	// 0xFFFFFFFF marks an empty tile — upstream's silent GetResourceHolder miss
	// (TISImporter.cpp:120) leaves it transparent.
	async function loadPvrPage(pageName) {
		if (pvrPages.has(pageName)) return pvrPages.get(pageName);
		const raw = await scheduler.getBytes(pageName, TYPE_BY_EXT.pvrz);
		let page = null;
		if (!raw) {
			logger.once(
				`tis-pvrz-missing:${pageName}`,
				LOG_LEVEL.WARNING,
				"TISImporter",
				"PVRZ page {} not found — the tiles referencing it stay transparent",
				pageName,
			);
		} else {
			try {
				page = parsePvrz(raw, { compression });
			} catch (err) {
				logger.warning("TISImporter", "PVRZ page {} failed to decode: {}", pageName, err.message);
				page = null;
			}
		}
		pvrPages.set(pageName, page);
		return page;
	}

	async function loadTis(resRef) {
		const key = resRef.toUpperCase();
		if (tilesets.has(key)) return tilesets.get(key);
		let tis = null;
		const bytes = await scheduler.getBytes(key, TYPE_BY_EXT.tis);
		if (!bytes) {
			logger.warning("TISImporter", "tileset {} not found", key);
		} else {
			try {
				tis = parseTis({ name: key, bytes, hasFeature });
				if (tis.pvr) {
					for (const page of tis.pvrPageList()) {
						const pageName = tis.pvrzName(page);
						tis.pvrPages.set(page, page > 0xffff ? null : await loadPvrPage(pageName));
					}
				}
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
