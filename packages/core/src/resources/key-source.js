/**
 * KEY+archive resource source — combines a parsed `chitin.key` with lazily
 * opened BIF archives, porting KEYImporter::GetStream including the
 * "BIFF-less, KEY'd games (demo)" case: a locator pointing past the BIF
 * table is simply a miss, and loose override files serve those resources.
 */

import { openBifArchive } from "../formats/bif.js";
import { splitLocator } from "../formats/key.js";

/**
 * @typedef {(keyPath: string) => Promise<import("./contracts.js").RandomAccessFile|null>} BifPathResolver
 *   Resolves a KEY-stored archive path (e.g. `DATA/CHITIN.BIF`) against the
 *   installation's candidate directories; null when the archive is missing.
 */

export class KeySource {
	/**
	 * @param {import("../formats/key.js").ChitinKey} key
	 * @param {{ bifResolver: BifPathResolver, compression?: import("./contracts.js").CompressionService, maxOpenArchives?: number }} services
	 */
	constructor(key, services) {
		this.key = key;
		this.bifResolver = services.bifResolver;
		this.compression = services.compression;
		/** @type {Map<number, Promise<import("../formats/bif.js").BifArchive|null>>} LRU by insertion order */
		this.openArchives = new Map();
		this.maxOpenArchives = services.maxOpenArchives ?? 8;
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
		if (!entry) return Promise.resolve(null);
		const promise = (async () => {
			const file = await this.bifResolver(entry.name);
			if (!file) return null;
			try {
				return await openBifArchive(file, { compression: this.compression });
			} finally {
				await file.close();
			}
		})();
		this.openArchives.set(bifIndex, promise);
		if (this.openArchives.size > this.maxOpenArchives) {
			this.openArchives.delete(this.openArchives.keys().next().value);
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
		// BIFF-less mode: locator references a nonexistent archive index.
		if (bifIndex >= this.key.bifs.length) return null;
		const archive = await this.#archive(bifIndex);
		if (!archive) return null;
		return archive.getEntry(entry.locator, type);
	}
}
