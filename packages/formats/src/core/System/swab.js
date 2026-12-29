// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/System/swab.cpp core/System/swab.h
// Purpose: swab implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// GemRB keeps IsBigEndian. The port also exposes its earlier pair-swap helpers.
//
// Byte-pair swapping for the big-endian resource paths. GemRB rolls its own
// swab because POSIX swab() is undefined for overlapping buffers; the loop
// walks pairs from the end so in-place swapping is safe. JS buffers are
// Uint8Array here (the C++ void* byte view). IsBigEndian probes the host byte
// order the same way (a uint16 1 inspected as bytes) — every JS host today is
// little-endian, so it reads false, but the probe is kept verbatim.

/** swab_const (legacy cf82209b, swab.cpp lines 11–23) — copy n bytes from→to, swapping each pair.
 * n is rounded down to even (`n &= ~1`); the tail odd byte is dropped. */
export function swabConst(from, to, n) {
	let i = n & ~1; // :10 — round down to even (local cursor; C++ mutates n)
	while (i > 1) {
		// :10–10 — read the pair from the end, write it back swapped.
		const b0 = from[--i];
		const b1 = from[--i];
		to[i] = b0;
		to[i + 1] = b1;
	}
}

/** swabs (legacy cf82209b, swab.cpp lines 25–28) — in-place pair swap (overlapping-safe). */
export function swabs(buf, n) {
	swabConst(buf, buf, n);
}

/** IsBigEndian (swab.cpp:10–16) — true when the host stores uint16 1 as 00 01. */
export function isBigEndian() {
	const endiantest = new Uint16Array([1]);
	return new Uint8Array(endiantest.buffer)[1] === 1;
}
