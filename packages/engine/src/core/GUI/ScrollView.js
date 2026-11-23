// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/ScrollView.cpp core/GUI/ScrollView.h
// Purpose: ScrollView implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { BitOp } from "../globals.js";
import { Point, Region } from "../Region.js";
import { ControlAction } from "./Control.js";
import { GEM_KEY } from "./EventMgr.js";
import { AutoresizeFlags, View, ViewFlags } from "./View.js";

/** ScrollView::ContentView (ScrollView.cpp:15–63). */
class ContentView extends View {
	canLockFocus() {
		return false; // ScrollView.h:29.
	}

	/** ContentView::WillDraw (ScrollView.cpp:72–86) — clip content to the
	 * parent's ContentRegion (window coordinates), restoring in DidDraw. */
	willDraw(video, drawFrame, clip) {
		const parent = this.superView;
		const clipArea = parent.contentRegion();
		const origin = parent.convertPointToWindow(clipArea.origin);
		clipArea.x = origin.x;
		clipArea.y = origin.y;

		const intersect = clip.intersect(clipArea);
		if (intersect.size.isInvalid()) return; // outside the window/screen

		// clip drawing to the ContentRegion, then restore after drawing
		video.setScreenClip(intersect);
	}

	/** ContentView::DidDraw (ScrollView.cpp:88–91) — restore View::Draw's saved clip. */
	didDraw(video, drawFrame, clip) {
		video.setScreenClip(clip);
	}

	setFrame(frame) {
		const dx = frame.w - this.frame.w;
		const dy = frame.h - this.frame.h;
		super.setFrame(frame);
		if (dx || dy) {
			this.resizeToSubviews();
			this.superView.scrollDelta(new Point(dx, dy));
		}
	}

	subviewAdded() {
		this.resizeToSubviews();
	}

	subviewRemoved() {
		this.resizeToSubviews();
	}

	resizeToSubviews() {
		const parent = this.superView;
		const bounds = Region.regionEnclosingRegions(this.subViews.map((view) => view.frame));
		// Direct assignment avoids entering the autoresize pass again.
		this.frame.w = Math.max(parent.frame.w, bounds.w);
		this.frame.h = Math.max(parent.frame.h, bounds.h);
		parent.updateScrollbars();
	}
}

/** ScrollView (ScrollView.cpp:86–403) with immediate scrolling and an optional vertical bar. */
export class ScrollView extends View {
	constructor(frame, scrollbarTemplate = null) {
		super(frame);
		this.vscroll = null;
		this.savedSBWidth = 0;
		this.scrollbarTemplate = scrollbarTemplate;
		this.contentView = new ContentView(new Region(new Point(), this.frame.size));
		this.contentView.setAutoResizeFlags(AutoresizeFlags.ResizeAll, BitOp.SET);
		super.addSubviewInFrontOfView(this.contentView);
		if (scrollbarTemplate) this.setVScroll(null);
	}

	/** SetVScroll (ScrollView.cpp:111–147). */
	setVScroll(scrollbar) {
		let bar = scrollbar;
		if (bar === this.vscroll && (bar || !this.scrollbarTemplate)) return;
		const previousOwner = bar?.superView;
		if (previousOwner instanceof ScrollView && previousOwner.vscroll === bar) {
			previousOwner.setVScroll(null);
		}
		if (this.vscroll) {
			this.vscroll.setAction(ControlAction.ValueChange, null);
			this.toggleScrollbar(true);
			super.removeSubview(this.vscroll);
		}
		if (!bar && this.scrollbarTemplate) {
			const template = this.scrollbarTemplate;
			bar = template.copy();
			bar.setFrame(new Region(this.frame.w - bar.frame.w, 0, bar.frame.w, this.frame.h));
			bar.setAutoResizeFlags(
				AutoresizeFlags.ResizeRight | AutoresizeFlags.ResizeVertical,
				BitOp.SET,
			);
		}
		this.vscroll = bar;
		if (bar) {
			this.savedSBWidth = bar.frame.w;
			this.updateScrollbars();
			super.addSubviewInFrontOfView(bar, this.contentView);
			bar.setAction(ControlAction.ValueChange, (sb) => {
				this.scrollTo(new Point(this.scrollOffset().x, -sb.value));
			});
		}
	}

