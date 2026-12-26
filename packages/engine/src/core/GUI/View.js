// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/View.cpp core/GUI/View.h
// Purpose: View implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { DebugMode, inDebugMode } from "@gemrb-js/formats/core/Debug.js";
import {
	IE_FONT_ALIGN_LEFT,
	IE_FONT_ALIGN_TOP,
	PrintColors,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { BitOp, setBits } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region, Size } from "@gemrb-js/formats/core/Region.js";
import {
	Color,
	ColorBlack,
	ColorBlue,
	ColorGreen,
	ColorRed,
	ColorWhite,
} from "@gemrb-js/formats/core/RGBAColor.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { trimString } from "@gemrb-js/formats/core/Strings/String.js";
import { ScriptEngine } from "../ScriptEngine.js";
import {
	ControllerButton,
	GEM_MOD,
	keyEventFromController,
	modState,
	mouseEventFromController,
	mouseEventFromTouch,
	setModState,
} from "./EventMgr.js";
import { ViewScriptingRef } from "./GUIScriptInterface.js";

/** AutoresizeFlags (View.h:42–54). */
export const AutoresizeFlags = Object.freeze({
	ResizeNone: 0,
	ResizeTop: 1 << 0,
	ResizeBottom: 1 << 1,
	ResizeVertical: (1 << 0) | (1 << 1),
	ResizeLeft: 1 << 3,
	ResizeRight: 1 << 4,
	ResizeHorizontal: (1 << 3) | (1 << 4),
	ResizeAll: (1 << 0) | (1 << 1) | (1 << 3) | (1 << 4),
	RESIZE_WIDTH: 1 << 27,
	RESIZE_HEIGHT: 1 << 26,
});

/** ViewFlags (View.h:61–65). */
export const ViewFlags = Object.freeze({
	Invisible: 1 << 30,
	Disabled: 1 << 29,
	IgnoreEvents: 1 << 28,
});

/** Counter backing RemoveScriptingRef's unique "__DEL__" tombstone ids
 * (View.cpp:914–918 — `static ScriptingId id = 0`). */
let removeScriptingId = 0;

/** View (View.cpp) — the base GUI element. */
/**
 * View::DragOp (View.h:219–229, View.cpp:20–28) — one in-progress drag.
 * `dragView` is the view the drag started on, `dropView` is the control that
 * accepted it (still null while the pointer is moving, and forever null when the
 * drag is refused), and `cursor` is the sprite drawn under the pointer instead of
 * the standard one (View::Cursor, View.cpp:57–60 / Window.cpp:231–237).
 *
 * Lifetime law: C++ keeps the operation in `Window::drag` (a `UniqueDragOp`), so
 * `drag = NULL` — which Window does after every release, and in SubviewRemoved —
 * runs `~DragOp` (View.cpp:25–28), which always tells the source that its drag
 * ended. JavaScript has no destructors, so the same law lives in `dispose()` and
 * every place that clears a drag calls it (see Window#endDrag); forgetting it
 * would leave the source holding a pressed state or a selection border.
 */
export class DragOp {
	constructor(dragView, cursor = null) {
		this.dragView = dragView; // View.h:221 — View* dragView
		this.dropView = null; // View.h:222 — View* dropView (null until accepted)
		this.cursor = cursor; // View.h:223 — Holder<Sprite2D> cursor
	}

	/** ~DragOp (View.cpp:26–29) — the source is always notified that the drag ended. */
	dispose() {
		this.dragView?.completeDragOperation?.(this);
	}
}

export class View {
	/** View (View.cpp:35–37) — a frame, no flags, no parent. */
	constructor(frame = new Region()) {
		const { x, y, w, h } = new Region(frame);
		const whole = Math.trunc; // ints, as in setFrameOrigin (FRACFRAME-1)
		this.frame = new Region(whole(x), whole(y), whole(w), whole(h));
		this.flags = 0;
		this.autoResizeFlags = AutoresizeFlags.ResizeNone;
		this.subViews = [];
		this.superView = null;
		this.window = null;
		// Responder::responderStack (ViewInterfaces.h:69, :91) — live response
		// callbacks, guarding reentrant Focus events.
		this.responderStack = [];
		this.eventProxy = null;
		this.background = null;
		this.backgroundColor = null;
		/** Port addition (DEADOPT-1): this one control is drawn gray while it is disabled, in every game. */
		this.greyWhenDisabled = false;
		this.tooltip = ""; // View.h:250–251
		// View.h `cursor` — the per-view override sprite. Named cursorSprite
		// because a JS `cursor` field would shadow the Cursor() accessor.
		this.cursorSprite = null;
		this.dirty = true;
		this.debuginfo = false; // View.h:160 — the debug VIEWS overlay of this view
		/** scriptingRefs (View.h:71) — aliases registered with the ScriptEngine. */
		this.scriptingRefs = [];
	}

	Frame() {
		return this.frame;
	}

	/** IsExecutingResponseHandler (ViewInterfaces.h:91). */
	isExecutingResponseHandler() {
		return this.responderStack.length > 0;
	}

	/** IsPerPixelScrollable (View.h:123): wheel deltas arrive in pixels, not steps. */
	isPerPixelScrollable() {
		return true;
	}
	Origin() {
		return this.frame.origin;
	}
	Dimensions() {
		return this.frame.size;
	}

	/** SetFlags (View.cpp) — SetBits + FlagsChanged + MarkDirty on change. */
	setFlags(argFlags, opcode) {
		const old = this.flags;
		const ret = setBits(this.flags, argFlags, opcode);
		this.flags = ret;
		if (this.flags !== old) {
			this.flagsChanged(old);
			this.markDirty();
			// View.cpp:643–648 — a focused view that can no longer lock focus
			// (e.g. disabled/hidden) drops the window's focus
			const win = this.window;
			if (
				win &&
				typeof win.focusedView === "function" &&
				win.focusedView() === this &&
				this.canLockFocus() === false
			) {
				win.setFocused(null);
			}
		}
		return this.flags !== old;
	}

