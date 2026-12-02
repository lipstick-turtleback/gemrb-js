/**
 * Node.js GameFilesystem host adapter.
 *
 * - Random access via positional `FileHandle.read` (no full-file slurps).
 * - Case-insensitive path resolution implemented with cached directory
 *   listings, matching GemRB's `ResolveFilePath` behavior on case-insensitive
 *   installs regardless of the host FS' own case sensitivity.
 */

import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";

/** @implements {import("@grb/engine").RandomAccessFile} */
class NodeRandomAccessFile {
	/**
	 * No FileHandle is held between reads: lazily-read archives (BIFs) stay "open" for the
	 * whole session, and Node treats an unclosed FileHandle collected by GC as an error.
	 * One short-lived handle per read keeps that impossible (open+pread+close is cheap).
	 */
	constructor(abs, size, name) {
		this.abs = abs;
		this.size = size;
		this.name = name;
		this.closed = false;
	}

	async read(offset, length) {
		if (this.closed) throw new Error(`read after close: ${this.name}`);
		if (offset < 0 || length < 0 || offset + length > this.size) {
			throw new RangeError(
				`read ${length}@${offset} out of bounds for ${this.name} (${this.size})`,
			);
		}
		const buffer = Buffer.allocUnsafe(length);
		const handle = await fs.open(this.abs, "r");
		try {
			const { bytesRead } = await handle.read(buffer, 0, length, offset);
			if (bytesRead !== length) {
				throw new RangeError(`short read on ${this.name}: wanted ${length}, got ${bytesRead}`);
			}
		} finally {
			await handle.close();
		}
		return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
	}

	/**
	 * Synchronous positional read — the GemRB FileStream/PosixFile contract
	 * (core/Streams/FileStream.cpp Read → fread): blocks until the bytes are in.
	 */
	readSync(offset, length) {
		if (this.closed) throw new Error(`read after close: ${this.name}`);
		if (offset < 0 || length < 0 || offset + length > this.size) {
			throw new RangeError(
				`read ${length}@${offset} out of bounds for ${this.name} (${this.size})`,
			);
		}
		const out = new Uint8Array(length);
		const fd = fsSync.openSync(this.abs, "r");
		try {
			let done = 0;
			while (done < length) {
				const n = fsSync.readSync(fd, out, done, length - done, offset + done);
				if (n === 0)
					throw new RangeError(`short read on ${this.name}: wanted ${length}, got ${done}`);
				done += n;
			}
		} finally {
			fsSync.closeSync(fd);
		}
		return out;
	}

	async close() {
		this.closed = true;
	}
}

/** @implements {import("@grb/engine").GameFilesystem} */
export class NodeFilesystem {
	/** @param {string} root absolute or relative installation directory */
	/**
	 * @param {string} root
	 * @param {{ log?: (level: string, msg: string) => void }} [opts] — rule-12 hook:
	 * the write seams return false on failure, so they log code+message first.
	 */
	constructor(root, opts = {}) {
		this.log = opts.log ?? null;
		this.root = path.resolve(root);
		/** @type {Map<string, Map<string, string>>} dir → (lower-cased name → actual name) */
		this.listingCache = new Map();
	}

