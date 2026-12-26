// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/TypeID.h
// Purpose: TypeID declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/TypeID.h (round 377, wave 8).
//
// A resource type tag: a single human-readable description pointer. GemRB
// passes static TypeID instances around to identify resource classes; the JS
// port keeps the same shape (a description string).

/** TypeID (TypeID.h:10–13). */
export class TypeID {
	constructor(description = "") {
		this.description = description; // TypeID.h:12
	}
}
