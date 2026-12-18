// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/Label.cpp core/GUI/Label.h
// Purpose: Label implementation for game controls and interface behavior.
// Readiness: 100% (verified)
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { BitOp, GFFlags } from "../globals.js";
import { Color } from "../RGBAColor.js";
import { Control, ControlType } from "./Control.js";
import { labelFeature } from "./GUIScriptInterface.js";
import {
	IE_FONT_ALIGN_CENTER,
	IE_FONT_ALIGN_MIDDLE,
	IE_FONT_NO_CALC,
	IE_FONT_SINGLE_LINE,
	PrintColors,
} from "./TextSystem/Font.js";
import { ViewFlags } from "./View.js";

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
		this.text = "";
		// Label.h:56 `Font::PrintColors colors` is value-initialised: both are Color()
		// = {0,0,0,0} (RGBAColor.h:15–17, Font.h:82–85), never absent. Null defaults
		// crashed the UseColor print of a label whose background was never set.
		this.textColor = new Color();
		this.bgColor = new Color();
		// Label.cpp:18–23 — center/middle, then the label ignores events entirely,
		// then the initial string goes through SetText (lowercase pass included).
		this.setAlignment(IE_FONT_ALIGN_CENTER | IE_FONT_ALIGN_MIDDLE);
		this.setFlags(ViewFlags.IgnoreEvents, BitOp.OR);
		this.setText(text);
	}

	/** Label::SetText (Label.cpp:36–43). SetColors (Label.cpp:45–49) — UseColor is
	 * an authored (CHU) flag, not set here. */
	setText(t) {
		// GUIScript.cpp:1345–1348 — SetText(None) clears the control.
		this.text = String(t ?? "");
		this.#lowerForFeature();
		this.markDirty();
	}

	setColors(col, bg) {
		this.textColor = col;
		this.bgColor = bg;
		this.markDirty();
	}

	/**
	 * SetAlignment (Label.cpp:52–65): a label no taller than one font line is
	 * auto-flagged single-line; between one and two lines it skips the metric
	 * calc (its frame is the authored one). Center alignment then applies the
	 * LOWER_LABEL_TEXT game feature (BG2 sets it to 0, so the pass is inert there).
	 */
	setAlignment(a) {
		let alignment = a;
		if (!this.font || this.frame.h <= this.font.LineHeight) {
			alignment |= IE_FONT_SINGLE_LINE;
		} else if (this.frame.h < this.font.LineHeight * 2) {
			alignment |= IE_FONT_NO_CALC;
		}
		this.alignment = alignment;
		this.#lowerForFeature();
		this.markDirty();
	}

	/** SetFont (Label.h) — an inline assignment upstream; no metric recompute. */
	setFont(newFont) {
		this.font = newFont;
	}

	/** QueryText (Label.cpp:67–70). */
	queryText() {
		return this.text;
	}

	#lowerForFeature() {
		if (this.alignment !== IE_FONT_ALIGN_CENTER) return;
		// core->HasFeature (Label.cpp:39,61) — the live global, so the constructor's pass
		// counts too; the window's service bag stays as a last-resort fallback.
		const hasFeature =
			this.window?.manager?.services?.hasFeature?.bind(this.window.manager.services) ??
			labelFeature;
		if (!hasFeature(GFFlags.LOWER_LABEL_TEXT)) return;
		this.text = this.text.toLowerCase();
	}

	/** Label::DrawSelf (Label.cpp:25–33) — print through the font's glyph blit. */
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
