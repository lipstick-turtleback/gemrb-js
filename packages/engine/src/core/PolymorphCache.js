// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/PolymorphCache.h
// Purpose: PolymorphCache declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/PolymorphCache.h (round 377, wave 8).
//
// One cached polymorph form: the creature resource to swap to plus the stat
// overrides applied while polymorphed. A plain data record (ResRef string +
// ieDword stat vector); the cache that owns these lives in the Actor layer.

/** PolymorphCache (PolymorphCache.h:12–15). */
export class PolymorphCache {
	constructor(resource = "", stats = []) {
		this.Resource = resource; // PolymorphCache.h:13 (ResRef)
		this.stats = stats; // PolymorphCache.h:14 (vector<ieDword>)
	}
}