	/** ToggleScrollbar and UpdateScrollbars (ScrollView.cpp:154–198). */
	toggleScrollbar(visible) {
		const bar = this.vscroll;
		if (bar.isVisible() === visible) return;
		if (!visible) this.savedSBWidth = bar.frame.w;
		bar.setVisible(visible);
		bar.setFrameSize({ w: visible ? this.savedSBWidth : 0, h: bar.frame.h });
	}

	updateScrollbars() {
		const bar = this.vscroll;
		if (!bar) return;
		const overflow = this.contentView.frame.h - this.contentRegion().h;
		if (overflow > 0) bar.setValueRange(0, overflow);
		this.toggleScrollbar(overflow > 0 && !(this.flags & ViewFlags.IgnoreEvents));
		bar.setValue(-this.contentView.frame.y);
	}

	/** ContentRegion (ScrollView.cpp:236–258). Edge bars reserve their width. */
	contentRegion() {
		const region = new Region(0, 0, this.frame.w, this.frame.h);
		if (this.vscroll?.isVisible()) {
			const bar = this.vscroll.frame;
			if (bar.x === 0) region.x += bar.w;
			if (bar.x === 0 || bar.x === this.frame.w - bar.w) region.w -= bar.w;
		}
		return region;
	}

	flagsChanged() {
		if (this.vscroll && this.flags & ViewFlags.IgnoreEvents) this.toggleScrollbar(false);
	}

	/** The public subview API addresses the content (ScrollView.cpp:273–292). */
	addSubviewInFrontOfView(front, back) {
		this.contentView.addSubviewInFrontOfView(front, back);
	}

	removeSubview(view) {
		return this.contentView.removeSubview(view);
	}

	subviewAt(point, ignoreTransparency, recursive) {
		const view = super.subviewAt(point, ignoreTransparency, recursive);
		return view === this.contentView ? null : view;
	}

	update() {
		this.contentView.resizeToSubviews();
	}

	/** CanScroll (ScrollView.cpp:294–299). */
	canScroll(delta) {
		const viewport = this.contentRegion();
		const content = this.contentView.frame;
		return content.h > viewport.h + delta.y && content.w > viewport.w + delta.x;
	}

	/** ScrollOffset, SetScrollIncrement, ScrollDelta and ScrollTo (ScrollView.cpp:308–358). */
	scrollOffset() {
		return this.contentView.frame.origin;
	}

	setScrollIncrement(increment) {
		if (this.vscroll) this.vscroll.stepIncrement = increment;
	}

	scrollDelta(delta) {
		this.scrollTo(this.scrollOffset().add(delta));
	}

	scrollTo(point) {
		const content = this.contentView.frame;
		const origin = new Point(
			0 - Math.max(0, Math.min(content.w - this.frame.w, -point.x)),
			0 - Math.max(0, Math.min(content.h - this.frame.h, -point.y)),
		);
		this.contentView.setFrameOrigin(origin);
		this.updateScrollbars();
	}

	/** OnKeyPress (ScrollView.cpp:354–379). */
	onKeyPress(key) {
		const delta = new Point();
		switch (key.keycode) {
			case GEM_KEY.UP:
				delta.y = 10;
				break;
			case GEM_KEY.DOWN:
				delta.y = -10;
				break;
			case GEM_KEY.LEFT:
				delta.x = 10;
				break;
			case GEM_KEY.RIGHT:
				delta.x = -10;
				break;
			default:
				return false;
		}
		if (!this.canScroll(delta)) return false;
		this.scrollDelta(delta);
		return true;
	}

	/** OnMouseWheelScroll (ScrollView.cpp:381–391). */
	onMouseWheelScroll(delta) {
		if (this.vscroll && delta.x === 0) {
			const step = this.vscroll.stepIncrement;
			this.scrollDelta(new Point(0, delta.y > 0 ? step : -step));
		} else {
			this.scrollDelta(delta);
		}
		return true;
	}
}
