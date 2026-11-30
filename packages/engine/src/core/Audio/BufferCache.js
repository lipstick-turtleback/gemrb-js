// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Audio/BufferCache.h
// Purpose: BufferCache declarations for audio playback and spatial sound.
// Readiness: seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful port of core/Audio/BufferCache.h (round 1188), shared by
// AudioPlayback (Playback.h:54, capacity 40) and AmbientMgr (AmbientMgr.h:87,
// capacity 60). Upstream LRUCache<BufferCacheEntry, BufferInUse> (LRUCache.h)
// evicts the least-recently-used entry unless BufferInUse says it is busy.
// Recency is pure insertion order (Lookup is const upstream); SetAt evicts once
// before insert and ignores duplicate keys (LRUCache.h:72–103).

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

	/** Lookup (LRUCache.h:105–112) — CONST upstream: does NOT refresh recency.
	 * (Recency is insertion order only; Touch exists but Playback/AmbientMgr
	 * never call it — Playback.cpp:190/208, AmbientMgr.cpp:291/309.) */
	lookup(resource) {
		return this.entries.get(resource) ?? null;
	}

	/** Touch (LRUCache.h:114–125) — move to back. */
	touch(resource) {
		const entry = this.entries.get(resource);
		if (!entry) return false;
		this.entries.delete(resource);
		this.entries.set(resource, entry);
		return true;
	}

	/** Remove (LRUCache.h:127–141). */
	remove(resource) {
		return this.entries.delete(resource);
	}

	/** evict (LRUCache.h:143–158) — ONE eviction: scan from the front for the
	 * first DISPOSABLE entry (BufferInUse predicate = handle->Disposable(), true when
	 * free); if none is disposable, evict the back (last). */
	#evict() {
		const keys = [...this.entries.keys()];
		for (let i = 0; i < keys.length; i++) {
			const key = keys[i];
			if (i === keys.length - 1 || bufferInUse(this.entries.get(key))) {
				this.entries.delete(key);
				return;
			}
		}
	}

	/** SetAt (LRUCache.h:72–103) — evict once BEFORE insert when full; a duplicate
	 * key is a no-op (emplace fails → return, old value and position kept). */
	setAt(resource, handle, length) {
		if (this.entries.size === this.capacity) this.#evict();
		if (this.entries.has(resource)) return this.entries.get(resource); // insertion.second == false
		this.entries.set(resource, new BufferCacheEntry(handle, length));
		return this.entries.get(resource);
	}
}
