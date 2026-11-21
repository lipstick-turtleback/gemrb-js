// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/Slider.cpp core/GUI/Slider.h
// Purpose: Slider implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { Point } from "../Region.js";
import { Control, ControlAction, ControlType } from "./Control.js";

/** IE_GUI_SLIDER_* (Slider.h:21–23). */
export const SliderImage = Object.freeze({ Knob: 0, GrabbedKnob: 1, Background: 2 });

/** Slider (Slider.cpp) — a Control with a numeric value range + knob. */
export class Slider extends Control {
	constructor(frame, knobPos = new Point(), knobStep = 0, knobStepsCount = 0) {
		super(frame);
		this.ControlType = ControlType.SLIDER;
		this.knobPos = knobPos;
		this.knobStep = (knobStep << 16) >> 16; // Slider.h:43,64 stores a signed short.
		this.knobStepsCount = knobStepsCount;
		this.knobImages = [null, null];
		this.position = 0;
		this.state = SliderImage.Knob;
		this.min = 0;
		this.max = 0;
		this.step = 1;
		this.value = 0;
	}

	/** SetImage (Slider.cpp:93–109). */
	setImage(type, sprite) {
		if (type === SliderImage.Background) {
			this.setBackground(sprite);
		} else if (type === SliderImage.Knob || type === SliderImage.GrabbedKnob) {
			this.knobImages[type] = sprite;
			this.markDirty();
		}
	}

	setState(state) {
		this.state = state & 0xff; // Slider.h:52 casts to an unsigned byte.
	}

	/** GetPosition / SetPosition (Slider.cpp:38–54). The position is a step index. */
	getPosition() {
		return this.position;
	}

	setPosition(position) {
		if (Number.isInteger(position) && position >= 0 && position <= this.knobStepsCount) {
			this.position = position;
		}
		this.markDirty();
	}

	/** SetPosition(Point) (Slider.cpp:56–81). The point is local to the control. */
	setPositionFromPoint(point) {
		// An empty step range leaves the knob at its authored starting position.
		if (!this.knobStepsCount || !this.knobStep) return;
		const previous = this.position;
		const offset = point.x - this.knobPos.x;
		if (offset < 0) {
			this.setPosition(0);
		} else {
			const before = Math.trunc(offset / this.knobStep);
			if (before >= this.knobStepsCount) {
				this.setPosition(this.knobStepsCount - 1);
			} else {
				// GemRB adds KnobStep here, even though before is a step index.
				const after = ((before + this.knobStep) << 16) >> 16;
				const distanceBefore = offset - before * this.knobStep;
				const distanceAfter = after * this.knobStep - offset;
				this.setPosition(distanceBefore < distanceAfter ? before : after);
			}
		}
		if (previous !== this.position) this.performAction(ControlAction.ValueChange);
	}

	/** Slider::DrawSelf (Slider.cpp:22–35); the View draws the background first. */
	drawImage(video, { frame = this.frame } = {}) {
		const sprite = this.knobImages[this.state];
		if (!sprite) return;
		const p = new Point(
			frame.x + this.knobPos.x + this.position * this.knobStep,
			frame.y + this.knobPos.y,
		);
		video.blitSprite(sprite, p, frame);
	}

	/** SetValueRange (Control.cpp:134–145). */
	setValueRange(min, max) {
		this.min = min;
		this.max = max;
		if (this.value < min) this.value = min;
		if (this.value > max) this.value = max;
	}

	/** SetValue (Control.cpp:119–132) — clamp to range + fire ValueChange. */
	setValue(v) {
		const clamped = Math.max(this.min, Math.min(this.max, v));
		if (clamped !== this.value) {
			this.value = clamped;
			this.performAction(ControlAction.ValueChange);
		}
	}
}
