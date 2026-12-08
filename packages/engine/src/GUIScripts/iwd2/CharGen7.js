// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/CharGen7.py — character generation, page 7 (enemy).
//
// The hated race stays in the `HatedRace` GUI variable; the last page writes it
// (`CharGen9.py:197`, NextPress). This page is the overview only.

import { updateOverview } from "./CharOverview.js";

/** OnLoad (CharGen7.py:8–10). */
export function onLoad(svc) {
	updateOverview(svc, 7);
}
