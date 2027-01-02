// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/Control.cpp core/GUI/Control.h
// Purpose: Control implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { DebugMode, inDebugMode } from "@gemrb-js/formats/core/Debug.js";
import { BitOp, setBits } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { IE_CURSOR } from "../../includes/ie_cursors.js";
import { setTimer } from "../Interface.js";
import { GEM_KEY, GEM_MB, GEM_MOD } from "./EventMgr.js";
import { ControlScriptingRef, getGuiDictionary } from "./GUIScriptInterface.js";
import { DragOp, View, ViewFlags } from "./View.js";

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
	// same numeric key upstream: Progressbar.h:36 and TextArea.h:236 Select share it too.
	EndReached: 9,
	// TextArea::Action::Select (TextArea.h:236) — "selection event such as dialog
	// or a listbox", also ACTION_CUSTOM(0); DialogHandler.cpp:458 binds it.
	Select: 9,
	// ControlActionKey (Control.cpp:273–284) variants of Click.
	RightClick: "rightClick",
	ShiftClick: "shiftClick",
	ControlClick: "controlClick",
	DoubleClick: "doubleClick",
});

/** Control::INVALID_VALUE (Control.h:118) — unsigned value_t(-1). */
export const INVALID_VALUE = 0xffffffff;

/** ControlActionKey::BuildKeyValue (Control.h:176–188) — type, mod, button and
 * count packed 8 bits each into the 32-bit ActionKey ("more than enough"). */
export function controlActionKey(type, mod = 0, button = 0, count = 0) {
	return (
		((type & 0xff) | ((mod & 0xff) << 8) | ((button & 0xff) << 16) | ((count & 0xff) << 24)) >>> 0
	);
}

/** ACTION_DEFAULT (Control.h:47) — Click, no modifier, primary button, once. */
export const ACTION_DEFAULT_KEY = controlActionKey(ControlAction.Click, 0, GEM_MB.ACTION, 1);

/** The packed keys behind GUIClasses.py's sugar helpers (GUIClasses.py:269–282):
 * OnPress / OnRightPress / OnShiftPress / OnDoublePress. */
const packedActionSelectors = {
	[ControlAction.RightClick]: controlActionKey(ControlAction.Click, 0, GEM_MB.MENU, 1),
	[ControlAction.ShiftClick]: controlActionKey(
		ControlAction.Click,
		GEM_MOD.SHIFT,
		GEM_MB.ACTION,
		1,
	),
	[ControlAction.ControlClick]: controlActionKey(
		ControlAction.Click,
		GEM_MOD.CTRL,
		GEM_MB.ACTION,
		1,
	),
	[ControlAction.DoubleClick]: controlActionKey(ControlAction.Click, 0, GEM_MB.ACTION, 2),
};

/** Normalize a JS-facing action selector to the packed ActionKey. A bare
 * ControlAction.Click is the Python OnPress sugar (GUIClasses.py:269), so it maps
 * to ACTION_DEFAULT; other bare Action enums and the GUIClasses string aliases map
 * to ControlActionKey(type) via the C++ SetAction(handler, Action, button, mod,
 * count) overload (Control.cpp:34–39); values above one byte are already packed. */
function toActionKey(key) {
	if (typeof key === "number") {
		if (key > 0xff) return key >>> 0;
		return key === ControlAction.Click ? ACTION_DEFAULT_KEY : controlActionKey(key);
	}
	const packed = packedActionSelectors[key];
	if (packed !== undefined) return packed;
	Log(LogLevel.ERROR, "GUI", "Unknown control action selector {}", key);
	return ACTION_DEFAULT_KEY;
}

