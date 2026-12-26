// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/System/FileFilters.h
// Purpose: FileFilters declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/System/FileFilters.h (round 382, wave 8).
//
// Filename predicates. The Predicate<T> base was reclassified `replaced`
// (round 311 — JS function composition is the equivalent), so each filter is a
// class with a test(filename) method standing in for operator(). Both match
// case-insensitively (stricmp / strnicmp).

import { stricmp, strnicmp } from "../Strings/CString.js";

/** ExtFilter (FileFilters.h:15–28) — matches the file extension. */
export class ExtFilter {
	constructor(ext) {
		this.extension = ext;
	}

	test(filename) {
		const extpos = filename.lastIndexOf(".");
		if (extpos !== -1) {
			return stricmp(filename.slice(extpos + 1), this.extension) === 0;
		}
		return false;
	}
}

/** EndsWithFilter (FileFilters.h:32–59) — matches a suffix, ignoring the
 * extension. The index math is kept verbatim from upstream. */
export class EndsWithFilter {
	constructor(endString) {
		this.endMatch = endString;
	}

	test(fname) {
		if (fname.length === 0) return false;
		// :33–40 — this filter ignores the file extension.
		let rpos = fname.lastIndexOf(".");
		if (rpos !== -1) {
			rpos--; // has an extension
		} else {
			rpos = fname.length - 1;
		}
		// :45 — `size_t fpos = rpos - endMatch.length() + 1` is UNSIGNED: a name shorter
		// than the suffix wraps to a huge index and never matches. A signed JS number
		// stayed negative, `fname.slice(negative)` counted from the end and matched
		// (".abc" was accepted for the "abc" suffix). `>>> 0` restores the wrap.
		const fpos = (rpos - this.endMatch.length + 1) >>> 0;
		if (fpos >= fname.length) return false; // :46–49 — out of bounds
		return strnicmp(this.endMatch, fname.slice(fpos), this.endMatch.length) === 0;
	}
}

/** OrPredicate (includes/Predicates.h:56–63) — true when either predicate matches.
 * (r1683 W10-SVC-24: the comment cited FileFilters.h, where the type does not live.) */
export class OrPredicate {
	constructor(a, b) {
		this.a = a;
		this.b = b;
	}

	test(name) {
		return this.a.test(name) || this.b.test(name);
	}
}
