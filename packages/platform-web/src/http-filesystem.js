// HTTP-backed GameFilesystem: loads a KEY'd game root served over HTTP by
// `serveGameFiles` (../server/game-files.js). The server resolves paths
// case-insensitively and refuses traversal, so this adapter only fetches;
// files are read whole on open and served as positional slices, matching the
// RandomAccessFile contract. Used by the browser host's ?game= mode and by
// the e2e tests — the File System Access picker stays the normal path.
// SPDX-License-Identifier: GPL-2.0-or-later

// --- synchronous access (the engine's GemRB read path is synchronous) -------------------------
// Synchronous XMLHttpRequest is the browser's only blocking network read. In a Worker it can
// return an ArrayBuffer; on the main thread responseType is forbidden for sync requests, so bytes
// travel as an x-user-defined string (each char's low byte is one byte). Reads go through the
// shared block cache (block-cache.js): one request per 1 MiB block of an original file.

import { normalizeGamePath, splitGamePath } from "@gemrb-js/formats/core/Resources/game-path.js";
import { blockCache } from "./block-cache.js";

const inWorker =
	typeof WorkerGlobalScope !== "undefined" && globalThis instanceof WorkerGlobalScope;

/** @returns {{ status: number, bytes: Uint8Array, text: string }} */
function xhrSync(url, range = null, binary = true) {
	const x = new XMLHttpRequest();
	x.open("GET", url, false);
	if (range) x.setRequestHeader("Range", `bytes=${range[0]}-${range[1]}`);
	if (binary) {
		if (inWorker) x.responseType = "arraybuffer";
		else x.overrideMimeType("text/plain; charset=x-user-defined");
	}
	x.send();
	if (!binary) return { status: x.status, bytes: new Uint8Array(0), text: x.responseText };
	let bytes;
	if (inWorker) bytes = new Uint8Array(x.response ?? new ArrayBuffer(0));
	else {
		const t = x.responseText;
		bytes = new Uint8Array(t.length);
		for (let i = 0; i < t.length; i++) bytes[i] = t.charCodeAt(i) & 0xff;
	}
	return { status: x.status, bytes, text: "" };
}

/**
 * Every asynchronous read goes past the browser's HTTP cache. Chromium lets one request at a time
 * use a cache entry and makes the next one wait up to 20 seconds. A synchronous read that meets a
 * background read of the same archive blocks the page the background read needs to finish, so the
 * game stood still for all 20 (HTTPLOCK-1). The bytes are kept by the block cache and IndexedDB.
 */
const fetchFile = (url, init = {}) => fetch(url, { ...init, cache: "no-store" });

class HttpSyncFile {
	constructor(url, name, size) {
		this.url = url;
		this.name = name;
		this.size = size;
	}

	/** Its name in the block cache. */
	get source() {
		return this.url;
	}

	#range(start, end) {
		const res = xhrSync(this.url, [start, end - 1]);
		if (res.status !== 206 && res.status !== 200)
			throw new Error(`HTTP ${res.status} for ${this.name}`);
		return res.status === 206 ? res.bytes : res.bytes.slice(start, end);
	}

	readSync(offset, length) {
		if (offset < 0 || length < 0 || offset + length > this.size) {
			throw new RangeError(`read ${length}@${offset} exceeds ${this.name} (${this.size} bytes)`);
		}
		if (length === 0) return new Uint8Array(0);
		return blockCache.read(this.url, this.size, offset, length, (a, b) => this.#range(a, b));
	}

	async read(offset, length) {
		return this.readSync(offset, length);
	}

	/** Bring a range into memory in the background (READAHEAD-1). */
	willNeed(offset, length) {
		return blockCache.fill(this.url, this.size, offset, length, async (start, end) => {
			const res = await fetchFile(this.url, { headers: { Range: `bytes=${start}-${end - 1}` } });
			if (res.status !== 206) throw new Error(`HTTP ${res.status} for ${this.name}`);
			return new Uint8Array(await res.arrayBuffer());
		});
	}

	close() {}
}

/**
 * @implements {import("@gemrb-js/formats/core/Resources/contracts.js").GameFilesystem}
 */
