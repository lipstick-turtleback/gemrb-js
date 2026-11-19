/**
 * Browser GameFilesystem host adapter over the File System Access API.
 *
 * Mirrors `@grb/platform-node/filesystem` semantics exactly:
 * - case-insensitive path resolution with cached directory listings,
 * - positional random access via `File.prototype.slice` + arrayBuffer,
 * - `open` rejects with `err.code === "ENOENT"` for missing paths.
 *
 * @module filesystem
 */

/**
 * @implements {import("@grb/engine").RandomAccessFile}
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
 * @implements {import("@grb/engine").GameFilesystem}
 */
export class WebFilesystem {
	/** @param {FileSystemDirectoryHandle} root handle from showDirectoryPicker() */
	constructor(root) {
		this.root = root;
		/** @type {Map<string, Map<string, string>>} */
		this.listingCache = new Map();
	}

	/** @private */
	async #listing(dirRel) {
		const cacheKey = dirRel.toLowerCase();
		const cached = this.listingCache.get(cacheKey);
		if (cached) return cached;
		/** @type {Map<string, string>} */
		const map = new Map();
		const parts = dirRel.split("/").filter(Boolean);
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
			} catch {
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
		const parts = relPosix.split("/").filter(Boolean);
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
			} catch {
				return null;
			}
			out.push(actual);
		}
		return out.join("/");
	}

	// The File System Access API is asynchronous on the page; GemRB's synchronous read path can
	// only be served from a Worker (FileReaderSync over the picked files). Until the engine runs
	// in a Worker, a picked folder cannot boot — use the dev server's /game mount.
	#noSync() {
		throw new Error(
			"Picked folders need the engine in a Worker (synchronous reads); serve the game via the dev server's /game mount for now",
		);
	}

	openSync() {
		this.#noSync();
	}

	existsSync() {
		this.#noSync();
	}

	isDirectorySync() {
		this.#noSync();
	}

	listSync() {
		this.#noSync();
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