/**
 * Control::ControlDragOp (Control.h:83–116) — a drag that started on a Control.
 * The cursor sprite comes from the source control (Control::DragCursor), and the
 * destructor is the drop protocol: `srckey = Action::DragDropSource`,
 * `dstkey = Action::DragDropDest`, and **only when a destination accepted the
 * drag** ("only send actions for successful drags", Control.h:105) the source and
 * the destination run their actions. A refused or abandoned drag therefore fires
 * nothing at all; the source still hears about it through `~DragOp`, which the
 * derived body runs first by C++ destruction order and which `dispose()` mirrors
 * here by calling the base last.
 */
export class ControlDragOp extends DragOp {
	constructor(control) {
		// Control.h:84 — explicit ControlDragOp(Control* c) : DragOp(c, c->DragCursor())
		super(control, control.dragCursor());
	}

	/** Source / Destination (Control.h:91–97) — the typed accessors. */
	source() {
		return this.dragView;
	}
	destination() {
		return this.dropView;
	}

	/** ~ControlDragOp (Control.h:96–117). */
	dispose() {
		const src = this.source();
		const dst = this.destination();
		if (dst) {
			// Port addition (DRAGTWICE-1): a drop in the same sweep as the pick-up found nothing in the hand, and the
			// item was picked up after it.
			src?.pendingDrag?.();
			// Control.h:104–111 — the actions of a successful drag.
			if (src?.supportsAction?.(ControlAction.DragDropSource)) {
				src.performAction(ControlAction.DragDropSource);
			}
			if (dst.supportsAction?.(ControlAction.DragDropDest)) {
				dst.performAction(ControlAction.DragDropDest);
			}
		}
		super.dispose();
	}
}

/** Control (Control.cpp) — a View with a type, value, tooltip and action handlers. */
export class Control extends View {
	/** Control::ActionRepeatDelay (Control.cpp:24) — the held-button repeat interval
	 * (ms), used for the initial delay before switching to the control's own
	 * SetActionInterval delay. */
	static ActionRepeatDelay = 250;

	/** Control::MaxValueRange (Control.h:160, Control.cpp:24) — (0, value_t max). */
	static MaxValueRange = [0, INVALID_VALUE];

	constructor(frame) {
		super(frame);
		this.ControlType = ControlType.INVALID;
		this.value = INVALID_VALUE; // Control.h:218 — Value starts unset
		// Control.cpp:29 — ctor: SetValueRange(MaxValueRange)
		this.min = Control.MaxValueRange[0];
		this.max = Control.MaxValueRange[1];
		this.actions = new Map();
		this.varName = null; // Control.h:220 — VarName; null = unbound
		this.controlId = 0; // Control.h:121 — ControlID (the CHU-authored id)
		this.repeatDelay = 0; // Control.h:209 — 0 = act on release only
		this.actionTimer = null; // Control.h:211 — Timer* actionTimer
		this.pendingDrag = null; // the pick-up that waits for the next sweep of the timers
	}

	/** CreateScriptingRef (Control.cpp:351–354) — controls alias as ControlScriptingRef. */
	createScriptingRef(id, group) {
		return new ControlScriptingRef(this, id, group);
	}

	/** GetInsetFrame (GUIClasses.py:124–133): a frame inset by l/r/t/b, used for
	 * button selection borders. Defaults: r=l, t=l, b=t. */
	getInsetFrame(l = 0, r = l, t = l, b = t) {
		return new Region(l, b, this.frame.w - (l + r), this.frame.h - (b + t));
	}

	/** GetValue (Control.h:162). */
	getValue() {
		return this.value;
	}

	/** SetValue (Control.cpp:119–132) — verified, unit-tested (r1614-scrollbar-steps.test.js). */
	setValue(v) {
		const value = Math.max(this.min, Math.min(this.max, v));
		if (value !== this.value) {
			this.value = value;
			if (this.isDictBound()) this.updateDictValue();
			this.performAction(ControlAction.ValueChange);
			this.markDirty();
		}
		return this.value;
	}

