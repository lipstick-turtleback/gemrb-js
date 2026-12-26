// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Strings/StringMap.cpp core/Strings/StringMap.h
// Purpose: StringMap implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Strings/StringMap.h + StringMap.cpp
// (round 381, wave 8).
//
// A case-insensitive string map (CstrHashCI / CstrEqCI). The C++
// HeterogeneousStringKey machinery exists only to avoid constructing a string
// for lookup; JS strings already serve that role, so the port keys a Map by
// the uppercased name while preserving the original key for iteration. Set
// keeps the first-inserted key on update (unordered_map::insert semantics);
// Merge inserts only absent keys. Get(key) returns null when absent (the
// const V* overload); getOr(key, fallback) is the const V& overload.

/** StringMap (StringMap.h:40–124). */
export class StringMap {
	constructor() {
		this.map = new Map(); // upperKey → { key, value }
	}

	/** Set (StringMap.h:48–60) — insert or update; returns the stored value. */
	set(key, value) {
		const upper = key.toUpperCase();
		const existing = this.map.get(upper);
		if (existing) {
			existing.value = value; // keep the original key
		} else {
			this.map.set(upper, { key, value });
		}
		return value;
	}

	/** SetAs (StringMap.h:62–66) — JS has no truncating cast; alias of Set. */
	setAs(key, value) {
		return this.set(key, value);
	}

	/** Merge (StringMap.h:68–72) — insert only keys not already present. */
	merge(other) {
		for (const [upper, entry] of other.map) {
			if (!this.map.has(upper)) this.map.set(upper, { key: entry.key, value: entry.value });
		}
	}

	/** Erase (StringMap.h:74–77). */
	erase(key) {
		this.map.delete(key.toUpperCase());
	}

	/** Contains (StringMap.h:79–82). */
	contains(key) {
		return this.map.has(key.toUpperCase());
	}

	/** Get (StringMap.h:84–92) — value or null when absent. */
	get(key) {
		return this.map.get(key.toUpperCase())?.value ?? null;
	}

	/** Get with fallback (StringMap.h:94–102). */
	getOr(key, fallback) {
		const entry = this.map.get(key.toUpperCase());
		return entry ? entry.value : fallback;
	}

	/** GetAs (StringMap.h:105–109) — JS has no widening cast; alias of getOr. */
	getAs(key, fallback) {
		return this.getOr(key, fallback);
	}

	/** size (StringMap.h:111–114). */
	get size() {
		return this.map.size;
	}

	/** begin/end (StringMap.h:116–124) — iterate [originalKey, value] pairs. */
	*[Symbol.iterator]() {
		for (const entry of this.map.values()) yield [entry.key, entry.value];
	}

	entries() {
		return this[Symbol.iterator]();
	}
}

/**
 * Port addition (INFRAOPT-1): the same law for callers that use a plain Map (`has`, `delete`,
 * `keys`, undefined when absent). The spelling of the first `set` stays, as upstream's key does.
 */
export class CaselessMap extends Map {
	#spelling = new Map();

	/** @param {string} key */
	#stored(key) {
		return this.#spelling.get(String(key).toUpperCase()) ?? key;
	}

	set(key, value) {
		const upper = String(key).toUpperCase();
		if (!this.#spelling.has(upper)) this.#spelling.set(upper, key);
		return super.set(this.#spelling.get(upper), value);
	}

	get(key) {
		return super.get(this.#stored(key));
	}

	has(key) {
		return super.has(this.#stored(key));
	}

	delete(key) {
		const gone = super.delete(this.#stored(key));
		this.#spelling.delete(String(key).toUpperCase());
		return gone;
	}

	clear() {
		this.#spelling.clear();
		super.clear();
	}
}
