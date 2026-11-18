// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/Label.cpp core/GUI/Label.h
// Purpose: GUI label control — font, text, colors, alignment.
// Readiness: partial (label core; text draw is a host seam)
// Priority: wave 7 (game-UI milestone)
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { Control, ControlType } from "./Control.js";
import { IE_FONT_ALIGN_CENTER, IE_FONT_ALIGN_MIDDLE } from "./TextSystem/Font.js";

/** LabelFlags (Label.h). */
export const LabelFlags = Object.freeze({
	UseColor: 1,
});

/** Label (Label.cpp) — a Control rendering text with a font + alignment. */
export class Label extends Control {
	constructor(frame, font = null, text = "") {
		super(frame);
		this.ControlType = ControlType.LABEL;
		this.font = font;
		this.text = text;
		this.alignment = IE_FONT_ALIGN_CENTER | IE_FONT_ALIGN_MIDDLE;
		this.textColor = null;
		this.bgColor = null;
	}

	setText(t) {
		this.text = t;
		this.markDirty();
	}

	/** SetColors (Label.cpp). */
	setColors(col, bg) {
		this.textColor = col;
		this.bgColor = bg;
	}

	/** SetAlignment (Label.cpp). */
	setAlignment(a) {
		this.alignment = a;
		this.markDirty();
	}
}
