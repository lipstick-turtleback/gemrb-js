// SPDX-License-Identifier: GPL-2.0-or-later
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
import { splitGamePath } from "@gemrb-js/formats/core/Resources/game-path.js";

const APP_STORE_CONTAINERS = [
	"com.beamdog.baldursgateenhancededition",
	"com.beamdog.baldursgateIIenhancededition",
	"com.overhaulgames.iwdee-macos",
	"com.beamdog.planescapetormentenhancededition",
];

/** HomePath (VFS.cpp:520–547) over an injected environment. */
export function homePathFromEnv(env = {}) {
	if (env.HOME) return env.HOME;
	if (env.HOMEDRIVE && env.HOMEPATH) return `${env.HOMEDRIVE}${env.HOMEPATH}`;
	return "";
}

/**
 * UserProfilePath (VFS.cpp:549–586) over an injected environment and directory test.
 * Port addition: `GRB_USER_PROFILE` names another folder, and empty means none. Tests set it empty: on a Mac the system asks
 * the person before a program may open `~/Documents`, and the program stands still until they answer (OWNFOLDER-1).
 * @param {Record<string, string|undefined>} env
 * @param {(p: string) => boolean} isDir
 * @param {string} [platform] process.platform override (tests)
 */
export function userProfilePathFromEnv(env = {}, isDir = () => false, platform = process.platform) {
	if (env.GRB_USER_PROFILE !== undefined) return env.GRB_USER_PROFILE;
	const home = homePathFromEnv(env);
	if (!home) return "";
	if (platform === "win32") return path.join(home, "Documents");
	if (platform === "darwin") {
		for (const app of APP_STORE_CONTAINERS) {
			const container = path.join(home, "Library", "Containers", app, "Data", "Documents");
			if (isDir(container)) return container;
		}
		return path.join(home, "Documents");
	}
	// XDG_DATA_HOME, with the standard ~/.local/share fallback
	return env.XDG_DATA_HOME ? env.XDG_DATA_HOME : path.join(home, ".local", "share");
}

/** @implements {import("@gemrb-js/formats/core/Resources/contracts.js").RandomAccessFile} */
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

/**
 * Listing-cache key: the absolute directory, normalized and case-folded. Absolute, not
 * root-relative, because a host path outside the install root (the EE user profile folder,
 * VFS.cpp:549–586) is listed through the same seam.
 */
function cacheKey(absDir) {
	return path.normalize(absDir).toLowerCase();
}