	/** SetValueRange(ValueRange) (Control.cpp:134–141) — store the range, then
	 * `if (Value != INVALID_VALUE) return SetValue(Value);` (:137–139) re-clamps the current
	 * value; an unset (INVALID_VALUE) control stays unset and the call answers INVALID_VALUE
	 * (:140). The two-argument overload is :143–146 and only forwards here (TA28-6, r2118). */
	setValueRange(min, max = INVALID_VALUE) {
		this.min = min;
		this.max = max;
		if (this.value !== INVALID_VALUE) return this.setValue(this.value);
		return INVALID_VALUE;
	}

	/** GetValueRange (Control.h:163). */
	getValueRange() {
		return [this.min, this.max];
	}

	/** UpdateState (Control.h:135) — the virtual hook a bound GUI variable calls. */
	updateState(_sum) {
		this.markDirty();
	}

	/** UpdateStateForVar (Control.cpp:101–106) — only the bound variable matters. */
	updateStateForVar(varname, val) {
		if (this.varName === varname) this.updateState(val);
	}

	/**
	 * BindDictVariable (Control.cpp:179–199): blank the old name so SetValue does
	 * not write it, apply the optional range, set the value, then either mirror it
	 * into the dictionary (SET) or adopt the dictionary's current value.
	 */
	bindDictVariable(varName, val, valRange = null) {
		this.varName = null;
		// Control.cpp:179–183 — the range is reset to MaxValueRange on every
		// re-bind unless the caller explicitly passes first == INVALID_VALUE
		// (Control.h:169 default). A null valRange means the default.
		const range = valRange ?? Control.MaxValueRange;
		if (range[0] !== INVALID_VALUE) this.setValueRange(range[0], range[1]);
		this.setValue(val);
		this.varName = varName || null;
		if (this.getDictOp() === BitOp.SET) {
			this.updateDictValue();
			return;
		}
		const current = getGuiDictionary().get(this.varName);
		if (current !== undefined) this.updateStateForVar(this.varName, current);
	}

	/** IsDictBound (Control.cpp:202–205) — every control with a var name is bound. */
	isDictBound() {
		return this.varName !== null;
	}

	dictVariable() {
		return this.varName;
	}

	/** GetDictOp (Control.h:226) — SET unless a subclass combines bits. */
	getDictOp() {
		return BitOp.SET;
	}

	/** UpdateDictValue (Control.cpp:148–177): write the value under the bound name
	 * with the control's dict op (SET replaces, XOR/OR/AND combine), then refresh
	 * every control bound to that variable through the owning window. */
	updateDictValue() {
		if (!this.isDictBound()) return;
		const vars = getGuiDictionary();
		const op = this.getDictOp();
		let current = op === BitOp.SET ? INVALID_VALUE : 0;
		const lookup = vars.get(this.varName);
		if (lookup !== undefined) current = lookup;
		const newValue = setBits(current, this.value, op);
		if (newValue === null) {
			Log(LogLevel.ERROR, "GUI", "Control {}: unknown dict op {}", this.controlId, op);
			return;
		}
		vars.set(this.varName, newValue);
		if (this.window) this.window.redrawControls(this.varName);
		else this.updateStateForVar(this.varName, newValue);
	}

	/** SetAction / SetActionInterval / SupportsAction / PerformAction
	 * (Control.cpp:34–96) — every handler is keyed by the packed ActionKey. */
	setAction(key, handler) {
		const packed = toActionKey(key);
		if (handler) this.actions.set(packed, handler);
		else this.actions.delete(packed);
	}
	/** QueryText (Control.h:157) — virtual text query; the base is empty. */
	queryText() {
		return "";
	}

