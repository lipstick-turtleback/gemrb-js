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
		// Colored runs over `text` (GemMarkup spans): {start, end, color, cap}.
		// color null → the control's text color. Layout stays single-font.
		this.segments = [];
		this.margin = { top: 0, right: 0, bottom: 0, left: 0 };
	}

	setText(text) {
		this.text = text;
		this.segments = text.length ? [{ start: 0, end: text.length, color: null, cap: false }] : [];
		this.layoutContents();
	}

	/** AppendText (TextContainer.cpp:649–668) — append a plain run and relayout. */
	appendText(text) {
		if (!text.length) return;
		const start = this.text.length;
		this.text += text;
		this.segments.push({ start, end: this.text.length, color: null, cap: false });
		this.layoutContents();
	}

	/** AppendContent (TextContainer.cpp:600–647) for a GemMarkup TextSpan:
	 * a colored (and optionally cap-font) run. The seam keeps one font; `cap`
	 * is carried for the initials-font port. */
	appendSpan(text, color = null, cap = false) {
		if (!text.length) return;
		const start = this.text.length;
		this.text += text;
		this.segments.push({ start, end: this.text.length, color, cap });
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
			this.segments = this.segments
				.filter((s) => s.end > cut)
				.map((s) => ({ ...s, start: Math.max(0, s.start - cut), end: s.end - cut }));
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

	/** SetColors (TextContainer.cpp) — the foreground/background palette used by
	 * selectable option spans (SpanSelector hover/selection). null fg → control color. */
	setColors(fg, bg) {
		this.fgColor = fg ?? null;
		this.bgColor = bg ?? null;
		this.markDirty();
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