	/** @private */
	async #listing(dirRel) {
		const cacheKey = dirRel.toLowerCase();
		const cached = this.listingCache.get(cacheKey);
		if (cached) return cached;
		const dirAbs = path.join(this.root, ...dirRel.split("/").filter(Boolean));
		let names;
		try {
			names = await fs.readdir(dirAbs);
		} catch (err) {
			if (err.code === "ENOENT" || err.code === "ENOTDIR") names = [];
			else throw err;
		}
		const map = new Map(names.map((n) => [n.toLowerCase(), n]));
		this.listingCache.set(cacheKey, map);
		return map;
	}

	/** Sync twin of #listing (GemRB DirectoryIterator is synchronous). */
	#listingSync(dirRel) {
		const cacheKey = dirRel.toLowerCase();
		const cached = this.listingCache.get(cacheKey);
		if (cached) return cached;
		const dirAbs = path.join(this.root, ...dirRel.split("/").filter(Boolean));
		let names;
		try {
			names = fsSync.readdirSync(dirAbs);
		} catch (err) {
			if (err.code === "ENOENT" || err.code === "ENOTDIR") names = [];
			else throw err;
		}
		const map = new Map(names.map((n) => [n.toLowerCase(), n]));
		this.listingCache.set(cacheKey, map);
		return map;
	}

	/** Synchronous ResolveFilePath (System/VFS.cpp): actual-case path or null. */
	resolveSync(relPosix) {
		const out = [];
		for (const part of relPosix.split("/").filter(Boolean)) {
			const actual = this.#listingSync(out.join("/")).get(part.toLowerCase());
			if (actual === undefined) return null;
			out.push(actual);
		}
		return out.join("/");
	}

	openSync(relPosix) {
		const actual = this.resolveSync(relPosix);
		if (actual === null) {
			const err = new Error(`No such file: ${relPosix} (under ${this.root})`);
			err.code = "ENOENT";
			throw err;
		}
		const abs = path.join(this.root, ...actual.split("/"));
		return new NodeRandomAccessFile(abs, fsSync.statSync(abs).size, actual);
	}

	existsSync(relPosix) {
		return this.resolveSync(relPosix) !== null;
	}

	/** stat().isDirectory() after case-insensitive resolution (VFS DirExists). */
	isDirectorySync(relPosix) {
		const actual = this.resolveSync(relPosix);
		if (actual === null) return false;
		return fsSync
			.statSync(path.join(this.root, ...actual.split("/").filter(Boolean)))
			.isDirectory();
	}

	listSync(relDir) {
		return [...this.#listingSync(relDir).values()];
	}

	modificationTimeSync(relPosix) {
		const actual = this.resolveSync(relPosix);
		if (actual === null) return null;
		try {
			return fsSync.statSync(path.join(this.root, ...actual.split("/"))).mtimeMs;
		} catch (err) {
			if (err.code === "ENOENT") return null;
			throw err;
		}
	}

	/**
	 * Absolute path for a write target: the parent resolves case-insensitively like the
	 * reads, and the leaf keeps an existing entry's case or the requested one.
	 * @returns {{ abs: string, parent: string } | null} null when the parent is missing
	 */
	#writeTarget(relPosix) {
		const parts = relPosix.split("/").filter(Boolean);
		const name = parts.pop();
		if (!name) return null;
		const parent = this.resolveSync(parts.join("/"));
		if (parent === null) return null;
		const leaf = this.#listingSync(parent).get(name.toLowerCase()) ?? name;
		return { abs: path.join(this.root, ...parent.split("/").filter(Boolean), leaf), parent };
	}

	/** Forget the cached listings a write changed. */
	#touched(parent, abs) {
		this.listingCache.delete(parent.toLowerCase());
		this.listingCache.delete(path.relative(this.root, abs).split(path.sep).join("/").toLowerCase());
	}

	/** mkdir; true when created or already present (VFS.cpp:439–456). */
	makeDirectorySync(relPosix) {
		const target = this.#writeTarget(relPosix);
		if (!target) return false;
		try {
			fsSync.mkdirSync(target.abs);
		} catch (err) {
			if (err.code !== "EEXIST") {
				this.log?.(
					"ERROR",
					`makeDirectorySync ${relPosix}: ${err?.code ?? ""} ${err?.message ?? err}`,
				);
				return false;
			}
			// VFS.cpp:439–456 — `mkdir(...) == 0 || errno == EEXIST`: upstream counts EEXIST as
			// success WITHOUT asking what is there. The port returned `isDirectory()`, so a
			// caller overwriting a stale file-as-directory path was told "no" where GemRB says
			// "yes". Reproduced; the odd shape is reported (rule-12 port addition).
			let isDir = false;
			try {
				isDir = fsSync.statSync(target.abs).isDirectory();
			} catch (statErr) {
				isDir = false;
				this.log?.(
					"WARNING",
					`makeDirectorySync ${relPosix}: EEXIST but the path cannot be stat'ed: ${statErr?.code ?? statErr}`,
				);
			}
			if (!isDir) {
				this.log?.(
					"WARNING",
					`makeDirectorySync ${relPosix}: EEXIST on something that is not a directory (VFS.cpp:452 counts it as created)`,
				);
			}
			return true;
		}
		this.#touched(target.parent, target.abs);
		return true;
	}

	/** fopen "wb" + fwrite + fclose. */
	writeFileSync(relPosix, bytes) {
		const target = this.#writeTarget(relPosix);
		if (!target) return false;
		try {
			fsSync.writeFileSync(target.abs, bytes);
		} catch (err) {
			this.log?.("ERROR", `writeFileSync ${relPosix}: ${err?.code ?? ""} ${err?.message ?? err}`);
			return false;
		}
		this.#touched(target.parent, target.abs);
		return true;
	}

	/** unlink; a missing file counts as removed (VFS.cpp:637–645). */
	unlinkSync(relPosix) {
		const target = this.#writeTarget(relPosix);
		if (!target) return true;
		try {
			fsSync.unlinkSync(target.abs);
		} catch (err) {
			if (err.code !== "ENOENT") {
				this.log?.("ERROR", `unlinkSync ${relPosix}: ${err?.code ?? ""} ${err?.message ?? err}`);
				return false;
			}
		}
		this.#touched(target.parent, target.abs);
		return true;
	}

	/** rmdir; a missing directory counts as removed (VFS.cpp:647–655). */
	removeDirectorySync(relPosix) {
		const target = this.#writeTarget(relPosix);
		if (!target) return true;
		try {
			fsSync.rmdirSync(target.abs);
		} catch (err) {
			if (err.code !== "ENOENT") {
				this.log?.(
					"ERROR",
					`removeDirectorySync ${relPosix}: ${err?.code ?? ""} ${err?.message ?? err}`,
				);
				return false;
			}
		}
		this.#touched(target.parent, target.abs);
		return true;
	}

	/** Move a complete save slot (SaveGameIterator.cpp:370–381). */
	renameDirectorySync(from, to) {
		if (!this.isDirectorySync(from) || this.existsSync(to)) return false;
		const source = this.#writeTarget(from);
		const target = this.#writeTarget(to);
		if (!source || !target) return false;
		try {
			fsSync.renameSync(source.abs, target.abs);
		} catch (err) {
			this.log?.(
				"ERROR",
				`renameDirectorySync ${from} → ${to}: ${err?.code ?? ""} ${err?.message ?? err}`,
			);
			return false;
		}
		// Listings below the old prefix must also be dropped. Aging immediately
		// reuses that prefix for a different save directory.
		this.listingCache.clear();
		return true;
	}

	/**
	 * Resolve a case-insensitive relative path to a path that exists.
	 * @param {string} relPosix
	 * @returns {Promise<string|null>} actual-case relative path or null
	 */
	async resolve(relPosix) {
		const parts = relPosix.split("/").filter(Boolean);
		const out = [];
		for (let i = 0; i < parts.length; i++) {
			const listing = await this.#listing(out.join("/"));
			const actual = listing.get(parts[i].toLowerCase());
			if (actual === undefined) return null;
			out.push(actual);
		}
		return out.join("/");
	}

	async open(relPosix) {
		const actual = await this.resolve(relPosix);
		if (actual === null) {
			const err = new Error(`No such file: ${relPosix} (under ${this.root})`);
			err.code = "ENOENT";
			throw err;
		}
		const abs = path.join(this.root, ...actual.split("/"));
		const { size } = await fs.stat(abs);
		return new NodeRandomAccessFile(abs, size, actual);
	}

	async exists(relPosix) {
		return (await this.resolve(relPosix)) !== null;
	}

	/** Names of entries directly inside a directory ([] when missing). */
	async list(relDir) {
		const listing = await this.#listing(relDir);
		return [...listing.values()];
	}

	/** Drop cached directory listings (after external modifications). */
	invalidate() {
		this.listingCache.clear();
	}
}
