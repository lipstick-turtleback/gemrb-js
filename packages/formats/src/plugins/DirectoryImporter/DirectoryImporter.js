// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/DirectoryImporter/DirectoryImporter.cpp plugins/DirectoryImporter/DirectoryImporter.h
// Purpose: DirectoryImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 1, wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Port of GemRB plugins/DirectoryImporter: the loose-file ResourceSources (override/, data/,
// cache…). DirectoryImporter stats the file on every lookup; CachedDirectoryImporter lists the
// directory once (case-insensitive std::set<path_t, CstrLessCI>) and refreshes on demand.
// Case resolution is the port's own, not the platform's: `resolveCase` (VFS.js:100–130)
// mirrors VFS.cpp:318–371 — the prefix must exist exactly and the walk is gated on
// CaseSensitive. Upstream's DirectoryImporter.cpp:15–24 resolves its own path on entry;
// the port leaves that to the callers' pathJoin (measured, see resources/resource-search.md).

import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";
import { ResourceSource, typeExt } from "../../core/ResourceSource.js";
import { decodeBase64 } from "../../core/Resources/base64.js";
import { cacheDirectory, openCacheFile } from "../../core/Streams/FileCache.js";
import { FileStream } from "../../core/Streams/FileStream.js";
import { MemoryStream } from "../../core/Streams/MemoryStream.js";
import {
	DirectoryIterator,
	dirExists,
	fileExists,
	pathAppend,
	pathJoinExt,
} from "../../core/System/VFS.js";

const extOf = (type) => (typeof type === "number" ? typeExt(type) : type.getExt());

/** FindIn (DirectoryImporter.cpp:27–30). */
function findIn(path, resRef, type) {
	return fileExists(pathJoinExt(path, resRef, type));
}

/** SearchIn (DirectoryImporter.cpp:32–35). */
function searchIn(path, resRef, type) {
	return FileStream.openFile(pathJoinExt(path, resRef, type));
}

export class DirectoryImporter extends ResourceSource {
	constructor() {
		super();
		this.path = "";
	}

	/** Open (DirectoryImporter.cpp:15–24). */
	open(dir, desc = "") {
		if (!dirExists(dir)) return false;
		this.description = desc;
		this.path = dir;
		return true;
	}

	/** HasResource (DirectoryImporter.cpp:42–50) — SClass_ID or ResourceDesc. */
	hasResource(resname, type) {
		return findIn(this.path, resname, extOf(type));
	}

	/** GetResource (DirectoryImporter.cpp:52–60). */
	getResource(resname, type) {
		return searchIn(this.path, resname, extOf(type));
	}

	/** Port addition (READAHEAD-1): the hint for a whole file. What is not a file on disk needs none. */
	willNeed(resname, type) {
		const stream = this.getResource(resname, type);
		return stream?.str?.willNeed?.(0, stream.size) ?? null;
	}
}

/** ConstructFilename (DirectoryImporter.cpp:85–91). */
function constructFilename(resname, ext) {
	return `${resname}.${ext}`;
}

export class CachedDirectoryImporter extends DirectoryImporter {
	constructor() {
		super();
		/** @type {Map<string, string>} lower-cased name → actual name (CstrLessCI set) */
		this.cache = new Map();
	}

	/** Open (DirectoryImporter.cpp:57–64). */
	open(dir, desc = "") {
		if (!super.open(dir, desc)) return false;
		this.refresh();
		return true;
	}

	/** Refresh (DirectoryImporter.cpp:67–82). */
	refresh() {
		this.cache.clear();
		const it = new DirectoryIterator(this.path);
		it.setFlags(DirectoryIterator.Files, true);
		for (; it.valid(); it.next()) {
			const name = it.getName();
			const key = name.toLowerCase();
			if (this.cache.has(key)) {
				Log(
					LogLevel.ERROR,
					"CachedDirectoryImporter",
					"Duplicate '{}' files in '{}' directory",
					name,
					this.path,
				); // DirectoryImporter.cpp:76
				continue;
			}
			this.cache.set(key, name);
		}
	}

	/** HasResource (DirectoryImporter.cpp:99–109). */
	hasResource(resname, type) {
		return this.cache.has(constructFilename(resname, extOf(type)).toLowerCase());
	}

	/** GetResource (DirectoryImporter.cpp:105–125). */
	getResource(resname, type) {
		const lookup = this.cache.get(constructFilename(resname, extOf(type)).toLowerCase());
		if (lookup === undefined) return null;
		return FileStream.openFile(pathAppend(this.path, lookup));
	}
}

/**
 * The vendored GemRB `unhardcoded/<game>` and `unhardcoded/shared` directories
 * (Interface.cpp:395–401 mounts them as CachedDirectoryImporter sources). GemRB ships them on
 * disk next to the binary; the port ships the same files inside the engine (src/data/unhardcoded,
 * provenance in decisions.md), so this CachedDirectoryImporter lists a static file map instead
 * of a directory. Lookup semantics (case-insensitive name set) are unchanged.
 */
export class StaticDirectoryImporter extends CachedDirectoryImporter {
	/** @param {Record<string, string | { b64: string }>} files vendored name → text / base64 */
	constructor(files) {
		super();
		this.files = files;
		/** @type {Map<string, Uint8Array>} decoded bytes */
		this.bytes = new Map();
	}

	open(dir, desc = "") {
		this.path = dir;
		this.description = desc;
		this.refresh();
		return true;
	}

	refresh() {
		this.cache.clear();
		for (const name of Object.keys(this.files)) {
			const key = name.toLowerCase();
			if (!this.cache.has(key)) this.cache.set(key, name);
		}
	}

	getResource(resname, type) {
		const name = this.cache.get(`${resname}.${extOf(type)}`.toLowerCase());
		if (name === undefined) return null;
		let bytes = this.bytes.get(name);
		if (!bytes) {
			const entry = this.files[name];
			bytes = typeof entry === "string" ? asciiToBytes(entry) : decodeBase64(entry.b64);
			this.bytes.set(name, bytes);
		}
		return new MemoryStream(pathAppend(this.path, name), bytes);
	}
}

/** Vendored text entries are pure ASCII (enforced by scripts/vendor-unhardcoded.mjs). */
function asciiToBytes(text) {
	const out = new Uint8Array(text.length);
	for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
	return out;
}

/**
 * The CachePath directory source (Interface.cpp:333: AddSource(CachePath, "Cache",
 * PLUGIN_RESOURCE_DIRECTORY, RM_USE_EMPTY_SOURCE)). A plain (uncached) DirectoryImporter that
 * re-checks on every lookup; its directory is FileCache's in-memory CachePath (see FileCache.js).
 */
export class CachePathImporter extends DirectoryImporter {
	open(dir, desc = "") {
		this.path = dir;
		this.description = desc;
		return true;
	}

	#find(resname, type) {
		const want = pathJoinExt(this.path, resname, extOf(type)).toLowerCase();
		for (const key of cacheDirectory.keys()) if (key.toLowerCase() === want) return key;
		return null;
	}

	hasResource(resname, type) {
		return this.#find(resname, type) !== null;
	}

	getResource(resname, type) {
		const key = this.#find(resname, type);
		return key === null ? null : openCacheFile(key);
	}
}
