// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Streams/FileCache.cpp core/Streams/FileCache.h
// Purpose: FileCache implementation for binary resource stream I/O.
// Readiness: 100% (ported)
// Priority: wave 0
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Port of GemRB core/Streams/FileCache.cpp (CacheCompressedStream). Upstream inflates into a
// file under config.CachePath and reopens it (MappedFileMemoryStream / FileStream), so each
// compressed archive is decompressed once per cache lifetime. The port keeps CachePath in this
// in-memory map (path → bytes); save destinations use the separate filesystem write seam.

import { ZLibManager } from "../../plugins/ZLibManager/ZLibManager.js";
import { LogLevel } from "../Logging/Logger.js";
import { log as Log } from "../Logging/Logging.js";
import { extractFileFromPath, pathJoin } from "../System/VFS.js";
import {
	DataStream,
	GEM_CURRENT_POS,
	GEM_STREAM_END,
	GEM_STREAM_START,
	StreamError,
} from "./DataStream.js";
import { MemoryStream } from "./MemoryStream.js";

/** The in-memory CachePath directory: cache path → file bytes.
 * Upstream spills each inflated archive to a real file under CachePath (FileCache.cpp:20–43),
 * so RAM stays flat and the "disk" absorbs the bytes; the port has no disk cache, so the map
 * is bounded by a byte budget instead — eviction is safe because every open MemoryStream
 * keeps its own reference to the bytes (GC frees them when the stream closes). */
/** Byte budget for the in-memory cache directory (deviation from upstream's disk spill,
 * which has no limit). 1 GiB keeps a full-size inflated data BIF resident (the BG2 demo's
 * alone is ~304 MB) while still bounding a full BG2:EE session. */
export const CACHE_BYTE_BUDGET = 1024 * 1024 * 1024;
let cacheBytes = 0;

/**
 * CachePath's directory. The byte counter is a property of the whole directory, and
 * `Interface.cpp:305–312` empties it on every boot (`cacheDirectory.clear()`), so a plain
 * `Map` let the counter keep counting bytes that no longer exist: after one reboot the stale
 * total exceeded the budget and `close()` evicted every other entry, making `openCacheFile`
 * answer null for files that were still reachable (wave-15 W15-06). Clearing resets it.
 */
class CacheDirectory extends Map {
	/** Every insertion counts its bytes; a replaced entry's bytes leave the total first. The
	 * directory is exported, so callers that delete straight out of it (`Interface.cpp:2530`
	 * LoadGame, `:3767–3772` SwapoutArea) must not leave the counter counting gone bytes
	 * (wave-16 W16-S1-01, the `delete` sibling of W15-06). */
	set(key, bytes) {
		if (super.has(key)) cacheBytes -= super.get(key)?.length ?? 0;
		cacheBytes += bytes?.length ?? 0;
		return super.set(key, bytes);
	}

	delete(key) {
		if (super.has(key)) cacheBytes -= super.get(key)?.length ?? 0;
		return super.delete(key);
	}

	clear() {
		super.clear();
		cacheBytes = 0;
	}
}

export const cacheDirectory = new CacheDirectory();

/** Bytes currently held by the cache directory (diagnostics + the W15-06 pin). */
export function cacheByteCount() {
	return cacheBytes;
}

/** Evict oldest entries (Map insertion order) until under budget. The newest entry
 * (the back) is never evicted: BIFImporter.decompressBIFC does `out.close()` then
 * `openCacheFile(path)` (BIFImporter.cpp:49–61), so evicting the just-written archive
 * would make the freshly decompressed BIF unreadable. A single entry larger than the
 * budget is kept — the bytes were already materialized during decompression anyway. */
function evictCacheBytes() {
	while (cacheBytes > CACHE_BYTE_BUDGET && cacheDirectory.size > 1) {
		const oldest = cacheDirectory.keys().next().value;
		cacheDirectory.delete(oldest);
	}
}

/**
 * `config.CachePath` (InterfaceConfig.h:48 — `path_t CachePath = "./Cache2"`). It names the
 * prefix every cache entry carries; the bytes themselves live in `cacheDirectory` (this file's
 * header), so the value is the path law, not a real directory. Upstream takes it from the
 * config (Interface.cpp:281) and clears the directory at startup unless KeepCache is set
 * (:305–312); `boot` feeds the host's value in through `setCachePath` for the same reason a
 * host-supplied `GamePath` reaches the VFS.
 */
export let CachePath = "./Cache2";

/**
 * Set the cache prefix from the parsed config. An empty value keeps upstream's default rather
 * than silently writing entries under a bare "/" (rule 12).
 * @param {string} [value]
 * @returns {boolean} whether the value was taken
 */
export function setCachePath(value) {
	const next = String(value ?? "").trim();
	if (next === "") {
		Log(
			LogLevel.WARNING,
			"FileCache",
			"setCachePath: refusing an empty CachePath, keeping {}",
			CachePath,
		);
		return false;
	}
	CachePath = next.replace(/\/+$/, "");
	return true;
}

