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
import { Window, WindowFlags } from "./Window.js";

/** WindowManager (WindowManager.cpp) — the window stack (front = topmost). */
export class WindowManager {
	constructor() {
		this.windows = [];
		this.gameWin = null;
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

	/** CloseWindow (WindowManager.cpp) — drop from stack, clear modal. */
	closeWindow(win) {
		if (!win || win === this.gameWin) return;
		const idx = this.windows.indexOf(win);
		if (idx < 0) return;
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
		if (idx < 0) return false;
		this.windows.splice(idx, 1);
		if (front) this.windows.unshift(win);
		else this.windows.push(win);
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
