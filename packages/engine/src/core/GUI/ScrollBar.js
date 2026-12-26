// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/ScrollBar.cpp core/GUI/ScrollBar.h
// Purpose: ScrollBar implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Control, ControlType } from "./Control.js";
import { GEM_KEY } from "./EventMgr.js";

/** IMAGE_TYPE (ScrollBar.h:35–43). */
export const ScrollBarImage = Object.freeze({
	UpUnpressed: 0,
	UpPressed: 1,
	DownUnpressed: 2,
	DownPressed: 3,
	Trough: 4,
	Thumb: 5,
});

// ScrollBar.h:22–26 (file-scope #defines upstream, visible to GUIScript/tests).
export const UP_PRESS = 0x0001;
export const DOWN_PRESS = 0x0010;
export const SLIDER_GRAB = 0x0100;
/** Unused yet — upstream only reads it to log the horizontal FIXME. */
export const SLIDER_HORIZONTAL = 0x1000;

/** ScrollBar (ScrollBar.cpp) — vertical scroll control with an optional TextArea. */
export class ScrollBar extends Control {
	/** ScrollBar (ScrollBar.cpp:18–22) — the image set goes straight to Init
	 * (ScrollBar.h:70–83); the copy ctor at :18–20 has no JS twin because a
	 * scrollbar is never copied here. */
	constructor(frame, frames = []) {
		super(frame);
		this.ControlType = ControlType.SCROLLBAR;
		this.images = null; // { bam, cycle, upUnpressed, upPressed, downUnpressed, downPressed, trough, slider }
		this.frames = frames;
		this.stepIncrement = 1;
		this.state = 0;
		this.thumbOffsetY = null;

		// Init (ScrollBar.h:70–83): expand to fit the widest image.
		const width = Math.max(this.frame.w, ...frames.map((sprite) => sprite?.Frame.w ?? 0));
		this.setFrameSize({ w: width, h: this.frame.h });
		// ScrollBar.h:70–83 — `SetValueRange(0, SliderPxRange())` takes a `value_t`, so the int the
		// helper computes narrows the unsigned way: a bar shorter than its own chrome gets
		// 4294967287, not -9 (TA28-1, r2118).
		this.setValueRange(0, this.sliderPxRange() >>> 0);
	}

	setImages(images) {
		this.images = images;
	}

	/** ScrollBar(const ScrollBar&) (ScrollBar.cpp:18–25). The sprites are retained. */
	copy() {
		const bar = new ScrollBar(this.frame, this.frames);
		bar.stepIncrement = this.stepIncrement;
		bar.setValueRange(this.min, this.max);
		return bar;
	}

	/** TracksMouseDown (ScrollBar.h:61). */
	tracksMouseDown() {
		return true;
	}

	/** GetFrameHeight (ScrollBar.cpp:42–45). */
	getFrameHeight(image) {
		return this.frames[image]?.Frame.h ?? 0;
	}

	/** SliderPxRange (ScrollBar.cpp:37–40) — raw result; a degenerate short bar
	 * yields a negative (or zero) travel, exactly as upstream. */
	sliderPxRange() {
		const { Thumb, DownUnpressed, UpUnpressed } = ScrollBarImage;
		const buttonHeight = this.getFrameHeight(UpUnpressed) + this.getFrameHeight(DownUnpressed);
		return this.frame.h - buttonHeight - this.getFrameHeight(Thumb);
	}

	/** ScrollTo (ScrollBar.cpp:61–69) — Clamp<double>(p.y, 0, pxRange) =
	 * max(0, min(p.y, pxRange)) (globals.h:263); a degenerate pxRange < 0
	 * clamps to 0, not to pxRange. A zero pxRange makes the upstream division
	 * 0/0, i.e. NaN cast to value_t — undefined, so the port commits to the
	 * range start (the limit of the same formula) and logs it (rule 12).
	 * r1680 W10-UIC-10: NaN used to reach setValue unnoticed. */
	scrollTo(point) {
		const pixels = this.sliderPxRange();
		if (pixels === 0) {
			Log(
				LogLevel.WARNING,
				"ScrollBar",
				"ScrollTo: zero pixel range (frame h {}, buttons {}, thumb {}), value reset to {}",
				this.frame.h,
				this.getFrameHeight(ScrollBarImage.UpUnpressed) +
					this.getFrameHeight(ScrollBarImage.DownUnpressed),
				this.getFrameHeight(ScrollBarImage.Thumb),
				this.min,
			);
			this.setValue(this.min);
			return;
		}
		const clamped = Math.max(0, Math.min(point.y, pixels));
		const fraction = clamped / pixels;
		this.setValue(Math.round(fraction * (this.max - this.min) + this.min));
	}

