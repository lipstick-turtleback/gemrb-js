// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: no upstream counterpart — GemRB hands its paths to the OS, whose path
// resolution gives `.` and `..` their meaning (ResolveCase first tries the path as is with
// access(), System/VFS.cpp:349–372). The engine's filesystems are host maps, not an OS, so
// every one of them splits a game path through this one helper and answers alike
// (audit-platform-portability UNI-1).

/**
 * The components of a POSIX-style game path: empty and `.` components are dropped, `..`
 * removes the component before it and never climbs above the root. Lexical, like
 * `path.posix.normalize`: `a/../b` is `b` even when `a` does not exist.
 * @param {string} path
 * @returns {string[]}
 */
export function splitGamePath(path) {
	const out = [];
	for (const part of path.split("/")) {
		if (part === "" || part === ".") continue;
		if (part === "..") out.pop();
		else out.push(part);
	}
	return out;
}

/** `splitGamePath` joined back with `/`: the canonical form of a game path ("" is the root). */
export function normalizeGamePath(path) {
	return splitGamePath(path).join("/");
}
