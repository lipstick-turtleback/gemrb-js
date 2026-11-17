// Portrait raster pipeline (docs/web/ui-overhaul.md §8/§23): CRE
// smallPortrait resref (cre.js:401) → IE BMP (core/formats/bmp.js, port of
// BMPImporter) → PNG data URL, cached. Mirrors icons.js: the DOM reads
// original game bytes through <img>; the canvas stays world raster.
// SPDX-License-Identifier: GPL-2.0-or-later

import { decodeBmp, parseCre, TYPE_BY_EXT } from "@grb/core";

/**
 * @param {import("@grb/core").ResourceScheduler} scheduler
 * @param {{ logger?: (...args: unknown[]) => void }} [opts]
 */
export function createPortraitService(scheduler, { logger = () => {} } = {}) {
	/** @type {Map<string, Promise<string | null>>} CRE resref (upper) → PNG data URL */
	const urls = new Map();
	const bitmaps = new Map();

	function bitmapUrl(ref) {
		if (!bitmaps.has(ref)) {
			bitmaps.set(
				ref,
				(async () => {
					const bytes = await scheduler.getBytes(ref, TYPE_BY_EXT.bmp);
					if (!bytes) return null;
					const img = decodeBmp({ name: ref, bytes });
					const cv = document.createElement("canvas");
					cv.width = img.width;
					cv.height = img.height;
					cv.getContext("2d").putImageData(
						new ImageData(new Uint8ClampedArray(img.rgba), img.width, img.height),
						0,
						0,
					);
					return cv.toDataURL("image/png");
				})().catch((err) => {
					logger(`portrait: bad BMP ${ref}`, err);
					return null;
				}),
			);
		}
		return bitmaps.get(ref);
	}

	/**
	 * @param {string | null | undefined} creResref
	 * @returns {Promise<string | null>} null when the CRE/portrait is absent
	 */
	function portraitUrl(creResref) {
		if (!creResref) return Promise.resolve(null);
		const key = creResref.toUpperCase();
		const cached = urls.get(key);
		if (cached) return cached;
		const p = (async () => {
			const bytes = await scheduler.getBytes(key, TYPE_BY_EXT.cre).catch(() => null);
			if (!bytes) return null;
			try {
				const cre = parseCre({ name: key, bytes: bytes.slice() });
				const ref = cre.smallPortrait || cre.largePortrait;
				if (!ref) return null;
				return bitmapUrl(ref);
			} catch (err) {
				logger(`portrait: bad CRE/BMP ${key}`, err);
				return null;
			}
		})();
		urls.set(key, p);
		return p;
	}

	// GUIScripts/PortraitWindow.py:376 and GUIREC.py:127.
	return {
		portraitUrl,
		placeholderUrl: (large = false) => bitmapUrl(large ? "NOPORTLG" : "NOPORTSM"),
	};
}
