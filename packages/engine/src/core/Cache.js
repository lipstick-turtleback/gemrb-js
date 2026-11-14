// GemRB port metadata (generated)
// Upstream: core/Cache.h
// Purpose: Cache declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 0
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Cache.h (round 311, wave 0).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// RCCache — the reference-counting resource cache. JS GC replaces the raw
// pointer lifetime, but the refcount SEMANTICS are observable (DecRef with
// remove evicts at zero) and kept 1:1. Initial refCount is 1 (Cache.h:27).
//
// Upstream defect noted: RefCount() reads `valueItem.RefCount` (capital R,
// Cache.h:92) — a member that does not exist; the template would not compile
// if that method were instantiated. Ported as the obvious intent (refCount).

export class RCCache {
	constructor() {
		this.map = new Map(); // key → { value, refCount }
	}

	/** GetResource (Cache.h:41–51) — bumps the refcount on hit. */
	getResource(key) {
		const lookup = this.map.get(key);
		if (lookup !== undefined) {
			lookup.refCount++;
			return lookup.value;
		}
		return null;
	}

	/** SetAt (Cache.h:53–64) — emplace, never overwrites; { value, inserted }. */
	setAt(key, value) {
		if (this.map.has(key)) {
			return { value: this.map.get(key).value, inserted: false };
		}
		this.map.set(key, { value, refCount: 1 });
		return { value, inserted: true };
	}

	/** DecRef (Cache.h:66–86) — returns the new count, 0 on eviction, -1 absent. */
	decRef(key, remove) {
		const valueItem = this.map.get(key);
		if (valueItem !== undefined) {
			if (valueItem.refCount > 0) valueItem.refCount--;
			if (remove && valueItem.refCount === 0) {
				this.map.delete(key);
				return 0;
			}
			return valueItem.refCount;
		}
		return -1;
	}

	/** RefCount (Cache.h:88–97) — the intent of the upstream typo. */
	refCount(key) {
		const lookup = this.map.get(key);
		return lookup !== undefined ? lookup.refCount : -1;
	}
}
