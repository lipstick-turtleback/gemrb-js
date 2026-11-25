// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/System/VFS.cpp core/System/VFS.h
// Purpose: filesystem implementation (opendir/readdir, DirExists/FileExists/FileModificationTime, MakeDirectory/DelTree,…
// Readiness: 55% (partial)
// Priority: wave 0, wave 8
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of the path-manipulation slice of GemRB core/System/VFS.h
// + VFS.cpp (round 425, wave 8 — partial). PathDelimiter/PathListSeparator,
// PathAppend, PathJoin, PathJoinExt, FixPath, ExtractFileFromPath,
// ResolveFilePath.
//
// Stage: the pure path helpers are ported. The filesystem operations
// (FileExists/DirExists/FileModificationTime/MakeDirectory/DelTree/HomePath/
// DirectoryIterator/ResolveCase) are the platform seam — the @grb/platform-*
// adapters own them.
//
// Deviations: path_t is std::string → JS string (helpers return a new string
// instead of mutating). ResolveCase (case-insensitive fs resolution) is a
// host no-op here. POSIX delimiters (the non-WIN32 branch).

// VFS.h:34–40 (non-WIN32).
export const PathDelimiter = "/";
export const PathListSeparator = ":";
export const SPathDelimiter = "/";

/** PathAppend (VFS.cpp:285–296) — returns target + name with a delimiter. */
export function pathAppend(target, name) {
	if (name === "") return target;
	let sep = "";
	if (target !== "" && !target.endsWith(PathDelimiter) && !name.startsWith(PathDelimiter)) {
		sep = PathDelimiter;
	}
	return target + sep + name;
}

/** PathJoin (VFS.h:68–84) — append all args. */
export function pathJoin(...args) {
	let result = "";
	for (const a of args) result = pathAppend(result, String(a));
	return result;
}

/** PathJoinExt (VFS.h:86–98) — dir/base.ext. */
export function pathJoinExt(dir, base, ext) {
	let path = `${dir}${SPathDelimiter}${base}`;
	if (ext && ext[0] !== "\0" && ext !== "") path = `${path}.${ext}`;
	return path;
}

/** FixPath (VFS.cpp:377–411) — collapse consecutive delimiters, drop the
 * trailing one. ResolveCase is the host seam (no-op). */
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
	return result;
}

/** ExtractFileFromPath (VFS.cpp:428–437). */
export function extractFileFromPath(fullPath) {
	let pos = fullPath.lastIndexOf(PathDelimiter);
	if (pos !== -1) return fullPath.slice(pos + 1);
	pos = fullPath.lastIndexOf(PathListSeparator);
	if (pos !== -1) return fullPath.slice(pos + 1);
	return fullPath;
}

/** ResolveFilePath (VFS.cpp:413–426) — ~ expansion (home injected) + FixPath. */
export function resolveFilePath(filePath, homePath = "") {
	let p = filePath;
	if (p[0] === "~" && homePath !== "") {
		p = pathAppend(homePath, p.slice(1));
	}
	return fixPath(p);
}

// --- Filesystem operations (VFS.cpp:196–215, 655–774) over the platform seam ---
// GemRB calls the OS (stat/opendir/readdir/fopen) directly and synchronously. The port's only
// platform dependency is one injected GameFilesystem whose sync methods stand in for those OS
// calls (AGENTS.md rule 4: filesystem read/write is platform code). Deviation: the binding is a
// module-level singleton exactly like the OS is to GemRB — one booted engine per realm.

import { LogLevel } from "../Logging/Logger.js";
import { log as Log } from "../Logging/Logging.js";

/** @type {import("../Resources/contracts.js").GameFilesystem|null} */
let platformFilesystem = null;

/** Install the host filesystem (boot). Pass null to detach. */
export function setPlatformFilesystem(fs) {
	platformFilesystem = fs;
}

/** The installed host filesystem (null when none is bound). */
export function getPlatformFilesystem() {
	return platformFilesystem;
}

/** DirExists (VFS.cpp:196–200) — true if path is an existing directory. */
export function dirExists(path) {
	if (!platformFilesystem || path === "") return Boolean(platformFilesystem);
	return platformFilesystem.isDirectorySync(path);
}

/** FileExists (VFS.cpp:202–215) — true if path is an existing (non-directory) file. */
export function fileExists(path) {
	if (!platformFilesystem || path === "") return false;
	return platformFilesystem.existsSync(path) && !platformFilesystem.isDirectorySync(path);
}

