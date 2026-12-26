// GemRB port metadata (generated)
// Upstream: includes/damages.h
// Purpose: damages declarations for shared engine declarations and types.
// Readiness: 100% (verified)
// Priority: wave 0
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 transcription of GemRB includes/damages.h (round 311, wave 0).
// SPDX-License-Identifier: GPL-2.0-or-later
// Damage types in effects + damage levels (DL_*).

export const DAMAGE = Object.freeze({
	// damage types in effects
	DAMAGE_CRUSHING: 0,
	DAMAGE_ACID: 1,
	DAMAGE_COLD: 2,
	DAMAGE_ELECTRICITY: 4,
	DAMAGE_FIRE: 8,
	DAMAGE_PIERCING: 0x10,
	DAMAGE_POISON: 0x20,
	DAMAGE_MAGIC: 0x40,
	DAMAGE_MISSILE: 0x80,
	DAMAGE_SLASHING: 0x100,
	DAMAGE_MAGICFIRE: 0x200,
	DAMAGE_PIERCINGMISSILE: 0x200, //iwd2
	DAMAGE_MAGICCOLD: 0x400,
	DAMAGE_CRUSHINGMISSILE: 0x400, //iwd2
	DAMAGE_STUNNING: 0x800,
	DAMAGE_SOULEATER: 0x1000, //iwd2
	DAMAGE_BLEEDING: 0x2000, //iwd2
	DAMAGE_DISEASE: 0x4000, //iwd2
	DAMAGE_CHUNKING: 0x8000,
	DAMAGE_DISINTEGRATE: 0x10000, // internal gemrb marker
	//damage levels
	DL_CRITICAL: 0,
	DL_BLOOD: 1,
	DL_FIRE: 4,
	DL_ELECTRICITY: 7,
	DL_COLD: 10,
	DL_ACID: 13,
	DL_DISINTEGRATE: 16,
});
