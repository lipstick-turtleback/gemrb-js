/**
 * ResourceScheduler — the dependency-free core of GemRB's
 * `ResourceManager`/`GameData`. Resolves `RESREF:TYPE` against an ordered
 * list of sources (first match wins, which reproduces GemRB's override >
 * loose data > chitin.key ordering) with a bounded LRU byte cache.
 *
 * Logging policy (port-level, see logging.js): every lookup outcome is a
 * DEBUG line (the chatty "which file answered me" stream GemRB gets from
 * ResourceManager debug); a source that claims a resource then returns no
 * bytes is a real anomaly and logs WARNING. Required-vs-optional decisions
 * stay with the caller, which escalates misses it actually cares about.
 */

import { LOG_LEVEL, mainLogger } from "../Logging/MainLogger.js";
import { decryptIfEncrypted } from "../Streams/Encryption.js";

const WINDOWS_1252 = new TextDecoder("windows-1252", { fatal: false });

/**
 * @typedef {Object} ResourceSourceLike
 * @property {string} description
 * @property {(resRef: string, type: number) => boolean | Promise<boolean>} has
 * @property {(resRef: string, type: number) => Promise<Uint8Array|null>} getBytes
 */

export class ResourceScheduler {
	/**
	 * @param {{ maxCachedBytes?: number, maxCachedEntries?: number, logger?: ReturnType<typeof import("../Logging/MainLogger.js").createLogger> }} [limits]
	 */
	constructor(limits = {}) {
		/** @type {ResourceSourceLike[]} first match wins */
		this.sources = [];
		this.maxCachedBytes = limits.maxCachedBytes ?? 128 * 1024 * 1024;
		this.maxCachedEntries = limits.maxCachedEntries ?? 1024;
		/** @type {Map<string, Uint8Array>} insertion-order LRU */
		this.cache = new Map();
		this.cachedBytes = 0;
		this.logger = limits.logger ?? mainLogger;
	}

	/** @param {ResourceSourceLike} source lowest priority appended last, call first for overrides */
	addSource(source) {
		this.sources.push(source);
		return this;
	}

	/** Normalize a lookup id: strip extension, upper case. */
	static normalize(resRefOrId) {
		let resRef = resRefOrId;
		const dot = resRef.lastIndexOf(".");
		if (dot > 0) resRef = resRef.slice(0, dot);
		return resRef.toUpperCase();
	}

	/** @private */
	#touch(key, bytes) {
		this.cache.delete(key);
		this.cache.set(key, bytes);
		this.cachedBytes += bytes.length;
		while (this.cache.size > this.maxCachedEntries || this.cachedBytes > this.maxCachedBytes) {
			const oldest = this.cache.keys().next().value;
			if (oldest === undefined) break;
			this.cachedBytes -= this.cache.get(oldest).length;
			this.cache.delete(oldest);
		}
	}

	/**
	 * @param {string} resRef name without extension (any case)
	 * @param {number} type SClassID
	 * @param {{ logMiss?: boolean }} [opts] logMiss=false silences the miss
	 *   line for probes that are expected to miss most of the time (e.g.
	 *   optional per-tile lookups inside a hot loop).
	 * @returns {Promise<Uint8Array|null>} raw resource bytes or null
	 */
	async getBytes(resRef, type, opts = {}) {
		const ref = ResourceScheduler.normalize(resRef);
		const key = `${ref}:${type}`;
		const cached = this.cache.get(key);
		if (cached) {
			// LRU bump
			this.cache.delete(key);
			this.cache.set(key, cached);
			this.logger.debug("Scheduler", "cache hit {} ({} B)", key, cached.length);
			return cached;
		}
		for (const source of this.sources) {
			if (await source.has(ref, type)) {
				// DataStream::CheckEncrypted is called ONLY by IDSImporter::Open (:15) and
				// 2DAImporter::Open (:21). Decrypting other types corrupts binary data that
				// merely starts with FF FF (e.g. EE headerless PVRZ-ref TIS tile arrays).
				const raw = await source.getBytes(ref, type);
				const bytes = raw
					? type === 0x3f0 || type === 0x3f4
						? decryptIfEncrypted(raw)
						: raw
					: null;
				if (bytes) {
					this.#touch(key, bytes);
					this.logger.debug(
						"Scheduler",
						"hit {} from {} ({} B)",
						key,
						source.description ?? "source",
						bytes.length,
					);
					return bytes;
				}
				// A source that claims a resource then returns nothing is a
				// broken index/archive entry, not a normal miss: report it
				// once (the lookup repeats for every consumer).
				this.logger.once(
					`broken-claim:${key}`,
					LOG_LEVEL.WARNING,
					"Scheduler",
					"{}:{} claimed by {} but returned no bytes",
					ref,
					type,
					source.description ?? "source",
				);
			}
		}
		if (opts.logMiss !== false) {
			this.logger.debug(
				"Scheduler",
				"miss {} ({} source{} checked)",
				key,
				this.sources.length,
				this.sources.length === 1 ? "" : "s",
			);
		}
		return null;
	}

	/**
	 * @param {string} resRef
	 * @param {number} type
	 * @returns {Promise<boolean>}
	 */
	async has(resRef, type) {
		const bytes = await this.getBytes(resRef, type);
		return bytes !== null;
	}

	/**
	 * @param {string} resRef
	 * @param {number} type
	 * @returns {Promise<string>} resource decoded as windows-1252 ("" when missing)
	 */
	async getText(resRef, type) {
		const bytes = await this.getBytes(resRef, type);
		return bytes ? WINDOWS_1252.decode(bytes) : "";
	}

	/** Clear the cache (used after mounting/unmounting sources). */
	invalidate() {
		this.cache.clear();
		this.cachedBytes = 0;
	}
}
