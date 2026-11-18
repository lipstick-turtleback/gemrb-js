// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/Window.cpp core/GUI/Window.h
// Purpose: GUI window — flags (modal/destroy-on-close), focus, close dispatch.
// Readiness: partial (window core; upstream extends ScrollView — scroll layer follows)
// Priority: wave 7 (game-UI milestone)
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { View } from "./View.js";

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

	/** IsDraggable (Window.cpp) — modal windows are not draggable. */
	isDraggable() {
		return !(this.flags & WindowFlags.Modal);
	}

	/** Close (Window.cpp) — fire onclose, then destroy or order-back+hide. */
	close() {
		this.eventHandlers.get(WindowAction.Closed)?.(this);
		if (this.flags & WindowFlags.DestroyOnClose) {
			this.manager?.closeWindow?.(this);
		} else {
			this.manager?.orderBack?.(this);
			this.setVisible(false);
		}
	}
}
