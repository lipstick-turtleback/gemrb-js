// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/Window.cpp core/GUI/Window.h
// Purpose: Window implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { distance } from "../Geometry.js";
import { BitOp } from "../globals.js";
import { LogLevel } from "../Logging/Logger.js";
import { log as Log } from "../Logging/Logging.js";
import { Point, Region } from "../Region.js";
import { ColorBlack } from "../RGBAColor.js";
import { BlitFlags } from "../Sprite2D.js";
import { BufferFormat } from "../Video/Video.js";
import { Control, ControlAction, INVALID_VALUE } from "./Control.js";
import { EventType, GEM_KEY, GEM_MB } from "./EventMgr.js";
import { getGuiDictionary, WindowScriptingRef } from "./GUIScriptInterface.js";
import { ScrollView } from "./ScrollView.js";
import { View, ViewFlags } from "./View.js";

const MOUSE_DRAG_RADIUS = 10; // EventMgr.h:250

/** WindowFlags (Window.h:57–64). */
export const WindowFlags = Object.freeze({
	Draggable: 1,
	Borderless: 2,
	DestroyOnClose: 4,
	AlphaChannel: 8,
	Modal: 16,
	NoSounds: 32,
});

/** Window::WindowPosition (Window.h:38–44) — the WINDOW_* constants the GUI
 * scripts pass to LoadWindow; identical values to GUIScripts GUIDefines.py
 * WINDOW_TOP/BOTTOM/VCENTER/LEFT/RIGHT/HCENTER. */
export const WindowPosition = Object.freeze({
	Top: 1,
	Bottom: 2,
	Vmid: 3, // top + bottom = vmid
	Left: 4,
	Right: 8,
	Hmid: 12, // left + right = hmid
});

/** Window::Action (Window.h). */
export const WindowAction = Object.freeze({
	Closed: 0,
	GainedFocus: 1,
	LostFocus: 2,
});

/** ModalShadow (Window.h). */
export const ModalShadow = Object.freeze({
	None: 0,
	Gray: 1,
	Black: 2,
});

/** Window (Window.cpp:18–29) is a top-level ScrollView managed by WindowManager. */
export class Window extends ScrollView {
	constructor(frame, manager = null, scrollbarTemplate = null) {
		super(frame);
		this.manager = manager;
		this.windowId = 0;
		this.focused = null;
		this.modalShadow = ModalShadow.None;
		this.eventHandlers = new Map();
		this.hotKeys = new Map();
		this.trackingView = null;
		this.hoverView = null; // Window.h hoverView — the view under the pointer
		this.dragOrigin = null;
		this.itemDragSource = null;
		this.controls = new Set();
		this.backBuffer = null; // Window.h:164 — persistent window-local raster
		this.scale = 100; // Window.h: scale percent (GUI never scales in this port)
		this.scaleBuffer = null;
		this.video = null; // port seam: the Video that owns backBuffer (no global driver)
		this.setFlags(WindowFlags.DestroyOnClose, BitOp.OR);
		this.addedToWindow(this);
		this.scrollbarTemplate = scrollbarTemplate;
		if (scrollbarTemplate) this.setVScroll(null);
	}

	/** CreateScriptingRef (Window.cpp:707–710) — windows alias as WindowScriptingRef. */
	createScriptingRef(id, group) {
		return new WindowScriptingRef(this, id, group);
	}

	/** Window::IsReceivingEvents (Window.cpp:257–260) — a window ignores the
	 * IgnoreEvents flag for itself (only Disabled counts); the flag keeps it out
	 * of WindowManager::GetFocusWindow while its controls still get mouse events
	 * (NextEventWindow only asks IsVisible) and its controls' superview checks
	 * resolve through this override (View.cpp:153–159). */
	isReceivingEvents() {
		return !this.isDisabled();
	}

