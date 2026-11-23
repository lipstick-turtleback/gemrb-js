// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/Control.cpp core/GUI/Control.h
// Purpose: Control implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { Region } from "../Region.js";
import { GEM_KEY, GEM_MB, GEM_MOD } from "./EventMgr.js";
import { ControlScriptingRef } from "./GUIScriptInterface.js";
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

/** Control::Action (Control.h:61–80) — the GUIDefines.py IE_ACT_* numbers
 * (GUIDefines.py:103–112; Control.h:62 "Keep these synchronized"). */
export const ControlAction = Object.freeze({
	Click: 0,
	Drag: 1,
	Hover: 2,
	HoverBegin: 3,
	HoverEnd: 4,
	ValueChange: 5,
	DragDropCreate: 6,
	DragDropSource: 7,
	DragDropDest: 8,
	CustomAction: 9,
	// EndReached (Button.h:83) = ACTION_CUSTOM(0) = CustomAction + 0 (Control.h:48) — the
	// same numeric key upstream: Progressbar.h:36 and TextArea.h:220 Select share it too.
	EndReached: 9,
	// ControlActionKey (Control.cpp:271–282) variants of Click.
	RightClick: "rightClick",
	ShiftClick: "shiftClick",
	ControlClick: "controlClick",
	DoubleClick: "doubleClick",
});

/** Control::INVALID_VALUE (Control.h:118) — unsigned value_t(-1). */
export const INVALID_VALUE = 0xffffffff;

/** Control (Control.cpp) — a View with a type, value, tooltip and action handlers. */
export class Control extends View {
	constructor(frame) {
		super(frame);
		this.ControlType = ControlType.INVALID;
		this.value = INVALID_VALUE; // Control.h:218 — Value starts unset
		this.min = 0;
		this.max = 0xffffffff; // Control.h:117–118, unsigned value_t.
		this.actions = new Map();
	}

	/** CreateScriptingRef (Control.cpp:347–350) — controls alias as ControlScriptingRef. */
	createScriptingRef(id, group) {
		return new ControlScriptingRef(this, id, group);
	}

	/** GetInsetFrame (GUIClasses.py:124–133): a frame inset by l/r/t/b, used for
	 * button selection borders. Defaults: r=l, t=l, b=t. */
	getInsetFrame(l = 0, r = l, t = l, b = t) {
		return new Region(l, b, this.frame.w - (l + r), this.frame.h - (b + t));
	}

	/** SetValue (Control.cpp:119–132). */
	setValue(v) {
		const value = Math.max(this.min, Math.min(this.max, v));
		if (value !== this.value) {
			this.value = value;
			this.performAction(ControlAction.ValueChange);
			this.markDirty();
		}
		return this.value;
	}

	/** SetValueRange (Control.cpp:134–145) — clamp the current value to the new bounds;
	 * an unset (INVALID_VALUE) control stays unset (":140 if (Value != INVALID_VALUE)"). */
	setValueRange(min, max) {
		this.min = min;
		this.max = max;
		if (this.value !== INVALID_VALUE) return this.setValue(this.value);
		return INVALID_VALUE;
	}

	/** UpdateState (Control.h:135) — the virtual hook a bound GUI variable calls. */
	updateState(_sum) {
		this.markDirty();
	}

	/** SetAction / SupportsAction / PerformAction (Control.cpp:44–75). */
	setAction(key, handler) {
		if (handler) this.actions.set(key, handler);
		else this.actions.delete(key);
	}
	supportsAction(key) {
		return this.actions.has(key);
	}
	performAction(key) {
		const h = this.actions.get(key);
		if (!h || this.isDisabled()) return false;
		h(this);
		return true;
	}

	/** Control.cpp:271–294, default unmodified primary action on release. */
	onMouseDown() {
		return true;
	}
	onMouseUp(_point, event) {
		if (event?.button === GEM_MB.MENU && !event.mod) {
			this.performAction(ControlAction.RightClick);
		} else if (event?.button === GEM_MB.ACTION) {
			if (event.mod === GEM_MOD.SHIFT) this.performAction(ControlAction.ShiftClick);
			else if (event.mod === GEM_MOD.CTRL) this.performAction(ControlAction.ControlClick);
			else if (!event.mod) {
				if (event.repeats === 2 && this.performAction(ControlAction.DoubleClick)) return true;
				this.performAction(ControlAction.Click);
			}
		}
		return true;
	}

	/** SetFocus / IsFocused (Control.cpp:108–115). */
	setFocus() {
		this.window?.setFocused(this);
		this.markDirty();
	}
	isFocused() {
		return this.window?.focusedView() === this;
	}

	/** OnMouseEnter / OnMouseLeave (Control.cpp:296–304) fire the screen-event actions. */
	onMouseEnter() {
		this.performAction(ControlAction.HoverBegin);
	}
	onMouseLeave() {
		this.performAction(ControlAction.HoverEnd);
	}

	/** OnKeyPress (Control.cpp:326–333) activates the default click action. */
	onKeyPress(key) {
		return key.keycode === GEM_KEY.RETURN && this.performAction(ControlAction.Click);
	}
}
