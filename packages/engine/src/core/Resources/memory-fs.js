// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: no upstream counterpart — the in-memory GameFilesystem the tests and hosts
// materialise, mirroring GemRB's VFS path semantics (core/VFS.cpp: case-insensitive lookups).
/**
 * In-memory GameFilesystem — used by tests and later by host adapters that
 * materialize their own cached contents. Case-insensitive, POSIX-style paths.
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
		/** @type {Map<string, { path: string, bytes: Uint8Array, mtime: number }>} */
		this.files = new Map();
		/** @type {Map<string, string>} explicitly made directories, lower-cased → display path */
		this.dirs = new Map();
	}

	/** mkdir: the parent must exist (VFS.cpp:439–456). */
	makeDirectorySync(path) {
		const dir = normalizePath(path);
		if (this.isDirectorySync(dir)) return true;
		const key = dir.toLowerCase();
		if (this.files.has(key)) return false;
		const parent = dir.split("/").slice(0, -1).join("/");
		if (!this.isDirectorySync(parent)) return false;
		this.dirs.set(key, dir);
		return true;
	}

	/** fopen "wb" + fwrite + fclose: the parent directory must exist. */
	writeFileSync(path, bytes) {
		const file = normalizePath(path);
		const parent = file.split("/").slice(0, -1).join("/");
		if (!this.isDirectorySync(parent) || this.dirs.has(file.toLowerCase())) return false;
		const existing = this.files.get(file.toLowerCase());
		this.addFile(existing?.path ?? file, bytes);
		return true;
	}

	/** fwrite at the file position — the GemRB.log sink appends its flushed chunks
	 * (Logging.cpp:98–118); a missing file is created like fopen "wb" did. */
	appendFileSync(path, bytes) {
		const key = normalizePath(path).toLowerCase();
		const existing = this.files.get(key);
		if (!existing) return this.writeFileSync(path, bytes);
		const merged = new Uint8Array(existing.bytes.length + bytes.length);
		merged.set(existing.bytes, 0);
		merged.set(bytes, existing.bytes.length);
		this.addFile(existing.path, merged);
		return true;
	}

	unlinkSync(path) {
		const key = normalizePath(path).toLowerCase();
		if (this.isDirectorySync(key) && !this.files.has(key)) return false;
		this.files.delete(key);
		return true;
	}

	/** rmdir: only an empty directory; a missing one counts as removed (ENOENT). */
	removeDirectorySync(path) {
		const key = normalizePath(path).toLowerCase();
		if (this.listSync(key).length) return false;
		this.dirs.delete(key);
		return true;
	}

	renameDirectorySync(from, to) {
		const source = normalizePath(from).toLowerCase();
		const dest = normalizePath(to);
		const target = dest.toLowerCase();
		const parent = dest.split("/").slice(0, -1).join("/");
		if (
			!source ||
			!this.isDirectorySync(source) ||
			this.existsSync(target) ||
			!this.isDirectorySync(parent)
		)
			return false;
		if (target.startsWith(`${source}/`)) return false;
		for (const [key, path] of this.dirs) {
			if (key !== source && !key.startsWith(`${source}/`)) continue;
			this.dirs.delete(key);
			const moved = dest + path.slice(source.length);
			this.dirs.set(moved.toLowerCase(), moved);
		}
		for (const [key, file] of this.files) {
			if (!key.startsWith(`${source}/`)) continue;
			this.files.delete(key);
			const path = dest + file.path.slice(source.length);
			this.files.set(path.toLowerCase(), { path, bytes: file.bytes, mtime: file.mtime });
		}
		return true;
	}

	/**
	 * @param {string} path
	 * @param {Uint8Array|string} content
	 * @param {Date|number} [mtime]
	 */
	addFile(path, content, mtime = Date.now()) {
		const bytes =
			typeof content === "string" ? new TextEncoder().encode(content) : new Uint8Array(content);
		const key = normalizePath(path).toLowerCase();
		const time = mtime instanceof Date ? mtime.getTime() : mtime;
		this.files.set(key, { path: normalizePath(path), bytes, mtime: time });
		return this;
	}

	modificationTimeSync(path) {
		return this.files.get(normalizePath(path).toLowerCase())?.mtime ?? null;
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
		if (this.dirs.has(dir)) return true;
		for (const key of [...this.files.keys(), ...this.dirs.keys()])
			if (key.startsWith(`${dir}/`)) return true;
		return false;
	}

	/** Direct children (files and subdirectories) of `directory`. */
	listSync(directory) {
		const dir = normalizePath(directory).toLowerCase();
		const prefix = dir === "" || dir === "." ? "" : `${dir}/`;
		const names = new Set();
		for (const path of [...[...this.files.values()].map((f) => f.path), ...this.dirs.values()]) {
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
