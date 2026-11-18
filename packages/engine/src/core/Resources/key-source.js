/**
 * KEY+archive resource source — combines a parsed `chitin.key` with lazily
 * opened BIF archives, porting KEYImporter::GetStream including the
 * "BIFF-less, KEY'd games (demo)" case: a locator pointing past the BIF
 * table is simply a miss, and loose override files serve those resources.
 */

import { openBifArchive } from "../../plugins/BIFImporter/BIFImporter.js";
import { splitLocator } from "../../plugins/KEYImporter/KEYImporter.js";
import { LOG_LEVEL, mainLogger } from "../Logging/MainLogger.js";

/**
 * @typedef {(keyPath: string) => Promise<import("./contracts.js").RandomAccessFile|null>} BifPathResolver
 *   Resolves a KEY-stored archive path (e.g. `DATA/CHITIN.BIF`) against the
 *   installation's candidate directories; null when the archive is missing.
 */

export class KeySource {
	/**
	 * @param {import("../formats/key.js").ChitinKey} key
	 * @param {{ bifResolver: BifPathResolver, compression?: import("./contracts.js").CompressionService, maxOpenArchives?: number, logger?: ReturnType<typeof import("../Logging/MainLogger.js").createLogger> }} services
	 */
	constructor(key, services) {
		this.key = key;
		this.bifResolver = services.bifResolver;
		this.compression = services.compression;
		/** @type {Map<number, Promise<import("../../plugins/BIFImporter/BIFImporter.js").BifArchive|null>>} LRU by insertion order */
		this.openArchives = new Map();
		this.maxOpenArchives = services.maxOpenArchives ?? 8;
		this.logger = services.logger ?? mainLogger;
	}

	/** @param {string} resRef @param {number} type */
	has(resRef, type) {
		return this.key.has(resRef, type);
	}

	/** @private */
	async #archive(bifIndex) {
		const cached = this.openArchives.get(bifIndex);
		if (cached) {
			// LRU bump
			this.openArchives.delete(bifIndex);
			this.openArchives.set(bifIndex, cached);
			return cached;
		}
		const entry = this.key.bifs[bifIndex];
		if (!entry) {
			this.logger.once(
				`bif-index-out-of-range:${bifIndex}`,
				LOG_LEVEL.WARNING,
				"KEY",
				"archive index {} referenced but not in chitin.key ({} archives total) — resource unavailable",
				bifIndex,
				this.key.bifs.length,
			);
			return Promise.resolve(null);
		}
		const promise = (async () => {
			const file = await this.bifResolver(entry.name);
			let keepOpen = false;
			if (!file) {
				this.logger.once(
					`bif-missing:${bifIndex}`,
					LOG_LEVEL.WARNING,
					"KEY",
					"archive {} (index {}) listed in chitin.key but not found on any search path — its resources are unavailable",
					entry.name,
					bifIndex,
				);
				return null;
			}
			try {
				const archive = await openBifArchive(file, { compression: this.compression, lazy: true });
				keepOpen = Boolean(archive.file);
				this.logger.message(
					"KEY",
					"opened archive {} (index {}): {} file + {} tile entries",
					entry.name,
					bifIndex,
					archive.fileEntries.length,
					archive.tileEntries.length,
				);
				return archive;
			} catch (err) {
				// Corrupt or unsupported archive: report once, then treat the
				// whole archive as unavailable (we cache the null — GemRB
				// disables the failed importer the same way).
				this.logger.once(
					`bif-broken:${bifIndex}`,
					LOG_LEVEL.ERROR,
					"KEY",
					"failed to open archive {} (index {}): {} — archive disabled",
					entry.name,
					bifIndex,
					err.message,
				);
				return null;
			} finally {
				// lazy archives keep the handle for ranged entry reads (closed on LRU eviction)
				if (!keepOpen) await file.close();
			}
		})();
		this.openArchives.set(bifIndex, promise);
		if (this.openArchives.size > this.maxOpenArchives) {
			const oldest = this.openArchives.keys().next().value;
			const evicted = this.openArchives.get(oldest);
			this.openArchives.delete(oldest);
			evicted?.then((a) => a?.close()).catch(() => {});
		}
		return promise;
	}

	/**
	 * @param {string} resRef
	 * @param {number} type
	 * @returns {Promise<Uint8Array|null>}
	 */
	async getBytes(resRef, type) {
		const entry = this.key.lookup(resRef, type);
		if (!entry) return null;
		const { bifIndex } = splitLocator(entry.locator);
		// BIFF-less mode (KEY'd games without archives, e.g. the BG2 demo):
		// the locator points past the archive table. Expected — the loose
		// data dir / override source answers these, so stay at DEBUG.
		if (bifIndex >= this.key.bifs.length) {
			this.logger.debug(
				"KEY",
				"biffless locator for {} (archive index {} >= {} archives) — served by loose data if present",
				`${resRef}:${type}`,
				bifIndex,
				this.key.bifs.length,
			);
			return null;
		}
		const archive = await this.#archive(bifIndex);
		if (!archive) return null;
		const bytes = await archive.getEntry(entry.locator, type);
		if (!bytes && archive.closed) {
			// LRU-evicted (handle closed) while this request was in flight: reopen once.
			if (
				this.openArchives.get(bifIndex) === undefined ||
				(await this.openArchives.get(bifIndex)) === archive
			)
				this.openArchives.delete(bifIndex);
			return this.getBytes(resRef, type);
		}
		if (!bytes) {
			this.logger.once(
				`bif-missing-entry:${resRef}:${type}`,
				LOG_LEVEL.WARNING,
				"KEY",
				"{} indexed in archive {} but entry missing from the archive table",
				`${resRef}:${type}`,
				this.key.bifs[bifIndex]?.name ?? bifIndex,
			);
		}
		return bytes;
	}
}
