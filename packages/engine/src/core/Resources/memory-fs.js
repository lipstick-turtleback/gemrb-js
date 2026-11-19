/**
 * In-memory GameFilesystem — used by tests and later by browser hosts that
 * materialize OPFS/IndexedDB contents. Case-insensitive, POSIX-style paths.
 */

/** @implements {import("./contracts.js").RandomAccessFile} */
class MemoryFile {
	constructor(name, bytes) {
		this.name = name;
		this.bytes = bytes;
		this.size = bytes.length;
	}
	async read(offset, length) {
		if (offset < 0 || length < 0 || offset + length > this.size) {
			throw new RangeError(
				`read ${length}@${offset} out of bounds for ${this.name} (${this.size})`,
			);
		}
		return this.bytes.subarray(offset, offset + length);
	}
	readSync(offset, length) {
		if (offset < 0 || length < 0 || offset + length > this.size) {
			throw new RangeError(
				`read ${length}@${offset} out of bounds for ${this.name} (${this.size})`,
			);
		}
		return this.bytes.subarray(offset, offset + length);
	}

	async close() {}
}

/** @implements {import("./contracts.js").GameFilesystem} */
export class MemoryFilesystem {
	/** Map of lower-cased path → Uint8Array, plus original-case display names. */
	constructor() {
		/** @type {Map<string, { path: string, bytes: Uint8Array }>} */
		this.files = new Map();
	}

	/**
	 * @param {string} path
	 * @param {Uint8Array|string} content
	 */
	addFile(path, content) {
		const bytes =
			typeof content === "string" ? new TextEncoder().encode(content) : new Uint8Array(content);
		const key = normalizePath(path).toLowerCase();
		this.files.set(key, { path: normalizePath(path), bytes });
		return this;
	}

	async open(path) {
		const found = this.files.get(normalizePath(path).toLowerCase());
		if (!found) {
			const err = new Error(`No such file: ${path}`);
			err.code = "ENOENT";
			throw err;
		}
		return new MemoryFile(found.path, found.bytes);
	}

	openSync(path) {
		const found = this.files.get(normalizePath(path).toLowerCase());
		if (!found) {
			const err = new Error(`No such file: ${path}`);
			err.code = "ENOENT";
			throw err;
		}
		return new MemoryFile(found.path, found.bytes);
	}

	existsSync(path) {
		return this.files.has(normalizePath(path).toLowerCase()) || this.isDirectorySync(path);
	}

	/** A directory exists when some file lives under it (the root always exists). */
	isDirectorySync(path) {
		const dir = normalizePath(path).toLowerCase();
		if (dir === "" || dir === ".") return true;
		for (const key of this.files.keys()) if (key.startsWith(`${dir}/`)) return true;
		return false;
	}

	/** Direct children (files and subdirectories) of `directory`. */
	listSync(directory) {
		const dir = normalizePath(directory).toLowerCase();
		const prefix = dir === "" || dir === "." ? "" : `${dir}/`;
		const names = new Set();
		for (const { path } of this.files.values()) {
			if (!path.toLowerCase().startsWith(prefix)) continue;
			const rest = path.slice(prefix.length);
			if (rest !== "") names.add(rest.split("/")[0]);
		}
		return [...names];
	}

	async exists(path) {
		return this.files.has(normalizePath(path).toLowerCase());
	}

	/** Names of files directly inside `directory` (no subdirectory descent). */
	async list(directory) {
		const dir = normalizePath(directory).toLowerCase();
		const names = [];
		for (const { path } of this.files.values()) {
			const lower = path.toLowerCase();
			const prefix = dir === "" || dir === "." ? "" : `${dir}/`;
			if (!lower.startsWith(prefix)) continue;
			const rest = path.slice(prefix.length);
			if (rest !== "" && !rest.includes("/")) names.push(rest);
		}
		return names;
	}
}

/** @param {string} p */
function normalizePath(p) {
	return p
		.split("/")
		.filter((s) => s !== "" && s !== ".")
		.join("/");
}
