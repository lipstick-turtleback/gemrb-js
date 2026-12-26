// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/bg2/CharGen8.py
// Purpose: BG2 character generation after appearance: show step 8.
// Readiness: ported
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { displayOverview } from "./CharGenCommon.js";

/** OnLoad (CharGen8.py:8–11). */
export function onLoad(svc) {
	return displayOverview(8, svc);
}
