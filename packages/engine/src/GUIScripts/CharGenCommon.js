// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/bg2/CharGenCommon.py
// Purpose: Shared BG2 character-generation window positioning.
// Readiness: partial
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { Point } from "../core/Region.js";

/** PositionCharGenWin (CharGenCommon.py:19–24) — bottom-align a sub-window with chargen. */
export function positionCharGenWin(window, charGenWindow, yOffset = 0, xOffset = 0) {
	const cgFrame = charGenWindow.frame;
	const frame = window.frame;
	window.setFrameOrigin(
		new Point(cgFrame.x + xOffset, yOffset + cgFrame.y + (cgFrame.h - frame.h)),
	);
}
