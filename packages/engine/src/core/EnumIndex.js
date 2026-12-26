// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/EnumIndex.h
// Purpose: EnumIndex declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/EnumIndex.h (round 420, wave 8). The enum
// helper templates collapse to JS: enums are plain numbers, so format_as is
// the identity, EnumIndex is a clamp, EnumIterator is a numeric range iterator
// and EnumArray is a fixed-size array keyed by the enum value.
//
// Deviations: the C++ SFINAE / under_t machinery has no JS runtime equivalent
// (numeric enums); the template <ENUM, BEGIN, END> becomes constructor args.

/** format_as (EnumIndex.h:13–17) — JS enums are already their underlying value. */
export function formatAs(e) {
	return e;
}

/** EnumIndex (EnumIndex.h:27–35) — clamp to [0, count]. */
export function enumIndex(val, count) {
	return Math.min(Math.max(val, 0), count);
}

/** EnumIterator (EnumIndex.h:38) — iterate [begin, end). */
export class EnumIterator {
	constructor(begin = 0, end = 0) {
		this.val = begin;
		this.end = end;
	}

	[Symbol.iterator]() {
		return this;
	}

	next() {
		if (this.val < this.end) return { value: this.val++, done: false };
		return { value: undefined, done: true };
	}

	/** distance (EnumIndex.h:50–53). */
	distance(other) {
		return other.val - this.val;
	}
}

/** EnumArray (EnumIndex.h:80) — a fixed-size array keyed by enum value. */
export class EnumArray {
	constructor(count, fill = 0) {
		this.size = count;
		this.array = new Array(count).fill(fill);
	}

	/** operator[] (EnumIndex.h:84–98). */
	get(key) {
		return this.array[key];
	}

	set(key, value) {
		this.array[key] = value;
	}

	/** KeyIterator (EnumIndex.h:88–90). */
	keyIterator() {
		return new EnumIterator(0, this.size);
	}

	[Symbol.iterator]() {
		return this.array[Symbol.iterator]();
	}
}