	/** SetActionInterval (Control.cpp:57–63) — retime the live timer to the new interval. */
	setActionInterval(interval) {
		this.repeatDelay = interval;
		if (this.actionTimer) this.actionTimer.setInterval(this.repeatDelay);
	}
	/** SupportsAction (Control.cpp:65–68) — is an action registered for this key. */
	supportsAction(key) {
		return this.actions.has(toActionKey(key));
	}
	/** PerformAction (Control.cpp:75–97) — the no-arg overload is the default key. */
	performAction(key = ACTION_DEFAULT_KEY) {
		if (this.isDisabled()) return false;
		const h = this.actions.get(toActionKey(key));
		if (!h) return false;
		// a ScrollView's ScrollBar has no window set, something we rely on elsewhere
		if (!this.window && this.ControlType !== ControlType.SCROLLBAR) {
			Log(
				LogLevel.WARNING,
				"Control",
				"Executing event handler for a control with no window. This most likely indicates a programming or scripting error.",
			);
		}
		// Responder::operator() (ViewInterfaces.h:57–64): the handler stays on the
		// responder stack for its whole duration, suppressing reentrant Focus.
		this.responderStack.push(h);
		try {
			h(this);
		} finally {
			this.responderStack.pop();
		}
		return true;
	}

	/** ClearActionTimer (Control.cpp:207–213) / StartActionTimer (Control.cpp:215–232). */
	clearActionTimer() {
		if (this.actionTimer) this.actionTimer.invalidate();
		this.actionTimer = null;
	}
	startActionTimer(action, delay = 0) {
		const handler = () => {
			// switch to the control's actual repeat interval after the initial delay
			this.setActionInterval(this.repeatDelay);
			if (this.isDictBound()) this.setValue(this.getValue());
			return action(this);
		};
		// always start with ActionRepeatDelay for a consistent first-fire delay
		this.actionTimer = setTimer(handler, delay || Control.ActionRepeatDelay);
	}

	/** FlagsChanged (Control.cpp:94–99) — disabling a control drops its timer. */
	flagsChanged(_oldFlags) {
		if (this.actionTimer && this.flags & ViewFlags.Disabled) this.clearActionTimer();
	}

	/** DragOperation (Control.cpp:234–252) — start a drag of this control.
	 * A control that is already repeating (its action timer runs, e.g. a held
	 * scrollbar) never drags. A control with a `DragDropCreate` handler runs it
	 * through a one-shot zero-delay timer: "we have to use a timer so that the
	 * dragop is set before the callback is called" — the window installs the
	 * operation it returns first, and the timer only fires on the next sweep
	 * (Interface.cpp:1031–1040), long after this call has returned. Every control
	 * hands out a ControlDragOp, even one with no handler at all. */
	dragOperation() {
		if (this.actionTimer) return null;
		if (this.supportsAction(ControlAction.DragDropCreate)) {
			const key = controlActionKey(ControlAction.DragDropCreate);
			const handler = this.actions.get(key);
			// core->SetTimer(h, 0, 0): repeats 0 = fire once (Timer.h:23, 51–64).
			Log(
				LogLevel.DEBUG,
				"GUI",
				"DragOperation: scheduling DragDropCreate on {}",
				this.varName ?? this.controlId,
			);
			// Port deviation (DRAGTWICE-1): upstream keeps the timer after it ran (Control.cpp:248). The next drag from
			// this control was then refused as if it were repeating (:236), and its release taken for a click.
			this.pendingDrag = () => {
				this.pendingDrag = null;
				this.clearActionTimer();
				handler(this);
			};
			this.actionTimer = setTimer(() => this.pendingDrag?.(), 0, 0);
		}
		return new ControlDragOp(this);
	}

	/** AcceptsDragOperation (Control.cpp:253–263) — "if 2 controls share the same
	 * VarName we assume they are swappable…": two controls bound to the same GUI
	 * variable accept each other's drags, everything else is refused. */
	acceptsDragOperation(dop) {
		if (dop instanceof ControlDragOp) {
			const source = dop.source();
			if (source === this) {
				// Upstream asserts here (Control.cpp:257); rule 12 wants the refusal
				// on the console instead (marked port addition).
				Log(LogLevel.WARNING, "Control", "DragOp targeted the source control {}", this.controlId);
				return false;
			}
			return this.varName === source.varName;
		}
		// View::AcceptsDragOperation (View.h:226) refuses anything that is not a
		// control drag.
		return false;
	}