/** A cache filename is case-insensitive: FileExists (FileCache.cpp:25) / ResolveCase (System/VFS.cpp:349). */
function cacheKey(path) {
	if (cacheDirectory.has(path)) return path;
	const folded = path.toLowerCase();
	for (const key of cacheDirectory.keys()) if (key.toLowerCase() === folded) return key;
	return null;
}

/**
 * A growable write-only stream: the `FileStream out; out.Create(path)` of the cache file.
 * Deviation: CachePath is this in-memory map, so close() commits the bytes instead of a
 * real file (this file's header). It extends DataStream like upstream's FileStream so the
 * scalar writers (WriteDword/WriteString) the archive writers need are available.
 */
export class CacheFileStream extends DataStream {
	constructor(path) {
		super();
		this.path = path;
		this.data = new Uint8Array(0);
		this.filename = String(path).split("/").pop() ?? "";
		this.originalfile = path;
	}

	/** Port addition: pre-size the in-memory file when the final length is known
	 * (DecompressBIFC reads unCompBifSize, BIFImporter.cpp:30). Upstream writes to a real
	 * file; without this the doubling growth held up to 2× the BIF plus a copy in RAM. */
	reserve(capacity) {
		if (capacity > this.data.length) {
			const grown = new Uint8Array(capacity);
			grown.set(this.data.subarray(0, this.size));
			this.data = grown;
		}
	}

	write(bytes) {
		const src = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
		const end = this.Pos + src.length;
		if (end > this.data.length) {
			let capacity = Math.max(16, this.data.length);
			while (capacity < end) capacity *= 2;
			const grown = new Uint8Array(capacity);
			grown.set(this.data);
			this.data = grown;
		}
		this.data.set(src, this.Pos);
		this.Pos = end;
		if (this.Pos > this.size) this.size = this.Pos; // FileStream.cpp:130–146
		return src.length;
	}

	/** FileStream::Seek (FileStream.cpp:154–181): seeking past EOF is an error. */
	seek(newpos, type = GEM_CURRENT_POS) {
		switch (type) {
			case GEM_STREAM_END:
				this.Pos = this.size - newpos;
				break;
			case GEM_CURRENT_POS:
				this.Pos += newpos;
				break;
			case GEM_STREAM_START:
				this.Pos = newpos;
				break;
			default:
				Log(LogLevel.ERROR, "Streams", "Invalid seek origin {} in file {}", type, this.filename);
				return StreamError;
		}
		if (this.Pos < 0 || this.Pos > this.size) {
			Log(
				LogLevel.ERROR,
				"Streams",
				"Invalid seek position {} in file {} (limit: {})",
				this.Pos,
				this.filename,
				this.size,
			);
			return StreamError;
		}
		return 0;
	}

	getPos() {
		return this.Pos;
	}

	/** out.Close(): commit the file into the cache directory. */
	close() {
		// Exactly-sized buffer (reserve() hit) is committed as-is instead of copied.
		const all = this.data.length === this.size ? this.data : this.data.slice(0, this.size);
		// FileStream::Create resolves the existing spelling (VFS.cpp ResolveCase);
		// a differently cased area name must replace the same cache file.
		const folded = this.path.toLowerCase();
		for (const key of cacheDirectory.keys())
			if (key.toLowerCase() === folded) cacheDirectory.delete(key);
		cacheDirectory.set(this.path, all);
		evictCacheBytes();
		this.data = new Uint8Array(0);
		return all;
	}
}

/** Open a cache file as a stream (MappedFileMemoryStream { path }); null when absent. */
export function openCacheFile(path) {
	const key = cacheKey(path);
	if (key === null) {
		Log(LogLevel.DEBUG, "FileCache", "Cache file {} not found", path); // port addition: upstream probe is silent
		return null;
	}
	// LRU refresh: re-insert so the hot entry is evicted last
	const bytes = cacheDirectory.get(key);
	cacheDirectory.delete(key);
	cacheDirectory.set(key, bytes);
	return new MemoryStream(path, bytes);
}

/**
 * `FileStream cacheStream; cacheStream.Create(PathJoin(config.CachePath, name))` — a
 * writable cache file whose close() commits the bytes into CachePath
 * (SaveGameAREExtractor.cpp:81–84; upstream writes a real file, here the directory is
 * this in-memory map).
 */
export function createCacheStream(name) {
	return new CacheFileStream(pathJoin(CachePath, name));
}

/** CacheCompressedStream (FileCache.cpp:20–43). */
export function cacheCompressedStream(stream, filename, length, overwrite = false, expectedSize) {
	const fname = extractFileFromPath(filename);
	const path = pathJoin(CachePath, fname);

	if (overwrite || cacheKey(path) === null) {
		const out = new CacheFileStream(path);
		const comp = new ZLibManager();
		if (comp.decompress(out, stream, length) !== 0) {
			Log(LogLevel.ERROR, "FileCache", "Cannot decompress cached file {}", path);
			return null;
		}
		if (expectedSize !== undefined && out.getPos() !== expectedSize) {
			Log(
				LogLevel.ERROR,
				"FileCache",
				"Invalid uncompressed size for {}: got {}, expected {}",
				path,
				out.getPos(),
				expectedSize,
			);
			return null;
		}
		out.close();
	} else {
		stream.seek(length, GEM_CURRENT_POS);
	}
	return openCacheFile(path);
}
