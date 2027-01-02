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

import { splitGamePath } from "@gemrb-js/formats/core/Resources/game-path.js";
import { BlobRandomAccessFile } from "./blob-sync.js";
import { setBlobSourceId } from "./block-cache.js";
import { consoleLog } from "./console-log.js";

const CHUNK = 8 * 1024 * 1024;
// The storage quota (checked per file) is the real limit; EE's Patch24.bif alone is 576 MB.
const DEFAULT_MAX_FILE = 2 * 1024 * 1024 * 1024;
/** Manifest of an imported install (paths, types, sizes) inside its namespace directory. */
export const IMPORT_MANIFEST = "__tree.json";
/** Top-level folders an import skips by default: movies and music are not played yet. */
export const DEFAULT_IMPORT_EXCLUDE = /^(movies|music)(\/|$)/i;

/**
 * @typedef {Object} CacheOptions
 * @property {string} namespace identity of the wrapped source (URL base / folder name)
 * @property {string} [identity] a file that no two games share, `chitin.key`: another source with the same namespace
 *   but another such file gets a store of its own (CACHENAME-1)
 * @property {() => Promise<FileSystemDirectoryHandle>} [root] OPFS root provider (injectable for tests)
 * @property {() => Promise<{usage?: number, quota?: number}>} [estimate] storage.estimate()
 * @property {number} [maxFileBytes] files larger than this are never cached
 * @property {boolean} [background=true] copy misses without blocking the caller
 * @property {(level: string, msg: string, data?: object) => void} [log] host log hook (rule 12)
 */

/** Make an OPFS-safe flat file name from a POSIX-style relative path. */
export function cacheKey(relPosix) {
	return encodeURIComponent(relPosix.toLowerCase()).replaceAll("%", "_");
}

/** @implements {import("@gemrb-js/formats/core/Resources/contracts.js").GameFilesystem} */
export class CachedFilesystem {
	/**
	 * @param {import("@gemrb-js/formats/core/Resources/contracts.js").GameFilesystem} inner
	 * @param {CacheOptions} options
	 */
	constructor(inner, options) {
		this.inner = inner;
		this.firstNamespace = cacheKey(options.namespace || "default");
		/** The directory in use; known for certain once it was opened. */
		this.namespace = this.firstNamespace;
		this.identity = options.identity ?? null;
		this.rootProvider = options.root ?? (() => navigator.storage.getDirectory());
		this.estimate = options.estimate ?? (() => navigator.storage?.estimate?.() ?? {});
		this.maxFileBytes = options.maxFileBytes ?? DEFAULT_MAX_FILE;
		this.background = options.background ?? true;
		this.log = options.log ?? consoleLog;
		/** @type {Map<string, Promise<void>>} in-flight stores by key */
		this.inflight = new Map();
		/** The last copy in the queue. One at a time: a browser gives a server six connections, and the game reads too. */
		this.lastCopy = Promise.resolve();
		this.stats = { hits: 0, misses: 0, storedFiles: 0, storedBytes: 0, skipped: 0, outdated: 0 };
		/** @type {Promise<FileSystemDirectoryHandle|null>|null} */
		this._dir = null;
	}

