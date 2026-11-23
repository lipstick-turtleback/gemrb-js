// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/Label.cpp core/GUI/Label.h
// Purpose: Label implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { Control, ControlType } from "./Control.js";
import { IE_FONT_ALIGN_CENTER, IE_FONT_ALIGN_MIDDLE, PrintColors } from "./TextSystem/Font.js";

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

	/** SetColors (Label.cpp:44–48) — UseColor is an authored (CHU) flag, not set here. */
	setColors(col, bg) {
		this.textColor = col;
		this.bgColor = bg;
		this.markDirty();
	}

	/** SetAlignment (Label.cpp). */
	setAlignment(a) {
		this.alignment = a;
		this.markDirty();
	}

	/** Label::DrawSelf (Label.cpp:25–33) — print through the font's glyph blit.
	 * Deviation: SetText's LOWER_LABEL_TEXT lowercase pass (Label.cpp:37–41) is
	 * inert on BG2 — the flag is only set for IWD2-family games. */
	drawSelf(video, rgn, clip) {
		if (this.font && this.text.length) {
			if (this.flags & LabelFlags.UseColor) {
				const colors = new PrintColors(this.textColor, this.bgColor);
				this.font.print(rgn, this.text, this.alignment, colors, video);
			} else {
				this.font.print(rgn, this.text, this.alignment, null, video);
			}
		}
	}
}
