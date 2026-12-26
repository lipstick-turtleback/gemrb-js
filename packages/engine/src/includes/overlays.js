// GemRB port metadata (generated)
// Upstream: includes/overlays.h
// Purpose: overlays declarations for shared engine declarations and types.
// Readiness: 100% (verified)
// Priority: wave 0
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 transcription of GemRB includes/overlays.h (round 311, wave 0).
// SPDX-License-Identifier: GPL-2.0-or-later
// Hardcoded overlays; numbers compliant with IWD2 internals.
// Game-dependent aliases kept (OV_WISP=OV_SPELLTRAP=2).

export const OV = Object.freeze({
	OVERLAY_COUNT: 32,
	OV_SANCTUARY: 0,
	OV_ENTANGLE: 1,
	OV_WISP: 2, //iwd2
	OV_SPELLTRAP: 2, //bg2
	OV_SHIELDGLOBE: 3,
	OV_GREASE: 4,
	OV_WEB: 5,
	OV_MINORGLOBE: 6,
	OV_GLOBE: 7,
	OV_SHROUD: 8,
	OV_ANTIMAGIC: 9,
	OV_RESILIENT: 10,
	OV_NORMALMISS: 11,
	OV_CLOAKFEAR: 12,
	OV_ENTROPY: 13,
	OV_FIREAURA: 14,
	OV_FROSTAURA: 15,
	OV_INSECT: 16,
	OV_STORMSHELL: 17,
	OV_LATH1: 18,
	OV_LATH2: 19,
	OV_GLATH1: 20,
	OV_GLATH2: 21,
	OV_SEVENEYES: 22,
	OV_SEVENEYES2: 23,
	OV_BOUNCE: 24, //bouncing, but not in iwd2
	OV_BOUNCE2: 25, //bouncing activated, but not in iwd2
	OV_FIRESHIELD1: 26,
	OV_FIRESHIELD2: 27,
	OV_ICESHIELD1: 28,
	OV_ICESHIELD2: 29,
	OV_TORTOISE: 30,
	OV_DEATHARMOR: 31,
});
