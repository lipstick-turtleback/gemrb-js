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
import { ColorBlack } from "../RGBAColor.js";
import { BlitFlags } from "../Sprite2D.js";
import { EventType, GEM_KEY } from "./EventMgr.js";
import { ViewFlags } from "./View.js";
import { ModalShadow, Window, WindowFlags } from "./Window.js";

/** WindowManager (WindowManager.cpp) — the window stack (front = topmost). */
export class WindowManager {
	/** @param {{ getMouseScrollSpeed?: () => number, getScreenSize?: () => {w:number,h:number} }} [services] */
	constructor(services = {}) {
		this.services = services;
		this.windows = [];
		this.gameWin = null;
		this.trackingWin = null;
		// screen (WindowManager.cpp:53) — the upstream ctor seeds it from the
		// video device; this port's DI seam is services.getScreenSize, refreshed
		// from the draw video each frame (WindowManager.h:141 ScreenSize()).
		const seed = services.getScreenSize?.() ?? { w: 0, h: 0 };
		this.screen = new Region(0, 0, seed.w ?? 0, seed.h ?? 0);
		// FadeColor (WindowManager.h) — screen-wide fade tint drawn over the game
		// window when non-transparent (screen fade system; host sets it).
		this.fadeColor = ColorBlack;
	}

	/** ScreenSize (WindowManager.h:141) — Window::SetPosition anchors to this. */
	screenSize() {
		return { w: this.screen.w, h: this.screen.h };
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
			// Event positions stay in screen space; Window.hitTest converts once
			// (the Window.cpp:515 ConvertPointFromScreen step lives inside Window).
			if (win.isVisible() && win.hitTest(event.pos)) {
				if (win === this.gameWin) hitGameWindow = true;
				yield win;
			}
		}
		if (this.gameWin && !hitGameWindow) yield this.gameWin;
	}

	/** DrawWindows (WindowManager.cpp:624–712). Deviations (decisions.md
	 * 2026-11-23 "Window draw deviation"): windows draw directly on the screen
	 * video — no HUD/scale back buffers, no UseScaleBuffer path (GUI is never
	 * scaled), no modal buffer BLENDED composition (the modal is drawn over the
	 * shadow rect directly), and DrawWindowFrame (the "WINF*" ornate border
	 * sprites) is not ported yet, so the drawFrame flag is tracked but inert. */
	drawWindows(video) {
		// Keep the ScreenSize() seam aligned with the actual video device
		// (upstream screen is the video's size; our hosts resize freely).
		this.screen = new Region(0, 0, video.screenSize?.w ?? 0, video.screenSize?.h ?? 0);
		if (!this.windows.length) return;
		const screen = this.screen;

		if (this.gameWin?.isVisible()) {
			this.gameWin.draw(video);
			// fade in the screen (WindowManager.cpp:634–637)
			if ((this.fadeColor?.a ?? 0) > 0) {
				video.drawRect(screen, this.fadeColor, true, BlitFlags.BLENDED);
			}
		}
		// An invisible game window upstream pushes a cleared HUD buffer to fade
		// its stale buffer; a direct-draw port simply draws no world.

		const frontWin = this.windows[0];
		const modalWin = this.modalWindow();
		let drawFrame = false;

		// draw windows back-to-front so the front window lands last
		for (let i = this.windows.length - 1; i >= 0; --i) {
			const win = this.windows[i];
			if (!win.isVisible()) continue;
			if (win === modalWin) {
				// draw it later, over the modal shadow
				drawFrame ||= !(win.flags & WindowFlags.Borderless);
				continue;
			}
			// Note: occlusion is only checked against the front window, so
			// windows under other windows are still drawn (upstream comment).
			if (
				(frontWin.flags & (WindowFlags.AlphaChannel | ViewFlags.Invisible)) === 0 &&
				win !== frontWin &&
				win.needsDraw()
			) {
				const intersect = frontWin.frame.intersect(win.frame);
				if (intersect.w === win.frame.w && intersect.h === win.frame.h) {
					continue; // obscured!
				}
			}
			if (
				!drawFrame &&
				!(win.flags & WindowFlags.Borderless) &&
				(win.frame.w < screen.w || win.frame.h < screen.h)
			) {
				drawFrame = true;
			}
			win.draw(video);
		}

		if (modalWin) {
			if (modalWin.modalShadow !== ModalShadow.None) {
				let frameFlags = BlitFlags.NONE;
				if (modalWin.modalShadow === ModalShadow.Gray) frameFlags = BlitFlags.HALFTRANS;
				video.drawRect(screen, ColorBlack, true, frameFlags | BlitFlags.BLENDED);
			}
			// drawFrame → DrawWindowFrame(...) not ported (see deviation note).
			modalWin.draw(video);
		}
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
		// Screen-space event pos; Window::DispatchEvent converts once (Window.cpp:515).
		return window.dispatchEvent(event);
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
