// Browser-storage read-through cache for any GameFilesystem (OPFS: Origin Private File System).
//
// Lookup order for open(): cached browser file → the wrapped filesystem (the opened local folder
// or the HTTP source). A miss returns the inner file immediately and copies it into OPFS in the
// background (chunked, written to `<key>.part` and promoted only when complete), so the next
// session — or the next area that reuses the file — never touches the network/folder again.
//
// Deliberate limits (documented in docs/engine/decisions.md):
// - exists()/list() always ask the inner filesystem (case-insensitive path resolution needs the
//   real directory listing), so the cache speeds up and de-risks *reads*, not offline starts.
// - No staleness check: a namespace (source URL / folder name) is trusted until clear() is called.
// - Quota-aware: files are skipped when they would push usage past 90 % of the origin quota.
// SPDX-License-Identifier: GPL-2.0-or-later

import { BlobRandomAccessFile } from "./blob-sync.js";

const CHUNK = 8 * 1024 * 1024;
const DEFAULT_MAX_FILE = 512 * 1024 * 1024;

/**
 * @typedef {Object} CacheOptions
 * @property {string} namespace identity of the wrapped source (URL base / folder name)
 * @property {() => Promise<FileSystemDirectoryHandle>} [root] OPFS root provider (injectable for tests)
 * @property {() => Promise<{usage?: number, quota?: number}>} [estimate] storage.estimate()
 * @property {number} [maxFileBytes] files larger than this are never cached
 * @property {boolean} [background=true] copy misses without blocking the caller
 */

/** Make an OPFS-safe flat file name from a POSIX-style relative path. */
export function cacheKey(relPosix) {
	return encodeURIComponent(relPosix.toLowerCase()).replaceAll("%", "_");
}

/** @implements {import("@grb/engine").GameFilesystem} */
export class CachedFilesystem {
	/**
	 * @param {import("@grb/engine").GameFilesystem} inner
	 * @param {CacheOptions} options
	 */
	constructor(inner, options) {
		this.inner = inner;
		this.namespace = cacheKey(options.namespace || "default");
		this.rootProvider = options.root ?? (() => navigator.storage.getDirectory());
		this.estimate = options.estimate ?? (() => navigator.storage?.estimate?.() ?? {});
		this.maxFileBytes = options.maxFileBytes ?? DEFAULT_MAX_FILE;
		this.background = options.background ?? true;
		/** @type {Map<string, Promise<void>>} in-flight stores by key */
		this.inflight = new Map();
		this.stats = { hits: 0, misses: 0, storedFiles: 0, storedBytes: 0, skipped: 0 };
		/** @type {Promise<FileSystemDirectoryHandle|null>|null} */
		this._dir = null;
	}

