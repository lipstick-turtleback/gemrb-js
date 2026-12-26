// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/bg2/CharGen7.py
// Purpose: BG2 character generation after skills: show step 7.
// Readiness: ported
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { displayOverview } from "./CharGenCommon.js";

/** OnLoad (CharGen7.py:8–10). */
export function onLoad(svc) {
	return displayOverview(7, svc);
}
