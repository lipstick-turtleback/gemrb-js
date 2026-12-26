// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/ProjectileMgr.h
// Purpose: ProjectileMgr declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 6
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/ProjectileMgr.h (round 378, wave 8).
//
// Abstract loader for Projectile objects (the PRO importer fulfills it). A
// Plugin subclass with two pure virtual methods.

import { Plugin } from "@gemrb-js/formats/core/Plugin.js";

/** ProjectileMgr (ProjectileMgr.h:15–19). */
export class ProjectileMgr extends Plugin {
	/** Open (ProjectileMgr.h:17) — read a projectile from a stream. */
	open(_stream) {
		throw new Error("ProjectileMgr.open is abstract — a concrete importer must override it");
	}

	/** GetProjectile (ProjectileMgr.h:18) — populate the projectile holder. */
	getProjectile(_pro) {
		throw new Error(
			"ProjectileMgr.getProjectile is abstract — a concrete importer must override it",
		);
	}
}
