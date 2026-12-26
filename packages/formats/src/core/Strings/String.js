// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Strings/String.h
// Purpose: String declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of the string helpers in GemRB core/Strings/String.h
// (round 418, wave 8). FindFirstOf/FindFirstNotOf/FindLastNotOf, the trim
// family, Explode, SubStr, case conversion, Count and AsRanges.
//
// Deviations: String is std::u16string upstream; JS strings are native, so the
// trim functions return a new string (JS strings are immutable) instead of
// mutating. npos becomes -1. The StringToLower/ToUpper iterator bodies are the
// locale-independent ASCII fold.

// WHITESPACE_STRING (String.h:21–22) — exactly "\n\t\r "; no \f\v upstream.
export const WHITESPACE = " \t\n\r";
const NPOS = -1;

/** FindFirstOf (String.h:41–48). */
export function findFirstOf(s, chars, pos = 0) {
	if (pos >= s.length || s.length === 0) return NPOS;
	for (let i = pos; i < s.length; i++) {
		if (chars.includes(s[i])) return i;
	}
	return NPOS;
}

/** FindFirstNotOf (String.h:62–70). */
export function findFirstNotOf(s, chars, pos = 0) {
	if (pos >= s.length || s.length === 0) return NPOS;
	for (let i = pos; i < s.length; i++) {
		if (!chars.includes(s[i])) return i;
	}
	return NPOS;
}

/** FindLastNotOf (String.h:73–88). */
export function findLastNotOf(s, chars, pos = NPOS, reverse = false) {
	if (s.length === 0) return NPOS;
	let p = pos < 0 || pos >= s.length ? s.length - 1 : pos;
	if (chars.length === 0) return p;
	if (!reverse) p = s.length - (p + 1);
	const start = reverse ? s.length - 1 : s.length - 1 - p;
	const end = reverse ? p : 0;
	for (let i = start; i >= end; i--) {
		if (!chars.includes(s[i])) return i;
	}
	return NPOS;
}

/** RTrim (String.h:89–99) — returns the trimmed string. */
export function rtrim(s, chars = WHITESPACE) {
	const pos = findLastNotOf(s, chars);
	return pos === NPOS ? "" : s.slice(0, pos + 1);
}

/** RTrimCopy (String.h:101–105). */
export function rtrimCopy(s, chars = WHITESPACE) {
	return rtrim(s, chars);
}

/** LTrim (String.h:108–111). */
export function ltrim(s, chars = WHITESPACE) {
	const pos = findFirstNotOf(s, chars);
	return pos === NPOS ? "" : s.slice(pos);
}

/** TrimString (String.h:114–118). */
export function trimString(s, chars = WHITESPACE) {
	return rtrim(ltrim(s, chars), chars);
}

/** Explode (String.h:121–164) — split on delim, trimming whitespace around
 * each element; lim caps the number of splits (0 = unlimited). */
export function explode(str, delim = ",", lim = 0) {
	const elements = [];
	let beg = findFirstNotOf(str, WHITESPACE);
	let cur = beg;
	for (; cur < str.length; ++cur) {
		if (str[cur] === delim) {
			if (str[beg] === delim) elements.push("");
			else elements.push(str.slice(beg, cur));
			beg = findFirstNotOf(str, WHITESPACE, cur + 1);
			if (lim && elements.length === lim) break;
			if (beg === NPOS) {
				elements.push("");
				break;
			}
			if (str[beg] === delim) {
				cur = beg - 1;
				continue;
			}
			cur = beg;
		}
	}
	if (beg !== NPOS && beg !== cur) {
		// trim any trailing spaces.
		const last = findLastNotOf(str, WHITESPACE, beg, true);
		if (last !== NPOS) elements.push(str.slice(beg, last + 1));
	}
	return elements;
}

/** SubStr (String.h:160–166). */
export function substr(str, pos, len = NPOS) {
	const n = len === NPOS ? str.length - pos : len;
	return str.slice(pos, pos + n);
}

/** StringToLower (String.h:177–191) — ASCII fold. */
export function stringToLower(s) {
	return s.replace(/[A-Z]/g, (c) => c.toLowerCase());
}

/** StringToUpper (String.h:192–206) — ASCII fold. */
export function stringToUpper(s) {
	return s.replace(/[a-z]/g, (c) => c.toUpperCase());
}

/** Count (String.h:237–246) — count delimiter occurrences. */
export function count(str, delim = ",") {
	let n = 0;
	for (const c of str) {
		if (c === delim) n++;
	}
	return n;
}

/** AsRanges (String.h:211–238) — format a sorted list as consecutive ranges. */
export function asRanges(sorted, separator = ", ") {
	let out = "";
	let i = 0;
	while (i < sorted.length) {
		let j = i;
		while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
		if (out !== "") out += separator;
		out += i === j ? `${sorted[i]}` : `${sorted[i]}-${sorted[j]}`;
		i = j + 1;
	}
	return out;
}
