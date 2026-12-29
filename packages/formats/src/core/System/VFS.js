// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/System/VFS.cpp core/System/VFS.h
// Purpose: filesystem implementation (opendir/readdir, DirExists/FileExists/FileModificationTime, MakeDirectory/DelTree,…
// Readiness: 99% (partial)
// Priority: wave 0, wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { LogLevel } from "../Logging/Logger.js";
import { log as Log } from "../Logging/Logging.js";
import { stricmp } from "../Strings/CString.js";
import { utf8Stricmp } from "../Strings/UTF8Comparison.js";

// Faithful 1:1 port of the path-manipulation slice of GemRB core/System/VFS.h + VFS.cpp.
// Path helpers and ResolveCase's walk are ported; filesystem calls stay behind the injected host seam.
// Deviations: path_t is a JS string; POSIX delimiters; environment, bundle and native mapping remain host-owned.

// VFS.h:35–41 (non-WIN32).
export const PathDelimiter = "/";
/** PathDelimiterW (VFS.h:59) — verified, unit-tested (batch49-vfs.test.js). */
export const PathDelimiterW = "/";
export const PathListSeparator = ":";
export const SPathDelimiter = "/";

/** PathAppend (VFS.cpp:289–305) — returns target + name with a delimiter. */
export function pathAppend(target, name) {
	if (name === "") return target;
	let sep = "";
	if (target !== "" && !target.endsWith(PathDelimiter) && !name.startsWith(PathDelimiter)) {
		sep = PathDelimiter;
	}
	return target + sep + name;
}

/** PathJoin (VFS.h:88–103) — append all args, then resolve their case. */
export function pathJoin(...args) {
	let result = "";
	for (const a of args) result = pathAppend(result, String(a));
	return resolveCase(result);
}

/** PathJoinExt (VFS.h:106–123) — dir/base.ext, then resolve its case. */
export function pathJoinExt(dir, base, ext) {
	let path = `${dir}${SPathDelimiter}${base}`;
	if (ext && ext[0] !== "\0" && ext !== "") path = `${path}.${ext}`;
	return resolveCase(path);
}

/**
 * The name under which `item` is stored in `dir`, whatever its case, or null: what upstream learns from the system
 * with one stat (VFS.cpp:200–219). A host that keeps its names in a map answers at once; otherwise its listing is
 * searched (Port addition; NAMELIST-1).
 */
function storedName(dir, item) {
	if (item === "." || item === "..") return null; // no listing has them
	const known = platformFilesystem.realNameSync?.(pathAppend(dir, item));
	if (known !== undefined) return known;
	const names = platformFilesystem.listSync(dir);
	if (names.includes(item)) return item;
	const multibyte = [...item].some((char) => char.charCodeAt(0) >= 128);
	return (
		names.find((name) => (multibyte ? utf8Stricmp(name, item) : stricmp(name, item) === 0)) ?? null
	);
}

function exactPathExists(filePath) {
	if (filePath === "") return false;
	let current = filePath.startsWith(PathDelimiter) ? PathDelimiter : "";
	let matched = current !== "";
	for (const part of filePath.split(PathDelimiter)) {
		if (part === "") continue;
		if (storedName(current, part) !== part) return false;
		current = pathAppend(current, part);
		matched = true;
	}
	return matched;
}

function exactDirectoryExists(filePath) {
	return exactPathExists(filePath) && platformFilesystem.isDirectorySync(filePath);
}

/** FindMatchInDir (VFS.cpp:307–325) — case-insensitive search of one directory (UTF-8 aware). */
function findMatchInDir(dir, item) {
	// Host seam: the game-root filesystem names GemRB's "." listing with an empty path.
	return storedName(dir === "." ? "" : dir, item);
}

/** ResolveCase static walk (VFS.cpp:327–356) — one component per call, recursing on a match. */
function resolveCaseFrom(path, itemPos) {
	let filePath = path;
	const prefix = filePath.slice(0, itemPos);
	if (!exactDirectoryExists(prefix)) {
		Log(LogLevel.DEBUG, "VFS", "ResolveCase stopped at nonexistent exact directory: {}", prefix);
		return filePath;
	}
	const next = filePath.indexOf(PathDelimiter, itemPos);
	const end = next === -1 ? filePath.length : next;
	const candidate = filePath.slice(0, end);
	let found = exactPathExists(candidate);
	if (!found) {
		const match = findMatchInDir(filePath.slice(0, itemPos - 1), filePath.slice(itemPos, end));
		if (match !== null) filePath = filePath.slice(0, itemPos) + match + filePath.slice(end);
		found = match !== null;
	}
	if (!found) Log(LogLevel.DEBUG, "VFS", "ResolveCase found no match for: {}", candidate);
	if (next !== -1 && found) return resolveCaseFrom(filePath, next + 1);
	return filePath;
}

