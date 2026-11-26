// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Audio/BufferCache.h
// Purpose: BufferCacheEntry + AudioBufferCache (LRU with in-use protection).
// Readiness: ported (round 1188)
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-status.md
// End GemRB port metadata

// Faithful port of core/Audio/BufferCache.h (round 1188), shared by
// AudioPlayback (Playback.h:54, capacity 40) and AmbientMgr (AmbientMgr.h:87,
// capacity 60). Upstream LRUCache<BufferCacheEntry, BufferInUse> (LRUCache.h)
// evicts the least-recently-used entry unless BufferInUse says it is busy.
// JS deviation: recency is insertion-order Map touch; no expiry policy.

/** BufferCacheEntry (BufferCache.h:14–21). */
export class BufferCacheEntry {
	constructor(handle, length) {
		this.handle = handle; // :15
		this.length = length; // :16
	}
}

/** BufferInUse predicate (BufferCache.h:23–27): entry.handle->Disposable(). */
function bufferInUse(entry) {
	return entry?.handle?.disposable?.() === true;
}

/** AudioBufferCache (BufferCache.h:29). */
export class AudioBufferCache {
	constructor(capacity = 40) {
		this.capacity = capacity;
		this.entries = new Map();
	}

	/** Lookup (LRUCache.h) — also touches the entry. */
	lookup(resource) {
		const entry = this.entries.get(resource);
		if (!entry) return null;
		this.entries.delete(resource);
		this.entries.set(resource, entry);
		return entry;
	}

	/** SetAt (LRUCache.h) — insert newest, then evict LRU when over capacity. */
	setAt(resource, handle, length) {
		this.entries.delete(resource);
		this.entries.set(resource, new BufferCacheEntry(handle, length));
		while (this.entries.size > this.capacity) {
			const oldest = this.entries.keys().next().value;
			const entry = this.entries.get(oldest);
			if (bufferInUse(entry)) break; // BufferInUse: busy entries are protected
			this.entries.delete(oldest);
		}
		return this.entries.get(resource);
	}
}
