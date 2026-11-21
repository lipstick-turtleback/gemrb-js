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
import { AutoresizeFlags, ViewFlags } from "./View.js";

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
		// TextArea.cpp:214–235 installs its scroll view inside the control.
		this.scrollview = new ScrollView(new Region(new Point(), this.frame.size));
		this.scrollview.setAutoResizeFlags(AutoresizeFlags.ResizeAll, BitOp.SET);
		this.addSubview(this.scrollview);
		this.margins = { top: 0, right: 0, bottom: 0, left: 0 };
	}

	/** SetText (TextArea.cpp). */
	setText(t) {
		this.text = t;
		this.markDirty();
	}

	/** SetScrollbar (TextArea.cpp:652–678) expands the text frame and installs the bar. */
	setScrollbar(sb) {
		if (this.scrollbar === sb) return;
		this.scrollbar?.setTextarea(null);
		this.scrollbar = sb;
		if (!sb) {
			this.scrollview.setVScroll(null);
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
		sb.setFrameOrigin(barOrigin.sub(combined.origin));
		sb.setTextarea(this);
		sb.stepIncrement = this.font?.LineHeight ?? 1;
		this.scrollview.setVScroll(sb);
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
