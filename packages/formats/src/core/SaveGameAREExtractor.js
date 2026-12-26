// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/SaveGameAREExtractor.cpp core/SaveGameAREExtractor.h
// Purpose: SaveGameAREExtractor implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/SaveGameAREExtractor.h +
// SaveGameAREExtractor.cpp (round 407, wave 8). Extracts the retained ARE
// files from a save game's SAV archive: copyRetainedAREs rebuilds the archive
// into a destination stream (optionally tracking the new entry offsets),
// extractARE decompresses one entry to the cache, updateSaveGame rebases the
// registry after the archive shifts.
//
// Deviations: SaveGame.GetSave and CacheCompressedStream are injected via
// services (the host owns the archive). The cache file of CreateCacheBlob is
// the engine's own in-memory CachePath stream (FileCache.js), overridable
// through services.createCacheStream for hosts with a real cache directory.
// The ResRefMap (unordered_map) becomes a Map — iteration follows insertion
// order rather than the unspecified hash order.

import { GEM_ERROR, GEM_OK } from "./errors.js";
import { LogLevel } from "./Logging/Logger.js";
import { log as Log } from "./Logging/Logging.js";
import { GEM_STREAM_START } from "./Streams/DataStream.js";
import { CachePath, createCacheStream } from "./Streams/FileCache.js";
import { pathJoin } from "./System/VFS.js";

// ".are\0" — the extension literal carries its null (char-array WriteString).
const ARE_EXT = Uint8Array.from([0x2e, 0x61, 0x72, 0x65, 0x00]);

/** SaveGameAREExtractor (SaveGameAREExtractor.h:19–39). */
export class SaveGameAREExtractor {
	constructor(saveGame = null, services = {}) {
		this.saveGame = saveGame;
		this.services = services;
		this.areLocations = new Map(); // RegistryT
		this.newAreLocations = new Map();
	}

	/** registerLocation (SaveGameAREExtractor.cpp:135–138). */
	registerLocation(resRef, pos) {
		this.areLocations.set(resRef, pos);
	}

	/** registerNewLocation (SaveGameAREExtractor.h:30). */
	registerNewLocation(path, pos) {
		this.newAreLocations.set(path, pos);
	}

	/** isRunningSaveGame (SaveGameAREExtractor.cpp:129–134). */
	isRunningSaveGame(otherGame) {
		if (!this.saveGame) return false;
		return this.saveGame.getSaveID() === otherGame.getSaveID();
	}

	/** updateSaveGame (SaveGameAREExtractor.cpp:139–148). */
	updateSaveGame(offset) {
		if (!this.saveGame) return;
		this.areLocations = this.newAreLocations;
		this.newAreLocations = new Map();
		for (const [key, val] of this.areLocations) this.areLocations.set(key, val + offset);
	}

	/** copyRetainedAREs (SaveGameAREExtractor.cpp:16–72). */
	copyRetainedAREs(destStream, trackLocations = false) {
		if (!this.saveGame) return GEM_OK;
		const saveGameStream = this.saveGame.getSave();
		if (!saveGameStream) {
			// rule 12 port addition (upstream is silent here): the SAV archive is the only
			// source of the retained AREs, so a missing stream means the copy produced nothing.
			Log(
				LogLevel.ERROR,
				"SaveGameAREExtractor",
				"copyRetainedAREs: the save game hands out no SAV stream ({} retained areas)",
				this.areLocations.size,
			);
			return GEM_ERROR;
		}
		if (trackLocations) this.newAreLocations.clear();

		let i = 0;
		let relativeLocation = 0;
		for (const [name, loc] of this.areLocations) {
			// +4 for the extension, +1 for the ending null (SAV spec).
			const nameLength = name.length + 4 + 1;
			relativeLocation += 4 + nameLength;

			saveGameStream.seek(loc, GEM_STREAM_START);
			const declen = saveGameStream.readDword();
			const complen = saveGameStream.readDword();

			destStream.writeDword(nameLength);
			destStream.writeString(name);
			destStream.write(ARE_EXT);
			destStream.writeDword(declen);
			destStream.writeDword(complen);

			if (trackLocations) {
				this.newAreLocations.set(name, relativeLocation);
				relativeLocation += 8 + complen;
			}

			let remaining = complen;
			while (remaining > 0) {
				const copySize = Math.min(4096, remaining);
				destStream.write(saveGameStream.read(copySize));
				remaining -= copySize;
			}
			i++;
		}
		// SaveGameAREExtractor.cpp:69 — `delete saveGameStream`: GetSave() hands out a
		// fresh stream per call (SaveGameIterator.cpp:162–165), so the caller owns it.
		// r1648 W10-WORLD-2: the port never released it, leaking a handle per save.
		saveGameStream.close?.();
		return i;
	}

	/** extractARE (SaveGameAREExtractor.cpp:88–96). */
	extractARE(key) {
		// rule 12: exempt — extractByEntry names the failing entry and its reason; a
		// second line here would report the same refusal twice.
		if (this.areLocations.has(key) && this.extractByEntry(key) !== GEM_OK) return GEM_ERROR;
		return GEM_OK;
	}

	/** extractByEntry (SaveGameAREExtractor.cpp:98–127). */
	extractByEntry(key) {
		const saveGameStream = this.saveGame.getSave();
		if (!saveGameStream) {
			// rule 12 port addition (upstream is silent here).
			Log(
				LogLevel.ERROR,
				"SaveGameAREExtractor",
				"extractByEntry: no SAV stream for entry '{}'",
				key,
			);
			return GEM_ERROR;
		}
		saveGameStream.seek(this.areLocations.get(key), GEM_STREAM_START);
		const declen = saveGameStream.readDword();
		const complen = saveGameStream.readDword();
		const cached = this.services.cacheCompressedStream?.(
			saveGameStream,
			`${key}.are`,
			complen,
			true,
			declen,
		);
		const returnValue = cached ? GEM_OK : GEM_ERROR;
		// rule 12 port addition (upstream returns the code and says nothing): the cache
		// stream refusing the slice is why an area cannot be restored from a save.
		if (returnValue === GEM_ERROR) {
			Log(
				LogLevel.ERROR,
				"SaveGameAREExtractor",
				"extractByEntry: entry '{}' could not be decompressed (complen {}, declen {})",
				key,
				complen,
				declen,
			);
		}
		// :127 — `delete saveGameStream` before the location bookkeeping
		saveGameStream.close?.();
		this.areLocations.delete(key);
		return returnValue;
	}

	/** createCacheBlob (SaveGameAREExtractor.cpp:74–86). */
	createCacheBlob() {
		if (this.areLocations.size === 0) return 0;
		const blobFile = "ares.blb"; // SaveGameAREExtractor.cpp:80
		const cacheStream = this.services.createCacheStream?.(blobFile) ?? createCacheStream(blobFile);
		if (!cacheStream) {
			Log(
				LogLevel.ERROR,
				"SaveGameAREExtractor",
				"Cannot write to cache: {}.",
				pathJoin(CachePath, blobFile),
			);
			return GEM_ERROR;
		}
		const areEntries = this.copyRetainedAREs(cacheStream, true);
		// The stack FileStream closes at scope end (:81–91); the in-memory cache only
		// sees the file once close() commits it.
		cacheStream.close?.();
		return areEntries;
	}
}