/** @implements {import("@gemrb-js/formats/core/Resources/contracts.js").GameFilesystem} */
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

	/**
	 * Absolute path for a host path: a path inside the install is resolved against the root, an
	 * absolute one is used as given. GemRB's VFS takes any OS path (VFS.cpp:459–478 creates the
	 * profile folder, :523–560 locates it) and its resource sources list and open files there, so
	 * every seam below accepts both forms.
	 * @returns {{ base: string, parts: string[] }}
	 */
	#locate(posix) {
		if (!path.isAbsolute(posix)) {
			return { base: this.root, parts: splitGamePath(posix) };
		}
		const base = path.parse(posix).root;
		return { base, parts: splitGamePath(posix.slice(base.length).replaceAll("\\", "/")) };
	}

	/** @private */
	async #listing(absDir) {
		const key = cacheKey(absDir);
		const cached = this.listingCache.get(key);
		if (cached) return cached;
		let names;
		try {
			names = await fs.readdir(absDir);
		} catch (err) {
			if (err.code === "ENOENT" || err.code === "ENOTDIR") names = [];
			else throw err;
		}
		const map = new Map(names.map((n) => [n.toLowerCase(), n]));
		this.listingCache.set(key, map);
		return map;
	}

	/** Sync twin of #listing (GemRB DirectoryIterator is synchronous). */
	#listingSync(absDir) {
		const key = cacheKey(absDir);
		const cached = this.listingCache.get(key);
		if (cached) return cached;
		let names;
		try {
			names = fsSync.readdirSync(absDir);
		} catch (err) {
			if (err.code === "ENOENT" || err.code === "ENOTDIR") names = [];
			else throw err;
		}
		const map = new Map(names.map((n) => [n.toLowerCase(), n]));
		this.listingCache.set(key, map);
		return map;
	}

	/**
	 * Synchronous ResolveFilePath (System/VFS.cpp): actual-case ABSOLUTE path or null.
	 * @param {string} posix path inside the install root, or an absolute host path
	 */
	resolveSync(posix) {
		const { base, parts } = this.#locate(posix);
		let cur = base;
		for (const part of parts) {
			const actual = this.#listingSync(cur).get(part.toLowerCase());
			if (actual === undefined) return null;
			cur = path.join(cur, actual);
		}
		return cur;
	}

	/**
	 * Open a file. A directory is no file: GemRB's FileStream::Open refuses whatever FileExists
	 * rejects (FileStream.cpp:50–66), and the other hosts throw ENOENT for it too (audit UNI-2).
	 * The file is named by its resolved actual-case path, relative to the root when inside it,
	 * so log lines read the same on every host (UNI-3).
	 */
	openSync(posix) {
		const abs = this.resolveSync(posix);
		const stat = abs === null ? null : fsSync.statSync(abs);
		if (!stat || stat.isDirectory()) {
			const what = stat ? "Not a file" : "No such file";
			const err = new Error(`${what}: ${posix} (under ${this.root})`);
			err.code = "ENOENT";
			throw err;
		}
		return new NodeRandomAccessFile(abs, stat.size, this.#displayName(abs));
	}

	/** Actual-case path relative to the root when inside it, else the absolute path (UNI-3). */
	#displayName(abs) {
		const rel = path.relative(this.root, abs);
		if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) return abs;
		return rel.split(path.sep).join("/");
	}

	existsSync(posix) {
		return this.resolveSync(posix) !== null;
	}

	/** stat().isDirectory() after case-insensitive resolution (VFS DirExists). */
	isDirectorySync(posix) {
		const abs = this.resolveSync(posix);
		if (abs === null) return false;
		try {
			return fsSync.statSync(abs).isDirectory();
		} catch (err) {
			// A vanished entry is a plain "no"; anything else (EACCES, EIO) is a
			// failure the caller would otherwise read as "no such directory" (rule 12).
			if (err?.code !== "ENOENT") {
				this.log?.(
					"WARNING",
					`isDirectorySync ${posix}: ${err?.code ?? ""} ${err?.message ?? err}`,
				);
			}
			return false;
		}
	}

	listSync(dirPosix) {
		const { base, parts } = this.#locate(dirPosix);
		return [...this.#listingSync(path.join(base, ...parts)).values()];
	}

	modificationTimeSync(posix) {
		const abs = this.resolveSync(posix);
		if (abs === null) return null;
		try {
			return fsSync.statSync(abs).mtimeMs;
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
	#writeTarget(posix) {
		const { base, parts } = this.#locate(posix);
		const name = parts.pop();
		if (!name) return null;
		const parent = this.resolveSync(path.join(base, ...parts));
		if (parent === null) return null;
		const leaf = this.#listingSync(parent).get(name.toLowerCase()) ?? name;
		return { abs: path.join(parent, leaf), parent };
	}

	/** Forget the cached listings a write changed (both keyed absolutely, see cacheKey). */
	#touched(parent, abs) {
		this.listingCache.delete(cacheKey(parent));
		this.listingCache.delete(cacheKey(abs));
	}

	/** mkdir; true when created or already present (VFS.cpp:457–474). */
	makeDirectorySync(relPosix) {
		// Absolute paths (the EE profile folder outside the install, Interface.cpp:245–247) go
		// through the same case-resolving write target as everything else.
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
			// VFS.cpp:457–474 — `mkdir(...) == 0 || errno == EEXIST`: upstream counts EEXIST as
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
					`makeDirectorySync ${relPosix}: EEXIST on something that is not a directory (VFS.cpp:470 counts it as created)`,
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

	/** fwrite at the file position: the GemRB.log sink's flushed chunks
	 * (Logging.cpp:98–118) — `fs.appendFileSync`, so a flush never rewrites the file. */
	appendFileSync(relPosix, bytes) {
		const target = this.#writeTarget(relPosix);
		if (!target) return false;
		try {
			fsSync.appendFileSync(target.abs, bytes);
		} catch (err) {
			this.log?.("ERROR", `appendFileSync ${relPosix}: ${err?.code ?? ""} ${err?.message ?? err}`);
			return false;
		}
		this.#touched(target.parent, target.abs);
		return true;
	}

	/** unlink; a missing file counts as removed (VFS.cpp:668–676). */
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

	/** rmdir; a missing directory counts as removed (VFS.cpp:678–686). */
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
	 * Resolve a case-insensitive path to a path that exists.
	 * @param {string} posix path inside the install root, or an absolute host path
	 * @returns {Promise<string|null>} actual-case absolute path or null
	 */
	async resolve(posix) {
		const { base, parts } = this.#locate(posix);
		let cur = base;
		for (const part of parts) {
			const listing = await this.#listing(cur);
			const actual = listing.get(part.toLowerCase());
			if (actual === undefined) return null;
			cur = path.join(cur, actual);
		}
		return cur;
	}

	async open(posix) {
		const abs = await this.resolve(posix);
		if (abs === null) {
			const err = new Error(`No such file: ${posix} (under ${this.root})`);
			err.code = "ENOENT";
			throw err;
		}
		const stat = await fs.stat(abs);
		if (stat.isDirectory()) {
			const err = new Error(`Not a file: ${posix} (under ${this.root})`);
			err.code = "ENOENT";
			throw err;
		}
		return new NodeRandomAccessFile(abs, stat.size, this.#displayName(abs));
	}

	async exists(posix) {
		return (await this.resolve(posix)) !== null;
	}

	/** Names of entries directly inside a directory ([] when missing). */
	async list(dirPosix) {
		const { base, parts } = this.#locate(dirPosix);
		const listing = await this.#listing(path.join(base, ...parts));
		return [...listing.values()];
	}

	/** Drop cached directory listings (after external modifications). */
	invalidate() {
		this.listingCache.clear();
	}

	/**
	 * HomePath (VFS.cpp:520–547) — `HOME`, else `HOMEDRIVE` + `HOMEPATH` on Windows.
	 * Supplied to the engine's `homePath()` (System/VFS.js), which the save/profile paths use.
	 */
	homePath() {
		return homePathFromEnv(process.env);
	}

	/**
	 * UserProfilePath (VFS.cpp:549–586) — the per-OS documents folder the EE games keep their
	 * `characters/`, `portraits/`, `sounds/` and `override/` folders in. macOS probes the four
	 * App Store containers first and falls back to `~/Documents`; other platforms use
	 * `XDG_DATA_HOME` or `~/.local/share`.
	 */
	userProfilePath() {
		return userProfilePathFromEnv(process.env, (p) => {
			try {
				return fsSync.statSync(p).isDirectory();
			} catch (err) {
				// A missing folder is the probe's expected "no" (`VFS.cpp:549–586` walks four
				// candidates), but an EACCES/EIO would be read as "absent" too — name the one that
				// missed (rule 12, debug: the loader already logs which profile it settled on).
				this.log?.("debug", `userProfilePath: ${p} is not a directory (${err?.message ?? err})`);
				return false;
			}
		});
	}
}