/** ResolveCase (VFS.cpp:327–356,358–389) — verified, unit-tested (batch49-vfs.test.js). */
export function resolveCase(filePath) {
	if (!vfsConfig.CaseSensitive || filePath === "") return filePath;
	if (!platformFilesystem) {
		Log(LogLevel.WARNING, "VFS", "ResolveCase has no host filesystem: {}", filePath);
		return filePath;
	}
	try {
		// Host seam: real absolute OS paths are outside the game-root filesystem contract.
		if (
			filePath.startsWith(PathDelimiter) &&
			typeof platformFilesystem.resolveAbsolutePathSync === "function"
		) {
			const resolved = platformFilesystem.resolveAbsolutePathSync(filePath);
			if (resolved !== null && resolved !== undefined) return resolved;
		}
		if (exactPathExists(filePath)) return filePath;
		const nextItem = filePath.indexOf(PathDelimiter, 1);
		if (nextItem !== -1) return resolveCaseFrom(filePath, nextItem);
		if (!exactDirectoryExists(filePath)) {
			const match = findMatchInDir(".", filePath);
			if (match !== null) return match;
		}
		Log(LogLevel.DEBUG, "VFS", "ResolveCase left path unchanged: {}", filePath);
		return filePath;
	} catch (error) {
		Log(LogLevel.WARNING, "VFS", "ResolveCase failed for {}: {}", filePath, error.message);
		return filePath;
	}
}

/** FixPath (VFS.cpp:391–429) — collapse consecutive delimiters, drop the trailing one. */
export function fixPath(path) {
	if (path === "") return path;
	let result = "";
	let prevDelim = false;
	for (const c of path) {
		if (c === PathDelimiter) {
			if (!prevDelim) result += c;
			prevDelim = true;
		} else {
			result += c;
			prevDelim = false;
		}
	}
	if (result.endsWith(PathDelimiter)) result = result.slice(0, -1);
	return resolveCase(result);
}

/** ExtractFileFromPath (VFS.cpp:446–455). */
export function extractFileFromPath(fullPath) {
	let pos = fullPath.lastIndexOf(PathDelimiter);
	if (pos !== -1) return fullPath.slice(pos + 1);
	pos = fullPath.lastIndexOf(PathListSeparator);
	if (pos !== -1) return fullPath.slice(pos + 1);
	return fullPath;
}

/** ResolveFilePath (VFS.cpp:431–444) — ~ expansion + FixPath. */
export function resolveFilePath(filePath, injectedHomePath = "") {
	let p = filePath;
	if (p[0] === "~") {
		const home = injectedHomePath || homePath();
		if (home !== "") p = pathAppend(home, p.slice(1));
	}
	return fixPath(p);
}

// --- Filesystem operations (VFS.cpp:200–219, 655–774) over the platform seam ---
// GemRB calls the OS (stat/opendir/readdir/fopen) directly and synchronously. The port's only
// platform dependency is one injected GameFilesystem whose sync methods stand in for those OS
// calls (AGENTS.md rule 4: filesystem read/write is platform code). Deviation: the binding is a
// module-level singleton exactly like the OS is to GemRB — one booted engine per realm.

/** @type {import("../Resources/contracts.js").GameFilesystem|null} */
let platformFilesystem = null;
let vfsConfig = { CaseSensitive: true, AbsoluteGemRBPath: "" };

/** Install the host filesystem (boot). Pass null to detach. */
export function setPlatformFilesystem(fs) {
	platformFilesystem = fs;
}

/** The installed host filesystem (null when none is bound). */
export function getPlatformFilesystem() {
	return platformFilesystem;
}

/** Inject the core->config fields consumed by VFS.cpp (thin DI seam). */
export function setVFSConfig(config) {
	vfsConfig = {
		CaseSensitive: config?.CaseSensitive ?? true,
		AbsoluteGemRBPath: config?.AbsoluteGemRBPath ?? "",
	};
}

