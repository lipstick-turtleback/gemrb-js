// GemRB port metadata (generated)
// Upstream: includes/CircularBuffer.h
// Purpose: CircularBuffer declarations for shared engine declarations and types.
// Readiness: 100% (verified)
// Priority: wave 0
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB includes/CircularBuffer.h (round 311, wave 0).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// Bounded deque with move-to-back uniqueness: Append(unique) erases an equal
// item first, evicts the FRONT at capacity, pushes back. Retrieve remaps
// index 0 to the NEWEST item (len-1-index) and returns a default T when out
// of range (the static `none` — here a shared default instance).

export class CircularBuffer {
	constructor(max, defaultValue = null) {
		this._cache = [];
		this._maxSize = max;
		this._none = defaultValue;
	}

	/** Append (CircularBuffer.h:28–42). */
	append(item, unique = true) {
		if (unique) {
			const it = this._cache.indexOf(item);
			if (it !== -1) this._cache.splice(it, 1);
		}
		if (this._cache.length === this._maxSize) {
			this._cache.shift();
		}
		this._cache.push(item);
	}

	/** Size (CircularBuffer.h:43–46). */
	size() {
		return this._cache.length;
	}

	/** Retrieve (CircularBuffer.h:48–57) — index 0 is the front/newest. */
	retrieve(index) {
		const len = this._cache.length;
		if (len && index < len) {
			return this._cache[len - 1 - index];
		}
		return this._none;
	}

	[Symbol.iterator]() {
		return this._cache[Symbol.iterator]();
	}
}
