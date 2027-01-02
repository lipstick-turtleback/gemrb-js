// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/ScrollView.cpp core/GUI/ScrollView.h
// Purpose: ScrollView implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/GUI/ScrollView.h/.cpp (completed r1027).
//
// DEVIATIONS (documented in decisions.md r1027):
//  - upstream SetVScroll(nullptr) fetches the default "SBGLOB" scrollbar through
//    GetControl; the port has no global GUI dictionary, so the template is
//    injected by the constructor (`scrollbarTemplate`).
//  - upstream reads the global clock (`GetMilliseconds()`); the port injects it
//    through `manager.services.getMilliseconds()` like Button (GUIAnimation r1018).
//  - SetVScroll's previous-owner transfer is a port addition required by the
//    injected-template model (upstream always deletes and re-copies SBGLOB).

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region, Size } from "@gemrb-js/formats/core/Region.js";
import { ControlAction } from "./Control.js";
import { GEM_KEY, GEM_MB } from "./EventMgr.js";
import { PointAnimation } from "./GUIAnimation.js";
import { AutoresizeFlags, View, ViewFlags } from "./View.js";

/** ScrollView::ContentView (ScrollView.cpp:15–89). */
class ContentView extends View {
	canLockFocus() {
		return false; // ScrollView.h:29.
	}

	/** ContentView::WillDraw (ScrollView.cpp:70–84) — clip content to the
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

	/** ContentView::DidDraw (ScrollView.cpp:86–89) — restore View::Draw's saved clip. */
	didDraw(video, drawFrame, clip) {
		video.setScreenClip(clip);
	}

	/** SizeChanged (ScrollView.cpp:15–27): a resized content view scrolls the
	 * parent by the size delta so the content keeps the same position.
	 *
	 * Port shape: upstream overrides the virtual `SizeChanged`, which `View::SetFrameSize`
	 * calls only after the size really changed (`View.cpp:621–632`). This port overrides
	 * `setFrame` instead and subtracts the old size itself, because `View.setFrame` is the
	 * one place where both the assign and the `resizeSubviews` pass happen (the JS
	 * `sizeChanged` hook would fire after the subviews had already moved). Same order,
	 * same guard: the delta is non-zero exactly when upstream's hook would run. */
	setFrame(frame) {
		const dx = frame.w - this.frame.w;
		const dy = frame.h - this.frame.h;
		super.setFrame(frame);
		if (dx || dy) {
			this.resizeToSubviews();
			this.superView.scrollDelta(new Point(dx, dy));
		}
	}

	/** SubviewAdded (ScrollView.cpp:29–32) — the content always resizes, flags ignored. */
	subviewAdded() {
		this.resizeToSubviews();
	}

	/** SubviewRemoved (ScrollView.cpp:34–37). */
	subviewRemoved() {
		this.resizeToSubviews();
	}

	/** ResizeToSubviews (ScrollView.cpp:39–68): the content view behaves as if
	 * RESIZE_WIDTH and RESIZE_HEIGHT were always set. */
	resizeToSubviews() {
		const parent = this.superView;
		const newSize = new Size(parent.frame.w, parent.frame.h);
		if (this.subViews.length) {
			const bounds = Region.regionEnclosingRegions(this.subViews.map((view) => view.frame));
			newSize.w = Math.max(newSize.w, bounds.w);
			newSize.h = Math.max(newSize.h, bounds.h);
		}
		// Direct assignment avoids entering the autoresize pass again.
		this.frame.w = newSize.w;
		this.frame.h = newSize.h;
		// "if (!sv->animation)" (ScrollView.cpp:65) — skip while a scroll animates.
		if (!parent.animation.isPlaying()) parent.updateScrollbars();
	}
}

/** ScrollView (ScrollView.cpp:91–402) with immediate/animated scrolling and
 * an optional vertical bar (horizontal is an upstream TODO — SetHScroll). */