	/** The namespace directory, or null when browser storage is unavailable. */
	#dir() {
		this._dir ??= (async () => {
			try {
				const root = await this.rootProvider();
				const top = await root.getDirectoryHandle("grb-cache", { create: true });
				this.namespace = await this.#ownNamespace(top);
				return await top.getDirectoryHandle(this.namespace, { create: true });
			} catch (err) {
				// private mode / unsupported: behave as a plain pass-through, but say why
				// (rule 12 — a silently disabled cache looks like a slow cache).
				this.log("debug", `cache directory unavailable, pass-through only: ${err?.message ?? err}`);
				return null;
			}
		})();
		return this._dir;
	}

	/**
	 * The store of this very game (CACHENAME-1). Folders of two games may have one name, `game` for example. The first
	 * keeps the plain name, so that no copy made before has to move; another game gets one with the hash of its key file.
	 */
	async #ownNamespace(top) {
		if (!this.identity) return this.firstNamespace;
		const first = await top.getDirectoryHandle(this.firstNamespace, { create: true });
		const kept = await first.getFileHandle(cacheKey(this.identity)).catch((err) => {
			this.log(
				"debug",
				`${this.firstNamespace} holds no ${this.identity} yet: ${err?.message ?? err}`,
			);
			return null;
		});
		if (!kept) return this.firstNamespace;
		const file = await this.inner.open(this.identity);
		let bytes;
		try {
			bytes = await file.read(0, file.size);
		} finally {
			await file.close?.();
		}
		const hash = async (data) =>
			Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", data)), (byte) =>
				byte.toString(16).padStart(2, "0"),
			).join("");
		const own = await hash(bytes);
		if (own === (await hash(await (await kept.getFile()).arrayBuffer())))
			return this.firstNamespace;
		const namespace = `${this.firstNamespace}-${own.slice(0, 16)}`;
		this.log("message", `${this.firstNamespace} holds another game; the copies go to ${namespace}`);
		return namespace;
	}

	/**
	 * Whether a copy still is what the source has: of the same size and not older. A mod or an update changes the files
	 * of a game under the same names. Only a prepared source can tell; one that cannot be asked leaves the copy in use.
	 */
	#isCurrent(relPosix, copy) {
		if (!this.syncIndex || !this.inner.openSync) return true;
		let size;
		let changed;
		try {
			const source = this.inner.openSync(relPosix);
			size = source.size;
			source.close?.();
			changed = this.inner.modificationTimeSync?.(relPosix) ?? 0;
		} catch (err) {
			this.log(
				"debug",
				`${relPosix}: the source is gone, its copy is used: ${err?.message ?? err}`,
			);
			return true;
		}
		// A date in the future says nothing, and would have the file copied again at every opening.
		const later = Number(changed) > copy.lastModified && Number(changed) <= Date.now();
		if (copy.size === size && !later) return true;
		this.stats.outdated++;
		this.log("message", `${relPosix} has changed since it was copied; it is copied again`);
		return false;
	}

	/** @param {string} key */
	async #cachedFile(key) {
		const dir = await this.#dir();
		if (!dir) return null;
		try {
			const handle = await dir.getFileHandle(key);
			return await handle.getFile();
		} catch (err) {
			// r1690 W10-PLG-20 (rule 12): a lookup miss is still a failure and says so
			this.log("debug", `cache entry ${key} unreadable: ${err?.message ?? err}`);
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
			if (handle.kind !== "file" || name.endsWith(".part") || name === IMPORT_MANIFEST) continue;
			try {
				this.syncIndex.set(name, await handle.getFile());
			} catch (err) {
				// unreadable entry: treat as a miss, but name it (rule 12)
				this.log("debug", `cache entry ${name} unreadable: ${err?.message ?? err}`);
			}
		}
	}

	openSync(relPosix) {
		const key = cacheKey(relPosix);
		const hit = this.syncIndex?.get(key);
		if (hit && !this.#isCurrent(relPosix, hit)) this.syncIndex.delete(key);
		else if (hit) {
			this.stats.hits++;
			return new BlobRandomAccessFile(hit, relPosix);
		}
		this.stats.misses++;
		const file = this.inner.openSync(relPosix);
		if (file.size <= this.maxFileBytes && !this.inflight.has(key)) {
			const task = this.lastCopy
				.then(() => this.inner.open(relPosix))
				.then((src) => this.#store(key, src))
				.then(() => this.#indexStored(key, file.source))
				.catch((err) =>
					this.log(
						"warning",
						`cache-filesystem: background store of ${relPosix} failed: ${err?.message ?? err}`,
					),
				)
				.finally(() => this.inflight.delete(key));
			this.inflight.set(key, task);
			this.lastCopy = task;
		} else if (file.size > this.maxFileBytes) {
			this.stats.skipped++;
		}
		return file;
	}

	/**
	 * Copy the whole source install into OPFS once, so later sessions boot from the browser copy
	 * alone (ImportedFilesystem). Walks the source through its synchronous listing (prepareSync
	 * first), copies each not-yet-cached file through the source's async `open` (one at a time,
	 * 8 MiB chunks), then writes the IMPORT_MANIFEST tree of what is now available offline.
	 * @param {{ exclude?: RegExp, label?: string, onProgress?: (p: {done: number, total: number, bytes: number, totalBytes: number, path: string}) => void }} [opts]
	 * @returns {Promise<{ files: number, bytes: number, skipped: string[] }>}
	 */
	async importAll({ exclude = DEFAULT_IMPORT_EXCLUDE, label = "", onProgress } = {}) {
		if (!this.syncIndex) await this.prepareSync();
		const dir = await this.#dir();
		if (!dir) throw new Error("Browser storage (OPFS) is unavailable");
		/** @type {{path: string, dir: boolean, size: number, mtime?: Date|number|null}[]} */
		const entries = [];
		const walk = (rel) => {
			for (const name of this.inner.listSync(rel)) {
				const path = rel ? `${rel}/${name}` : name;
				if (exclude?.test(path)) continue;
				if (this.inner.isDirectorySync(path)) {
					entries.push({ path, dir: true, size: 0 });
					walk(path);
				} else {
					const file = this.inner.openSync(path);
					try {
						const mtime = this.inner.modificationTimeSync?.(path) ?? null;
						entries.push({
							path,
							dir: false,
							size: file.size,
							mtime: mtime instanceof Date ? mtime.getTime() : mtime,
						});
					} finally {
						file.close?.();
					}
				}
			}
		};
		walk("");
		const files = entries.filter((e) => !e.dir);
		const totalBytes = files.reduce((n, f) => n + f.size, 0);
		const skipped = [];
		let done = 0;
		let bytes = 0;
		for (const f of files) {
			const key = cacheKey(f.path);
			const copy = this.syncIndex.get(key);
			if (copy && !this.#isCurrent(f.path, copy)) this.syncIndex.delete(key);
			if (!this.syncIndex.has(key) && f.size <= this.maxFileBytes) {
				await this.inflight.get(key);
				if (!this.syncIndex.has(key)) {
					try {
						await this.#store(key, await this.inner.open(f.path));
						await this.#indexStored(key);
					} catch (err) {
						this.log("debug", `cache store ${key} failed: ${err?.message ?? err}`);
						// unreadable source file: reported as skipped below
					}
				}
			}
			if (!this.syncIndex.has(key)) skipped.push(f.path);
			done++;
			bytes += f.size;
			onProgress?.({ done, total: files.length, bytes, totalBytes, path: f.path });
		}
		const available = entries.filter((e) => e.dir || !skipped.includes(e.path));
		const manifest = { label, date: new Date().toISOString(), entries: available };
		const handle = await dir.getFileHandle(IMPORT_MANIFEST, { create: true });
		const w = await handle.createWritable();
		await w.write(new TextEncoder().encode(JSON.stringify(manifest)));
		await w.close();
		return { files: files.length - skipped.length, bytes: totalBytes, skipped };
	}

	async #indexStored(key, source = null) {
		if (!this.syncIndex) return;
		const dir = await this.#dir();
		// Called after a successful store, so a rejection here is a real failure,
		// not a cache miss: log it (rule 12).
		const handle = await dir?.getFileHandle(key).catch((err) => {
			this.log("debug", `cache index ${key} failed: ${err?.name ?? ""} ${err?.message ?? err}`);
			return null;
		});
		if (!handle) return;
		const copy = await handle.getFile();
		if (source) setBlobSourceId(copy, source);
		this.syncIndex.set(key, copy);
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

	realNameSync(relPosix) {
		return this.inner.realNameSync?.(relPosix);
	}

	modificationTimeSync(relPosix) {
		return this.inner.modificationTimeSync?.(relPosix) ?? null;
	}

	async open(relPosix) {
		const key = cacheKey(relPosix);
		const hit = await this.#cachedFile(key);
		if (hit && this.#isCurrent(relPosix, hit)) {
			this.stats.hits++;
			return blobFile(hit, relPosix);
		}
		this.stats.misses++;
		const file = await this.inner.open(relPosix);
		if (file.size <= this.maxFileBytes && !this.inflight.has(key)) {
			const task = this.#store(key, file)
				.catch((err) =>
					this.log(
						"warning",
						`cache-filesystem: background store of ${relPosix} failed: ${err?.message ?? err}`,
					),
				)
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
		} catch (err) {
			this.log("debug", `cache clear ${this.namespace} failed: ${err?.message ?? err}`);
			// nothing cached
		}
		this._dir = null;
		this.namespace = this.firstNamespace;
	}

	/**
	 * @param {string} key
	 * @param {import("@gemrb-js/formats/core/Resources/contracts.js").RandomAccessFile} file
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
			await writable
				.abort?.()
				.catch((abortErr) =>
					this.log(
						"warning",
						`cache-filesystem: abort of ${partName} failed: ${abortErr?.message ?? abortErr}`,
					),
				);
			await dir
				.removeEntry(partName)
				.catch((rmErr) =>
					this.log(
						"warning",
						`cache-filesystem: removing partial ${partName} failed: ${rmErr?.message ?? rmErr}`,
					),
				);
			throw err;
		}
		const written = await part.getFile();
		if (written.size !== file.size) {
			await dir
				.removeEntry(partName)
				.catch((rmErr) =>
					this.log(
						"warning",
						`cache-filesystem: removing short partial ${partName} failed: ${rmErr?.message ?? rmErr}`,
					),
				);
			return;
		}
		if (typeof part.move === "function") {
			await part.move(dir, key); // atomic promote (Chromium 110+)
		} else {
			const final = await dir.getFileHandle(key, { create: true });
			const w = await final.createWritable();
			await w.write(written);
			await w.close();
			await dir
				.removeEntry(partName)
				.catch((rmErr) =>
					this.log(
						"warning",
						`cache-filesystem: removing promoted partial ${partName} failed: ${rmErr?.message ?? rmErr}`,
					),
				);
		}
		this.stats.storedFiles++;
		this.stats.storedBytes += file.size;
	}
}

/**
 * RandomAccessFile over a (lazily backed) Blob/File.
 * @param {Blob} blob
 * @param {string} name
 * @returns {import("@gemrb-js/formats/core/Resources/contracts.js").RandomAccessFile}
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

/**
 * A GameFilesystem served entirely from a previous `CachedFilesystem.importAll()` — no picked
 * folder, no network. The manifest supplies the case-insensitive tree (exists/isDirectory/list);
 * file bytes come from the OPFS copies through synchronous blob slices.
 * @implements {import("@gemrb-js/formats/core/Resources/contracts.js").GameFilesystem}
 */
export class ImportedFilesystem {
	/**
	 * @param {string} namespace the namespace the import was made under (e.g. "folder:BG2EE"), or
	 *   with `encoded: true` the storage directory name `ImportedFilesystem.list()` reports
	 * @param {{ root?: () => Promise<FileSystemDirectoryHandle>, encoded?: boolean }} [options]
	 */
	constructor(namespace, options = {}) {
		this.namespace = options.encoded ? namespace : cacheKey(namespace);
		this.rootProvider = options.root ?? (() => navigator.storage.getDirectory());
		this.tree = null;
		/** @type {Map<string, File>} */
		this.files = new Map();
		// rule 12: readManifest reports a broken/truncated manifest through this hook.
		// Leaving it unset made the *diagnostic* path throw (this.log is not a
		// function) and hid the real cause (found-issues HOST-1).
		this.log = options.log ?? consoleLog;
	}

	/**
	 * Every completed import in browser storage: [{ namespace, label, date, files, bytes }].
	 * r1690 W10-PLG-20: a census failure reports through the caller's hook (rule 12) — a
	 * static has no instance `log`, so it takes one.
	 * @param {() => Promise<FileSystemDirectoryHandle>} [root]
	 * @param {{log?: (level: string, msg: string, data?: object) => void}} [options]
	 */
	static async list(root = () => navigator.storage.getDirectory(), options = {}) {
		const log = options.log ?? consoleLog;
		const out = [];
		try {
			const top = await (await root()).getDirectoryHandle("grb-cache", { create: true });
			for await (const [ns, handle] of top.entries()) {
				if (handle.kind !== "directory") continue;
				const m = await readManifest(handle, (msg) => log("debug", msg));
				if (!m) continue;
				const files = m.entries.filter((e) => !e.dir);
				out.push({
					namespace: ns,
					label: m.label || ns,
					date: m.date,
					files: files.length,
					bytes: files.reduce((n, f) => n + f.size, 0),
				});
			}
		} catch (err) {
			log("debug", `cache census read failed: ${err?.message ?? err}`);
			// storage unavailable
		}
		return out;
	}

	/** Delete one of `list()`, to free its space. */
	static async remove(namespace, root = () => navigator.storage.getDirectory()) {
		const top = await (await root()).getDirectoryHandle("grb-cache");
		await top.removeEntry(namespace, { recursive: true });
	}

	async prepareSync() {
		if (this.tree) return;
		const top = await (await this.rootProvider()).getDirectoryHandle("grb-cache", { create: true });
		const dir = await top.getDirectoryHandle(this.namespace);
		const m = await readManifest(dir, (msg) => this.log("debug", msg));
		if (!m) throw new Error(`No imported game in browser storage (${this.namespace})`);
		const root = { name: "", dir: true, children: new Map() };
		for (const e of m.entries) {
			let node = root;
			const parts = e.path.split("/");
			parts.forEach((part, i) => {
				const last = i === parts.length - 1;
				let child = node.children.get(part.toLowerCase());
				if (!child) {
					child = {
						name: part,
						dir: !last || e.dir,
						children: new Map(),
						size: e.size,
						...(Object.hasOwn(e, "mtime") ? { mtime: e.mtime } : {}),
					};
					node.children.set(part.toLowerCase(), child);
				}
				node = child;
			});
		}
		for await (const [name, handle] of dir.entries()) {
			if (handle.kind === "file" && !name.endsWith(".part") && name !== IMPORT_MANIFEST)
				this.files.set(name, await handle.getFile());
		}
		this.tree = root;
	}

	#stat(relPosix) {
		if (!this.tree) throw new Error("ImportedFilesystem: call prepareSync() first");
		let node = this.tree;
		const out = [];
		for (const part of splitGamePath(relPosix)) {
			node = node.dir ? node.children.get(part.toLowerCase()) : undefined;
			if (!node) return null;
			out.push(node.name);
		}
		return { node, path: out.join("/") };
	}

	openSync(relPosix) {
		const st = this.#stat(relPosix);
		const file = st && !st.node.dir ? this.files.get(cacheKey(st.path)) : null;
		if (!file) {
			const err = new Error(`No such file: ${relPosix}`);
			err.code = "ENOENT";
			throw err;
		}
		return new BlobRandomAccessFile(file, st.path);
	}

	existsSync(relPosix) {
		return this.#stat(relPosix) !== null;
	}

	isDirectorySync(relPosix) {
		return Boolean(this.#stat(relPosix)?.node.dir);
	}

	listSync(relDir) {
		const st = this.#stat(relDir);
		return st?.node.dir ? [...st.node.children.values()].map((c) => c.name) : [];
	}

	/** The last part of the path as it is stored; null when nothing is there. */
	realNameSync(relPosix) {
		return this.#stat(relPosix)?.node.name ?? null;
	}

	modificationTimeSync(relPosix) {
		const st = this.#stat(relPosix);
		if (!st || st.node.dir) return null;
		if (Object.hasOwn(st.node, "mtime")) return st.node.mtime;
		return this.files.get(cacheKey(st.path))?.lastModified ?? null;
	}

	async open(relPosix) {
		await this.prepareSync();
		return this.openSync(relPosix);
	}

	async exists(relPosix) {
		await this.prepareSync();
		return this.existsSync(relPosix);
	}

	async list(relDir) {
		await this.prepareSync();
		return this.listSync(relDir);
	}
}

async function readManifest(dir, log = consoleLog) {
	try {
		const file = await (await dir.getFileHandle(IMPORT_MANIFEST)).getFile();
		const m = JSON.parse(new TextDecoder().decode(await file.arrayBuffer()));
		return Array.isArray(m?.entries) ? m : null;
	} catch (err) {
		// the manifest is optional; a broken one is a miss, not a crash (rule 12)
		log(`import manifest unreadable: ${err?.message ?? err}`);
		return null;
	}
}
