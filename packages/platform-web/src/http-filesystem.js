// HTTP-backed GameFilesystem: loads a KEY'd game root served over HTTP by
// scripts/dev-web.js (GRB_DEV_GAME mount). The server resolves paths
// case-insensitively and refuses traversal, so this adapter only fetches;
// files are read whole on open and served as positional slices, matching the
// RandomAccessFile contract. Used by the browser host's ?game= mode and by
// the e2e tests — the File System Access picker stays the normal path.
// SPDX-License-Identifier: GPL-2.0-or-later

// --- synchronous access (the engine's GemRB read path is synchronous) -------------------------
// Synchronous XMLHttpRequest is the browser's only blocking network read. In a Worker it can
// return an ArrayBuffer; on the main thread responseType is forbidden for sync requests, so bytes
// travel as an x-user-defined string (each char's low byte is one byte). Reads go through 256 KiB
// blocks so the engine's many small FileStream reads (ReadDword…) cost one request per block.

const BLOCK = 256 * 1024;
const MAX_BLOCKS_PER_FILE = 64;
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

class HttpSyncFile {
	constructor(url, name, size) {
		this.url = url;
		this.name = name;
		this.size = size;
		/** @type {Map<number, Uint8Array>} block index → bytes (insertion-order LRU) */
		this.blocks = new Map();
	}

	#block(i) {
		const hit = this.blocks.get(i);
		if (hit) {
			this.blocks.delete(i);
			this.blocks.set(i, hit);
			return hit;
		}
		const start = i * BLOCK;
		const end = Math.min(this.size, start + BLOCK) - 1;
		const res = xhrSync(this.url, [start, end]);
		if (res.status !== 206 && res.status !== 200)
			throw new Error(`HTTP ${res.status} for ${this.name}`);
		const bytes = res.status === 206 ? res.bytes : res.bytes.slice(start, end + 1);
		this.blocks.set(i, bytes);
		if (this.blocks.size > MAX_BLOCKS_PER_FILE) this.blocks.delete(this.blocks.keys().next().value);
		return bytes;
	}

	readSync(offset, length) {
		if (offset < 0 || length < 0 || offset + length > this.size) {
			throw new RangeError(`read ${length}@${offset} exceeds ${this.name} (${this.size} bytes)`);
		}
		const out = new Uint8Array(length);
		let done = 0;
		while (done < length) {
			const pos = offset + done;
			const b = Math.floor(pos / BLOCK);
			const block = this.#block(b);
			const from = pos - b * BLOCK;
			const n = Math.min(length - done, block.length - from);
			out.set(block.subarray(from, from + n), done);
			done += n;
		}
		return out;
	}

	async read(offset, length) {
		return this.readSync(offset, length);
	}

	close() {}
}

/**
 * @implements {import("@grb/engine").GameFilesystem}
 */
export class HttpFilesystem {
	/** @param {string} baseUrl e.g. "/game" (same-origin) or an absolute URL */
	constructor(baseUrl) {
		this.base = baseUrl.replace(/\/+$/, "");
		/** @type {Map<string, Promise<Uint8Array>>} lower path → bytes */
		this.fileCache = new Map();
		/** @type {Map<string, Map<string, {name: string, dir: boolean, size: number}>>} */
		this.syncListings = new Map();
	}

	#url(relPosix) {
		const clean = relPosix.split("/").filter(Boolean).map(encodeURIComponent).join("/");
		return `${this.base}/${clean}`;
	}

	#key(relPosix) {
		return relPosix.toLowerCase();
	}

	/** @param {string} relPosix */
	async #bytes(relPosix) {
		const cached = this.fileCache.get(this.#key(relPosix));
		if (cached) return cached;
		const promise = fetch(this.#url(relPosix)).then(async (res) => {
			if (!res.ok) throw new Error(`HTTP ${res.status} for ${relPosix}`);
			return new Uint8Array(await res.arrayBuffer());
		});
		this.fileCache.set(this.#key(relPosix), promise);
		try {
			return await promise;
		} catch (err) {
			this.fileCache.delete(this.#key(relPosix));
			throw err;
		}
	}

	/**
	 * @param {string} relPosix
	 * @returns {Promise<import("@grb/engine").RandomAccessFile>}
	 */
	async open(relPosix) {
		// Large files (BIFs, 100+ MB): ranged reads instead of holding the whole archive.
		// Needs a server that answers `Range` (scripts/server.mjs does); falls through otherwise.
		if (!this.fileCache.has(this.#key(relPosix))) {
			try {
				const head = await fetch(this.#url(relPosix), { method: "HEAD" });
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
							const res = await fetch(url, {
								headers: { Range: `bytes=${offset}-${offset + length - 1}` },
							});
							if (res.status !== 206 && res.status !== 200) throw new Error(`HTTP ${res.status}`);
							const buf = new Uint8Array(await res.arrayBuffer());
							return res.status === 206 ? buf : buf.slice(offset, offset + length);
						},
						async close() {},
					};
				}
			} catch {
				// fall back to whole-file mode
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
		try {
			const res = xhrSync(`${this.base}/-/ls${qs}`, null, false);
			if (res.status === 200) entries = JSON.parse(res.text);
		} catch {
			entries = [];
		}
		const map = new Map(entries.map((e) => [e.name.toLowerCase(), e]));
		this.syncListings.set(key, map);
		return map;
	}

	/** Case-insensitive resolution (GemRB ResolveFilePath): the entry or null. */
	#statSync(relPosix) {
		const parts = relPosix.split("/").filter(Boolean);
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

	/** @param {string} relPosix */
	async exists(relPosix) {
		try {
			await this.#bytes(relPosix);
			return true;
		} catch {
			return false;
		}
	}

	/** @param {string} relPosix directory to list (not recursive) */
	async list(relPosix) {
		const qs = relPosix ? `?dir=${encodeURIComponent(relPosix)}` : "";
		try {
			const res = await fetch(`${this.base}/-/ls${qs}`);
			if (!res.ok) return [];
			return await res.json();
		} catch {
			return [];
		}
	}
}
