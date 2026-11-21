// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/WindowManager.cpp core/GUI/WindowManager.h
// Purpose: WindowManager implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { BitOp } from "../globals.js";
import { Region } from "../Region.js";
import { EventType, GEM_KEY } from "./EventMgr.js";
import { ViewFlags } from "./View.js";
import { Window, WindowFlags } from "./Window.js";

/** WindowManager (WindowManager.cpp) — the window stack (front = topmost). */
export class WindowManager {
	/** @param {{ getMouseScrollSpeed?: () => number }} [services] core->GetMouseScrollSpeed */
	constructor(services = {}) {
		this.services = services;
		this.windows = [];
		this.gameWin = null;
		this.trackingWin = null;
	}

	/** MakeWindow (WindowManager.cpp) — new window at the back of the stack. */
	makeWindow(rgn = new Region(), scrollbarTemplate = null) {
		this.destroyClosedWindows();
		const win = new Window(rgn, this, scrollbarTemplate);
		this.windows.push(win);
		return win;
	}

	/** CreateWindow (WindowManager.cpp) — make + assign the scripting window id. */
	createWindow(windowId, rgn, scrollbarTemplate = null) {
		const win = this.makeWindow(rgn, scrollbarTemplate);
		win.windowId = windowId;
		return win;
	}

	/** IsOpenWindow (WindowManager.cpp). */
	isOpenWindow(win) {
		return this.windows.includes(win);
	}

	/** ModalWindow (WindowManager.cpp) — front window if modal. */
	modalWindow() {
		const fwin = this.windows[0];
		return fwin && fwin.flags & WindowFlags.Modal ? fwin : null;
	}

	/** GetFocusWindow (WindowManager.cpp:334–349). */
	getFocusWindow() {
		return (
			this.modalWindow() ?? this.windows.find((win) => win.isReceivingEvents()) ?? this.gameWin
		);
	}

	/** NextEventWindow (WindowManager.cpp:362–397). Mouse points are screen-relative at this layer. */
	*nextEventWindows(event) {
		const modal = this.modalWindow();
		if (modal) {
			yield modal;
			return;
		}
		if (!event.pos) {
			const focus = this.getFocusWindow();
			if (focus) yield focus;
			return;
		}
		let hitGameWindow = false;
		for (const win of this.windows) {
			if (win.isVisible() && win.hitTest(win.convertPointFromSuper(event.pos))) {
				if (win === this.gameWin) hitGameWindow = true;
				yield win;
			}
		}
		if (this.gameWin && !hitGameWindow) yield this.gameWin;
	}

	/** DispatchEvent (WindowManager.cpp:399–474), for mouse, key and redraw events. */
	dispatchEvent(event) {
		if (event.type === EventType.RedrawRequest) {
			this.markAllDirty();
			return true;
		}
		const tracking = this.trackingWin;
		if (event.type === EventType.MouseUp && !event.buttonStates) {
			if (!tracking) return false;
			this.trackingWin = null;
			if (tracking.isVisible() && !tracking.isDisabled()) this.#dispatchTo(tracking, event);
			else tracking.cancelPointerTracking();
			return false; // WindowManager.cpp:409–417 leaves the final release unconsumed.
		}
		if (event.pos && tracking) {
			if (event.buttonStates) {
				if (!tracking.isDisabled()) this.#dispatchTo(tracking, event);
				return true;
			}
			this.cancelPointerTracking();
		}

		const modal = this.modalWindow();
		for (const target of this.nextEventWindows(event)) {
			const handled = target.isDisabled() || this.#dispatchTo(target, event);
			if (!handled && !(event.pos && target === modal)) continue;
			if (event.type === EventType.MouseDown && target.isVisible() && this.isOpenWindow(target)) {
				this.trackingWin = target;
			} else if (
				event.type === EventType.KeyDown &&
				event.keycode === GEM_KEY.ESCAPE &&
				(target.flags & (ViewFlags.Disabled | ViewFlags.IgnoreEvents)) === ViewFlags.Disabled
			) {
				target.close();
			}
			return true;
		}
		return false;
	}

	#dispatchTo(window, event) {
		return window.dispatchEvent(
			event.pos ? { ...event, pos: window.convertPointFromSuper(event.pos) } : event,
		);
	}

	cancelPointerTracking() {
		const tracking = this.trackingWin;
		this.trackingWin = null;
		tracking?.cancelPointerTracking();
	}

	/** CloseWindow (WindowManager.cpp) — drop from stack, clear modal. */
	closeWindow(win) {
		if (!win || win === this.gameWin) return;
		const idx = this.windows.indexOf(win);
		if (idx < 0) return;
		if (win === this.trackingWin) this.cancelPointerTracking();
		if (win === this.modalWindow()) {
			win.setFlags(WindowFlags.Modal, BitOp.NAND);
		}
		this.windows.splice(idx, 1);
		win.manager = null;
	}

	/** OrderRelativeTo (WindowManager.cpp) — move win to front/back. */
	orderRelativeTo(win, win2, front) {
		if (!win || win === win2) return false;
		const idx = this.windows.indexOf(win);
		if (idx < 0 || !this.isOpenWindow(win2)) return false;
		const oldFront = this.windows[0];
		this.windows.splice(idx, 1);
		const targetIndex = this.windows.indexOf(win2) + (front ? 0 : 1);
		this.windows.splice(targetIndex, 0, win);
		if (oldFront !== this.windows[0] && this.trackingWin === (front ? win2 : win))
			this.cancelPointerTracking();
		return true;
	}

	/** OrderFront / OrderBack (WindowManager.cpp). */
	orderFront(win) {
		win.setVisible(true);
		return this.orderRelativeTo(win, this.windows[0], true);
	}
	orderBack(win) {
		return this.orderRelativeTo(win, this.windows[this.windows.length - 1], false);
	}

	/** FocusWindow (WindowManager.cpp) — modal guard + order front + focus. */
	focusWindow(win) {
		const modal = this.modalWindow();
		if (modal && win !== modal) {
			const mi = this.windows.indexOf(modal);
			const wi = this.windows.indexOf(win);
			if (wi < mi) return false; // behind the modal window
		}
		if (this.orderFront(win)) {
			win.setFocused(win.focusedView());
			return true;
		}
		return false;
	}

	/** PresentModalWindow (WindowManager.cpp). */
	presentModalWindow(win) {
		if (!this.isOpenWindow(win)) return false;
		this.orderFront(win);
		win.setDisabled(false);
		win.setFlags(WindowFlags.Modal, BitOp.OR);
		return true;
	}

	/** DestroyClosedWindows (WindowManager.cpp) — purge windows marked closed. */
	destroyClosedWindows() {
		this.windows = this.windows.filter((w) => !w.closed);
	}

	/** MarkAllDirty (WindowManager.cpp). */
	markAllDirty() {
		for (const w of this.windows) w.markDirty();
	}
}
