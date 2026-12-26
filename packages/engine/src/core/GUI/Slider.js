// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/Slider.cpp core/GUI/Slider.h
// Purpose: Slider implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { Control, ControlAction, ControlType } from "./Control.js";
import { GEM_MB } from "./EventMgr.js";
import { getGuiDictionary } from "./GUIScriptInterface.js";

/** IE_GUI_SLIDER_* (Slider.h:21–23). */
export const SliderImage = Object.freeze({ Knob: 0, GrabbedKnob: 1, Background: 2 });

/** Slider (Slider.cpp) — a Control with a numeric value range + knob. */
export class Slider extends Control {
	/** Slider (Slider.cpp:11–19) — knob position, signed step and step count; the
	 * value range is (1, MaxValueRange) from SetValueRange(1) (:18). */
	constructor(frame, knobPos = new Point(), knobStep = 0, knobStepsCount = 0) {
		super(frame);
		this.ControlType = ControlType.SLIDER;
		this.knobPos = knobPos;
		this.knobStep = (knobStep << 16) >> 16; // Slider.h:43,64 stores a signed short.
		this.knobStepsCount = knobStepsCount;
		this.knobImages = [null, null];
		this.position = 0;
		this.state = SliderImage.Knob;
		this.setValueRange(1); // Slider.cpp:24 — range (1, MaxValueRange)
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

	/** GetPosition / SetPosition (Slider.cpp:45–61). The position is a step index;
	 * a bound slider mirrors `pos * GetValue()` into its variable. */
	getPosition() {
		return this.position;
	}

	setPosition(position) {
		// Slider.cpp:45–47 — the parameter is `unsigned int`, so a fractional
		// value truncates (and a negative one wraps huge and fails the bound).
		const pos = Math.trunc(position);
		if (pos >= 0 && pos <= this.knobStepsCount) {
			this.position = pos;
		}
		if (this.isDictBound()) {
			// Slider.cpp:47–51 — the dict write uses the unsigned pos, not the raw one
			getGuiDictionary().set(this.dictVariable(), pos * this.getValue());
		}
		this.markDirty();
	}

	/** UpdateState (Slider.cpp:84–90) — the dictionary value is expressed in the
	 * control's own units, so divide it down to a step index. */
	updateState(sum) {
		const base = this.getValue();
		if (!base) {
			Log(LogLevel.ERROR, "GUI", "Slider {}: zero base value in UpdateState", this.controlId);
			return;
		}
		const step = Math.trunc(sum / base) >>> 0; // Control.h:117 — value_t is unsigned
		if (step <= this.knobStepsCount) this.position = step;
	}

	/** SetPosition(Point) (Slider.cpp:56–81). The point is local to the control. */
	setPositionFromPoint(point) {
		// An empty step range leaves the knob at its authored starting position. Upstream divides by
		// KnobStep (Slider.cpp:66); this guard is a port addition, so it says why (rule 12, UE-PI-7).
		if (!this.knobStepsCount || !this.knobStep) {
			Log(
				LogLevel.WARNING,
				"GUI",
				"Slider {}: no knob steps (KnobStep {}, KnobStepsCount {}); the click is ignored",
				this.controlId,
				this.knobStep,
				this.knobStepsCount,
			);
			return;
		}
		const previous = this.position;
		// Port deviation (rule 25; SLIDERNEAR-1): the knob's middle goes to the step nearest to the pointer. Upstream
		// adds the step's width in pixels to an index (Slider.cpp:75), so the knob always stayed to the left.
		const knob = this.knobImages[SliderImage.Knob]?.Frame;
		const middle = knob ? knob.w / 2 - knob.x : 0;
		const step = Math.round((point.x - this.knobPos.x - middle) / this.knobStep);
		this.setPosition(Math.min(Math.max(step, 0), this.knobStepsCount - 1));
		if (previous !== this.position) this.performAction(ControlAction.ValueChange);
	}

	/** OnMouseDown / OnMouseUp / OnMouseDrag (Slider.cpp:111–156). */
	onMouseDown(point, event) {
		// Slider::OnMouseDown (Slider.cpp:112–127) has NO button check — any button
		// grabs/moves the knob — and MarkDirty()s first
		this.markDirty();
		const knob = this.knobImages[SliderImage.Knob]?.Frame;
		const x = this.knobPos.x + this.position * this.knobStep - (knob?.x ?? 0);
		const y = this.knobPos.y - (knob?.y ?? 0);
		if (knob && point.x >= x && point.x <= x + knob.w && point.y >= y && point.y <= y + knob.h) {
			this.setState(SliderImage.GrabbedKnob);
			this.markDirty();
		} else {
			this.setPositionFromPoint(point);
		}
		return true;
	}

	onMouseDrag(point, event) {
		// Slider::OnMouseDrag (Slider.cpp:144–156) — no button-state check either
		this.markDirty();
		this.setState(SliderImage.GrabbedKnob);
		this.setPositionFromPoint(point);
		this.markDirty();
		return true;
	}

	/** OnMouseUp (Slider.cpp:134–141) — repaint only when the knob changes state;
	 * upstream's `if (State != IE_GUI_SLIDER_KNOB) MarkDirty();` then `State = …`.
	 * This used to call onMouseCancel(), which marks dirty unconditionally. */
	onMouseUp() {
		if (this.state !== SliderImage.Knob) this.markDirty();
		this.setState(SliderImage.Knob);
		return true;
	}

	onMouseCancel() {
		this.setState(SliderImage.Knob);
		this.markDirty();
	}

	tracksMouseDown() {
		return true;
	}

	/** Slider::DrawSelf (Slider.cpp:22–35) — the knob at `rgn.origin + KnobPos +
	 * Pos * KnobStep`, blitted with no clip; the View has already drawn the
	 * background (Background is DrawSelf type 2 in SetImage, Slider.cpp:93–109).
	 * r1648 W10-UIC-1: this was named `drawImage`, which View::Draw never calls,
	 * so a slider's knob was never painted. */
	drawSelf(video, drawFrame) {
		const sprite = this.knobImages[this.state];
		if (!sprite) return;
		const p = new Point(
			drawFrame.x + this.knobPos.x + Math.round(this.position * this.knobStep),
			drawFrame.y + this.knobPos.y,
		);
		video.blitSprite(sprite, p, null, this.disabledBlit()); // Slider.cpp:29 — no clip
	}
}
