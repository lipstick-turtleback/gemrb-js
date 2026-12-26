// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/Label.cpp core/GUI/Label.h
// Purpose: Label implementation for game controls and interface behavior.
// Readiness: 100% (verified)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import {
	IE_FONT_ALIGN_CENTER,
	IE_FONT_ALIGN_MIDDLE,
	IE_FONT_NO_CALC,
	IE_FONT_SINGLE_LINE,
	PrintColors,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { BitOp, GFFlags } from "@gemrb-js/formats/core/globals.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { Control, ControlType } from "./Control.js";
import { labelFeature } from "./GUIScriptInterface.js";
import { ViewFlags } from "./View.js";

/** LabelFlags (Label.h). */
export const LabelFlags = Object.freeze({
	UseColor: 1,
});

/** The brightest body tone of STONESML.BAM, over black. */
const UNCOLORED = new PrintColors(new Color(206, 206, 206, 255), new Color(0, 0, 0, 255));

/**
 * Port addition (rule 25; LABELCASE-1): a text written wholly in lower case, as a label of the other kind: a
 * capital for the first word, the last and every one of four letters or more. In the small-caps font a
 * lower-case text is one row of small capitals, and in the title font it begins with a small letter.
 */
export function labelCase(text) {
	if (text !== text.toLowerCase() || text === text.toUpperCase()) return text;
	const words = text.split(" ");
	const capital = (part) => part.replace(/\p{L}/u, (letter) => letter.toUpperCase());
	return words
		.map((word, i) =>
			i === 0 || i === words.length - 1 || word.match(/\p{L}/gu)?.length > 3
				? word.split("-").map(capital).join("-")
				: word,
		)
		.join(" ");
}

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

	/**
	 * Port deviation (owner directive, rule 25; LABEL-BG-1): Label.cpp:31 prints a label without
	 * UseColor with no colours. A two-layer font such as NORMAL then shows its black body with a
	 * white fringe: 51 labels of BG2:EE, the ability names of the Record page among them. The
	 * Enhanced Editions print them in STONESML's light grey, like the labels beside them.
	 */
	#uncolored() {
		return this.font.background && labelFeature(GFFlags.HAS_EE_EFFECTS) ? UNCOLORED : null;
	}

	/** Label::DrawSelf (Label.cpp:25–33) — print through the font's glyph blit. */
	drawSelf(video, rgn, clip) {
		if (this.font && this.text.length) {
			if (this.flags & LabelFlags.UseColor) {
				const colors = new PrintColors(this.textColor, this.bgColor);
				this.font.print(rgn, this.text, this.alignment, colors, video);
			} else {
				this.font.print(rgn, this.text, this.alignment, this.#uncolored(), video);
			}
		}
	}
}