/** DirExists (VFS.cpp:172–198,200–204) — true if path is an existing directory. */
export function dirExists(path) {
	if (path === "") return false;
	if (typeof platformFilesystem?.isDirectorySync !== "function") {
		Log(LogLevel.WARNING, "VFS", "DirExists has no host filesystem: {}", path);
		return false;
	}
	try {
		return platformFilesystem.isDirectorySync(path);
	} catch (error) {
		Log(LogLevel.WARNING, "VFS", "DirExists failed for {}: {}", path, error.message);
		return false;
	}
}

/** FileExists (VFS.cpp:206–219) — true if path is an existing (non-directory) file. */
export function fileExists(path) {
	if (path === "") return false;
	if (typeof platformFilesystem?.existsSync !== "function") {
		Log(LogLevel.WARNING, "VFS", "FileExists has no host filesystem: {}", path);
		return false;
	}
	try {
		return platformFilesystem.existsSync(path) && !platformFilesystem.isDirectorySync(path);
	} catch (error) {
		Log(LogLevel.WARNING, "VFS", "FileExists failed for {}: {}", path, error.message);
		return false;
	}
}

/** FileModificationTime (VFS.cpp:235–287) — verified, unit-tested (batch49-vfs.test.js). */
export function fileModificationTime(path) {
	if (typeof platformFilesystem?.modificationTimeSync !== "function") {
		Log(LogLevel.WARNING, "VFS", "FileModificationTime has no host metadata provider: {}", path);
		return null;
	}
	try {
		const value = platformFilesystem.modificationTimeSync(path);
		if (value === null || value === undefined) return null;
		const date = value instanceof Date ? value : new Date(value);
		if (Number.isNaN(date.getTime())) throw new Error("invalid modification timestamp");
		const year = date.getFullYear();
		const start = new Date(year, 0, 1);
		const day = Math.floor(
			(Date.UTC(year, date.getMonth(), date.getDate()) - Date.UTC(year, 0, 1)) / 86400000,
		);
		// Standard time has the LARGER getTimezoneOffset (minutes behind UTC); DST is in
		// effect when the date's offset is smaller than that (localtime's tm_isdst).
		const standardOffset = Math.max(
			start.getTimezoneOffset(),
			new Date(year, 6, 1).getTimezoneOffset(),
		);
		return {
			tm_sec: date.getSeconds(),
			tm_min: date.getMinutes(),
			tm_hour: date.getHours(),
			tm_mday: date.getDate(),
			tm_mon: date.getMonth(),
			tm_year: year - 1900,
			tm_wday: date.getDay(),
			tm_yday: day,
			tm_isdst: date.getTimezoneOffset() < standardOffset ? 1 : 0,
		};
	} catch (error) {
		Log(LogLevel.WARNING, "VFS", "FileModificationTime failed for {}: {}", path, error.message);
		return null;
	}
}

/** HomePath (VFS.cpp:520–547) — verified, unit-tested (batch49-vfs.test.js). */
export function homePath() {
	// Host seam: VFS.cpp:520–547 reads HOME and platform environment variables.
	const provider = platformFilesystem?.homePath;
	if (typeof provider !== "function") {
		Log(LogLevel.WARNING, "VFS", "HomePath has no host environment provider");
		return "";
	}
	try {
		return provider.call(platformFilesystem);
	} catch (error) {
		Log(LogLevel.WARNING, "VFS", "HomePath failed: {}", error.message);
		return "";
	}
}

/** UserProfilePath (VFS.cpp:549–586) — verified, unit-tested (batch49-vfs.test.js). */
export function userProfilePath() {
	// Host seam: VFS.cpp:549–586 selects Documents, XDG, or App Store paths.
	const provider = platformFilesystem?.userProfilePath;
	if (typeof provider !== "function") {
		Log(LogLevel.WARNING, "VFS", "UserProfilePath has no host profile provider");
		return "";
	}
	try {
		return provider.call(platformFilesystem);
	} catch (error) {
		Log(LogLevel.WARNING, "VFS", "UserProfilePath failed: {}", error.message);
		return "";
	}
}

/** GemDataPath (VFS.cpp:588–619) — verified, unit-tested (batch49-vfs.test.js). */
export function gemDataPath() {
	// Host seam: VFS.cpp:588–619 selects environment, bundle, build, or home data paths.
	const provider = platformFilesystem?.gemDataPath;
	if (typeof provider !== "function") {
		Log(LogLevel.WARNING, "VFS", "GemDataPath has no host data-path provider");
		return "";
	}
	try {
		return provider.call(platformFilesystem);
	} catch (error) {
		Log(LogLevel.WARNING, "VFS", "GemDataPath failed: {}", error.message);
		return "";
	}
}

