// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/TextArea.cpp core/GUI/TextArea.h
// Purpose: TextArea implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { Control, ControlType } from "./Control.js";

/** TextArea (TextArea.cpp) — a multi-line text Control with an optional scrollbar. */
export class TextArea extends Control {
	constructor(frame, font = null, capsFont = null) {
		super(frame);
		this.ControlType = ControlType.TEXTAREA;
		this.font = font;
		this.capsFont = capsFont;
		this.text = "";
		this.scrollbar = null;
		this.selectable = false;
	}

	/** SetText (TextArea.cpp). */
	setText(t) {
		this.text = t;
		this.markDirty();
	}

	/** SetScrollbar (TextArea.cpp) — attach the scrolling ScrollBar. */
	setScrollbar(sb) {
		this.scrollbar = sb;
		sb?.setTextarea?.(this);
	}
}
