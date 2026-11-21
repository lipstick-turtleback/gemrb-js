// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/TextSystem/TextContainer.cpp core/GUI/TextSystem/TextContainer.h
// Purpose: TextContainer implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { Size } from "../../Region.js";
import { View } from "../View.js";

/** TextContainer.cpp:81–210,282–286,556–615,644–667. Plain text uses one
 * font and the full line width. Mixed spans and exclusion regions need the markup port.
 */
export class TextContainer extends View {
	constructor(frame, font) {
		super(frame);
		this.font = font;
		this.text = "";
		this.lines = [];
		this.margin = { top: 0, right: 0, bottom: 0, left: 0 };
	}

	setText(text) {
		this.text = text;
		this.layoutContents();
	}

	/** AppendText (TextContainer.cpp:649–668) — append a span and relayout.
	 * The plain-text seam keeps one string; mixed-font spans await the markup port. */
	appendText(text) {
		if (!text.length) return;
		this.text += text;
		this.layoutContents();
	}

	/** DeleteContentsInRect (TextContainer.cpp:337–360) for the top exclusion
	 * band TextArea::TrimHistory uses: drop every line starting inside it. */
	deleteTopHeight(height) {
		let cut = 0;
		for (const line of this.lines) {
			if (line.y >= height) break;
			cut = line.end;
		}
		if (cut > 0) {
			this.text = this.text.slice(cut);
			this.layoutContents();
		}
		return cut;
	}

	setFrame(frame) {
		const resized = frame.w !== this.frame.w || frame.h !== this.frame.h;
		super.setFrame(frame);
		if (resized) this.layoutContents();
	}

	setMargin(margin) {
		this.margin = { ...margin };
		this.layoutContents();
	}

	layoutContents() {
		const { font, text, margin } = this;
		const width = this.frame.w - margin.left - margin.right;
		this.lines = [];
		this.frame.h = 0;
		this.markDirty();
		if (!text.length || !font?.stringSize || font.LineHeight <= 0 || width <= 0) return;

		let start = 0;
		let y = margin.top;
		let newline = text.indexOf("\n");
		while (start < text.length) {
			const boundary = newline === -1 ? text.length : newline + 1;
			let end = boundary;
			if (newline !== start) {
				const metrics = { size: new Size(width, font.LineHeight), forceBreak: true };
				font.stringSize(text.slice(start, boundary), metrics);
				end = start + metrics.numChars;
			}
			// An unfit glyph cannot advance the span. Keep the two-row no-fit guard
			// from TextSpan::LayoutForPointInRegion even after earlier rows fit.
			if (end === start) {
				y += 2 * font.LineHeight;
				break;
			}
			this.lines.push({ start, end, y });
			start = end;
			y += font.LineHeight;
			if (newline !== -1 && start === boundary) newline = text.indexOf("\n", start);
		}
		this.frame.h = y + margin.bottom;
	}
}