/** BinaryPath (VFS.cpp:621–624) — verified, unit-tested (batch49-vfs.test.js). */
export function binaryPath() {
	if (vfsConfig.AbsoluteGemRBPath === "") {
		Log(LogLevel.WARNING, "VFS", "BinaryPath has no AbsoluteGemRBPath configuration");
		return "";
	}
	return vfsConfig.AbsoluteGemRBPath;
}

/** BundleDirectory (System/VFS.h:41–45) — verified, unit-tested (batch49-vfs.test.js). */
export const BundleDirectory = Object.freeze({ BUNDLE: 0, RESOURCES: 1, PLUGINS: 2 });

/** BundlePath (VFS.cpp:139–169) — verified, unit-tested (batch49-vfs.test.js). */
export function bundlePath(dir = BundleDirectory.BUNDLE) {
	// Host seam: VFS.cpp:137–169 uses Apple CFBundle resource lookup.
	const provider = platformFilesystem?.bundlePath;
	if (typeof provider !== "function") {
		Log(LogLevel.WARNING, "VFS", "BundlePath has no host bundle provider: {}", dir);
		return "";
	}
	try {
		return provider.call(platformFilesystem, dir);
	} catch (error) {
		Log(LogLevel.WARNING, "VFS", "BundlePath failed for {}: {}", dir, error.message);
		return "";
	}
}

/** readonly_mmap (VFS.cpp:626–666) — DEVIATION (platform boundary, decisions.md r1288):
 * native FILE/mmap ownership cannot cross the platform-free engine seam, and nothing in
 * the engine maps files (MappedFileMemoryStream reads whole bytes through the filesystem
 * contract). Kept for name parity; refuses with a logged WARNING (rule 12). */
export function readonlyMmap(fd) {
	Log(LogLevel.WARNING, "VFS", "readonly_mmap is unavailable for file descriptor {}", fd);
	return null;
}

/** munmap (VFS.cpp:649–652) — DEVIATION, same boundary as readonlyMmap: mapped-view
 * ownership stays in the host. Refuses with a logged WARNING. */
export function munmap(start) {
	Log(LogLevel.WARNING, "VFS", "munmap is unavailable for mapped address {}", start);
}

/** FileStream::Create write half — the platform filesystem's sync write. DEVIATION:
 * upstream opens a typed FileStream; the port writes whole bytes through the
 * injected filesystem adapter (docs/engine/decisions.md r1101).
 *
 * The adapter's boolean IS the fopen result: a host that mounts the installation
 * read-only (the web save overlay) answers `false` without throwing, and pretending
 * the write landed made `addGemRBLog` keep a sink for a file that never opened — every
 * flush then appended nowhere and reported `appendFile refused` per log line (r1759b).
 * Both call sites name their own consequence (`addGemRBLog`'s WARNING, `PosixFile.openNew`),
 * and the adapter logs the refusal itself (rule 12), so this wrapper only relays it. */
export function writeFileSync(path, bytes) {
	const fs = platformFilesystem;
	if (!fs?.writeFileSync) {
		Log(LogLevel.WARNING, "VFS", "WriteFile: the host filesystem is read-only: {}", path);
		return false;
	}
	try {
		// A refusal is a `false` return, not an exception: relay it, never invent success.
		return fs.writeFileSync(path, bytes) !== false;
	} catch (error) {
		Log(LogLevel.WARNING, "VFS", "WriteFile failed: {} ({})", path, error.message);
		return false;
	}
}

/** The append half of the stdio stream the GemRB.log writer needs. Upstream opens the log
 * with `fopen(path, "wb")` and every `fwrite` lands at the current file position, so a flushed
 * chunk is appended, never rewritten (Logging.cpp:98–118, Logger.cpp:48–60). DEVIATION: the
 * platform filesystem contract exposes whole-file writes, so the streaming writer asks for an
 * `appendFileSync` operation; a host without one refuses with a logged WARNING (rule 12) and
 * the caller keeps the text pending instead of losing it silently (wave-14 S2-01).
 * The adapter's `false` is that same refusal: returning `true` over it told the log sink the
 * chunk had landed, so the pending text was dropped after every flush (r1759b). */