export class ScrollView extends View {
	constructor(frame, scrollbarTemplate = null) {
		super(frame);
		this.animation = new PointAnimation(); // ScrollView.h:34 — ended until a timed ScrollTo
		this.hscroll = null; // ScrollView.h:36
		this.vscroll = null; // ScrollView.h:37
		this.savedSBSize = new Size(); // ScrollView.h:38
		this.scrollbarTemplate = scrollbarTemplate;
		this.contentView = new ContentView(new Region(new Point(), this.frame.size));
		// ScrollView.cpp:96–97: the content view grows with the scrollview (RESIZE_WIDTH
		// | RESIZE_HEIGHT feed TextContainer's unbounded layout frame, TextContainer.cpp:566–574)
		// and its subviews autoresize in both directions.
		this.contentView.setFlags(
			AutoresizeFlags.RESIZE_WIDTH | AutoresizeFlags.RESIZE_HEIGHT,
			BitOp.OR,
		);
		this.contentView.setAutoResizeFlags(AutoresizeFlags.ResizeAll, BitOp.SET);
		super.addSubviewInFrontOfView(this.contentView);
		// Upstream always calls SetVScroll(nullptr) and fetches SBGLOB (ScrollView.cpp:115);
		// with no template that fetch fails and logs (ScrollView.cpp:114–118).
		// C++ virtual dispatch during a base ctor resolves to the base class, so a
		// subclass (Window) must not run setVScroll here — its overrides touch
		// fields not yet initialized; Window re-runs the lookup after its own init.
		if (scrollbarTemplate) {
			if (new.target === ScrollView) this.setVScroll(null);
		} else if (scrollbarTemplate !== false) {
			Log(
				LogLevel.ERROR,
				"ScrollView",
				"Unable to add scrollbars: missing default scrollbar template.",
			);
		}
	}

	/** IsAnimated (ScrollView.h:64) — `static_cast<bool>(animation)`. */
	isAnimated() {
		return this.animation.isPlaying();
	}

	/** The host clock (deviation: upstream's global GetMilliseconds()). */
	milliseconds() {
		return this.window?.manager?.services?.getMilliseconds?.() ?? 0;
	}

	/** SetVScroll (ScrollView.cpp:111–146). */
	setVScroll(scrollbar) {
		let bar = scrollbar;
		if (bar === this.vscroll && (bar || !this.scrollbarTemplate)) return;
		// Port addition: a bar moving between views must leave its hidden state
		// behind (the injected-template model has no fresh SBGLOB copy to make).
		const previousOwner = bar?.superView;
		if (previousOwner instanceof ScrollView && previousOwner.vscroll === bar) {
			previousOwner.setVScroll(null);
		}
		if (this.vscroll) {
			this.vscroll.setAction(ControlAction.ValueChange, null);
			this.toggleScrollbar(this.vscroll, true); // restore the hidden width before detach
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
			this.savedSBSize.w = bar.frame.w; // ScrollView.cpp:129 — template copies only
		}
		// this update must be done before binding an action (ScrollView.cpp:133–135)
		this.vscroll = bar;
		if (bar) {
			this.updateScrollbars();
			// ensure scrollbars are on top (ScrollView.cpp:139)
			super.addSubviewInFrontOfView(bar, this.contentView);
			bar.setAction(ControlAction.ValueChange, (sb) => {
				this.scrollbarValueChange(sb);
			});
		}
	}

	/** SetHScroll (ScrollView.cpp:148–152) — "TODO: add horizontal scrollbars". */
	setHScroll(_scrollbar) {}