	/** The namespace directory, or null when browser storage is unavailable. */
	#dir() {
		this._dir ??= (async () => {
			try {
				const root = await this.rootProvider();
				const top = await root.getDirectoryHandle("grb-cache", { create: true });
				return await top.getDirectoryHandle(this.namespace, { create: true });
			} catch {
				return null; // private mode / unsupported: behave as a plain pass-through
			}
		})();
		return this._dir;
	}

	/** @param {string} key */
	async #cachedFile(key) {
		const dir = await this.#dir();
		if (!dir) return null;
		try {
			const handle = await dir.getFileHandle(key);
			return await handle.getFile();
		} catch {
			return null;
		}
	}

	/** @param {string} relPosix */
	// Synchronous engine reads (GemRB's read path). prepareSync() indexes the completed OPFS
	// copies (File objects) so hits read synchronously through blob slices; misses read the source
	// synchronously and are copied into OPFS in the background via the source's async `open`
	// (never a blocking whole-file copy). New copies join the index as they complete.

	/** Prepare the source, then index this namespace's cached files. */
	async prepareSync() {
		await this.inner.prepareSync?.();
		/** @type {Map<string, File>} */
		this.syncIndex = new Map();
		const dir = await this.#dir();
		if (!dir) return;
		for await (const [name, handle] of dir.entries()) {
			if (handle.kind !== "file" || name.endsWith(".part")) continue;
			try {
				this.syncIndex.set(name, await handle.getFile());
			} catch {
				// unreadable entry: treat as a miss
			}
		}
	}

	openSync(relPosix) {
		const key = cacheKey(relPosix);
		const hit = this.syncIndex?.get(key);
		if (hit) {
			this.stats.hits++;
			return new BlobRandomAccessFile(hit, relPosix);
		}
		this.stats.misses++;
		const file = this.inner.openSync(relPosix);
		if (file.size <= this.maxFileBytes && !this.inflight.has(key)) {
			const task = this.inner
				.open(relPosix)
				.then((src) => this.#store(key, src))
				.then(() => this.#indexStored(key))
				.catch(() => {})
				.finally(() => this.inflight.delete(key));
			this.inflight.set(key, task);
		} else if (file.size > this.maxFileBytes) {
			this.stats.skipped++;
		}
		return file;
	}

	async #indexStored(key) {
		if (!this.syncIndex) return;
		const dir = await this.#dir();
		const handle = await dir?.getFileHandle(key).catch(() => null);
		if (handle) this.syncIndex.set(key, await handle.getFile());
	}

	existsSync(relPosix) {
		return this.inner.existsSync(relPosix);
	}

	isDirectorySync(relPosix) {
		return this.inner.isDirectorySync(relPosix);
	}

	listSync(relDir) {
		return this.inner.listSync(relDir);
	}

	async open(relPosix) {
		const key = cacheKey(relPosix);
		const hit = await this.#cachedFile(key);
		if (hit) {
			this.stats.hits++;
			return blobFile(hit, relPosix);
		}
		this.stats.misses++;
		const file = await this.inner.open(relPosix);
		if (file.size <= this.maxFileBytes && !this.inflight.has(key)) {
			const task = this.#store(key, file)
				.catch(() => {})
				.finally(() => this.inflight.delete(key));
			this.inflight.set(key, task);
			if (!this.background) await task;
		} else if (file.size > this.maxFileBytes) {
			this.stats.skipped++;
		}
		return file;
	}

	/** @param {string} relPosix */
	exists(relPosix) {
		return this.inner.exists(relPosix);
	}

	/** @param {string} relDir */
	list(relDir) {
		return this.inner.list(relDir);
	}

	/** Resolve every pending background copy (tests / "wait until cached" UI). */
	async settle() {
		await Promise.all([...this.inflight.values()]);
	}

	/** Remove everything cached for this source. */
	async clear() {
		try {
			const root = await this.rootProvider();
			const top = await root.getDirectoryHandle("grb-cache", { create: true });
			await top.removeEntry(this.namespace, { recursive: true });
		} catch {
			// nothing cached
		}
		this._dir = null;
	}

	/**
	 * @param {string} key
	 * @param {import("@grb/engine").RandomAccessFile} file
	 */
	async #store(key, file) {
		const dir = await this.#dir();
		if (!dir) return;
		const { usage = 0, quota = Number.POSITIVE_INFINITY } = await this.estimate();
		if (usage + file.size > quota * 0.9) {
			this.stats.skipped++;
			return;
		}
		const partName = `${key}.part`;
		const part = await dir.getFileHandle(partName, { create: true });
		const writable = await part.createWritable({ keepExistingData: false });
		try {
			for (let off = 0; off < file.size; off += CHUNK) {
				const n = Math.min(CHUNK, file.size - off);
				await writable.write(await file.read(off, n));
			}
			await writable.close();
		} catch (err) {
			await writable.abort?.().catch(() => {});
			await dir.removeEntry(partName).catch(() => {});
			throw err;
		}
		const written = await part.getFile();
		if (written.size !== file.size) {
			await dir.removeEntry(partName).catch(() => {});
			return;
		}
		if (typeof part.move === "function") {
			await part.move(dir, key); // atomic promote (Chromium 110+)
		} else {
			const final = await dir.getFileHandle(key, { create: true });
			const w = await final.createWritable();
			await w.write(written);
			await w.close();
			await dir.removeEntry(partName).catch(() => {});
		}
		this.stats.storedFiles++;
		this.stats.storedBytes += file.size;
	}
}

/**
 * RandomAccessFile over a (lazily backed) Blob/File.
 * @param {Blob} blob
 * @param {string} name
 * @returns {import("@grb/engine").RandomAccessFile}
 */
function blobFile(blob, name) {
	return {
		name,
		size: blob.size,
		async read(offset, length) {
			if (offset < 0 || length < 0 || offset + length > blob.size) {
				throw new RangeError(`read ${length}@${offset} exceeds ${name} (${blob.size} bytes)`);
			}
			return new Uint8Array(await blob.slice(offset, offset + length).arrayBuffer());
		},
		async close() {},
	};
}