export function appendFileSync(path, bytes) {
	const fs = platformFilesystem;
	if (!fs?.appendFileSync) {
		Log(LogLevel.WARNING, "VFS", "AppendFile: the host filesystem cannot append: {}", path);
		return false;
	}
	try {
		return fs.appendFileSync(path, bytes) !== false;
	} catch (error) {
		Log(LogLevel.WARNING, "VFS", "AppendFile failed: {} ({})", path, error.message);
		return false;
	}
}

/** MakeDirectory (VFS.cpp:457–479) — mkdir, true when made or already there. */
export function makeDirectory(path) {
	if (typeof platformFilesystem?.makeDirectorySync !== "function") {
		Log(LogLevel.WARNING, "VFS", "MakeDirectory has no writable host filesystem: {}", path);
		return false;
	}
	try {
		const made = platformFilesystem.makeDirectorySync(path);
		if (!made) Log(LogLevel.WARNING, "VFS", "MakeDirectory failed: {}", path);
		return made;
	} catch (error) {
		Log(LogLevel.WARNING, "VFS", "MakeDirectory failed for {}: {}", path, error.message);
		return false;
	}
}

/**
 * MakeDirectories (VFS.cpp:481–500) — create every non-empty component's prefix in order and
 * stop at the first refusal. Upstream explodes on PathDelimiter and re-creates each prefix from
 * `path.data()` (VFS.cpp:483–497); this walks the same delimiters instead of hard-coding "/".
 */
export function makeDirectories(path) {
	let from = 0;
	// bound: `from` advances past each delimiter, and the path is finite.
	for (;;) {
		const at = path.indexOf(PathDelimiter, from);
		const end = at === -1 ? path.length : at;
		if (end > from && !makeDirectory(path.slice(0, end))) return false;
		if (at === -1) return true;
		from = at + 1;
	}
}

/**
 * DelTree (VFS.cpp:502–520) — unlink the directory's files (not subdirectories). With
 * onlySave, only names core->SavedExtension accepts (Interface.js savedExtension, r1148).
 * @param {(name: string) => boolean} [savedExtension]
 */
export function delTree(path, onlySave, savedExtension = () => false) {
	if (path === "") {
		Log(LogLevel.DEBUG, "VFS", "DelTree refused the empty root path");
		return;
	}
	const dir = new DirectoryIterator(path);
	dir.setFlags(DirectoryIterator.Files);
	for (; dir.valid(); dir.next()) {
		if (!onlySave || savedExtension(dir.getName())) unlinkFile(dir.getFullPath());
	}
}

/** UnlinkFile (VFS.cpp:668–676) — true when removed or already absent. */
export function unlinkFile(path) {
	if (typeof platformFilesystem?.unlinkSync !== "function") {
		Log(LogLevel.WARNING, "VFS", "UnlinkFile has no writable host filesystem: {}", path);
		return false;
	}
	try {
		const removed = platformFilesystem.unlinkSync(path);
		if (!removed) Log(LogLevel.WARNING, "VFS", "UnlinkFile failed: {}", path);
		return removed;
	} catch (error) {
		Log(LogLevel.WARNING, "VFS", "UnlinkFile failed for {}: {}", path, error.message);
		return false;
	}
}

/** RemoveDirectory (VFS.cpp:678–686) — rmdir, true when removed or already absent. */
export function removeDirectory(path) {
	if (typeof platformFilesystem?.removeDirectorySync !== "function") {
		Log(LogLevel.WARNING, "VFS", "RemoveDirectory has no writable host filesystem: {}", path);
		return false;
	}
	try {
		const removed = platformFilesystem.removeDirectorySync(path);
		if (!removed) Log(LogLevel.WARNING, "VFS", "RemoveDirectory failed: {}", path);
		return removed;
	} catch (error) {
		Log(LogLevel.WARNING, "VFS", "RemoveDirectory failed for {}: {}", path, error.message);
		return false;
	}
}

/** Directory rename used by PruneQuickSave (SaveGameIterator.cpp:370–381). */
export function renameDirectory(from, to) {
	if (typeof platformFilesystem?.renameDirectorySync !== "function") {
		Log(
			LogLevel.WARNING,
			"VFS",
			"RenameDirectory has no writable host filesystem: {} -> {}",
			from,
			to,
		);
		return false;
	}
	try {
		const renamed = platformFilesystem.renameDirectorySync(from, to);
		if (!renamed) Log(LogLevel.WARNING, "VFS", "RenameDirectory failed: {} -> {}", from, to);
		return renamed;
	} catch (error) {
		Log(
			LogLevel.WARNING,
			"VFS",
			"RenameDirectory failed for {} -> {}: {}",
			from,
			to,
			error.message,
		);
		return false;
	}
}