export class HttpFilesystem {
	/** @param {string} baseUrl e.g. "/game" (same-origin) or an absolute URL */
	constructor(baseUrl, { maxCacheBytes = 256 * 1024 * 1024, log = null } = {}) {
		this.base = baseUrl.replace(/\/+$/, "");
		/** @type {Map<string, {promise: Promise<Uint8Array>, bytes: number}>} lower path → bytes (insertion-ordered for LRU eviction) */
		this.fileCache = new Map();
		this.maxCacheBytes = maxCacheBytes;
		this.cacheBytes = 0;
		this.log = log;
		/** @type {Map<string, Map<string, {name: string, dir: boolean, size: number, mtimeMs?: number}>>} */
		this.syncListings = new Map();
	}

	/** Evict oldest cached fetches until the byte budget holds (H-8: was unbounded). */
	#evictCache() {
		while (this.cacheBytes > this.maxCacheBytes && this.fileCache.size > 0) {
			const oldest = this.fileCache.keys().next();
			if (oldest.done) break;
			const entry = this.fileCache.get(oldest.value);
			this.cacheBytes -= entry?.bytes ?? 0;
			this.fileCache.delete(oldest.value);
		}
	}

	#url(relPosix) {
		const clean = splitGamePath(relPosix).map(encodeURIComponent).join("/");
		return `${this.base}/${clean}`;
	}

	/** Let the browser stream a standalone media file without caching the bytes here. */
	mediaUrl(relPosix) {
		return this.#url(relPosix);
	}

	#key(relPosix) {
		return normalizeGamePath(relPosix).toLowerCase();
	}

	/** @param {string} relPosix */
	async #bytes(relPosix) {
		const key = this.#key(relPosix);
		const cached = this.fileCache.get(key);
		if (cached) return cached.promise;
		const promise = fetchFile(this.#url(relPosix)).then(async (res) => {
			if (!res.ok) throw new Error(`HTTP ${res.status} for ${relPosix}`);
			return new Uint8Array(await res.arrayBuffer());
		});
		const entry = { promise, bytes: 0 };
		this.fileCache.set(key, entry);
		promise.then(
			(bytes) => {
				entry.bytes = bytes.length;
				this.cacheBytes += bytes.length;
				this.#evictCache();
			},
			() => this.fileCache.delete(key),
		);
		return promise;
	}

	/**
	 * @param {string} relPosix
	 * @returns {Promise<import("@gemrb-js/formats/core/Resources/contracts.js").RandomAccessFile>}
	 */
	async open(relPosix) {
		// Large files (BIFs, 100+ MB): ranged reads instead of holding the whole archive.
		// Needs a server that answers `Range` (ours does); falls through otherwise.
		if (!this.fileCache.has(this.#key(relPosix))) {
			try {
				const head = await fetchFile(this.#url(relPosix), { method: "HEAD" });
				const size = Number(head.headers.get("content-length"));
				if (head.ok && head.headers.get("accept-ranges") === "bytes" && size > 4 * 1024 * 1024) {
					const url = this.#url(relPosix);
					return {
						name: relPosix,
						size,
						async read(offset, length) {
							if (offset < 0 || length < 0 || offset + length > size) {
								throw new RangeError(
									`read ${length}@${offset} exceeds ${relPosix} (${size} bytes)`,
								);
							}
							if (length === 0) return new Uint8Array(0);
							const res = await fetchFile(url, {
								headers: { Range: `bytes=${offset}-${offset + length - 1}` },
							});
							if (res.status !== 206 && res.status !== 200) throw new Error(`HTTP ${res.status}`);
							const buf = new Uint8Array(await res.arrayBuffer());
							return res.status === 206 ? buf : buf.slice(offset, offset + length);
						},
						async close() {},
					};
				}
			} catch (err) {
				// fall back to whole-file mode — a range request refused is a real
				// degradation (every read loads the file), so name it (rule 12).
				this.log?.("debug", `range request refused, whole-file mode: ${err?.message ?? err}`);
			}
		}
		const data = await this.#bytes(relPosix);
		return {
			name: relPosix,
			size: data.length,
			async read(offset, length) {
				if (offset < 0 || length < 0 || offset + length > data.length) {
					throw new RangeError(
						`read ${length}@${offset} exceeds ${relPosix} (${data.length} bytes)`,
					);
				}
				return data.slice(offset, offset + length);
			},
			async close() {},
		};
	}

	/** Directory entries with types and sizes (dev server `/-/ls?long=1`), cached. */
	#listingSync(dirRel) {
		const key = dirRel.toLowerCase();
		const cached = this.syncListings.get(key);
		if (cached) return cached;
		const qs = `?long=1${dirRel ? `&dir=${encodeURIComponent(dirRel)}` : ""}`;
		let entries = [];
		let ok = false;
		try {
			const res = xhrSync(`${this.base}/-/ls${qs}`, null, false);
			if (res.status === 200) {
				entries = JSON.parse(res.text);
				ok = true;
			} else
				this.log?.("warning", `directory listing ${dirRel || "."} returned HTTP ${res.status}`);
		} catch (err) {
			// An empty listing makes every file in this directory look missing — a real
			// failure, not a lookup miss (rule 12).
			this.log?.("warning", `directory listing ${dirRel || "."} failed: ${err?.message ?? err}`);
			entries = [];
		}
		const map = new Map(entries.map((e) => [e.name.toLowerCase(), e]));
		// Only a successful listing is cached: a failed one (a transient HTTP or network
		// error) would otherwise hide the directory for the rest of the session.
		if (ok) this.syncListings.set(key, map);
		return map;
	}

	/** Case-insensitive resolution (GemRB ResolveFilePath): the entry or null. */
	#statSync(relPosix) {
		const parts = splitGamePath(relPosix);
		if (parts.length === 0) return { name: "", dir: true, size: 0, path: "" };
		const out = [];
		let entry = null;
		for (const part of parts) {
			entry = this.#listingSync(out.join("/")).get(part.toLowerCase());
			if (!entry) return null;
			out.push(entry.name);
		}
		return { ...entry, path: out.join("/") };
	}

	openSync(relPosix) {
		const st = this.#statSync(relPosix);
		if (!st || st.dir) {
			const err = new Error(`No such file: ${relPosix}`);
			err.code = "ENOENT";
			throw err;
		}
		return new HttpSyncFile(this.#url(st.path), st.path, st.size);
	}

	existsSync(relPosix) {
		return this.#statSync(relPosix) !== null;
	}

	isDirectorySync(relPosix) {
		return Boolean(this.#statSync(relPosix)?.dir);
	}

	listSync(relDir) {
		const st = this.#statSync(relDir);
		if (!st?.dir) return [];
		return [...this.#listingSync(st.path).values()].map((e) => e.name);
	}

	/** The last part of the path as it is stored; null when nothing is there. */
	realNameSync(relPosix) {
		return this.#statSync(relPosix)?.name ?? null;
	}

	modificationTimeSync(relPosix) {
		const st = this.#statSync(relPosix);
		return st && !st.dir ? (st.mtimeMs ?? null) : null;
	}

	/** @param {string} relPosix */
	async exists(relPosix) {
		// HEAD, not a full GET: exists() must not pull whole BIFs into the cache (H-8).
		try {
			const res = await fetchFile(this.#url(relPosix), { method: "HEAD" });
			return res.ok;
		} catch (err) {
			this.log?.("warning", `http-filesystem: HEAD ${relPosix} failed: ${err?.message ?? err}`);
			return false;
		}
	}

	/** @param {string} relPosix directory to list (not recursive) */
	async list(relPosix) {
		const qs = relPosix ? `?dir=${encodeURIComponent(relPosix)}` : "";
		try {
			const res = await fetchFile(`${this.base}/-/ls${qs}`);
			if (!res.ok) {
				// rule 12 (audit UNI-5): an HTTP error is a failed listing, not an empty folder
				this.log?.("warning", `directory listing ${relPosix || "."} returned HTTP ${res.status}`);
				return [];
			}
			return await res.json();
		} catch (err) {
			// r1690 W10-PLG-20 (rule 12): a failed listing is an empty one, and it says so
			this.log?.("warning", `directory listing ${relPosix || "."} failed: ${err?.message ?? err}`);
			return [];
		}
	}
}
