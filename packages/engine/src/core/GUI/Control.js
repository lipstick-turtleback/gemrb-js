// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/Control.cpp core/GUI/Control.h
// Purpose: Control implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { View } from "./View.js";

/** IE_GUI_* control types (Control.h:13–24). */
export const ControlType = Object.freeze({
	BUTTON: 0,
	PROGRESSBAR: 1,
	SLIDER: 2,
	EDIT: 3,
	TEXTAREA: 5,
	LABEL: 6,
	SCROLLBAR: 7,
	WORLDMAP: 8,
	MAP: 9,
	CONSOLE: 10,
	VIEW: 254,
	INVALID: 255,
});

/** Control::Action (Control.h) — ValueChange + CustomAction base. */
export const ControlAction = Object.freeze({
	ValueChange: 1,
	CustomAction: 2,
});

/** Control (Control.cpp) — a View with a type, value, tooltip and action handlers. */
export class Control extends View {
	constructor(frame) {
		super(frame);
		this.ControlType = ControlType.INVALID;
		this.value = 0;
		this.tooltip = null;
		this.actions = new Map();
	}

	/** SetValue — store + fire ValueChange. */
	setValue(v) {
		this.value = v;
		this.performAction(ControlAction.ValueChange);
	}

	setTooltip(t) {
		this.tooltip = t;
	}

	/** SetAction / SupportsAction / PerformAction (ControlActionResponder). */
	setAction(key, handler) {
		this.actions.set(key, handler);
	}
	supportsAction(key) {
		return this.actions.has(key);
	}
	performAction(key) {
		const h = this.actions.get(key);
		if (h) h(this);
	}
}
