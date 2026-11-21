// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Streams/FileCache.cpp core/Streams/FileCache.h
// Purpose: FileCache implementation for binary resource stream I/O.
// Readiness: 100% (ported)
// Priority: wave 0
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Port of GemRB core/Streams/FileCache.cpp (CacheCompressedStream). Upstream inflates into a
// file under config.CachePath and reopens it (MappedFileMemoryStream / FileStream), so each
// compressed archive is decompressed once per cache lifetime. Deviation: the engine has no
// platform write seam, so the CachePath directory is this in-memory map (path → bytes); it lives
// as long as the realm, like a GemRB cache dir lives for a session. Persisting it is platform
// work (the host's file cache), not engine work.

import { ZLibManager } from "../../plugins/ZLibManager/ZLibManager.js";
import { extractFileFromPath, pathJoin } from "../System/VFS.js";
import { GEM_CURRENT_POS } from "./DataStream.js";
import { MemoryStream } from "./MemoryStream.js";

/** The in-memory CachePath directory: cache path → file bytes. */
export const cacheDirectory = new Map();

/** config.CachePath stand-in (Interface.cpp: CachePath defaults to "<home>/Cache"). */
export const CachePath = "Cache";

/** A growable write-only stream: the `FileStream out; out.Create(path)` of the cache file. */
export class CacheFileStream {
	constructor(path) {
		this.path = path;
		this.chunks = [];
		this.Pos = 0;
	}

	write(bytes) {
		this.chunks.push(bytes);
		this.Pos += bytes.length;
		return bytes.length;
	}

	getPos() {
		return this.Pos;
	}

	/** out.Close(): commit the file into the cache directory. */
	close() {
		const all = new Uint8Array(this.Pos);
		let off = 0;
		for (const c of this.chunks) {
			all.set(c, off);
			off += c.length;
		}
		cacheDirectory.set(this.path, all);
		this.chunks = [];
		return all;
	}
}

/** Open a cache file as a stream (MappedFileMemoryStream { path }); null when absent. */
export function openCacheFile(path) {
	const bytes = cacheDirectory.get(path);
	return bytes ? new MemoryStream(path, bytes) : null;
}

/** CacheCompressedStream (FileCache.cpp:20–43). */
export function cacheCompressedStream(stream, filename, length, overwrite = false, expectedSize) {
	const fname = extractFileFromPath(filename);
	const path = pathJoin(CachePath, fname);

	if (overwrite || !cacheDirectory.has(path)) {
		const out = new CacheFileStream(path);
		const comp = new ZLibManager();
		if (comp.decompress(out, stream, length) !== 0) return null;
		if (expectedSize !== undefined && out.getPos() !== expectedSize) return null;
		out.close();
	} else {
		stream.seek(length, GEM_CURRENT_POS);
	}
	return openCacheFile(path);
}
