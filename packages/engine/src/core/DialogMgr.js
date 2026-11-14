// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/DialogMgr.h
// Purpose: DialogMgr declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/DialogMgr.h (round 378, wave 8).
//
// Abstract loader for Dialog objects (the DLG importer fulfills it). Both
// methods are pure virtual upstream; the JS contract throws until a concrete
// importer overrides them, matching the ResourceMgr loader pattern.

import { ImporterBase } from "./ResourceMgr.js";

/** DialogMgr (DialogMgr.h:14–18). */
export class DialogMgr extends ImporterBase {
	/** GetDialog (DialogMgr.h:16) — load the dialog tree. */
	getDialog() {
		throw new Error("DialogMgr.getDialog is abstract — a concrete importer must override it");
	}

	/** GetCondition (DialogMgr.h:17) — parse a condition string. */
	getCondition(_string) {
		throw new Error("DialogMgr.getCondition is abstract — a concrete importer must override it");
	}
}