	/** SetAutoResizeFlags (View.cpp:653–656). */
	setAutoResizeFlags(argFlags, opcode) {
		this.autoResizeFlags = setBits(this.autoResizeFlags, argFlags, opcode);
	}

	setVisible(vis) {
		this.setFlags(ViewFlags.Invisible, vis ? BitOp.NAND : BitOp.OR);
	}
	/** IsVisible (View.cpp:136–144) — invalid (non-positive) size OR the Invisible
	 * flag hides; a visible view still defers to its superView's visibility. */
	isVisible() {
		const visible = !(this.frame.size.isInvalid() || this.flags & ViewFlags.Invisible);
		if (this.superView && visible) return this.superView.isVisible();
		return visible;
	}
	setDisabled(disable) {
		this.setFlags(ViewFlags.Disabled, disable ? BitOp.OR : BitOp.NAND);
	}
	isDisabled() {
		return Boolean(this.flags & ViewFlags.Disabled);
	}
	/** IsReceivingEvents (View.cpp:153–159) — own flags plus the superview chain;
	 * a hidden/disabled/ignoring parent silences its subtree. */
	isReceivingEvents() {
		const getEvents = !(
			this.flags &
			(ViewFlags.IgnoreEvents | ViewFlags.Invisible | ViewFlags.Disabled)
		);
		if (this.superView && getEvents) return this.superView.isReceivingEvents();
		return getEvents;
	}

	/** CanLockFocus and CanUnlockFocus (View.h:218–219). */
	canLockFocus() {
		return !(this.flags & (ViewFlags.IgnoreEvents | ViewFlags.Disabled));
	}
	canUnlockFocus() {
		return true;
	}

	/** IsDisabledCursor (View.cpp:145–151) — only the debug VIEWS mode reports the
	 * disabled state to the cursor; every other build answers false. The mode lives
	 * in Debug.js as the DebugModes word the port does have (r1931: the earlier note
	 * that "the port has no DebugMode switch" was stale — that was the missing arm). */
	isDisabledCursor() {
		if (inDebugMode(DebugMode.VIEWS)) return this.isDisabled();
		return false;
	}

	/** GetEventProxy (View.cpp:62–65). */
	getEventProxy() {
		return this.eventProxy;
	}

	/** SetEventProxy (View.cpp:67–74) resolves to the last proxy. */
	setEventProxy(proxy) {
		// View.cpp:67–74 assigns even a self-proxy (no guard upstream)
		let target = proxy;
		while (target?.eventProxy) target = target.eventProxy;
		this.eventProxy = target;
	}

	/** KeyPress and KeyRelease (View.cpp:694–707) dispatch straight to the proxy or view. */
	keyPress(key, mod) {
		return (this.eventProxy ?? this).onKeyPress?.(key, mod) ?? false;
	}
	keyRelease(key, mod) {
		return (this.eventProxy ?? this).onKeyRelease?.(key, mod) ?? false;
	}