	/** AxisPosFromValue (ScrollBar.cpp:71–84) — a Point with the selected axis set:
	 * x for a horizontal bar (`State & SLIDER_HORIZONTAL`), y otherwise. Callers that read
	 * `.y` unconditionally are upstream's own FIXME (:144, :162). */
	axisPosFromValue() {
		if (this.max <= this.min) return new Point();
		// ScrollBar.cpp:44 — `Round(...)`: `std::round` moves a half **away from zero**, where
		// `Math.round` sends it to +∞, so a bar shorter than its chrome drew its thumb one pixel off
		// at the negative half (TA28-2, r2118).
		const raw = (this.sliderPxRange() / (this.max - this.min)) * this.value;
		// `int xy = round(...)` (ScrollBar.cpp:79) — `round(-0.0)` is `-0.0` in JS but the
		// assignment to `int` has no negative zero, so the narrowing is part of the law.
		const xy = (Math.sign(raw) * Math.round(Math.abs(raw))) | 0;
		return this.state & SLIDER_HORIZONTAL ? new Point(xy, 0) : new Point(0, xy);
	}

	/**
	 * ScrollDelta (ScrollBar.cpp:47–58). The early-out reads the *selected* axis
	 * (`State & SLIDER_HORIZONTAL ? p.x : p.y`) while the thumb flip and `ScrollTo`
	 * always use p.y — upstream's own "FIXME: horizontal broken" (`:60`, and the clamp at
	 * `:64` is on p.y). `ScrollTo(p + AxisPosFromValue())` is a Point add, so a horizontal
	 * bar's x delta does reach the point even though ScrollTo then ignores it.
	 */
	scrollDelta(delta) {
		const p = new Point(-delta.x, -delta.y);
		const xy = this.state & SLIDER_HORIZONTAL ? p.x : p.y;
		if (!xy) return;
		if (p.y > 0) p.y += this.getFrameHeight(ScrollBarImage.Thumb);
		const axis = this.axisPosFromValue();
		this.scrollTo(new Point(p.x + axis.x, p.y + axis.y));
	}

	/** ScrollBySteps / ScrollUp / ScrollDown (ScrollBar.cpp:86–102) — verified, unit-tested (r1614-scrollbar-steps.test.js). */
	scrollBySteps(steps) {
		// ScrollBar.cpp:86–92 — `int val = GetValue() + (steps * StepIncrement);` then
		// `value_t clamped = Clamp<int>(val, range.first, range.second);`. The template's
		// parameters are **int**, so both range endpoints narrow before the clamp
		// (`globals.h:263–266`, `std::max(lower, std::min(n, upper))`): a bar whose range still is
		// `BindDictVariable`'s default `(0, value_t max)` (`Control.h:169`, `Control.cpp:24`)
		// narrows its upper bound to -1, `Clamp<int>(v, 0, -1)` answers 0 for every argument, and an
		// arrow press on such a bar collapses the value to 0 instead of stepping. Reachable from
		// shipped scripts — `iwd2/GUIREC.py:448` and `iwd2/SPParty.py:38` bind `TopIndex` on a bar
		// no ScrollView re-ranges — so the port reproduces it (TA28-3, r2118).
		const value = ((this.getValue() | 0) + steps * this.stepIncrement) | 0;
		const [lower, upper] = this.getValueRange();
		const lo = lower | 0;
		const hi = upper | 0;
		this.setValue(Math.max(lo, Math.min(value, hi)) >>> 0);
	}

