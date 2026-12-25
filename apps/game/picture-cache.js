// One RAM budget for ready host pictures. Each kind has its own keys and counters.
// SPDX-License-Identifier: GPL-2.0-or-later
import { mainLogger } from "@grb/engine";

export const DEFAULT_PICTURE_BYTES = 512_000_000;
/** For computers with little memory. */
export const SMALL_PICTURE_BYTES = 256_000_000;

/** Charge a picture and its enlarged twin (4 + 16 bytes per pixel; the graphics card alone keeps the twin once it
 * is drawn), 8 for lines or 4 for glows.
 * The insertion order of the set is the order of last use across all the individual caches. */
export function createPicturePool(initial = DEFAULT_PICTURE_BYTES) {
	let limit = initial;
	const order = new Set();
	let used = 0;
	const trim = () => {
		for (const entry of order) {
			if (used <= limit) break;
			entry.remove(entry, true);
		}
	};
	return {
		get limit() {
			return limit;
		},
		resize(bytes) {
			limit = bytes;
			trim();
		},
		cache(bytesPerPixel = 20) {
			const index = new Map();
			let pixels = 0;
			let hits = 0;
			let misses = 0;
			let evictions = 0;
			const remove = (entry, evicted) => {
				order.delete(entry);
				index.delete(entry.key);
				pixels -= entry.area;
				used -= entry.area * bytesPerPixel;
				if (evicted) evictions++;
				entry.sprite.dispose();
			};
			return {
				get size() {
					return pixels;
				},
				stats: (pending) => ({
					items: index.size,
					bytes: pixels * bytesPerPixel,
					pending,
					hits,
					misses,
					evictions,
				}),
				has: (key) => index.has(key),
				get(key, ahead = false) {
					const entry = index.get(key);
					if (!entry) {
						if (!ahead) misses++;
						return null;
					}
					if (!ahead) hits++;
					order.delete(entry);
					order.add(entry);
					return entry.sprite;
				},
				put(key, sprite) {
					const { w, h } = sprite.Frame;
					const area = w * h;
					if (!(area > 0 && area * bytesPerPixel <= limit)) {
						mainLogger.warning(
							"PictureCache",
							"Cannot keep a {}x{} picture within {} bytes",
							w,
							h,
							limit,
						);
						sprite.dispose();
						return null;
					}
					const old = index.get(key);
					if (old) remove(old, false);
					const entry = { key, sprite, area, remove };
					index.set(key, entry);
					order.add(entry);
					pixels += area;
					used += area * bytesPerPixel;
					trim();
					return sprite;
				},
				clear() {
					for (const entry of index.values()) remove(entry, false);
				},
			};
		},
	};
}
