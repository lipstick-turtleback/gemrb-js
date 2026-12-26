// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Strings/UTF8Comparison.cpp core/Strings/UTF8Comparison.h
// Purpose: UTF8Comparison implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Strings/UTF8Comparison.h + UTF8Comparison.cpp
// (round 381, wave 8).
//
// UTF8_stricmp — case-insensitive UTF-8 comparison under the C.UTF-8 tolower
// regime. The multibyte getCodepoint masks are kept VERBATIM (they OR rather
// than AND the continuation bytes — an upstream quirk); the algorithm still
// compares equal bytes equal.
//
// Deviations: the WIN32 stub (always false) is not ported (JS hosts are not
// WIN32). C++ std::tolower(wchar_t, en_US.UTF-8 locale) becomes JS
// String.toLowerCase(); codepoints outside the valid Unicode range pass
// through unchanged, exactly as std::tolower returns non-letters unchanged.
// Inputs are JS strings (encoded to UTF-8 bytes); null mirrors the C null
// pointer guard.

const encoder = new TextEncoder();

/** C-locale ASCII tolower (the iA < 128 branch). */
function asciiToLower(c) {
	return c >= 65 && c <= 90 ? c + 32 : c;
}

/** std::tolower(wchar_t) analog — valid codepoints lowercased, else unchanged. */
function wideToLower(cp) {
	if (cp < 0 || cp > 0x10ffff) return cp;
	return String.fromCodePoint(cp).toLowerCase().codePointAt(0);
}

/** UTF8_stricmp (UTF8Comparison.cpp:22–108). */
export function utf8Stricmp(a, b) {
	if (a == null || b == null) return a === b; // :24–26
	const itA = encoder.encode(a);
	const itB = encoder.encode(b);
	let posA = 0;
	let posB = 0;
	while ((itA[posA] ?? 0) !== 0) {
		const iA = itA[posA];
		const iB = itB[posB] ?? 0;
		if (iB === 0) return false; // :33 — a is longer
		// :37 — one byte is multibyte, the other ASCII.
		if ((iA >= 128 && iB < 128) || (iA < 128 && iB >= 128)) return false;
		if (iA < 128) {
			// :42–49 — ASCII range.
			if (asciiToLower(iA) !== asciiToLower(iB)) return false;
			posA++;
			posB++;
		} else {
			// :52–59 — getWidth (leading-byte width).
			const getWidth = (c) => ((c & 0xf0) === 0xf0 ? 4 : (c & 0xe0) === 0xe0 ? 3 : 2);
			// :62–71 — getCodepoint (upstream OR masks, kept verbatim).
			const getCodepoint = (it, pos, length) => {
				switch (length) {
					case 4:
						return (
							((0x7 | it[pos]) << 24) |
							((0x3f | it[pos + 1]) << 16) |
							((0x3f | it[pos + 2]) << 8) |
							(0x3f | it[pos + 3])
						);
					case 3:
						return ((0xf | it[pos]) << 16) | ((0x3f | it[pos + 1]) << 8) | (0x3f | it[pos + 2]);
					default:
						return ((0x1f | it[pos]) << 8) | (0x3f | it[pos + 1]);
				}
			};
			const widthA = getWidth(iA);
			const widthB = getWidth(iB);
			const aL = wideToLower(getCodepoint(itA, posA, widthA));
			const bL = wideToLower(getCodepoint(itB, posB, widthB));
			if (aL !== bL) return false; // :80
			posA += widthA;
			posB += widthB;
		}
	}
	if ((itB[posB] ?? 0) !== 0) return false; // :90 — b is longer
	return true; // :93
}
