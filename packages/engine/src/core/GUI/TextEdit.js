// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/TextEdit.cpp core/GUI/TextEdit.h
// Purpose: TextEdit implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { Control, ControlType } from "./Control.js";

/** TextEdit (TextEdit.cpp) — a single-line editable text Control. */
export class TextEdit extends Control {
	constructor(frame, maxLength = 32, cursorPos = { x: 0, y: 0 }) {
		super(frame);
		this.ControlType = ControlType.EDIT;
		this.maxLength = maxLength;
		this.cursorPos = cursorPos;
		this.text = "";
		this.font = null;
	}

	/** SetText (TextEdit.cpp) — truncate to maxLength. */
	setText(t) {
		this.text = String(t).slice(0, this.maxLength);
		this.markDirty();
	}
}
