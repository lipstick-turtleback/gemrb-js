// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/TextEdit.cpp core/GUI/TextEdit.h
// Purpose: TextEdit implementation for game controls and interface behavior.
// Readiness: 55% (partial) / seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { Control, ControlAction, ControlType } from "./Control.js";
import { GEM_KEY } from "./EventMgr.js";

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

	/** SetText / TextChanged (TextEdit.cpp:90–118). The browser supplies the edited text. */
	setText(t) {
		const text = String(t).slice(0, this.maxLength);
		if (text === this.text) return;
		this.text = text;
		this.markDirty();
		this.performAction(ControlAction.ValueChange);
	}

	/** QueryText (TextEdit.cpp:121–124). */
	queryText() {
		return this.text;
	}

	/** OnKeyPress (TextEdit.cpp:52–66). The host handles caret movement and deletion. */
	onKeyPress(key) {
		if (key.keycode !== GEM_KEY.RETURN) return false;
		this.performAction(ControlAction.CustomAction);
		return true;
	}
}