	/**
	 * SetPosition (Window.cpp:262–280): start at the screen's top-left, then
	 * Hmid/Right (then Vmid/Bottom) shift the frame onto the screen edge or
	 * middle using integer halves (C++ int division). Left/Top need no test —
	 * the frame already sits at (0,0). Loaded via WindowManager::LoadWindow
	 * (WindowManager.cpp:87–100), which calls this right after the CHU load.
	 */
	setPosition(pos) {
		const screen = this.manager?.screenSize?.() ?? { w: 0, h: 0 };
		const newFrame = new Region(new Point(0, 0), this.frame.size);
		// adjust horizontal
		if ((pos & WindowPosition.Hmid) === WindowPosition.Hmid) {
			newFrame.x = Math.trunc(screen.w / 2) - Math.trunc(newFrame.w / 2);
		} else if (pos & WindowPosition.Right) {
			newFrame.x = screen.w - newFrame.w;
		}
		// adjust vertical
		if ((pos & WindowPosition.Vmid) === WindowPosition.Vmid) {
			newFrame.y = Math.trunc(screen.h / 2) - Math.trunc(newFrame.h / 2);
		} else if (pos & WindowPosition.Bottom) {
			newFrame.y = screen.h - newFrame.h;
		}
		this.setFrame(newFrame);
	}

	/** RecreateBuffer (Window.cpp:130–148). Port seam: upstream creates the buffer
	 * in the ctor through the global VideoDriver; here the buffer comes from the
	 * Video threaded into Draw, created lazily on the first WillDraw. */
	recreateBuffer() {
		if (!this.video) return; // created on first draw (no global video driver)
		const fmt =
			this.flags & WindowFlags.AlphaChannel ? BufferFormat.DISPLAY_ALPHA : BufferFormat.DISPLAY;
		this.backBuffer = this.video.createBuffer(
			new Region(this.frame.x, this.frame.y, this.frame.w, this.frame.h),
			fmt,
		);
		if (!this.backBuffer) {
			Log(LogLevel.ERROR, "GUI", "Window {}: back buffer allocation failed", this.windowId);
			return;
		}
		// the entire window must be invalidated, because the new buffer is blank
		this.markDirty();
	}

	/** SizeChanged (Window.cpp:114–117). */
	setFrame(r) {
		const oldW = this.frame.w;
		const oldH = this.frame.h;
		super.setFrame(r);
		if (oldW !== this.frame.w || oldH !== this.frame.h) this.recreateBuffer();
	}

	/** FlagsChanged (Window.cpp:119–128) — toggling AlphaChannel switches the
	 * back buffer's format, so it is recreated. */
	flagsChanged(oldFlags) {
		super.flagsChanged(oldFlags);
		if ((this.flags & WindowFlags.AlphaChannel) !== (oldFlags & WindowFlags.AlphaChannel))
			this.recreateBuffer();
	}

	/** WillDraw (Window.cpp:170–179): the back buffer takes the window's screen
	 * origin and becomes the drawing target — view coordinates stay window-local. */
	willDraw(video) {
		this.video = video;
		if (!this.backBuffer) this.recreateBuffer();
		if (!this.backBuffer) return;
		this.backBuffer.setOrigin(this.frame.origin);
		video.pushDrawingBuffer(this.backBuffer);
	}

	/** DrawWithoutComposition (Window.cpp:150–156) — draw, then hand the window's
	 * buffer back for the manager's explicit composite (the modal path). */
	drawWithoutComposition(video) {
		this.draw(video);
		video.popDrawingBuffer();
		return this.backBuffer;
	}

	/** DrawAfterSubviews (Window.cpp:158–168) — a disabled window is darkened
	 * with a half-transparent black rect over the whole (buffer-local) window. */
	drawAfterSubviews(video) {
		if (this.isDisabled()) {
			video.drawRect(
				new Region(0, 0, this.frame.w, this.frame.h),
				ColorBlack,
				true,
				BlitFlags.HALFTRANS | BlitFlags.BLENDED,
			);
		}
	}

