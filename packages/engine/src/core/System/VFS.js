// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/System/VFS.cpp core/System/VFS.h
// Purpose: filesystem implementation (opendir/readdir, DirExists/FileExists/FileModificationTime, MakeDirectory/DelTree,…
// Readiness: seam / 35% (partial)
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
