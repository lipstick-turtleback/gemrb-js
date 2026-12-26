// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * Browser GameFilesystem host adapter over the File System Access API.
 *
 * Mirrors `@gemrb-js/platform-node/filesystem` semantics exactly:
 * - case-insensitive path resolution with cached directory listings,
 * - positional random access via `File.prototype.slice` + arrayBuffer,
 * - `open` rejects with `err.code === "ENOENT"` for missing paths.
 *
 * Synchronous engine reads (`*Sync`) come from a one-time index built by `prepareSync()`.
 *
 * @module filesystem
 */

import { normalizeGamePath, splitGamePath } from "@gemrb-js/formats/core/Resources/game-path.js";
import { BlobRandomAccessFile } from "./blob-sync.js";
import { consoleLog } from "./console-log.js";

/**
 * @implements {import("@gemrb-js/formats/core/Resources/contracts.js").RandomAccessFile}
 */
class WebRandomAccessFile {
	/** @param {FileSystemFileHandle} handle */
	constructor(handle) {
		this.handle = handle;
		this.name = handle.name;
		this.closed = false;
		/** @type {Promise<File>|null} */
		this._file = null;
		this.size = 0;
	}

	/** @private */
	#file() {
		if (!this._file) this._file = this.handle.getFile();
		return this._file;
	}

	/** Fetch the underlying File and refresh `size`. Called eagerly by `open`. */
	async ready() {
		const file = await this.#file();
		this.size = file.size;
		return file;
	}

	async read(offset, length) {
		if (this.closed) throw new Error(`read after close: ${this.name}`);
		const file = await this.ready();
		if (offset < 0 || length < 0 || offset + length > file.size) {
			throw new RangeError(
				`read ${length}@${offset} out of bounds for ${this.name} (${file.size})`,
			);
		}
		return new Uint8Array(await file.slice(offset, offset + length).arrayBuffer());
	}

	async close() {
		this.closed = true;
	}
}

/**
 * @implements {import("@gemrb-js/formats/core/Resources/contracts.js").GameFilesystem}
 */
export class WebFilesystem {
	/**
	 * @param {FileSystemDirectoryHandle} root handle from showDirectoryPicker()
	 * @param {{log?: (level: string, msg: string, data?: object) => void}} [options]
	 *   host log hook (rule 12); a probe miss reports at debug, never silently
	 */
	constructor(root, options = {}) {
		this.root = root;
		this.log = options.log ?? consoleLog;
		/** @type {Map<string, Map<string, string>>} */
		this.listingCache = new Map();
	}

