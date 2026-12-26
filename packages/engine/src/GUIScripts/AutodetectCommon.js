// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/AutodetectCommon.py — the file dictionary the per-game
// `Autodetect` modules probe.
//
// Upstream builds `fdict` at **import** time: `os.listdir(GamePath)` plus everything inside
// `GamePath/data`, upper-cased into a set (`AutodetectCommon.py:9–19`). `CheckFiles` then
// asks for `NAME.EXT` in that set and only falls back to `GemRB.HasResource` for resources
// that live in a BIF (`:28–34`) — which is why the same file is listed rather than probed
// when the game type is still unknown and no game data is mounted yet.
//
// The port cannot build the dictionary at import (the game path is a boot-time value, and
// every GUI module is imported once), so it is built by an explicit `loadFileDict(gamePath)`
// the detector calls, and reset by tests. Marked deviation: decisions.md, r2004.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { listDirectory, pathJoin } from "@gemrb-js/formats/core/System/VFS.js";

/** AutodetectCommon.py:9 — the upper-cased file names of GamePath and GamePath/data. */
let fdict = null;

/**
 * Build the dictionary (AutodetectCommon.py:12–19). `os.listdir` answers names only, which
 * is what `listDirectory` gives here — the host listing seam, because the game path is
 * usually the mount root and `DirectoryIterator` cannot open "" (`VFS.js` note). A directory
 * that cannot be read gives no names, where upstream's `os.listdir` would have raised.
 * (rule 12 names it).
 *
 * @param {string} gamePath the game's root (`SV_GAMEPATH`)
 * @returns {Set<string>} the upper-cased file names
 */
export function loadFileDict(gamePath) {
	fdict = new Set();
	const names = listDirectory(gamePath);
	if (!names.length)
		Log(LogLevel.WARNING, "AutodetectCommon", "cannot list game directory '{}'", gamePath);
	for (const entry of names) {
		const name = String(entry);
		const ufile = name.toUpperCase();
		if (ufile === "DATA") {
			// :15–17 — the data subdirectory's contents go in under their own names; the
			// directory itself is not added, exactly as upstream's else-branch skips it.
			for (const inner of listDirectory(pathJoin(gamePath, name)))
				fdict.add(String(inner).toUpperCase());
		} else {
			fdict.add(ufile);
		}
	}
	return fdict;
}

/** The current dictionary (null before `loadFileDict`) — the callers' handle on it. */
export function getFileDict() {
	return fdict;
}

/** Reset the module global — test isolation only (upstream keeps it forever). */
export function resetAutodetectCommon() {
	fdict = null;
}

/**
 * CheckFiles (AutodetectCommon.py:28–34) — every `(name, ext, type)` must be present, as a
 * loose file in the dictionary or through `GemRB.HasResource`, or the answer is false.
 *
 * @param {object} svc the GUI-script facade (only `HasResource` is used, and only as the
 *   fallback for resources that live inside a BIF)
 * @param {Iterable<[string, string, number]>} files the module's tuples
 * @returns {boolean} true when every entry is there
 */
export function checkFiles(svc, files) {
	if (!fdict) {
		Log(LogLevel.ERROR, "AutodetectCommon", "CheckFiles before the game path was listed");
		return false;
	}
	for (const [name, ext, ftype] of files) {
		const loose = fdict.has(`${name}.${ext}`.toUpperCase());
		if (loose) continue;
		if (svc?.HasResource?.(name, ftype, true)) continue;
		return false;
	}
	return true;
}
