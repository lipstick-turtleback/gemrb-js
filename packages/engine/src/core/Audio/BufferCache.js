// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Audio/BufferCache.h
// Purpose: BufferCache declarations for audio playback and spatial sound.
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful port of core/Audio/BufferCache.h (round 1188), shared by
// AudioPlayback's `AudioBufferCache bufferCache { 40 }` member (Playback.h:54)
// and AmbientMgr's `{ 60 }` one (AmbientMgr.h:87).
// Upstream LRUCache<BufferCacheEntry, BufferInUse> (LRUCache.h)
// evicts the least-recently-used entry unless BufferInUse says it is busy.
// Recency is pure insertion order (Lookup is const upstream); SetAt evicts once
// before insert and ignores duplicate keys (LRUCache.h:72–103).

import { LRUCache } from "../LRUCache.js";

/** BufferCacheEntry (BufferCache.h:18–25). */
export class BufferCacheEntry {
	constructor(handle, length) {
		this.handle = handle; // :15
		this.length = length; // :16
	}

	/** evictionNotice (BufferCache.h:22) — `/* No need. *\/` upstream. */
	evictionNotice() {}
}

/** BufferInUse predicate (BufferCache.h:23–27): entry.handle->Disposable(). */
function bufferInUse(entry) {
	return entry?.handle?.disposable?.() === true;
}

/**
 * AudioBufferCache (BufferCache.h:32) = `LRUCache<BufferCacheEntry, BufferInUse>`.
 * r1738 (wave-13 S1-04): the generic port in core/LRUCache.js is the implementation —
 * this class is the typed wrapper only (capacity 40 for AudioPlayback, 60 for
 * AmbientMgr), so the cache law has one home.
 */
export class AudioBufferCache {
	constructor(capacity = 40) {
		this.cache = new LRUCache(capacity, bufferInUse);
	}

	/** Lookup (LRUCache.h:102–108) — CONST upstream: does NOT refresh recency. */
	lookup(resource) {
		return this.cache.lookup(resource);
	}

	/** Touch (LRUCache.h:110–121) — move to back. */
	touch(resource) {
		return this.cache.touch(resource);
	}

	/** Remove (LRUCache.h:123–137). */
	remove(resource) {
		return this.cache.remove(resource);
	}

	/** SetAt (LRUCache.h:71–100) — evict once BEFORE the insert when full; a
	 * duplicate key is a no-op that keeps the incumbent value and position. */
	setAt(resource, handle, length) {
		const existing = this.cache.lookup(resource);
		if (existing) {
			// the upstream emplace refuses the duplicate AFTER the capacity eviction;
			// keep that side effect by running the same pre-insert eviction path
			this.cache.setAt(resource, existing);
			return this.cache.lookup(resource);
		}
		this.cache.setAt(resource, new BufferCacheEntry(handle, length));
		return this.cache.lookup(resource);
	}
}
