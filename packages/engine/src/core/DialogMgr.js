// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/DialogMgr.h
// Purpose: DialogMgr declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/DialogMgr.h (round 378, wave 8).
//
// Abstract loader for Dialog objects. Both methods are pure virtual upstream; the JS
// contract throws, matching the ResourceMgr loader pattern. The concrete implementation
// is the DLG importer: `importDialog` (GetDialog) and `getCondition`
// (DLGImporter.cpp:131–145) — the latter feeds STOImporter's conditional stock
// (w10 GS-9: the contract used to have no implementor in the tree at all).

import { ImporterBase } from "@gemrb-js/formats/core/ResourceMgr.js";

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
