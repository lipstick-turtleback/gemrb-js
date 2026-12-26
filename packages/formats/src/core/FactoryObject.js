// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/FactoryObject.h
// Purpose: FactoryObject declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/FactoryObject.h (round 377, wave 8).
//
// The base record a Factory registers: a resource name plus the script class
// ID it belongs to. GemRB derives concrete factory objects from this; the JS
// port keeps the two public fields and the (name, superClassID) constructor.

/** FactoryObject (FactoryObject.h:20–27). */
export class FactoryObject {
	constructor(name, superClassID) {
		this.SuperClassID = superClassID; // FactoryObject.h:18 (SClass_ID)
		this.resRef = name; // FactoryObject.h:19 (ResRef)
	}
}
