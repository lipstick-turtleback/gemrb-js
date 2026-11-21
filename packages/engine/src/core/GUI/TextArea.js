// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/TextArea.cpp core/GUI/TextArea.h
// Purpose: TextArea implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { BitOp } from "../globals.js";
import { Point, Region } from "../Region.js";
import { Control, ControlType } from "./Control.js";
import { ScrollView } from "./ScrollView.js";
import { GemMarkupParser } from "./TextSystem/GemMarkup.js";
import { TextContainer } from "./TextSystem/TextContainer.js";
import { AutoresizeFlags, ViewFlags } from "./View.js";

/** TextArea flags (TextArea.h:225–227). */
export const TextAreaFlags = Object.freeze({
	AutoScroll: 1, // scroll to the bottom when new text is appended
	ClearHistory: 2, // purge old data as new data is added
	Editable: 4, // text is editable
});

/** TextArea (TextArea.cpp) — a multi-line text Control with an optional scrollbar. */
export class TextArea extends Control {
	constructor(frame, font = null, capsFont = null, scrollbarTemplate = null) {
		super(frame);
		this.ControlType = ControlType.TEXTAREA;
		this.font = font;
		this.capsFont = capsFont;
		this.textColor = null;
		// TextArea.cpp:206–212 — the markup parser carries the text attributes.
		this.parser = new GemMarkupParser();
		this.scrollbar = null;
		this.selectable = false;
		// TextArea.cpp:360–377,739–746. The host supplies the editable text input.
		this.editable = false;
		// TextArea.cpp:214–235 installs its scroll view inside the control.
		this.scrollview = new ScrollView(new Region(new Point(), this.frame.size), scrollbarTemplate);
		this.scrollview.setScrollIncrement(this.font?.LineHeight ?? 1);
		this.scrollview.vscroll?.setTextarea(this);
		this.scrollview.setAutoResizeFlags(AutoresizeFlags.ResizeAll, BitOp.SET);
		this.addSubview(this.scrollview);
		this.margins = { top: 0, right: 0, bottom: 0, left: 0 };
		this.textContainer = new TextContainer(new Region(0, 0, this.frame.w, 0), font);
		this.textContainer.setFlags(ViewFlags.IgnoreEvents, BitOp.OR);
		this.scrollview.addSubview(this.textContainer);
		// A non-editable TextArea gives keyboard events to its ScrollView (TextArea.cpp:739–746).
		this.setEventProxy(this.scrollview);
	}

	get text() {
		return this.textContainer.text;
	}

	queryText() {
		return this.text;
	}

	/** SetText (TextArea.cpp:381–389,730–750). Reset the scroll position before sizing new text. */
	setText(text) {
		this.textContainer.setText("");
		this.scrollview.scrollTo(new Point());
		this.updateTextFrame();
		this.textContainer.setText(text);
		this.updateTextFrame();
		this.markDirty();
	}

	/** UpdateTextFrame and UpdateScrollview (TextArea.cpp:288–309,348–352). */
	updateTextFrame() {
		this.scrollview.update();
		const region = this.scrollview.contentRegion();
		this.textContainer.setFrameSize({ w: region.w + region.x, h: this.textContainer.frame.h });
		this.scrollview.update();
	}

	/** LineHeight / ContentHeight (TextArea.cpp:520–530). */
	lineHeight() {
		return this.font?.LineHeight ?? 1;
	}

	contentHeight() {
		return this.textContainer.frame.h;
	}

	/** TrimHistory (TextArea.cpp:425–444) — drop the top exclusion band.
	 * Dialog history is never trimmed upstream (dialogBeginNode); the port has
	 * no in-textarea dialog options yet, so the guard arrives with them. */
	trimHistory(lines) {
		const height = this.lineHeight() * lines;
		this.scrollview.scrollDelta(new Point(0, height));
		this.textContainer.deleteTopHeight(height);
		this.updateTextFrame();
	}

	/** AppendText (TextArea.cpp:446–515). Markup (`[color]`/`[cap]`/`[p]`) is
	 * parsed into colored spans; plain text appends as one run. Upstream defers
	 * the 100-line history trim through a 500ms timer (TextArea.cpp:449–462);
	 * the port trims synchronously because the control has no timer seam. */
	appendText(text) {
		if (this.flags & TextAreaFlags.ClearHistory) {
			const heightLimit = this.lineHeight() * 100; // 100 lines of content
			const currHeight = this.contentHeight();
			if (currHeight > heightLimit) {
				this.trimHistory(Math.floor((currHeight - heightLimit) / this.lineHeight()));
			}
		}
		if (text.length) {
			if (text.includes("[")) {
				// TextArea.cpp:466–467 — the markup branch
				this.parser.resetAttributes(this.textColor, this.textColor);
				this.parser.parseMarkupStringIntoContainer(text, this.textContainer);
			} else {
				this.textContainer.appendText(text);
			}
		}
		this.updateTextFrame();
		if (this.flags & TextAreaFlags.AutoScroll) {
			// scroll to the bottom (TextArea.cpp:505–510)
			const bottom = this.contentHeight() - this.frame.h;
			if (bottom > 0) this.scrollTo(new Point(0, -bottom));
		}
		this.markDirty();
	}

	setFrame(frame) {
		const resized = frame.w !== this.frame.w || frame.h !== this.frame.h;
		super.setFrame(frame);
		if (resized) this.updateTextFrame();
	}

	/** SetScrollbar (TextArea.cpp:652–678) expands the text frame and installs the bar. */
	setScrollbar(sb) {
		if (this.scrollbar === sb) return;
		this.scrollbar?.setTextarea(null);
		this.scrollbar = sb;
		if (!sb) {
			this.scrollview.setVScroll(null);
			this.scrollview.setScrollIncrement(this.font?.LineHeight ?? 1);
			this.scrollview.vscroll?.setTextarea(this);
			this.updateTextFrame();
			return;
		}
		const windowOrigin = sb.superView ? sb.convertPointToWindow(new Point()) : sb.frame.origin;
		if (sb.textarea) sb.textarea.setScrollbar(null);
		const barOrigin = this.superView?.convertPointFromWindow(windowOrigin) ?? windowOrigin;
		const textFrame = this.frame;
		const combined = Region.regionEnclosingRegions(textFrame, new Region(barOrigin, sb.frame.size));
		this.margins.top += textFrame.y - combined.y;
		this.margins.left = Math.max(3, this.margins.left + textFrame.x - combined.x);
		this.margins.right = Math.max(
			3,
			this.margins.right + combined.x + combined.w - textFrame.x - textFrame.w,
		);
		this.margins.bottom += combined.y + combined.h - textFrame.y - textFrame.h;
		this.setFrame(combined);
		this.textContainer.setMargin(this.margins);
		sb.setFrameOrigin(barOrigin.sub(combined.origin));
		sb.setTextarea(this);
		sb.stepIncrement = this.font?.LineHeight ?? 1;
		this.scrollview.setVScroll(sb);
		this.updateTextFrame();
	}

	/** ScrollDelta and ScrollTo (TextArea.cpp:525–533). */
	scrollDelta(point) {
		this.scrollview.scrollDelta(point);
	}

	scrollTo(point) {
		this.scrollview.scrollTo(point);
	}

	flagsChanged() {
		this.scrollview.setFlags(
			ViewFlags.IgnoreEvents,
			this.flags & ViewFlags.IgnoreEvents ? BitOp.OR : BitOp.NAND,
		);
	}
}
