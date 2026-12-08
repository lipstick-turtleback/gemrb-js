// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/CharGen8.py — character generation, page 8 (appearance).
//
// Overview only; the appearance step writes the avatar through the portrait buttons.

import { updateOverview } from "./CharOverview.js";

/** OnLoad (CharGen8.py:8–10). */
export function onLoad(svc) {
	updateOverview(svc, 8);
}