	/** HandleEvent (View.cpp:668–685): a proxy consumes the event; otherwise the
	 * On<Event> hook runs when the view takes events, and an unhandled event
	 * bubbles into the superview's entry point with the same (window-space)
	 * event — each view converts the position for its own handlers. */
	#enter(name, args, bubble) {
		if (this.eventProxy) {
			this.eventProxy[`on${name}`]?.(...args);
			return;
		}
		if ((this.flags & (ViewFlags.Disabled | ViewFlags.IgnoreEvents)) === 0) {
			const handled = this[`on${name}`]?.(...args) ?? false;
			if (!handled) bubble?.();
		}
	}

	/** Mouse entry points (View.cpp:729–747). Handlers receive a view-local
	 * point alongside the event, whose position stays in screen space. */
	/** MouseOver (View.cpp:730–732). */
	mouseOver(me) {
		this.#enter("MouseOver", this.#mouseArgs(me), () => this.superView?.mouseOver(me));
	}
	/** MouseDrag (View.cpp:734–737). */
	mouseDrag(me) {
		this.#enter("MouseDrag", this.#mouseArgs(me), () => this.superView?.mouseDrag(me));
	}
	/** MouseDown (View.cpp:739–742). */
	mouseDown(me, mod = 0) {
		this.#enter("MouseDown", this.#mouseArgs(me, mod), () => this.superView?.mouseDown(me, mod));
	}
	/** MouseUp (View.cpp:744–747). */
	mouseUp(me, mod = 0) {
		this.#enter("MouseUp", this.#mouseArgs(me, mod), () => this.superView?.mouseUp(me, mod));
	}
	#mouseArgs(me, mod = 0) {
		const point = me?.pos ? this.convertPointFromScreen(me.pos) : null;
		const event = me?.pos && me.mod === undefined ? { ...me, mod } : me;
		return [point, event];
	}

	/** Touch entry points (View.cpp:773–786). */
	touchDown(te, mod = 0) {
		this.#enter("TouchDown", [te, mod], () => this.superView?.touchDown(te, mod));
	}
	/** TouchUp (View.cpp:778–781). */
	touchUp(te, mod = 0) {
		this.#enter("TouchUp", [te, mod], () => this.superView?.touchUp(te, mod));
	}
	/** TouchGesture (View.cpp:783–786). */
	touchGesture(gesture) {
		this.#enter("TouchGesture", [gesture], () => this.superView?.touchGesture(gesture));
	}

	/** MouseWheelScroll (View.cpp:749–770): the platform multiplies wheel clicks by
	 * the scroll speed (SDL20Video.cpp:919–938); step scrollers divide it back out
	 * (never below one step per click). HandleEvent1 then gives the scaled delta to
	 * the proxy, or to OnMouseWheelScroll, bubbling to the superview when unhandled. */
	mouseWheelScroll(delta) {
		const receiver = this.eventProxy ?? this;
		let d = delta;
		if (!receiver.isPerPixelScrollable()) {
			const speed = Math.max(1, this.getWindow()?.manager?.services?.getMouseScrollSpeed?.() ?? 1);
			const scale = (v) =>
				v < 0
					? Math.min(Math.trunc(v / speed), -1)
					: v > 0
						? Math.max(Math.trunc(v / speed), 1)
						: 0;
			d = new Point(scale(delta.x), scale(delta.y));
		}
		this.#enter("MouseWheelScroll", [d], () => this.superView?.mouseWheelScroll(d));
	}

	/** Controller entry points (View.cpp:788–801). */
	controllerAxis(ce) {
		this.#enter("ControllerAxis", [ce], () => this.superView?.controllerAxis(ce));
	}
	/** ControllerButtonDown (View.cpp:793–796). */
	controllerButtonDown(ce) {
		this.#enter("ControllerButtonDown", [ce], () => this.superView?.controllerButtonDown(ce));
	}
	/** ControllerButtonUp (View.cpp:798–801). */
	controllerButtonUp(ce) {
		this.#enter("ControllerButtonUp", [ce], () => this.superView?.controllerButtonUp(ce));
	}

	/** OnTouchDown / OnTouchUp (View.cpp:803–820) — one finger acts as the left
	 * mouse button through the shared converter and keeps the touch modifiers. */
	onTouchDown(te, mod) {
		if (te.numFingers !== 1) return false;
		return this.onMouseDown?.(...this.#mouseArgs(mouseEventFromTouch(te, true), mod)) ?? false;
	}
	onTouchUp(te, mod) {
		if (te.numFingers !== 1) return false;
		return this.onMouseUp?.(...this.#mouseArgs(mouseEventFromTouch(te, false), mod)) ?? false;
	}

	/** OnTouchGesture (View.cpp:824–835) — one finger drags, two scroll. */
	onTouchGesture(gesture) {
		if (gesture.numFingers === 1) {
			const me = mouseEventFromTouch(gesture, true);
			// Port adapter: this one-argument drag path expects a view-local point.
			me.pos = this.convertPointFromScreen(me.pos);
			return this.onMouseDrag(me);
		}
		if (gesture.numFingers === 2) {
			return (
				this.onMouseWheelScroll?.(new Point(gesture.deltaX ?? 0, gesture.deltaY ?? 0)) ?? false
			);
		}
		return false;
	}

	/** OnControllerAxis (View.cpp:837–846) — a held mapped button drags, else hovers. */
	onControllerAxis(ce) {
		const me = mouseEventFromController(ce, true);
		me.pos = this.convertPointFromScreen(me.pos);
		if (me.buttonStates) return this.onMouseDrag(me);
		return this.onMouseOver?.(me) ?? false;
	}

	/** OnControllerButtonDown / Up (View.cpp:846–892): A/B/LEFTSTICK act as the
	 * mouse button, START toggles pause, GUIDE opens text input, RIGHTSTICK is
	 * the ALT modifier, and the DPad goes through the key path. The core-level
	 * (TogglePause / StartTextInput) calls go through the manager service seam. */
	onControllerButtonDown(ce) {
		const btn = ce.button;
		if (
			btn === ControllerButton.A ||
			btn === ControllerButton.B ||
			btn === ControllerButton.LEFTSTICK
		) {
			return this.onMouseDown?.(...this.#mouseArgs(mouseEventFromController(ce, true))) ?? false;
		}
		if (btn === ControllerButton.START) {
			const togglePause = this.window?.manager?.services?.togglePause;
			if (togglePause) togglePause();
			// core->TogglePause() always exists upstream (View.cpp:855); a missing seam is
			// logged (rule 12, audit-pause-2026-12-12 PAU-3).
			else
				Log(
					LogLevel.WARNING,
					"View",
					"controller START: no TogglePause seam on the window manager",
				);
			return true;
		}
		if (btn === ControllerButton.GUIDE) {
			this.window?.manager?.services?.startTextInput?.();
			return true;
		}
		if (btn === ControllerButton.RIGHTSTICK) {
			setModState(GEM_MOD.ALT, true);
			return true;
		}
		const ke = this.#localKeyEvent(keyEventFromController(ce));
		return this.onKeyPress?.(ke, 0) ?? false;
	}
	/** OnControllerButtonUp (View.cpp:875–892) — a pad button is a menu click. */
	onControllerButtonUp(ce) {
		const btn = ce.button;
		if (
			btn === ControllerButton.A ||
			btn === ControllerButton.B ||
			btn === ControllerButton.LEFTSTICK
		) {
			return this.onMouseUp?.(...this.#mouseArgs(mouseEventFromController(ce, false))) ?? false;
		}
		if (btn === ControllerButton.RIGHTSTICK) {
			setModState(GEM_MOD.ALT, false);
			return true;
		}
		const ke = this.#localKeyEvent(keyEventFromController(ce));
		return this.onKeyRelease?.(ke, 0) ?? false;
	}
	#localKeyEvent(ke) {
		return { ...ke, isScreen: false };
	}

	/** TextInput (View.cpp:702–708) — typed characters reach the proxy or view. */
	textInput(te) {
		(this.eventProxy ?? this).onTextInput?.(te);
	}

	/** DidFocus / DidUnFocus (View.h:221–222) — focus-change hooks. */
	didFocus() {}
	didUnFocus() {}
	/** View::OnMouseDrag (View.h:141) — the default drag handler keeps the
	 * mousedown tracking alive; subclasses override for drag behavior. */
	onMouseDrag(_me) {
		return this.tracksMouseDown();
	}

	/** TracksMouseDown (View.h:223). A tracking view receives mouse up outside its frame. */
	tracksMouseDown() {
		return false;
	}

	/** SetTooltip (View.cpp:658–662) — TrimString for proper vertical alignment. */
	setTooltip(string) {
		// SetTooltip (View.cpp:? / View.h:251) → `TrimString` over WHITESPACE_STRING
		// (`"\n\t\r "`, String.h:21–25): JS's `String.trim` also strips NBSP, VT, FF, EN QUAD and the
		// BOM, which upstream keeps (TT30-4, r2122 — unreachable from shipped TLK text, 0/207 198
		// entries, and from the 24 literal script calls, but a different string is a different law).
		this.tooltip = trimString(String(string ?? ""));
	}

	/** TooltipText (View.h:251) — the string WindowManager shows after its delay. */
	tooltipText() {
		return this.tooltip;
	}

	/** Cursor / SetCursor (View.h:254–254, View.cpp:57–60) — an optional per-view
	 * cursor sprite that overrides the standard one; the base returns it as-is. */
	cursor() {
		return this.cursorSprite;
	}
	setCursor(c) {
		this.cursorSprite = c;
	}

	/** DragOperation / AcceptsDragOperation / CompleteDragOperation
	 * (View.h:225–227) — the base view neither starts nor accepts a drag, so it
	 * hands out nothing, refuses everything and hears about nothing. Control
	 * overrides all three (Control.cpp:232–268). */
	dragOperation() {
		return null;
	}
	acceptsDragOperation(_dop) {
		return false;
	}
	completeDragOperation(_dop) {}

	/** MouseEnter / MouseLeave (View.cpp:719–736) fire the OnMouse* hooks; the live
	 * drag operation (null outside a drag) rides along so a hover can see what is
	 * being dragged over it. The debug VIEWS overlay marks the hovered view. */
	mouseEnter(event, drag = null) {
		if (inDebugMode(DebugMode.VIEWS)) this.debuginfo = true; // View.cpp:712–714
		this.onMouseEnter?.(event, drag);
	}
	mouseLeave(event, drag = null) {
		if (inDebugMode(DebugMode.VIEWS)) {
			this.debuginfo = false;
			this.markDirty(); // View.cpp:721–724
		}
		this.onMouseLeave?.(event, drag);
	}

	/** SetBackground (View.cpp:49–55). */
	setBackground(sprite, color = null) {
		this.background = sprite;
		if (color) this.backgroundColor = new Color(color.r, color.g, color.b, color.a);
		this.markDirty();
	}

	/** DrawBackground (View.cpp:204–235). The no-argument path upstream picks the
	 * view's drawing frame (window-local); callers inside View::Draw pass exactly
	 * that frame. */
	drawBackground(video, frame = this.drawingFrame()) {
		if (this.backgroundColor?.a > 0) video.drawRect(frame, this.backgroundColor, true);
		if (!this.background) return;
		const sprite = this.background;
		// Upstream BlitSprite(background, dp) carries BlitFlags::NONE (Video.h:151);
		// a missing flags argument would blend (or skip) the background — the ghost
		// trails this fixed were visible under scrolling text (deviation: we still
		// pass the drawing frame as the clip).
		video.blitSprite(
			sprite,
			new Point(frame.x + sprite.Frame.x, frame.y + sprite.Frame.y),
			frame,
			this.disabledBlit(),
		);
	}

	/** The blit flags of a control's own pictures (DEADOPT-1). */
	disabledBlit() {
		return this.greyWhenDisabled && this.isDisabled() ? BlitFlags.GREY : BlitFlags.NONE;
	}

	/** IsOpaque (View.cpp:491–498). */
	isOpaque() {
		return this.backgroundColor?.a === 255 || this.background?.hasTransparency() === false;
	}

	/** HitTest (View.cpp:500–515) — flags, local frame and background transparency. */
	hitTest(p) {
		if (this.flags & (ViewFlags.IgnoreEvents | ViewFlags.Invisible)) return false;
		const r = new Region(0, 0, this.frame.w, this.frame.h);
		if (!r.pointInside(p)) return false;
		if (!this.isOpaque() && this.background) {
			return !this.background.isPixelTransparent(p);
		}
		return true;
	}

	/** SubviewAt (View.cpp:517–532) — topmost (reverse order) hit, optionally recursive. */
	subviewAt(p, ignoreTransparency = false, recursive = false) {
		for (let i = this.subViews.length - 1; i >= 0; i--) {
			let v = this.subViews[i];
			const subP = v.convertPointFromSuper(p);
			if ((ignoreTransparency && v.frame.pointInside(p)) || v.hitTest(subP)) {
				if (recursive) {
					const subV = v.subviewAt(subP, ignoreTransparency, recursive);
					v = subV ?? v;
				}
				return v;
			}
		}
		return null;
	}

	/** AddSubviewInFrontOfView (View.cpp:394–429) — insert front right after back;
	 * without back, at the start of the list (behind every other subview). */
	addSubviewInFrontOfView(front, back = null) {
		if (!front) return;
		if (front.superView && front.superView !== this) front.superView.removeSubview(front);
		// already here, but may need to move the view (:407–410)
		const existing = this.subViews.indexOf(front);
		if (existing >= 0) this.subViews.splice(existing, 1);
		// View.cpp:398–404 — "being in front means coming after in the list"; with
		// no sibling the view goes to subViews.begin(), i.e. behind every other.
		let idx = 0;
		if (back) {
			const bi = this.subViews.indexOf(back);
			if (bi < 0) {
				Log(LogLevel.ERROR, "View", "AddSubviewInFrontOfView: sibling is not a subview");
			} else idx = bi + 1;
		}
		this.subViews.splice(idx, 0, front);
		front.superView = this;
		front.addedToView(this);
		front.markDirty();
		this.markDirty();
		// View.cpp:419–428 notifies every ancestor about a newly attached view.
		for (let ancestor = this; ancestor; ancestor = ancestor.superView) {
			ancestor.subviewAdded(front, this);
		}
	}

	/**
	 * ~View (View.cpp:35–47) — the destructor law: clear the scripting refs, unlink from the
	 * parent, and `delete` every subview so each child's own destructor runs. JavaScript has no
	 * destructors, so `dispose()` is that pass; the scripting half is already done at close time
	 * by `WindowManager.closeWindow` (a recorded deviation — several engines may share one
	 * process-wide alias registry), so this owns the unlink + cascade. A Button's half of the
	 * cascade is what unregisters its process-wide hotkey (`~Button`, Button.cpp:28–37).
	 */
	dispose() {
		if (this.superView) {
			const parent = this.superView;
			this.superView = null;
			const index = parent.subViews?.indexOf(this) ?? -1;
			if (index >= 0) parent.subViews.splice(index, 1);
		}
		const children = [...this.subViews];
		this.subViews.length = 0;
		for (const child of children) {
			child.superView = null;
			child.dispose?.();
		}
	}

	addSubview(v) {
		this.addSubviewInFrontOfView(v, null);
	}

	/** RemoveSubview (View.cpp:431–456). Upstream refuses a view that is not this
	 * view's child (`view->superView != this`) *before* touching the list, so a
	 * stale superView pointer cannot silently unlink a sibling; the refusal is
	 * logged (rule 12 — upstream returns NULL silently). */
	removeSubview(v) {
		if (!v || v.superView !== this) {
			if (v) {
				Log(
					LogLevel.WARNING,
					"View",
					"removeSubview: view's superView is not this view (sup {})",
					v.superView ? (v.superView.constructor?.name ?? "view") : "null",
				);
			}
			return null;
		}
		const i = this.subViews.indexOf(v);
		if (i < 0) {
			// superView points here but the list does not hold it — upstream only
			// asserts (View.cpp:443), which a release build turns into UB.
			Log(LogLevel.ERROR, "View", "removeSubview: child list does not hold the view");
			return null;
		}
		this.subViews.splice(i, 1);
		v.superView = null;
		v.removedFromView(this);
		this.markDirty();
		// View.cpp:446–455 delivers removals after unlinking the subtree.
		for (let ancestor = this; ancestor; ancestor = ancestor.superView) {
			ancestor.subviewRemoved(v, this);
		}
		return v;
	}

	/** RemoveFromSuperview (View.cpp:458–465) — ask the parent to drop this view. */
	removeFromSuperview() {
		return this.superView ? this.superView.removeSubview(this) : null;
	}

	/** ContainsView (View.cpp:534–553) — recursive membership, null refused. */
	/**
	 * ContainsView (View.cpp:534–553) — is `view` this view or one of its descendants?
	 * The two leading tests are the oracle's own order: a null view is refused before the
	 * identity test (:536–538), and a direct child matches before the recursion (:545–547),
	 * so asking about a child never descends into it. The port had neither, and answered
	 * correctly only because the recursion bottomed out (found-issues GUI-15).
	 */
	containsView(view) {
		if (view === null || view === undefined) return false; // :536–538
		if (this === view) return true; // :540–542
		for (const s of this.subViews) {
			if (s === view) return true; // :545–547
			if (s.containsView(view)) return true;
		}
		return false;
	}

	/** AddedToWindow (View.cpp:467–473), including descendants when reparented. */
	addedToWindow(window) {
		this.window = window;
		for (const child of this.subViews) child.addedToWindow(window);
	}

	/** AddedToView (View.cpp:475–484) — binding to a new parent re-binds the window
	 * (the parent itself is the window when it is a window root). */
	addedToView(view) {
		const newwin = view.getWindow();
		if (newwin !== this.window) this.addedToWindow(newwin);
	}

	/** RemovedFromView (View.cpp:486–489). */
	removedFromView(_view) {
		this.window = null;
	}

	/** GetWindow (View.cpp:555–563) — the owning window via the superview chain. */
	getWindow() {
		if (this.window) return this.window;
		return this.superView?.getWindow?.() ?? null;
	}

	subviewAdded(_view, _parent) {} // View.cpp:475–484 hook, base empty
	subviewRemoved(_view, _parent) {} // View.cpp:486–494 hook, base empty

	/** ConvertPointToSuper (View.cpp:310–313) — a child point plus the frame origin. */
	convertPointToSuper(p) {
		return new Point(p.x + this.frame.x, p.y + this.frame.y);
	}
	/** ConvertPointFromSuper (View.cpp:315–318) — the inverse. */
	convertPointFromSuper(p) {
		return new Point(p.x - this.frame.x, p.y - this.frame.y);
	}

	/** ConvertPointToWindow (View.cpp:320–327) / ConvertPointFromWindow (View.cpp:329–336):
	 * the chain ends at the null
	 * superView, so a Window root's coordinates stay window-local; upstream
	 * applies the window position at composition through the window's back
	 * buffer (Window::WillDraw → backBuffer->SetOrigin, Window.cpp:170–179). */
	convertPointToWindow(p) {
		if (this.superView) return this.superView.convertPointToWindow(this.convertPointToSuper(p));
		return new Point(p.x, p.y); // NULL superView is the window/screen origin
	}
	convertPointFromWindow(p) {
		if (this.superView) return this.convertPointFromSuper(this.superView.convertPointFromWindow(p));
		return new Point(p.x, p.y); // View.cpp:335 — NULL superView is the window origin
	}
	/** ConvertRegionToWindow (View.cpp:370–374) / ConvertRegionFromWindow (View.cpp:376–380). */
	convertRegionToWindow(r) {
		const origin = this.convertPointToWindow(r.origin);
		return new Region(origin.x, origin.y, r.w, r.h);
	}
	convertRegionFromWindow(r) {
		const origin = this.convertPointFromWindow(r.origin);
		return new Region(origin.x, origin.y, r.w, r.h);
	}
	/** ConvertRegionToScreen (View.cpp:382–386) / ConvertRegionFromScreen (View.cpp:388–392). */
	convertRegionToScreen(r) {
		const origin = this.convertPointToScreen(r.origin);
		return new Region(origin.x, origin.y, r.w, r.h);
	}
	convertRegionFromScreen(r) {
		const origin = this.convertPointFromScreen(r.origin);
		return new Region(origin.x, origin.y, r.w, r.h);
	}
	/** ConvertPointToScreen/FromScreen (View.cpp:338–356). Upstream walks the same
	 * superView chain as ToWindow/FromWindow, but applies ConvertPointToSuper at
	 * the root too — so a window's own frame origin (its screen position) lands in
	 * the result. ToWindow/FromWindow stop short of that (fixed for the back
	 * buffer, Window.cpp:170–179); aliasing the two pinned every screen point on
	 * an offset window to window-local coordinates. */
	convertPointToScreen(p) {
		const n = this.convertPointToSuper(p);
		return this.superView ? this.superView.convertPointToScreen(n) : n;
	}
	/** ConvertPointFromScreen (View.cpp:348–356) — the inverse, root frame included. */
	convertPointFromScreen(p) {
		const n = this.convertPointFromSuper(p);
		return this.superView ? this.superView.convertPointFromScreen(n) : n;
	}

	/** SetFrame (View.cpp:604–608) — upstream's two steps, in its order:
	 * SetFrameOrigin(r.origin) then SetFrameSize(r.size). Kept as two calls because
	 * each step has its own early-return and its own dirty rule. */
	setFrame(r) {
		this.setFrameOrigin(new Point(r.x, r.y));
		this.setFrameSize(new Size(r.w, r.h));
	}

	/** SetFrameOrigin (View.cpp:610–619) — an unchanged origin is a no-op (no
	 * MarkDirty, no OriginChanged); otherwise move, MarkDirty, then the
	 * OriginChanged hook. */
	setFrameOrigin(p) {
		// Upstream's Point holds ints. A fraction here made the picture under the pointer unreadable
		// (`getPixel` counts in whole rows), so a button at y 575.4 took no click (FRACFRAME-1).
		const [x, y] = [Math.trunc(p.x), Math.trunc(p.y)];
		if (this.frame.x === x && this.frame.y === y) return; // :612
		const oldP = new Point(this.frame.x, this.frame.y);
		this.frame = new Region(x, y, this.frame.w, this.frame.h); // :615
		this.markDirty(); // :617
		this.originChanged(oldP); // :618
	}

	/** SetFrameSize (View.cpp:621–632) — the early return compares upstream's raw
	 * (unclamped) size (:623), then the frame is clamped with std::max(0, …)
	 * (:626–627), ResizeSubviews runs — which ends with MarkDirty (:601), so any
	 * size change dirties the view even with no subviews — and the virtual
	 * SizeChanged hook fires (:631). */
	setFrameSize(s) {
		const oldSize = new Size(this.frame.w, this.frame.h);
		if (oldSize.equals(s)) return; // :623
		const [w, h] = [Math.max(0, Math.trunc(s.w)), Math.max(0, Math.trunc(s.h))]; // ints, as above
		this.frame = new Region(this.frame.x, this.frame.y, w, h); // :626–627
		this.resizeSubviews(oldSize); // :629 (ends with MarkDirty, :601)
		// View::SizeChanged (View.cpp:631): subclasses relayout content their
		// autoresize flags cannot express (SpanSelector, TextArea.cpp:78–95).
		this.sizeChanged(oldSize);
	}

	/** OriginChanged (View.h:116) — a virtual hook with no overrides anywhere in
	 * GemRB; kept so `setFrameOrigin` mirrors upstream's call order (rule 11). */
	originChanged(_oldP) {}

	/** SizeChanged (View.h — virtual) — fired by SetFrameSize after ResizeSubviews
	 * (View.cpp:631). The base does nothing; content-relaying views override it. */
	sizeChanged(_oldSize) {}

	/** ResizeSubviews (View.cpp) — autoresize horizontal + vertical. */
	resizeSubviews(oldSize) {
		const A = AutoresizeFlags;
		for (const sub of this.subViews) {
			const ar = sub.autoResizeFlags;
			if (ar === A.ResizeNone) continue;
			const f = new Region(sub.frame);
			const dx = this.frame.w - oldSize.w;
			if (ar & A.ResizeRight) {
				if (ar & A.ResizeLeft) f.w += dx;
				else f.x += dx;
			} else if (ar & A.ResizeLeft) {
				f.x += dx;
			}
			const dy = this.frame.h - oldSize.h;
			if (ar & A.ResizeBottom) {
				if (ar & A.ResizeTop) f.h += dy;
				else f.y += dy;
			} else if (ar & A.ResizeTop) {
				f.y += dy;
			}
			sub.setFrame(f);
		}
		// View.cpp:601 — ResizeSubviews marks the parent dirty itself, which is the
		// only repaint request when a caller assigns the frame directly instead of
		// going through SetFrame (ContentContainer::SizeChanged does exactly that,
		// TextContainer.cpp:580–585).
		this.markDirty();
	}

	markDirty(_rgn = null) {
		// View.cpp:79–85 — the region parameter exists upstream for future partial
		// redraws but is unused; any dirty region dirties the whole view. Deviation
		// (decisions.md r1102): the boolean flag replaces the DirtyAreas rectangle
		// list, so the rectangle-level bubble (DirtySuperViewRegions, View.cpp:162–
		// 185) is emulated by marking ancestors too — without it a removed subview's
		// stale pixels keep its window buffer smeared (the upstream "smearing"
		// comment, WindowManager.cpp:649–655).
		this.dirty = true;
		for (let ancestor = this.superView; ancestor; ancestor = ancestor.superView) {
			ancestor.dirty = true;
		}
	}

	/** ConvertRegionToSuper (View.cpp:358–362) / ConvertRegionFromSuper (View.cpp:364–368). */
	convertRegionToSuper(r) {
		const origin = this.convertPointToSuper(r.origin);
		return new Region(origin.x, origin.y, r.w, r.h);
	}
	convertRegionFromSuper(r) {
		const origin = this.convertPointFromSuper(r.origin);
		return new Region(origin.x, origin.y, r.w, r.h);
	}

	/** DirtySuperViewRegions (View.cpp:162–185) — the areas this view needs redrawn
	 * in its superview's coordinates. An opaque or invisible view covers the
	 * superview entirely (nothing to propagate); a dirty view reports its whole
	 * frame; otherwise the subviews' regions bubble up clipped to our frame. */
	dirtySuperViewRegions() {
		if (this.isOpaque() || !this.isVisible()) return [];
		if (this.needsDraw()) return [new Region(this.frame)];
		const regions = [];
		for (const subview of this.subViews) {
			for (const r of subview.dirtySuperViewRegions()) {
				regions.push(this.convertRegionToSuper(r).intersect(this.frame));
			}
		}
		return regions;
	}

	/** InvalidationRegion (View.cpp:245 — Draw passes ConvertRegionFromSuper(frame)).
	 * Window overrides it: its drawing happens inside its own back buffer, so the
	 * region is buffer-local (Window.cpp:170–179) — the port's window-local clip
	 * law (deviation, decisions.md). */
	invalidationRegion() {
		return this.convertRegionFromSuper(this.frame);
	}

	/** InvalidateSubviews (View.cpp:121–134) — mark every subview intersecting
	 * `rgn` (in our coordinates) dirty, recursively. Called when we repaint so the
	 * children are redrawn on top of our fresh background instead of leaving holes. */
	invalidateSubviews(rgn) {
		if (rgn.size.isInvalid()) return;
		for (const subview of this.subViews) {
			const r = rgn.intersect(subview.frame);
			if (!r.size.isInvalid()) {
				const local = subview.convertRegionFromSuper(r);
				subview.markDirty(local);
				subview.invalidateSubviews(local);
			}
		}
	}

	/** InvalidateDirtySubviewRegions (View.cpp:106–119) — a dirty subview forces the
	 * parent to repaint too (the boolean flag replaces the dirty-rect list, so a
	 * single dirty subview dirties the whole parent). */
	invalidateDirtySubviewRegions() {
		for (const subview of this.subViews) {
			if (subview.dirtySuperViewRegions().length) {
				this.markDirty();
				return;
			}
		}
	}

	/** IsAnimated (View.h:154) — continually drawing views override it
	 * (Button.cpp:338, GameControl.h:150, ScrollView.h:64). */
	isAnimated() {
		return false;
	}

	/** NeedsDraw (View.cpp:92–103): cull anything that can't be seen, then
	 * report dirty or animated. */
	needsDraw() {
		if (this.frame.size.isInvalid() || this.flags & ViewFlags.Invisible) return false;
		return this.dirty || this.isAnimated();
	}

	/** DrawingFrame (View.cpp:194–197) — the frame in window/screen coordinates. */
	drawingFrame() {
		const p = this.convertPointToWindow(new Point());
		return new Region(p.x, p.y, this.frame.w, this.frame.h);
	}

	/** HasBackground (View.cpp:199–202). */
	hasBackground() {
		return (this.backgroundColor?.a ?? 0) > 0 || Boolean(this.background);
	}

	/** DrawSubviews (View.cpp:187–191). */
	drawSubviews(video) {
		for (const subview of this.subViews) {
			subview.draw(video);
		}
	}

	/** WillDraw / DidDraw (View.h:121–121) — subclass notification hooks.
	 * ScrollView::ContentView clips here (ScrollView.cpp:72–91). */
	willDraw(video, drawFrame, clip) {}
	didDraw(video, drawFrame, clip) {}

	/** DrawSelf / DrawAfterSubviews (View.h:103–104) — subclass raster hooks. */
	drawSelf(video, drawFrame, clip) {}
	drawAfterSubviews(video, drawFrame, clip) {}

	/** Draw (View.cpp:237–308) — clip to the frame, draw if needed, recurse.
	 * Deviation (documented in decisions.md): the boolean dirty flag replaces the
	 * upstream DirtyAreas rectangle list, but the invalidation law is the upstream
	 * one — a repainting view dirties its intersecting subviews, and a dirty subview
	 * dirties its parent. video is threaded through as a parameter because the port
	 * has no global VideoDriver. */
	draw(video) {
		if (this.flags & ViewFlags.Invisible) return;

		const clip = video.screenClip;
		const drawFrame = this.drawingFrame();
		const intersect = clip.intersect(drawFrame);
		if (intersect.size.isInvalid()) return; // outside the window/screen

		// clip drawing to the view bounds, then restore after drawing
		video.setScreenClip(intersect);

		this.invalidateDirtySubviewRegions();
		const needsDraw = this.needsDraw(); // before willDraw, else an animation update gets missed (View.cpp:252 comment)
		// Notify subclasses that drawing is about to happen. WillDraw returns void upstream
		// (View.cpp:237–252), so there is no cancel protocol there; the `false` answer is a
		// marked rule-21 port extension used only by Window.willDraw, which returns false when
		// the platform refused to allocate the back buffer (Window.js, Window.cpp:170–179
		// assumes a VideoDriver that always succeeds). Without it the draw would land in the
		// wrong target and DidDraw would pop a buffer that was never pushed.
		if (this.willDraw(video, drawFrame, intersect) === false) {
			video.setScreenClip(clip);
			return false;
		}

		if (needsDraw) {
			this.invalidateSubviews(this.invalidationRegion());
			this.drawBackground(video);
			this.drawSelf(video, drawFrame, intersect);
		}

		// always call draw on subviews because they can be dirty without us
		this.drawSubviews(video);
		// overlays like when disabled
		if (needsDraw) {
			this.drawAfterSubviews(video, drawFrame, intersect);
		}
		this.didDraw(video, drawFrame, intersect);
		this.dirty = false;

		// View.cpp:271–305 — the DebugMode::VIEWS overlay: a coloured outline per view
		// and, with the hover/SHIFT/CTRL debug flags, its scripting identity as text.
		// r1680 W10-UIC-7: this whole block was missing, which also made the
		// `debuginfo` flag set by mouseEnter/mouseLeave dead state.
		if (inDebugMode(DebugMode.VIEWS)) this.#drawViewDebugOverlay(video);

		// restore the screen clip (View.cpp:306–308)
		video.setScreenClip(clip);
		return true;
	}

	/** The DebugMode::VIEWS overlay of View::Draw (View.cpp:271–305). Blue outside a
	 * window, red when this view needs a redraw, green otherwise; `debuginfo` (the
	 * hovered view, plus SHIFT outside a window and CTRL anywhere) turns the identity
	 * text on. The text font comes from the window manager's `getTextFont` seam
	 * (core->GetTextFont, Interface.cpp:1674–1677); a missing seam still draws the
	 * outline and logs the skipped text (rule 12 — upstream's globals are live). */
	#drawViewDebugOverlay(video) {
		const drawFrame = this.drawingFrame();
		const win = this.getWindow();
		if (win === null) {
			video.drawRect?.(drawFrame, ColorBlue, false); // :274
			this.debuginfo = modState(GEM_MOD.SHIFT); // :275
		} else if (this.needsDraw()) {
			video.drawRect?.(drawFrame, ColorRed, false); // :277
		} else {
			video.drawRect?.(drawFrame, ColorGreen, false); // :279
		}
		this.debuginfo = this.debuginfo || modState(GEM_MOD.CTRL); // :281
		if (!this.debuginfo) return;

		const ref = this.scriptingRefs[0] ?? null;
		if (!ref) return;
		const font = win?.manager?.services?.getTextFont?.() ?? null;
		if (!font) {
			Log(
				LogLevel.DEBUG,
				"View",
				"VIEWS debug text skipped: no text font seam (win {})",
				win ? "present" : "null",
			);
			return;
		}

		const id = ref.Id & 0xffffffff; // :288 — the control id is the lower 32 bits
		const typeName = this.constructor?.name ?? "View"; // typeid(*this).name()
		// fmt::format("id: {}  grp: {}  \nflgs: {}\ntype:{}") (View.cpp:290) — the first
		// break is a literal backslash-n in the C++ format string, the second a newline.
		const string = `id: ${id >>> 0}  grp: ${ref.scriptingGroup()}  \\nflgs: ${this.flags}\ntype:${typeName}`;
		const r = new Region(drawFrame);
		r.w = win ? win.frame.w - r.x : this.frame.w - r.x; // :293
		const metrics = { size: new Size(r.w, r.h), maxHeight: 0, maxWidth: 0, forceBreak: true };
		const size = font.stringSize?.(string, metrics) ?? new Size();
		r.h = size.h; // :296–297
		r.w = size.w;
		video.setScreenClip(null); // :298
		video.drawRect?.(r, ColorBlack, true); // :299
		font.print?.(
			r,
			string,
			IE_FONT_ALIGN_TOP | IE_FONT_ALIGN_LEFT,
			new PrintColors(ColorWhite, ColorBlack),
			video,
		); // :300
	}

	/** CreateScriptingRef (View.cpp:933–935) — the virtual the GUI side overrides. */
	createScriptingRef(id, group) {
		return new ViewScriptingRef(this, id, group);
	}

	/** AssignScriptingRef (View.cpp:937–946) — register with the ScriptEngine;
	 * a duplicate group+id refuses (ScriptEngine.cpp:13–27) and returns null. */
	assignScriptingRef(id, group) {
		const ref = this.createScriptingRef(id, group);
		if (ScriptEngine.registerScriptingRef(ref)) {
			this.scriptingRefs.push(ref);
			return ref;
		}
		// Upstream silently deletes the ref here; rule 12 makes the refusal visible.
		Log(LogLevel.WARNING, "GUI", "Alias {} {} refused: id already taken in that group", group, id);
		return null;
	}

	/** ReplaceScriptingRef (View.cpp:894–912) — unregister the old alias, then
	 * register the replacement under a new id+group. */
	replaceScriptingRef(old, id, group) {
		const it = this.scriptingRefs.indexOf(old);
		if (it >= 0) {
			// Upstream asserts the unregister; we log the failure instead.
			if (!ScriptEngine.unregisterScriptingRef(old)) {
				Log(LogLevel.WARNING, "GUI", "Alias {} {} was not registered", group, id);
			}
			const newref = this.createScriptingRef(id, group);
			if (ScriptEngine.registerScriptingRef(newref)) {
				this.scriptingRefs[it] = newref;
				return newref;
			}
			// The slot is dropped, like the C++ failure path (returns nullptr).
			this.scriptingRefs.splice(it, 1);
		}
		return null;
	}

	/** RemoveScriptingRef (View.cpp:914–918) — tombstone into "__DEL__" with a
	 * per-call counter id, exactly like the upstream static id. */
	removeScriptingRef(ref) {
		return this.replaceScriptingRef(ref, removeScriptingId++, "__DEL__");
	}

	/** ClearScriptingRefs (View.cpp:920–932). */
	clearScriptingRefs() {
		for (const ref of this.scriptingRefs) {
			if (!ScriptEngine.unregisterScriptingRef(ref)) {
				Log(LogLevel.WARNING, "GUI", "Alias {} was not registered", ref.scriptingGroup());
			}
		}
		this.scriptingRefs.length = 0;
	}

	/** GetScriptingRef (View.cpp:958–964) no-arg overload — the first alias. */
	firstScriptingRef() {
		return this.scriptingRefs[0] ?? null;
	}

	/** GetScriptingRef (View.cpp:958–967) — find our alias by id + group. */
	getScriptingRef(id, group) {
		return this.scriptingRefs.find((r) => r.Id === id && r.scriptingGroup() === group) ?? null;
	}

	/** FlagsChanged — subclass override hook. */
	flagsChanged(_oldFlags) {}
}
