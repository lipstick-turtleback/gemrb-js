// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/LRUCache.h
// Purpose: LRUCache declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/LRUCache.h (round 396, wave 8). A generic
// LRU cache: a hash map plus a doubly-linked recency queue (front = oldest,
// back = newest). SetAt evicts when full (the predicate decides which item is
// evictable; the evicted value gets evictionNotice), Touch moves an item to
// the back, Remove unlinks it.
//
// Deviations: the C++ template <T, PRED> becomes a value-accepting setAt and
// an injected predicate (default: always evictable). The pointer-linked
// QueueItem becomes object references. The upstream SetAt evicts before
// checking key existence (kept verbatim).

/** QueueItem (LRUCache.h:27). */
class QueueItem {
	constructor(key, prev = null) {
		this.prev = prev;
		this.next = null;
		this.key = key;
	}
}

/** CacheItem (LRUCache.h:40). */
class CacheItem {
	constructor(value) {
		this.queueItem = null;
		this.value = value;
	}
}

/** LRUCache (LRUCache.h:20). */
export class LRUCache {
	constructor(size, predicate = () => true) {
		this.front = null;
		this.back = null;
		this.map = new Map();
		this.cacheSize = size;
		this.predicate = predicate;
	}

	/** SetAt (LRUCache.h:71–100). */
	setAt(key, value) {
		if (this.map.size === this.cacheSize) this.evict(); // :57
		if (this.map.has(key)) return; // emplace fails on an existing key
		const item = new CacheItem(value);
		this.map.set(key, item);
		if (this.back === null) {
			this.back = new QueueItem(key);
		} else {
			const _back = this.back;
			this.back = new QueueItem(key, _back);
			_back.next = this.back;
		}
		if (this.front === null) this.front = this.back;
		item.queueItem = this.back;
	}

	/** Lookup (LRUCache.h:102–108). */
	lookup(key) {
		const item = this.map.get(key);
		return item ? item.value : null;
	}

	/** Touch (LRUCache.h:110–121). */
	touch(key) {
		const item = this.map.get(key);
		if (item) {
			this.moveToBack(item.queueItem);
			return true;
		}
		return false;
	}

	/** Remove (LRUCache.h:123–137). */
	remove(key) {
		const item = this.map.get(key);
		if (item) {
			this.unlink(item.queueItem);
			this.map.delete(key);
			return true;
		}
		return false;
	}

	/** evict (LRUCache.h:140–157). */
	evict() {
		let next = this.front;
		while (next !== null) {
			const item = this.map.get(next.key);
			// the last item is always evictable; otherwise the predicate decides.
			if (next.next === null || this.predicate(item.value)) {
				item.value.evictionNotice(); // OpenAL may have acted in predicate
				this.map.delete(next.key);
				this.unlink(next);
				break;
			}
			next = next.next;
		}
	}

	/** moveToBack (LRUCache.h:159–167). */
	moveToBack(item) {
		this.unlink(item);
		item.prev = this.back;
		if (item.prev !== null) item.prev.next = item;
		this.back = item;
	}

	/** unlink (LRUCache.h:169–185). */
	unlink(item) {
		if (item.prev !== null) item.prev.next = item.next;
		else this.front = item.next;
		if (item.next !== null) item.next.prev = item.prev;
		else this.back = item.prev;
		item.prev = null;
		item.next = null;
	}
}