/** MakeDirectory (VFS.cpp:439–461) — mkdir, true when made or already there. */
/** FileStream::Create write half — the platform filesystem's sync write. DEVIATION:
 * upstream opens a typed FileStream; the port writes whole bytes through the
 * injected filesystem adapter (docs/engine/decisions.md r1101). */
export function writeFileSync(path, bytes) {
	const fs = platformFilesystem;
	if (!fs?.writeFileSync) {
		Log(LogLevel.WARNING, "VFS", "WriteFile: the host filesystem is read-only: {}", path);
		return false;
	}
	try {
		fs.writeFileSync(path, bytes);
		return true;
	} catch (error) {
		Log(LogLevel.WARNING, "VFS", "WriteFile failed: {} ({})", path, error.message);
		return false;
	}
}

export function makeDirectory(path) {
	return platformFilesystem?.makeDirectorySync?.(path) ?? false;
}

/** MakeDirectories (VFS.cpp:463–478) — mkdir every prefix of the path. */
export function makeDirectories(path) {
	const parts = path.split(PathDelimiter);
	for (let i = 0; i < parts.length; i++) {
		if (!parts[i]) continue;
		if (!makeDirectory(parts.slice(0, i + 1).join(PathDelimiter))) return false;
	}
	return true;
}

/**
 * DelTree (VFS.cpp:480–498) — unlink the directory's files (not subdirectories). With
 * onlySave, only names core->SavedExtension accepts (GameData.savedExtension here).
 * @param {(name: string) => boolean} [savedExtension]
 */
export function delTree(path, onlySave, savedExtension = () => false) {
	if (path === "") return; // don't delete the root filesystem :)
	const dir = new DirectoryIterator(path);
	dir.setFlags(DirectoryIterator.Files);
	for (; dir.valid(); dir.next()) {
		if (!onlySave || savedExtension(dir.getName())) unlinkFile(dir.getFullPath());
	}
}

/** UnlinkFile (VFS.cpp:637–645) — true when removed or already absent. */
export function unlinkFile(path) {
	return platformFilesystem?.unlinkSync?.(path) ?? false;
}

/** RemoveDirectory (VFS.cpp:647–655) — rmdir, true when removed or already absent. */
export function removeDirectory(path) {
	return platformFilesystem?.removeDirectorySync?.(path) ?? false;
}

/** Directory rename used by PruneQuickSave (SaveGameIterator.cpp:370–381). */
export function renameDirectory(from, to) {
	return platformFilesystem?.renameDirectorySync?.(from, to) ?? false;
}

/**
 * DirectoryIterator (VFS.h / VFS.cpp:655–774). opendir/readdir become one platform listSync;
 * the Files/Directories/Hidden skip flags and the filter predicate behave as upstream.
 */
export class DirectoryIterator {
	static Files = 1;
	static Directories = 2;
	static Hidden = 4;
	static All = 7;

	constructor(path) {
		this.Path = fixPath(path);
		this.predicate = null;
		this.entries = [];
		this.index = 0;
		this.setFlags(DirectoryIterator.Files | DirectoryIterator.Directories);
	}

	/** SetFlags (VFS.cpp:684–689) — store the inverse as skip flags. */
	setFlags(flags, reset = true) {
		this.entrySkipFlags = ~flags;
		if (reset) this.rewind();
	}

	/** SetFilterPredicate (VFS.cpp:691–699). */
	setFilterPredicate(p, chain = false) {
		const prev = this.predicate;
		this.predicate = chain && prev ? { test: (n) => prev.test(n) && p.test(n) } : p;
		this.rewind();
	}

	isDirectory() {
		return dirExists(this.getFullPath());
	}

	getName() {
		return this.entries[this.index] ?? "";
	}

	getFullPath() {
		const name = this.entries[this.index];
		return name === undefined ? this.Path : pathJoin(this.Path, name);
	}

	/** Whether the iterator points at an entry (C++ operator bool). */
	valid() {
		return this.index < this.entries.length;
	}

	/** operator++ (VFS.cpp:721–753) — advance past skipped entries. */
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

	/** Rewind (VFS.cpp:762–774) — opendir + first readdir. */
	rewind() {
		this.entries =
			platformFilesystem && dirExists(this.Path) ? platformFilesystem.listSync(this.Path) : [];
		this.index = 0;
		this.#skip();
	}
}
