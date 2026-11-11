// Item icon raster pipeline: ITM → inventoryIcon resref → BAM frame 0 →
// PNG data URL, cached. Serves the Preact inventory/chest windows (DOM
// <img> chrome, per the rendering split law: glyph UI chrome reads bitmaps
// through <img>, the canvas stays world raster).
//
// Palette law: item icons are V1 BAMs carrying their own embedded palette
// (bam.js note: "V1 embedded palette; V2 uses the global palette"), so
// decodeFrame() without an override palette is exactly what GemRB draws —
// Item::GetIconBitmap takes frame 0 of Item::Icon. There is no colors.pal
// to load: the BG2 demo disc ships zero .pal files (the classic engine had
// the global palette compiled in; GemRB reads V1 palettes only). A V2 icon
// would draw with decodeFrame's default handling — a documented deviation,
// and no BG2 item icon is V2.
//
// SPDX-License-Identifier: GPL-2.0-or-later

import { parseBam, parseItm, TYPE_BY_EXT } from "@grb/core";
import { webCompression } from "@grb/platform-web/compression";

/**
 * @typedef {object} ItemMeta
 * @property {string} resref
 * @property {string} name TLK long name, falling back to the resref
 * @property {string | null} icon inventoryIcon resref
 * @property {string | null} groundIcon ground icon resref
 * @property {number} price
 * @property {number} weight
 * @property {number} stackAmount disc MaxStackAmount; 1 = not stackable (ITMImporter.cpp:171–173)
 * @property {number} itemType
 * @property {number} descIdentified identified description strref (IESDP itm_v1 0x54)
 * @property {number} descUnidentified unidentified description strref (0x50)
 */

/**
 * @param {import("@grb/core").ResourceScheduler} scheduler
 * @param {{ tlk?: (strref: number) => Promise<string>, logger?: (...args: unknown[]) => void }} [opts]
 */
export function createIconService(scheduler, { tlk, logger = () => {} } = {}) {
	/** @type {Map<string, Promise<string | null>>} icon resref (upper) → PNG data URL */
	const iconUrls = new Map();
	/** @type {Map<string, Promise<ItemMeta>>} item resref (upper) → meta */
	const metas = new Map();

	/**
	 * @param {string} resref ITM resref
	 * @returns {Promise<ItemMeta>} a resref-only meta when the ITM is missing
	 */
	function itemMeta(resref) {
		const key = resref.toUpperCase();
		const cached = metas.get(key);
		if (cached) return cached;
		const p = (async () => {
			/** @type {ItemMeta} */
			const meta = {
				resref,
				name: resref,
				icon: null,
				groundIcon: null,
				price: 0,
				weight: 0,
				stackAmount: 0,
				itemType: 0,
			};
			const bytes = await scheduler.getBytes(resref, TYPE_BY_EXT.itm).catch(() => null);
			if (!bytes) return meta;
			try {
				const itm = parseItm({ name: resref, bytes: bytes.slice() });
				meta.icon = itm.inventoryIcon || null;
				meta.groundIcon = itm.groundIcon || null;
				meta.price = itm.price;
				meta.weight = itm.weight;
				meta.stackAmount = itm.stackAmount;
				meta.itemType = itm.itemType;
				meta.descIdentified = itm.descIdentified ?? 0;
				meta.descUnidentified = itm.descUnidentified ?? 0;
				if (itm.longNameStrRef && tlk) {
					const text = await tlk(itm.longNameStrRef);
					if (text) meta.name = text;
				}
			} catch (err) {
				logger(`icon: bad ITM ${resref}`, err);
			}
			return meta;
		})();
		metas.set(key, p);
		return p;
	}

	/**
	 * @param {string} iconResref BAM resref from ITM.inventoryIcon
	 * @returns {Promise<string | null>} PNG data URL, null when undecodable
	 */
	function iconUrl(iconResref) {
		if (!iconResref) return Promise.resolve(null);
		const key = iconResref.toUpperCase();
		const cached = iconUrls.get(key);
		if (cached) return cached;
		const p = (async () => {
			const bytes = await scheduler.getBytes(iconResref, TYPE_BY_EXT.bam).catch(() => null);
			if (!bytes) return null;
			try {
				const bam = await parseBam({ name: iconResref, bytes }, { compression: webCompression });
				// Frame 0 with the V1 embedded palette (Item::GetIconBitmap).
				const f = bam.decodeFrame(0);
				if (!f || f.w < 2 || f.h < 2) return null;
				const cv = document.createElement("canvas");
				cv.width = f.w;
				cv.height = f.h;
				cv.getContext("2d").putImageData(
					new ImageData(new Uint8ClampedArray(f.rgba), f.w, f.h),
					0,
					0,
				);
				return cv.toDataURL("image/png");
			} catch (err) {
				logger(`icon: bad BAM ${iconResref}`, err);
				return null;
			}
		})();
		iconUrls.set(key, p);
		return p;
	}

	/** Convenience: meta + icon URL in one await. */
	async function describe(resref) {
		const meta = await itemMeta(resref);
		return { ...meta, url: await iconUrl(meta.icon) };
	}

	return { itemMeta, iconUrl, describe };
}