	/** ScrollUp (ScrollBar.cpp:94–97) — up is -1 step. */
	scrollUp() {
		this.scrollBySteps(-1);
	}

	/** ScrollDown (ScrollBar.cpp:99–102) — down is +1 step. */
	scrollDown() {
		this.scrollBySteps(1);
	}

	/** IsOpaque (ScrollBar.cpp:104–111). */
	isOpaque() {
		return super.isOpaque() || this.frames[ScrollBarImage.Trough]?.hasTransparency() === false;
	}

	/** DrawSelf (ScrollBar.cpp:114–157) — up/down chrome, tiled trough, slider. */
	drawSelf(video, drawFrame, clip) {
		const { UpUnpressed, UpPressed, DownUnpressed, DownPressed, Trough, Thumb } = ScrollBarImage;
		const upMy = this.getFrameHeight(UpUnpressed);
		const doMy = this.getFrameHeight(DownUnpressed);
		// Upstream stores this in `unsigned int` (ScrollBar.cpp:118); JS keeps the signed
		// value (it only feeds the trough rect, whose size the host clamps).
		const domy = this.frame.h - doMy;

		// draw the up button (ScrollBar.cpp:121–125) — BlitSprite's default clip is null.
		const up = this.frames[this.state & UP_PRESS ? UpPressed : UpUnpressed];
		if (up) video.blitSprite(up, new Point(drawFrame.x, drawFrame.y), null, undefined);

		const maxy = drawFrame.y + drawFrame.h - this.getFrameHeight(DownUnpressed);
		const stepy = this.getFrameHeight(Trough);
		// "some 'scrollbars' are sized to just show the up and down buttons — we must
		// skip the trough (and slider) in those cases" (ScrollBar.cpp:129–131)
		if (maxy > upMy + doMy) {
			// draw the trough (ScrollBar.cpp:133–144)
			if (stepy) {
				const trough = this.frames[Trough];
				const rgn = new Region(drawFrame.x, drawFrame.y + upMy, drawFrame.w, domy - upMy);
				for (let dy = drawFrame.y + upMy; dy < maxy; dy += stepy) {
					// "TROUGH surely exists if it has a nonzero height" (ScrollBar.cpp:137):
					// stepy > 0 implies frames[Trough] is set (getFrameHeight reads its Frame.h).
					// Upstream dereferences it unconditionally; null would be a crash, so it
					// is logged instead of guarded (rule 12).
					if (!trough) {
						Log(
							LogLevel.ERROR,
							"ScrollBar",
							"trough height {} without a trough sprite (control {})",
							stepy,
							this.controlId ?? "",
						);
						break;
					}
					// Upstream mixes frame.w (the control's own width) with drawFrame.x —
					// verbatim, do not "unify".
					const p = new Point(trough.Frame.x, trough.Frame.y);
					p.x += Math.trunc((this.frame.w - trough.Frame.w - 1) / 2) + drawFrame.x;
					p.y += dy;
					video.blitSprite(trough, p, rgn, undefined);
				}
			}
			// draw the slider (ScrollBar.cpp:145–151) — also clip-free, like upstream
			const slider = this.frames[Thumb];
			if (slider) {
				const slx = Math.trunc((this.frame.w - slider.Frame.w - 1) / 2);
				// FIXME (upstream, ScrollBar.cpp:144): "doesn't respect SLIDER_HORIZONTAL" —
				// the draw reads AxisPosFromValue().y unconditionally.
				const sly = this.axisPosFromValue().y;
				const p = new Point(drawFrame.x + slider.Frame.x, drawFrame.y + slider.Frame.y);
				p.x += slx;
				p.y += upMy + sly;
				video.blitSprite(slider, p, null, undefined);
			}
		}
		// draw the down button (ScrollBar.cpp:152–156)
		const down = this.frames[this.state & DOWN_PRESS ? DownPressed : DownUnpressed];
		if (down) video.blitSprite(down, new Point(drawFrame.x, maxy), null, undefined);
	}

