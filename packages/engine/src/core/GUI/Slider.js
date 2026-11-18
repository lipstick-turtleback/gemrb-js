// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/Slider.cpp core/GUI/Slider.h
// Purpose: GUI slider control — value range + knob position.
// Readiness: partial (slider core; knob draw/drag host seams)
// Priority: wave 7 (game-UI milestone)
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { Control, ControlAction, ControlType } from "./Control.js";

/** Slider (Slider.cpp) — a Control with a numeric value range + knob. */
export class Slider extends Control {
	constructor(frame, knobPos = { x: 0, y: 0 }) {
		super(frame);
		this.ControlType = ControlType.SLIDER;
		this.knobPos = knobPos;
		this.min = 0;
		this.max = 0;
		this.step = 1;
		this.value = 0;
	}

	/** SetValueRange (Slider.cpp). */
	setValueRange(min, max) {
		this.min = min;
		this.max = max;
		if (this.value < min) this.value = min;
		if (this.value > max) this.value = max;
	}

	/** SetValue (Slider.cpp) — clamp to range + fire ValueChange. */
	setValue(v) {
		const clamped = Math.max(this.min, Math.min(this.max, v));
		if (clamped !== this.value) {
			this.value = clamped;
			this.performAction(ControlAction.ValueChange);
		}
	}
}
