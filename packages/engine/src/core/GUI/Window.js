// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/Window.cpp core/GUI/Window.h
// Purpose: Window implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { distance } from "../Geometry.js";
import { Point } from "../Region.js";
import { EventType } from "./EventMgr.js";
import { View } from "./View.js";

const MOUSE_DRAG_RADIUS = 10; // EventMgr.h:250

/** WindowFlags (Window.h). */
export const WindowFlags = Object.freeze({
	DestroyOnClose: 4,
	Modal: 16,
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
	Normal: 1,
	Light: 2,
	Heavy: 3,
});

/** Window (Window.cpp) — a top-level view managed by the WindowManager. */
export class Window extends View {
	constructor(frame, manager = null) {
		super(frame);
		this.manager = manager;
		this.windowId = 0;
		this.focused = null;
		this.modalShadow = ModalShadow.None;
		this.eventHandlers = new Map();
		this.trackingView = null;
		this.dragOrigin = null;
	}

	/** TrySetFocus / FocusedView (Window.cpp). */
	setFocused(view) {
		if (this.focused === view) return;
		const old = this.focused;
		this.focused = view;
		if (old) this.eventHandlers.get(WindowAction.LostFocus)?.(old);
		if (view) this.eventHandlers.get(WindowAction.GainedFocus)?.(view);
	}
	focusedView() {
		return this.focused;
	}

	setEventHandler(action, handler) {
		this.eventHandlers.set(action, handler);
	}

	/** Mouse subset of DispatchEvent (Window.cpp:361–419,540–611).
	 * Input positions are in window coordinates, as they are after ConvertPointFromScreen.
	 */
	dispatchEvent(event) {
		const { pos, type } = event;
		if (!pos || !this.isReceivingEvents() || this.isDisabled()) return false;
		if (this.trackingView && !this.containsView(this.trackingView)) this.cancelPointerTracking();
		const inside = this.frame.size.pointInside(pos);
		const target = inside ? this.subviewAt(pos, false, true) : null;
		const tracking = this.trackingView;
		switch (type) {
			case EventType.MouseDown:
				if (!inside) return false;
				this.cancelPointerTracking();
				if (target && !target.isDisabled()) {
					this.setFocused(target);
					this.#dispatchMouse(target, "onMouseDown", pos);
					this.trackingView = target;
					this.dragOrigin = new Point(pos.x, pos.y);
				}
				return true;
			case EventType.MouseMove:
				if (tracking && distance(this.dragOrigin, pos) > MOUSE_DRAG_RADIUS) {
					if (event.buttonStates) this.#dispatchMouse(tracking, "onMouseDrag", pos);
					else this.cancelPointerTracking();
				} else {
					this.#dispatchMouse(target, "onMouseOver", pos);
				}
				return inside || Boolean(tracking);
			case EventType.MouseUp:
				if (
					tracking?.tracksMouseDown() &&
					(!tracking.isReceivingEvents() || tracking.isDisabled())
				) {
					this.cancelPointerTracking();
					return true;
				}
				if (tracking && (tracking === target || tracking.tracksMouseDown())) {
					this.#dispatchMouse(tracking, "onMouseUp", pos);
				}
				this.trackingView = null;
				this.dragOrigin = null;
				return inside || Boolean(tracking);
			case EventType.MouseWheel:
				if (!inside) return false;
				this.#dispatchMouse(target, "onMouseWheelScroll", event.delta);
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
		// Reset a pressed control even if it became hidden or disabled after mouse down.
		if (tracking && origin) tracking.onMouseUp?.(tracking.convertPointFromWindow(origin));
	}

	/** View.cpp:662–684 lets unhandled events propagate to the parent. */
	#dispatchMouse(target, handler, point) {
		for (let view = target; view && view !== this; view = view.superView) {
			if (!view.isReceivingEvents() || view.isDisabled()) return;
			const argument =
				handler === "onMouseWheelScroll" ? point : view.convertPointFromWindow(point);
			if (view[handler]?.(argument)) return;
		}
	}

	/** IsDraggable (Window.cpp) — modal windows are not draggable. */
	isDraggable() {
		return !(this.flags & WindowFlags.Modal);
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