/**
 * Port addition (rule 14 seam) — `os.listdir`: the host listing of `path`, names only.
 * `DirectoryIterator` cannot serve the mount root, because `DirExists("")` answers false
 * before the host is asked (`:196–197` keeps that), and `AutodetectCommon` has to list the
 * game path itself. Nothing else changes: the iterator still governs every path with a name.
 *
 * @param {string} path the directory as the host spells it
 * @returns {string[]} the entry names, or [] when the host has no filesystem or fails
 */
export function listDirectory(path) {
	if (typeof platformFilesystem?.listSync !== "function") {
		Log(LogLevel.WARNING, "VFS", "ListDirectory has no host filesystem: {}", path);
		return [];
	}
	try {
		return platformFilesystem.listSync(path);
	} catch (error) {
		Log(LogLevel.WARNING, "VFS", "ListDirectory cannot read {}: {}", path, error.message);
		return [];
	}
}

/**
 * DirectoryIterator (VFS.h / VFS.cpp:686–812). opendir/readdir become one platform listSync;
 * the Files/Directories/Hidden skip flags and the filter predicate behave as upstream.
 */
export class DirectoryIterator {
	static Files = 1;
	static Directories = 2;
	static Hidden = 4;
	static All = -1;

	/** DirectoryIterator::DirectoryIterator (VFS.cpp:695–700) — the move-construction and
	 * move-assignment overloads have no JS counterpart (no move semantics, folded in
	 * port-resolve.mjs); Path is FixPath'ed exactly as upstream. */
	constructor(path) {
		this.Path = fixPath(path);
		this.predicate = null;
		this.entries = [];
		this.index = 0;
		this.setFlags(DirectoryIterator.Files | DirectoryIterator.Directories);
		this.rewind();
	}

	/** SetFlags (VFS.cpp:715–720) — store the inverse as skip flags. */
	setFlags(flags, reset = false) {
		this.entrySkipFlags = ~flags;
		if (reset) this.rewind();
	}

	/** SetFilterPredicate (VFS.cpp:722–730). */
	setFilterPredicate(p, chain = false) {
		const prev = this.predicate;
		this.predicate = chain && prev ? { test: (n) => prev.test(n) && p.test(n) } : p;
		this.rewind();
	}

	/** DirectoryIterator::IsDirectory (VFS.cpp:732–735). */
	isDirectory() {
		return dirExists(this.getFullPath());
	}

	/** DirectoryIterator::GetName (VFS.cpp:737–741) — nullopt when past the end. */
	getName() {
		return this.entries[this.index] ?? "";
	}

	/** DirectoryIterator::GetFullPath (VFS.cpp:743–750) — PathAppend(Path, name). */
	getFullPath() {
		const name = this.entries[this.index];
		return name === undefined ? this.Path : pathAppend(this.Path, name);
	}

	/** Whether the iterator points at an entry (C++ operator bool). */
	valid() {
		return this.index < this.entries.length;
	}

	/** operator++ (VFS.cpp:752–784) — advance past skipped entries. */
	next() {
		this.index++;
		this.#skip();
		return this;
	}

	#skip() {
		while (this.index < this.entries.length) {
			const name = this.entries[this.index];
			let cont = false;
			if (this.entrySkipFlags & DirectoryIterator.Directories) cont = this.isDirectory();
			if (!cont && this.entrySkipFlags & DirectoryIterator.Files) cont = !this.isDirectory();
			if (!cont && this.entrySkipFlags & DirectoryIterator.Hidden) cont = name[0] === ".";
			if (!cont && this.predicate) cont = !this.predicate.test(name);
			if (!cont) return;
			this.index++;
		}
	}

	/** Rewind (VFS.cpp:795–814) — opendir + first readdir. */
	rewind() {
		this.entries = [];
		this.index = 0;
		if (typeof platformFilesystem?.listSync !== "function") {
			Log(
				LogLevel.WARNING,
				"VFS",
				"DirectoryIterator cannot open directory without a host filesystem: {}",
				this.Path,
			);
			return;
		}
		try {
			if (dirExists(this.Path)) this.entries = platformFilesystem.listSync(this.Path);
			this.#skip();
		} catch (error) {
			Log(
				LogLevel.WARNING,
				"VFS",
				"DirectoryIterator cannot read directory {}: {}",
				this.Path,
				error.message,
			);
			this.entries = [];
			this.index = 0;
		}
	}
}