	/** ToggleScrollbar (ScrollView.cpp:154–176) — verified, unit-tested (r1616-scrollview-laws.test.js). Hide by zeroing the frame
	 * dimension (views may not overlap), restore from savedSBSize. */
	toggleScrollbar(bar, visible) {
		if (bar.isVisible() === visible) return;
		bar.setVisible(visible);
		const dims = { w: bar.frame.w, h: bar.frame.h };
		// "We have to change the frame size because we dont support overlapping views"
		if (visible) {
			if (bar === this.vscroll) dims.w = this.savedSBSize.w;
			else dims.h = this.savedSBSize.h; // hscroll visible
		} else if (bar === this.vscroll) {
			this.savedSBSize.w = dims.w;
			dims.w = 0;
		} else {
			// hscroll hidden
			this.savedSBSize.h = dims.h;
			dims.h = 0;
		}
		bar.setFrameSize(dims);
	}

	/** UpdateScrollbars (ScrollView.cpp:178–202) — verified, unit-tested (r1616-scrollview-laws.test.js). "FIXME: this is assuming an
	 * origin of 0,0". */
	updateScrollbars() {
		const mySize = this.contentRegion().size;
		const contentFrame = this.contentView.frame;

		if (this.hscroll && contentFrame.w > mySize.w) {
			// TODO: add horizontal scrollbars (ScrollView.cpp:186)
			this.hscroll.setValue(-contentFrame.origin.x);
		}
		if (this.vscroll) {
			let show = false;
			if (contentFrame.h > mySize.h) {
				show = !(this.flags & ViewFlags.IgnoreEvents);
				this.vscroll.setValueRange(0, contentFrame.h - mySize.h);
			}
			this.toggleScrollbar(this.vscroll, show);
			this.vscroll.setValue(-contentFrame.origin.y);
		}
	}

	/** ScrollbarValueChange (ScrollView.cpp:204–217). */
	scrollbarValueChange(sb) {
		const origin = this.contentView.frame.origin;
		if (sb === this.hscroll) {
			this.scrollTo(new Point(-sb.value, origin.y));
		} else if (sb === this.vscroll) {
			this.scrollTo(new Point(origin.x, -sb.value));
		} else {
			Log(LogLevel.ERROR, "ScrollView", "ScrollbarValueChange for unknown scrollbar");
		}
	}

	/** WillDraw/DidDraw (ScrollView.cpp:227–241) — temporarily draw the content
	 * at the animated origin, then restore the true ScrollTo location. */
	willDraw(video, drawFrame, clip) {
		if (this.isAnimated()) {
			// temporarily change the origin for drawing purposes
			this.contentView.setFrameOrigin(this.animation.next(this.milliseconds()));
		}
	}

	didDraw(video, drawFrame, clip) {
		if (this.isAnimated()) {
			// restore the origin to the true location passed to ScrollTo
			this.contentView.setFrameOrigin(this.animation.end);
		}
	}

	/** ContentRegion (ScrollView.cpp:235–258). Edge bars reserve their width. */
	contentRegion() {
		const region = new Region(0, 0, this.frame.w, this.frame.h);
		if (this.hscroll?.isVisible()) region.h -= this.hscroll.frame.h;
		if (this.vscroll?.isVisible()) {
			const bar = this.vscroll.frame;
			if (bar.x === 0) {
				// scrollbar is the leftmost view
				region.x += bar.w;
				region.w -= bar.w;
			} else if (bar.x === region.w - bar.w) {
				// scrollbar is the rightmost view
				region.w -= bar.w;
			}
			// custom scrollbars in the middle of the content view draw beneath it
		}
		return region;
	}

	/** FlagsChanged (ScrollView.cpp:260–271) — IgnoreEvents hides both bars. */
	flagsChanged() {
		if (this.flags & ViewFlags.IgnoreEvents) {
			if (this.hscroll) this.toggleScrollbar(this.hscroll, false);
			if (this.vscroll) this.toggleScrollbar(this.vscroll, false);
		}
	}

	/** The public subview API addresses the content (ScrollView.cpp:273–292). */
	addSubviewInFrontOfView(front, back) {
		this.contentView.addSubviewInFrontOfView(front, back);
	}

	/** RemoveSubview (ScrollView.cpp:278–281) — forwards to the content view. */
	removeSubview(view) {
		return this.contentView.removeSubview(view);
	}

