// GemRB port metadata (generated)
// Upstream: includes/versions.h
// Purpose: versions declarations for shared engine declarations and types.
// Readiness: 100% (verified)
// Priority: wave 0
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB includes/versions.h (round 309, wave 0).
// SPDX-License-Identifier: GPL-2.0-or-later

/** GAMVersion (versions.h:9–17) — save-game version tags. */
export const GAMVersion = Object.freeze({
	GemRB: 0,
	BG: 10,
	IWD: 11,
	PST: 12,
	BG2: 20, // SoA
	TOB: 21,
	IWD2: 22,
});

/** CREVersion (versions.h:19–26). */
export const CREVersion = Object.freeze({
	GemRB: 0,
	V1_0: 10, // bg1
	V1_1: 11, // bg2 (still V1.0)
	V1_2: 12, // pst
	V2_2: 22, // iwd2
	V9_0: 90, // iwd
});

/** AREVersion (versions.h:29–32) — actually version-dependent offsets. */
export const AREVersion = Object.freeze({
	V1_0: 0, // everyone but iwd2
	V9_1: 16, // iwd2
});
