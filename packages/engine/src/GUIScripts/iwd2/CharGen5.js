// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/CharGen5.py — character generation, page 5 (alignment).
//
// Nothing but the overview: the alignment itself is read straight off the "Alignment" GUI
// variable by the last page (`CharGen9.py:181`, NextPress).

import { updateOverview } from "./CharOverview.js";

/** OnLoad (CharGen5.py:11–13). */
export function onLoad(svc) {
	updateOverview(svc, 5);
}