	/** @private */
	async #listing(dirRel) {
		const cacheKey = normalizeGamePath(dirRel).toLowerCase();
		const cached = this.listingCache.get(cacheKey);
		if (cached) return cached;
		/** @type {Map<string, string>} */
		const map = new Map();
		const parts = splitGamePath(dirRel);
		let dir = this.root;
		let found = true;
		for (let i = 0; i < parts.length; i++) {
			// Each component is resolved case-insensitively through its
			// parent's (cached) listing, like the Node adapter does.
			const listing = await this.#listing(parts.slice(0, i).join("/"));
			const actual = listing.get(parts[i].toLowerCase());
			if (actual === undefined) {
				found = false; // missing directory → empty listing
				break;
			}
			try {
				dir = await dir.getDirectoryHandle(actual);
			} catch (err) {
				this.log("debug", `list ${dirRel}: ${actual} is not a directory (${err?.message ?? err})`);
				found = false;
				break;
			}
		}
		if (found) {
			for await (const [name] of dir.entries()) map.set(name.toLowerCase(), name);
		}
		this.listingCache.set(cacheKey, map);
		return map;
	}

	/**
	 * Resolve a case-insensitive relative path to the existing actual case.
	 * @returns {Promise<string|null>}
	 */
	async resolve(relPosix) {
		const parts = splitGamePath(relPosix);
		const out = [];
		let dir = this.root;
		for (const part of parts) {
			const listing = await this.#listing(out.join("/"));
			const actual = listing.get(part.toLowerCase());
			if (actual === undefined) return null;
			try {
				if (out.length === parts.length - 1) {
					await dir.getFileHandle(actual); // final part must be a file
				} else {
					dir = await dir.getDirectoryHandle(actual);
				}
			} catch (err) {
				this.log("debug", `resolve ${relPosix}: ${actual} missing (${err?.message ?? err})`);
				return null;
			}
			out.push(actual);
		}
		return out.join("/");
	}

	/**
	 * Index the picked folder for the engine's synchronous reads: one async walk (directory
	 * entries + File objects; getFile only reads metadata), after which `*Sync` resolve
	 * case-insensitively from memory and read through blob slices (blob-sync.js).
	 * createGameSources awaits this before installing the filesystem.
	 */
	async prepareSync() {
		if (this.syncTree) return;
		const files = [];
		const walk = async (dirHandle, node) => {
			for await (const [name, handle] of dirHandle.entries()) {
				if (handle.kind === "directory") {
					const child = { name, dir: true, children: new Map() };
					node.children.set(name.toLowerCase(), child);
					await walk(handle, child);
				} else {
					const leaf = { name, dir: false, file: null };
					node.children.set(name.toLowerCase(), leaf);
					files.push([leaf, handle]);
				}
			}
		};
		const root = { name: "", dir: true, children: new Map() };
		await walk(this.root, root);
		for (let i = 0; i < files.length; i += 512) {
			await Promise.all(
				files.slice(i, i + 512).map(async ([leaf, handle]) => {
					leaf.file = await handle.getFile();
				}),
			);
		}
		this.syncTree = root;
	}

	/** Case-insensitive lookup in the prepared tree (GemRB ResolveFilePath): {node, path} or null. */
	#statSync(relPosix) {
		if (!this.syncTree) {
			throw new Error("WebFilesystem: call prepareSync() before synchronous reads");
		}
		let node = this.syncTree;
		const out = [];
		for (const part of splitGamePath(relPosix)) {
			node = node.dir ? node.children.get(part.toLowerCase()) : undefined;
			if (!node) return null;
			out.push(node.name);
		}
		return { node, path: out.join("/") };
	}

	openSync(relPosix) {
		const st = this.#statSync(relPosix);
		if (!st || st.node.dir) {
			const err = new Error(`No such file: ${relPosix}`);
			err.code = "ENOENT";
			throw err;
		}
		return new BlobRandomAccessFile(st.node.file, st.path);
	}

	existsSync(relPosix) {
		return this.#statSync(relPosix) !== null;
	}

	isDirectorySync(relPosix) {
		return Boolean(this.#statSync(relPosix)?.node.dir);
	}

	listSync(relDir) {
		const st = this.#statSync(relDir);
		return st?.node.dir ? [...st.node.children.values()].map((c) => c.name) : [];
	}

	/** The last part of the path as it is stored; null when nothing is there. */
	realNameSync(relPosix) {
		return this.#statSync(relPosix)?.node.name ?? null;
	}

	modificationTimeSync(relPosix) {
		const st = this.#statSync(relPosix);
		return st && !st.node.dir ? st.node.file.lastModified : null;
	}

	async open(relPosix) {
		const actual = await this.resolve(relPosix);
		if (actual === null) {
			const err = new Error(`No such file: ${relPosix}`);
			err.code = "ENOENT"; // mirrors node fs conventions
			throw err;
		}
		let dir = this.root;
		const names = actual.split("/");
		for (const name of names.slice(0, -1)) dir = await dir.getDirectoryHandle(name);
		const handle = await dir.getFileHandle(names[names.length - 1]);
		const raf = new WebRandomAccessFile(handle);
		await raf.ready(); // eager size, like the Node adapter's stat at open
		return raf;
	}

	async exists(relPosix) {
		return (await this.resolve(relPosix)) !== null;
	}

	async list(relDir) {
		const listing = await this.#listing(relDir);
		return [...listing.values()];
	}

	invalidate() {
		this.listingCache.clear();
	}
}