	/** @deprecated Thin delegate onto the ported drawSelf (View::Draw is the real entry;
	 * kept while the interim host mirror still paints scrollbars through drawImage). */
	drawImage(video, { frame = this.frame } = {}) {
		this.drawSelf(video, frame, null);
	}

	/** OnMouseDown (ScrollBar.cpp:160–199). Input is in control-local coordinates. */
	onMouseDown(point) {
		if (point.x < 0 || point.x > this.frame.w) return false;
		const upHeight = this.getFrameHeight(ScrollBarImage.UpUnpressed);
		// ScrollBar.cpp:169–178 — the press branches are `State |= UP_PRESS; ScrollUp(); return
		// true;` and its mirror: no repaint of their own. The only redraw comes from `SetValue`
		// (`Control.cpp:124–130`) when the value actually moves, so pressing an arrow that cannot
		// move the bar repaints nothing upstream (TA28-4, r2118 — the port added one MarkDirty each).
		if (point.y <= upHeight) {
			this.state |= UP_PRESS;
			this.scrollUp();
			return true;
		}
		if (point.y >= this.frame.h - this.getFrameHeight(ScrollBarImage.DownUnpressed)) {
			this.state |= DOWN_PRESS;
			this.scrollDown();
			return true;
		}

		this.state |= SLIDER_GRAB;
		// ScrollBar.cpp:162 — the same upstream FIXME: this reads .y unconditionally.
		const thumbY = upHeight + this.axisPosFromValue().y;
		const thumbHeight = this.getFrameHeight(ScrollBarImage.Thumb);
		if (point.y >= thumbY && point.y <= thumbY + thumbHeight) {
			// ScrollBar.cpp:184–186 mutates the shared sprite anchor. Keep the drag offset local.
			this.thumbOffsetY = point.y - thumbY - Math.trunc(thumbHeight / 2);
		} else {
			this.scrollTo({ y: point.y - upHeight - Math.trunc(thumbHeight / 2) });
		}
		return true;
	}

	/** OnMouseUp (ScrollBar.cpp:202–208). */
	onMouseUp() {
		this.markDirty();
		this.state = 0;
		this.thumbOffsetY = 0;
		return true;
	}

	/** Port addition, the twin of `Button::onMouseCancel`/`Slider::onMouseCancel`: a lost
	 * pointer unwinds the grab instead of synthesising a release. Upstream has no
	 * lost-capture path at all, and Window.cancelPointerTracking must not call
	 * `onMouseUp(point)` with no event, because Button reads that event's button and would
	 * toggle (r1705). The unwind itself is ScrollBar's own OnMouseUp body (:202–208). */
	onMouseCancel() {
		this.onMouseUp();
	}

	/** IsPerPixelScrollable (ScrollBar.h:91): wheel deltas are in steps. */
	isPerPixelScrollable() {
		return false;
	}

	/** OnMouseWheelScroll (ScrollBar.cpp:211–221). */
	onMouseWheelScroll(delta) {
		if (this.state || this.max <= 0) return false;
		this.scrollBySteps(-delta.y);
		return true;
	}

	/** OnMouseDrag (ScrollBar.cpp:224–239). Input is in control-local coordinates. */
	onMouseDrag(point) {
		if (this.state & SLIDER_GRAB) {
			const thumb = this.frames[ScrollBarImage.Thumb];
			const offset = this.thumbOffsetY ?? thumb?.Frame.y ?? 0;
			const upHeight = this.getFrameHeight(ScrollBarImage.UpUnpressed);
			const halfThumb = Math.trunc(this.getFrameHeight(ScrollBarImage.Thumb) / 2);
			this.scrollTo({ y: point.y - upHeight - halfThumb - offset });
		}
		return true;
	}

	/** OnKeyPress (ScrollBar.cpp:241–262). */
	onKeyPress(key) {
		if (!this.state) {
			switch (key.keycode) {
				case GEM_KEY.UP:
					this.scrollUp();
					return true;
				case GEM_KEY.DOWN:
					this.scrollDown();
					return true;
				case GEM_KEY.LEFT:
				case GEM_KEY.RIGHT:
					return true;
			}
		}
		return super.onKeyPress(key);
	}
}