	/** DragCursor (Control.cpp:265–270) — only the debug VIEWS overlay shows the
	 * swap cursor; an ordinary control drags with no cursor of its own, and the
	 * window then draws the standard one (Window::Cursor, Window.cpp:231–237). */
	dragCursor() {
		if (inDebugMode(DebugMode.VIEWS)) {
			return this.window?.manager?.services?.cursorAt?.(IE_CURSOR.IE_CURSOR_SWAP) ?? null;
		}
		return null;
	}

	/** TracksMouseDown (Control.h:141) — a control keeps the press only while its
	 * action (mouse-repeat) timer is running; that is exactly the state in which a
	 * release somewhere else still belongs to it (Window::DispatchMouseUp,
	 * Window.cpp:414). The drag law uses the same field: a repeating control never
	 * starts a drag (Control.cpp:235). */
	tracksMouseDown() {
		return Boolean(this.actionTimer);
	}

	/** OnMouseUp (Control.cpp:273–287) — keyed (Click, mod, button, repeats); a
	 * multiple-click without its own handler falls back to a single click. */
	onMouseUp(_point, event) {
		const key = controlActionKey(
			ControlAction.Click,
			event?.mod ?? 0,
			event?.button ?? 0,
			event?.repeats ?? 1,
		);
		if (this.supportsAction(key)) {
			this.performAction(key);
			this.clearActionTimer();
		} else if ((event?.repeats ?? 1) > 1) {
			// also try a single-click in case there is no doubleclick handler
			// and there is never a triple+ click handler
			this.onMouseUp(_point, { ...event, repeats: 1 });
		}
		return true; // always handled
	}

	/** OnMouseDown (Control.cpp:289–297) — a held key starts the repeat timer. */
	onMouseDown(_point, event) {
		const key = controlActionKey(
			ControlAction.Click,
			event?.mod ?? 0,
			event?.button ?? 0,
			event?.repeats ?? 1,
		);
		if (this.repeatDelay && this.supportsAction(key)) {
			this.startActionTimer(this.actions.get(key));
		}
		return true; // always handled
	}

	/** OnTouchDown / OnTouchUp / HandleTouchActionTimer (Control.cpp:308–349):
	 * a touch waits 500 ms, then switches the timer to the long-press timer which
	 * sends the GEM_MB_MENU click; a release before that converts through the
	 * base View one-finger mouse path (`Control.cpp:315–326`). */
	onTouchDown() {
		this.startActionTimer((control) => control.handleTouchActionTimer(), 500);
		return true; // always handled
	}
	onTouchUp(te, mod) {
		if (this.actionTimer) {
			// touch up before the timer triggered: send the touch down+up events
			this.clearActionTimer();
			View.prototype.onTouchDown.call(this, te, mod);
			View.prototype.onTouchUp.call(this, te, mod);
			return true;
		}
		return false; // touch was already handled as a long press
	}
	/** HandleTouchActionTimer (Control.cpp:337–349) — the long press as a MENU click. */
	handleTouchActionTimer() {
		this.clearActionTimer();
		const key = controlActionKey(ControlAction.Click, 0, GEM_MB.MENU, 1);
		this.performAction(key);
	}

	/** SetFocus / IsFocused (Control.cpp:114–121). */
	setFocus() {
		this.window?.setFocused(this);
		this.markDirty();
	}
	isFocused() {
		return this.window?.focusedView() === this;
	}

	/** OnMouseEnter / OnMouseLeave (Control.cpp:303–311) fire the screen-event actions. */
	onMouseEnter() {
		this.performAction(ControlAction.HoverBegin);
	}
	onMouseLeave() {
		this.performAction(ControlAction.HoverEnd);
	}

	/** OnKeyPress (Control.cpp:328–335) activates the default click action. */
	onKeyPress(key) {
		return key.keycode === GEM_KEY.RETURN && this.performAction();
	}
}
