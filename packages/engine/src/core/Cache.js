// GemRB port metadata (generated)
// Upstream: core/Cache.h
// Purpose: Cache declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 0
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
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
	/**
	 * `hash` mirrors the template's HASH parameter (Cache.h:100–101:
	 * `template<typename V> using ResRefRCCache = RCCache<ResRef, V, CstrHashCI>`). It
	 * canonicalises the key before every access, so a ResRef that arrives in a different
	 * case finds the SAME entry and its refCount can actually be released — with a plain
	 * Map, `GetItem("sword01")` after `GetItem("SWORD01")` created a second entry whose
	 * refCount no `DecRef` from the other spelling could ever reach (r1707, rule 21).
	 * A cache created without a hash is keyed verbatim, like `RCCache<X, V, CstrHash>`.
	 */
	constructor(hash = null) {
		this.map = new Map(); // key → { value, refCount }
		this.hash = hash;
	}

	/** The canonical key (identity unless this cache was built with a HASH). */
	key(key) {
		return this.hash ? this.hash(key) : key;
	}

	/** GetResource (Cache.h:41–51) — bumps the refcount on hit. */
	getResource(key) {
		const k = this.key(key);
		const lookup = this.map.get(k);
		if (lookup !== undefined) {
			lookup.refCount++;
			return lookup.value;
		}
		return null;
	}

	/** SetAt (Cache.h:54–65) — emplace, never overwrites; { value, inserted }. */
	setAt(key, value) {
		const k = this.key(key);
		if (this.map.has(k)) {
			return { value: this.map.get(k).value, inserted: false };
		}
		this.map.set(k, { value, refCount: 1 });
		return { value, inserted: true };
	}

	/** DecRef (Cache.h:66–86) — returns the new count, 0 on eviction, -1 absent. */
	decRef(key, remove) {
		const k = this.key(key);
		const valueItem = this.map.get(k);
		if (valueItem !== undefined) {
			if (valueItem.refCount > 0) valueItem.refCount--;
			if (remove && valueItem.refCount === 0) {
				this.map.delete(k);
				return 0;
			}
			return valueItem.refCount;
		}
		return -1;
	}

	/** RefCount (Cache.h:88–97) — the intent of the upstream typo. */
	refCount(key) {
		const lookup = this.map.get(this.key(key));
		return lookup !== undefined ? lookup.refCount : -1;
	}
}
