/**
 * ResourceScheduler — the dependency-free core of GemRB's
 * `ResourceManager`/`GameData`. Resolves `RESREF:TYPE` against an ordered
 * list of sources (first match wins, which reproduces GemRB's override >
 * loose data > chitin.key ordering) with a bounded LRU byte cache.
 */

const WINDOWS_1252 = new TextDecoder("windows-1252", { fatal: false });

/**
 * @typedef {Object} ResourceSourceLike
 * @property {string} description
 * @property {(resRef: string, type: number) => boolean | Promise<boolean>} has
 * @property {(resRef: string, type: number) => Promise<Uint8Array|null>} getBytes
 */

export class ResourceScheduler {
	/**
	 * @param {{ maxCachedBytes?: number, maxCachedEntries?: number }} [limits]
	 */
	constructor(limits = {}) {
		/** @type {ResourceSourceLike[]} first match wins */
		this.sources = [];
		this.maxCachedBytes = limits.maxCachedBytes ?? 128 * 1024 * 1024;
		this.maxCachedEntries = limits.maxCachedEntries ?? 1024;
		/** @type {Map<string, Uint8Array>} insertion-order LRU */
		this.cache = new Map();
		this.cachedBytes = 0;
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
	 * @returns {Promise<Uint8Array|null>} raw resource bytes or null
	 */
	async getBytes(resRef, type) {
		const ref = ResourceScheduler.normalize(resRef);
		const key = `${ref}:${type}`;
		const cached = this.cache.get(key);
		if (cached) {
			// LRU bump
			this.cache.delete(key);
			this.cache.set(key, cached);
			return cached;
		}
		for (const source of this.sources) {
			if (await source.has(ref, type)) {
				const bytes = await source.getBytes(ref, type);
				if (bytes) this.#touch(key, bytes);
				return bytes;
			}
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