	/** SubviewAt (ScrollView.cpp:283–287) — the content view itself is never a hit. */
	subviewAt(point, ignoreTransparency, recursive) {
		const view = super.subviewAt(point, ignoreTransparency, recursive);
		return view === this.contentView ? null : view;
	}

	/** Update (ScrollView.cpp:289–292) — re-run the content resize on demand. */
	update() {
		this.contentView.resizeToSubviews();
	}

	/** CanScroll (ScrollView.cpp:294–299) — both axes must overflow by the delta;
	 * verified, unit-tested (r1616-scrollview-laws.test.js). */
	canScroll(delta) {
		const viewport = this.contentRegion();
		const content = this.contentView.frame;
		return content.h > viewport.h + delta.y && content.w > viewport.w + delta.x;
	}

	/** ScrollOffset (ScrollView.cpp:301–304). */
	scrollOffset() {
		return this.contentView.frame.origin;
	}

	/** SetScrollIncrement (ScrollView.cpp:306–314) — both bars take the same step. */
	setScrollIncrement(increment) {
		if (this.hscroll) this.hscroll.stepIncrement = increment;
		if (this.vscroll) this.vscroll.stepIncrement = increment;
	}

	/** ScrollDelta (ScrollView.cpp:321–324, reached from the one-argument form at
	 * ScrollView.cpp:316–319 with duration 0). */
	scrollDelta(delta, duration = 0) {
		this.scrollTo(this.contentView.frame.origin.add(delta), duration);
	}

	/** ScrollTo (ScrollView.cpp:331–352; the one-argument form is ScrollView.cpp:326–329
	 * with duration 0). Clamp first, then animate. */
	scrollTo(point, duration = 0) {
		const content = this.contentView.frame;
		// clamp values so we dont scroll beyond the content (ScrollView.cpp:333–339)
		const maxx = this.frame.w - content.w;
		const maxy = this.frame.h - content.h;
		const clamped = new Point(
			Math.max(maxx, Math.min(0, point.x)) | 0, // `| 0` — Clamp() yields a plain int upstream (no -0)
			Math.max(maxy, Math.min(0, point.y)) | 0,
		);

		const current = this.isAnimated() ? this.animation.current : this.contentView.frame.origin;
		this.contentView.setFrameOrigin(clamped);
		this.updateScrollbars();

		// set up animation if required (ScrollView.cpp:345–351)
		if (duration) {
			this.animation = new PointAnimation(
				new Point(current.x, current.y),
				clamped,
				duration,
				this.milliseconds(),
			);
		} else {
			// cancel the existing animation (if any)
			this.animation = new PointAnimation();
		}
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

	/** OnMouseWheelScroll (ScrollView.cpp:381–390). */
	onMouseWheelScroll(delta) {
		if (this.vscroll && delta.x === 0) {
			const step = this.vscroll.stepIncrement;
			this.scrollDelta(new Point(0, delta.y > 0 ? step : -step));
		} else {
			this.scrollDelta(delta);
		}
		return true;
	}

	/** OnMouseDrag (ScrollView.cpp:392–400). The port carries the live button
	 * mask on the event (`buttonStates`) instead of EventMgr's global static.
	 *
	 * Argument shape: the tracked-drag dispatch passes `(viewLocalPoint, event)`
	 * (`Window.#dispatchMouse`), while the touch/controller paths call it with
	 * the event alone (View.js:334, :337). `event ?? point` accepts both, so
	 * `me.Delta()`/`MouseButtonState(GEM_MB_ACTION)` are read from the event on
	 * either path — the drag-scroll of a window (Window.cpp:660 → here) never ran
	 * before that (INPT-3). */
	onMouseDrag(point, event) {
		const me = event ?? point;
		if ((me.buttonStates ?? 0) & GEM_MB.ACTION) {
			this.scrollDelta(new Point(me.deltaX ?? 0, me.deltaY ?? 0)); // me.Delta()
			return true;
		}
		return false;
	}
}