	/** TrySetFocus / FocusedView (Window.cpp:293–314). */
	setFocused(view) {
		if (
			this.focused === view ||
			view?.canLockFocus?.() === false ||
			this.focused?.canUnlockFocus?.() === false
		) {
			return this.focused;
		}
		return this.#changeFocus(view);
	}

	#changeFocus(view) {
		const old = this.focused;
		this.focused = view;
		// TrySetFocus (Window.cpp:293–314) — the views see the transition first.
		old?.didUnFocus?.();
		view?.didFocus?.();
		if (old) this.eventHandlers.get(WindowAction.LostFocus)?.(old);
		if (view) this.eventHandlers.get(WindowAction.GainedFocus)?.(view);
		return this.focused;
	}
	focusedView() {
		return this.focused;
	}

	setEventHandler(action, handler) {
		this.eventHandlers.set(action, handler);
	}

	/** SubviewAdded and SubviewRemoved (Window.cpp:79–119). */
	subviewAdded(view) {
		// ScrollView attaches its private content view during base construction.
		if (view === this.contentView) return;
		this.#trackControls(view, true);
		if (!this.focused && view.isVisible()) this.setFocused(view);
	}

	subviewRemoved(view, parent = null) {
		this.#trackControls(view, false);
		if (view.containsView(this.trackingView)) this.cancelPointerTracking();
		// Window.cpp:104–108 — a removed subtree hands the hover to its former parent.
		if (view.containsView(this.hoverView)) this.hoverView = parent;
		if (this.focused && view.containsView(this.focused)) {
			this.#changeFocus(null);
			for (const control of this.controls) {
				if (control.isVisible() && this.setFocused(control) === control) break;
			}
		}
	}

	#trackControls(view, added) {
		if (view instanceof Control) {
			if (added) this.controls.add(view);
			else this.controls.delete(view);
		}
		for (const child of view.subViews) this.#trackControls(child, added);
	}

	/** RedrawControls (Window.cpp:284–291) — a variable changed: every control
	 * bound to that name refreshes from the dictionary's current value. */
	redrawControls(varname) {
		const val = getGuiDictionary().get(varname) ?? INVALID_VALUE;
		for (const control of this.controls) control.updateStateForVar(varname, val);
	}

	/** CHU control-ID lookup, including controls reparented into a TextArea. */
	getControl(id) {
		if (id == null) return null;
		let match = null;
		for (const control of this.controls) {
			if (control.controlId === id) match = control;
		}
		return match;
	}

	/** HitTest (Window.cpp:326–339) lets visible controls cover transparent window art.
	 * Takes a screen point (event-space); the window converts once, then the chain
	 * (View.js screen-absolute terminus) yields control-local points. */
	hitTest(point) {
		if (super.hitTest(this.convertPointFromWindow(point))) return true;
		for (const control of this.controls) {
			if (
				control.isVisible() &&
				View.prototype.hitTest.call(control, control.convertPointFromWindow(point))
			)
				return true;
		}
		return false;
	}

	/** RegisterHotKeyCallback / UnRegisterHotKeyCallback (Window.cpp:629–654). */
	registerHotKeyCallback(callback, key) {
		if (key < 0x20) return false;
		this.hotKeys.set(key, callback);
		return true;
	}
	unRegisterHotKeyCallback(callback, key) {
		if (this.hotKeys.get(key) !== callback) return false;
		return this.hotKeys.delete(key);
	}

	/** DispatchKey (Window.cpp:463–483) checks window hotkeys, focus and the window. */
	dispatchKey(event) {
		if (this.hotKeys.has(event.keycode)) return this.hotKeys.get(event.keycode)(event);
		const focus = this.focused;
		const down = event.type === EventType.KeyDown;
		if (focus && focus !== this) {
			if (!this.containsView(focus) || !focus.isReceivingEvents() || !focus.canLockFocus()) {
				this.setFocused(null);
			} else if (down ? focus.keyPress(event, event.mod) : focus.keyRelease(event, event.mod)) {
				return true;
			}
		}
		return down
			? this.onKeyPress(event, event.mod)
			: (this.onKeyRelease?.(event, event.mod) ?? false);
	}

	/** OnKeyPress (Window.cpp:673–695) handles Escape, root scrolling and the proxy. */
	onKeyPress(key, mod = 0) {
		if (key.keycode === GEM_KEY.ESCAPE && mod === 0) {
			this.close();
			return true;
		}
		if (super.onKeyPress(key, mod)) return true;
		return this.eventProxy ? this.keyPress(key, mod) : false;
	}

	/** TooltipText (Window.cpp:226–231) — the hovered control's text, else the
	 * window's own tooltip (ScrollView forwards to View). */
	tooltipText() {
		if (this.hoverView) return this.hoverView.tooltipText();
		return super.tooltipText();
	}

	/** Window::OnMouseLeave (Window.cpp:668–671) — DispatchMouseMotion(NULL). */
	onMouseLeave(event) {
		if (this.hoverView) this.hoverView.mouseLeave(event);
		this.hoverView = null;
	}

	/** Mouse subset of DispatchEvent (Window.cpp:361–419,540–611).
	 * Input positions are in screen coordinates; like Window.cpp:515 we convert
	 * once to window-local for the bounds check and subview hit test, while
	 * control handlers get view-local points via convertPointFromWindow.
	 */
	dispatchEvent(event) {
		const { pos, type } = event;
		// DispatchEvent (Window.cpp:489–491) — typed text goes to the focused view.
		if (type === EventType.TextInput) {
			if (this.focused) this.focused.textInput(event);
			return true;
		}
		if (!this.isReceivingEvents() || this.isDisabled()) return false;
		if (type === EventType.KeyDown || type === EventType.KeyUp) return this.dispatchKey(event);
		if (!pos) return false;
		if (this.trackingView && !this.containsView(this.trackingView)) this.cancelPointerTracking();
		const inside = this.frame.pointInside(pos);
		const target = inside ? this.subviewAt(this.convertPointFromWindow(pos), false, true) : null;
		const tracking = this.trackingView;
		switch (type) {
			case EventType.MouseDown:
				if (!inside) return false;
				this.cancelPointerTracking();
				// DispatchMouseDown (Window.cpp:392–394): only a window that takes
				// events raises itself; the HUD panes stay behind (IgnoreEvents).
				if (event.button === GEM_MB.ACTION && (this.flags & ViewFlags.IgnoreEvents) === 0)
					this.manager?.focusWindow?.(this);
				if (target && !target.isDisabled()) {
					this.setFocused(target);
					this.#dispatchMouse(target, "onMouseDown", pos, event);
					this.trackingView = target;
					this.dragOrigin = new Point(pos.x, pos.y);
				}
				return true;
			case EventType.MouseMove:
				// DispatchMouseMotion (Window.cpp:361–386): leave/enter fire around
				// the move; hoverView follows the target even during drags.
				if (this.hoverView && target !== this.hoverView) this.hoverView.mouseLeave(event);
				if (target && target !== this.hoverView) target.mouseEnter(event);
				if (tracking && distance(this.dragOrigin, pos) > MOUSE_DRAG_RADIUS) {
					if (!event.buttonStates) {
						this.cancelPointerTracking();
					} else {
						this.#dispatchMouse(tracking, "onMouseDrag", pos, event);
						// DispatchMouseMotion / DispatchMouseUp (Window.cpp:361–419), item drag slice.
						if (
							event.buttonStates === GEM_MB.ACTION &&
							!event.mod &&
							!this.itemDragSource &&
							!this.manager?.services?.getDraggedItem?.() &&
							tracking.supportsAction?.(ControlAction.DragDropCreate)
						) {
							this.itemDragSource = tracking;
							tracking.performAction(ControlAction.DragDropCreate);
						}
					}
				} else {
					this.#dispatchMouse(target, "onMouseOver", pos);
				}
				this.hoverView = target;
				return inside || Boolean(tracking);
			case EventType.MouseUp:
				if (this.itemDragSource) {
					const source = this.itemDragSource;
					this.cancelPointerTracking();
					if (target !== source && this.manager?.services?.getDraggedItem?.()) {
						target?.performAction?.(ControlAction.DragDropDest);
					}
					return true;
				}
				if (
					tracking &&
					(!tracking.isReceivingEvents() ||
						tracking.isDisabled() ||
						(tracking !== target && !tracking.tracksMouseDown()))
				) {
					this.cancelPointerTracking();
				} else {
					this.trackingView = null;
					this.dragOrigin = null;
					this.#dispatchMouse(tracking, "onMouseUp", pos, event);
				}
				return inside || Boolean(tracking);
			case EventType.MouseScroll:
				if (!inside) return false;
				// Window.cpp:557–567 retargets a missing or disabled target to the window.
				this.#mouseWheelScroll(target && !target.isDisabled() ? target : this, event.delta);
				return true;
			default:
				return false;
		}
	}

	/** The DOM host may lose pointer capture or hide this window before a release. */
	cancelPointerTracking() {
		const tracking = this.trackingView;
		const origin = this.dragOrigin;
		this.trackingView = null;
		this.dragOrigin = null;
		this.itemDragSource = null;
		// Reset a pressed control even if it became hidden or disabled after mouse down.
		if (tracking?.onMouseCancel) tracking.onMouseCancel();
		else if (tracking && origin) tracking.onMouseUp?.(tracking.convertPointFromWindow(origin));
	}

	/** HandleEvent (View.cpp:673–684) lets unhandled events propagate to the parent. */
	#dispatchMouse(target, handler, point, event) {
		for (let view = target; view; view = view.superView) {
			if (!view.isReceivingEvents() || view.isDisabled()) return;
			if (view[handler]?.(view.convertPointFromWindow(point), event)) return;
		}
	}

	/**
	 * MouseWheelScroll (View.cpp:749–770). The platform multiplies wheel clicks by
	 * the scroll speed (SDL20Video.cpp:919–938); step scrollers divide it back out.
	 * The scaled delta goes to the proxy, or bubbles to the parent when unhandled.
	 */
	#mouseWheelScroll(view, rawDelta) {
		const receiver = view.eventProxy ?? view;
		let delta = rawDelta;
		if (!receiver.isPerPixelScrollable()) {
			const speed = Math.max(1, this.manager?.services?.getMouseScrollSpeed?.() ?? 1);
			const scale = (value) =>
				value < 0
					? Math.min(Math.trunc(value / speed), -1)
					: value > 0
						? Math.max(Math.trunc(value / speed), 1)
						: 0;
			delta = new Point(scale(delta.x), scale(delta.y));
		}
		if (view.eventProxy) {
			view.eventProxy.onMouseWheelScroll?.(delta);
			return;
		}
		if (!view.isReceivingEvents() || view.isDisabled()) return;
		if (!view.onMouseWheelScroll?.(delta) && view.superView)
			this.#mouseWheelScroll(view.superView, delta);
	}

	/** IsDraggable (Window.cpp) — modal windows are not draggable. */
	isDraggable() {
		return !(this.flags & WindowFlags.Modal);
	}

	/** DisplayModal (Window.cpp:73–77). */
	displayModal(shadow = ModalShadow.None) {
		this.modalShadow = shadow;
		return this.manager?.presentModalWindow(this) ?? false;
	}

	/** Close (Window.cpp) — fire onclose, then destroy or order-back+hide. */
	close() {
		this.cancelPointerTracking();
		this.eventHandlers.get(WindowAction.Closed)?.(this);
		if (this.flags & WindowFlags.DestroyOnClose) {
			this.manager?.closeWindow?.(this);
		} else {
			this.manager?.orderBack?.(this);
			this.setVisible(false);
		}
	}
}
