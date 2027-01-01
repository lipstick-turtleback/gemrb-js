// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/Window.cpp core/GUI/Window.h
// Purpose: Window implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { DebugMode, inDebugMode } from "@gemrb-js/formats/core/Debug.js";
import { distance } from "@gemrb-js/formats/core/Geometry.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { ColorBlack, ColorBlue, ColorRed, ColorWhite } from "@gemrb-js/formats/core/RGBAColor.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { getGame, hasCurrentArea } from "../Interface.js";
import { BufferFormat } from "../Video/Video.js";
import { Control, ControlType, INVALID_VALUE } from "./Control.js";
import {
	ControllerButton,
	EventType,
	mousePos as eventMgrMousePos,
	GEM_KEY,
	GEM_MB,
	GEM_MOD,
	MOUSE_DRAG_RADIUS,
	modState,
	mouseButtonState,
} from "./EventMgr.js";
import { getControlRef, getGuiDictionary, WindowScriptingRef } from "./GUIScriptInterface.js";
import { ScrollView } from "./ScrollView.js";
import { View, ViewFlags } from "./View.js";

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
	Centered: 15, // PosCentered = PosVmid | PosHmid (Window.h)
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

/** How far beside a list its bar may stand for the wheel to find it: four columns of slots (WHEELLIST-1). */
const WHEEL_REACH = 250;

/** Window (Window.cpp:18–29) is a top-level ScrollView managed by WindowManager. */
export class Window extends ScrollView {
	#responderStack = [];

	constructor(frame, manager = null, scrollbarTemplate = null) {
		// Window.cpp:18–29 — `Window::Window : ScrollView(frame)`: the base
		// ctor already does the SBGLOB lookup (SetVScroll(nullptr)), so the
		// template is passed through instead of being re-applied below.
		super(frame, scrollbarTemplate);
		this.manager = manager;
		this.windowId = 0;
		this.focused = null;
		this.modalShadow = ModalShadow.None;
		this.eventHandlers = new Map();
		this.hotKeys = new Map();
		this.trackingView = null;
		this.hoverView = null; // Window.h hoverView — the view under the pointer
		this.dragOrigin = new Point(0, 0); // Window.h:159 — dragOrigin is a default Point(0,0), never null
		/** Window.h `drag` (UniqueDragOp drag) — the live drag operation that
		 * DispatchMouseMotion started, or null. Releasing it (`endDrag`) is the JS
		 * stand-in for `drag = NULL`, which in C++ runs ~DragOp/~ControlDragOp: the
		 * drop actions plus the notice to the source control. */
		this.drag = null;
		this.controls = new Set();
		this.backBuffer = null; // Window.h:165 — persistent window-local raster
		this.scale = 100; // Window.h: scale percent (UseScaleBuffer, Window.cpp:715)
		this.scaleBuffer = null;
		this.video = null; // port seam: the Video that owns backBuffer (no global driver)
		this.setFlags(WindowFlags.DestroyOnClose, BitOp.OR);
		// Window.cpp:24–27 — default ingame windows to frameless: anything created
		// while a current area exists (the authored in-game GUI) skips its frame.
		if (hasCurrentArea(getGame())) this.setFlags(WindowFlags.Borderless, BitOp.OR);
		this.addedToWindow(this);
		// The base ctor skips SetVScroll for subclasses (C++ base-ctor dispatch);
		// run the SBGLOB lookup now that the Window fields exist.
		if (this.scrollbarTemplate) this.setVScroll(null);
	}

	/**
	 * Port deviation (PAGESTILL-1): a window read from a game's own file is drawn for its exact size, so it
	 * never scrolls as a whole. Upstream gives every window a bar of its own (ScrollView.cpp:178–202)
	 * as soon as its content is taller, and content only grows: a control that stood outside for a moment
	 * (the two swapped text areas of iwd2/MessageWindow.py:112–122) left a bar that moved all controls
	 * away from the picture behind them.
	 */
	updateScrollbars() {
		if (!this.fixedPage) super.updateScrollbars();
		else if (this.vscroll) this.toggleScrollbar(this.vscroll, false);
	}

	scrollTo(point, duration = 0) {
		if (this.fixedPage) super.scrollTo(new Point());
		else super.scrollTo(point, duration);
	}

	/**
	 * Port addition (WHEELLIST-1): upstream scrolls the whole window with the wheel (ScrollView.cpp:381–390), which a
	 * page that fits does not do, so lists of items moved only by their bar. The wheel moves the bar beside the pointer.
	 */
	onMouseWheelScroll(delta) {
		if (!this.fixedPage) return super.onMouseWheelScroll(delta);
		const spot = this.wheelSpot;
		if (!spot || !delta.y) return true;
		let near = null;
		let shortest = WHEEL_REACH;
		for (const bar of this.controls) {
			if (bar.ControlType !== ControlType.SCROLLBAR || bar === this.vscroll || bar.max <= 0)
				continue;
			if (!bar.isVisible() || bar.isDisabled()) continue;
			const { x, y } = bar.convertPointToWindow(new Point(0, 0));
			if (spot.y < y || spot.y >= y + bar.frame.h) continue;
			const away = Math.max(x - spot.x, spot.x - x - bar.frame.w, 0);
			if (away < shortest) [near, shortest] = [bar, away];
		}
		near?.onMouseWheelScroll(new Point(0, Math.sign(delta.y))); // a row at a time: three or four are in view
		return true;
	}

	/** CreateScriptingRef (Window.cpp:704–707) — windows alias as WindowScriptingRef. */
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
	 * SetPosition (Window.cpp:262–282): start at the screen's top-left, then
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

	/** RecreateBuffer (Window.cpp:139–148). Port seam: upstream creates the buffer
	 * in the ctor through the global VideoDriver; here the buffer comes from the
	 * Video threaded into Draw, created lazily on the first WillDraw. */
	recreateBuffer() {
		if (!this.video) return; // created on first draw (no global video driver)
		// `backBuffer = CreateBuffer(...)` drops the old VideoBufferPtr, whose deleter
		// is Video::DestroyBuffer (Video.cpp:84–97): JS has no refcount, so release it.
		this.releaseBuffer(this.backBuffer);
		this.backBuffer = null;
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
		// Window.cpp:144 — the scale buffer follows the recreated back buffer
		this.useScaleBuffer(this.scale, true);
	}

	/** InvalidationRegion (View.js) override: WillDraw pushes the window's back
	 * buffer (Window.cpp:170–179), so every draw — including the blank-buffer
	 * repaint after RecreateBuffer — happens in buffer-local coordinates. The
	 * upstream ConvertRegionFromSuper(frame) is screen-space; in this port a
	 * screen-space region never intersects the buffer-local subview frames, so a
	 * blank buffer would never be refilled (deviation, decisions.md). */
	invalidationRegion() {
		return new Region(0, 0, this.frame.w, this.frame.h);
	}

	/** SizeChanged (Window.cpp:121–124 — `void Window::SizeChanged(const Size&)
	 * { RecreateBuffer(); }`), fired by the virtual `View::SetFrameSize` (View.cpp:631).
	 * It used to be folded into an override of `setFrame`, which only fired when the resize
	 * arrived as `setFrame`: four call sites resize a window with `setFrameSize` directly
	 * (the BG2:EE container loot window, the message pane's minimise/restore, IWD2's
	 * inventory), and those kept the old back buffer — frame 200×40 over a 200×90 buffer,
	 * with the scaled layer stale too (VIRTS17-F1, r2107). */
	sizeChanged(_oldSize) {
		this.recreateBuffer();
	}

	/** FlagsChanged (Window.cpp:126–137) — toggling AlphaChannel switches the
	 * back buffer's format, so it is recreated. */
	flagsChanged(oldFlags) {
		super.flagsChanged(oldFlags);
		if ((this.flags & WindowFlags.AlphaChannel) !== (oldFlags & WindowFlags.AlphaChannel))
			this.recreateBuffer();
		// Window.cpp:132–136 — hiding a window unfocuses its focused control;
		// showing it refocuses
		if (this.flags & ViewFlags.Invisible && this.focused) {
			this.focused.didUnFocus?.();
		} else if (oldFlags & ViewFlags.Invisible && this.focused) {
			this.focused.didFocus?.();
		}
	}

	/** WillDraw (Window.cpp:170–179): the back buffer takes the window's screen
	 * origin and becomes the drawing target — view coordinates stay window-local. */
	willDraw(video) {
		this.video = video;
		if (!this.backBuffer) this.recreateBuffer();
		if (!this.backBuffer) return false;
		this.backBuffer.setOrigin(this.frame.origin);
		video.pushDrawingBuffer(this.backBuffer);
		// Window.cpp:175–178 — draws land in the scaled buffer when it exists
		if (this.scaleBuffer) {
			this.scaleBuffer.setOrigin(this.frame.origin);
			video.pushDrawingBuffer(this.scaleBuffer);
		}
	}

	/** DidDraw (Window.cpp:181–210): pop the scale buffer and blit it onto the
	 * back buffer at full opacity — the composition step upstream (:206–209). */
	didDraw(video, drawFrame, clip) {
		super.didDraw?.(video, drawFrame, clip);
		// Window.cpp:192–205 — DebugMode::WINDOWS draws the view outlines onto
		// the HUD buffer with the screen clip cleared.
		if (inDebugMode(DebugMode.WINDOWS)) {
			video.setScreenClip(null); // :193
			const lock = this.manager?.drawHUD?.(video); // :195 (HUDLock)
			try {
				if (this.focused) {
					// :197–200 focusView outline
					const r = this.focused.convertRegionToScreen?.(
						new Region(0, 0, this.focused.frame.w, this.focused.frame.h),
					);
					if (r) video.drawRect(r, ColorWhite, false);
				}
				if (this.hoverView) {
					const r = this.hoverView.convertRegionToScreen?.(
						new Region(0, 0, this.hoverView.frame.w, this.hoverView.frame.h),
					);
					r?.expandAllSides?.(-5); // :202–204
					if (r) video.drawRect(r, ColorBlue, false);
				}
				if (this.trackingView) {
					const r = this.trackingView.convertRegionToScreen?.(
						new Region(0, 0, this.trackingView.frame.w, this.trackingView.frame.h),
					);
					r?.expandAllSides?.(-10); // Window.cpp:201 — ExpandAllSides(-10), the tracking outline (:199–203)
					if (r) video.drawRect(r, ColorRed, false);
				}
			} finally {
				lock?.[Symbol.dispose]?.();
			}
		}
		if (this.scaleBuffer) {
			video.popDrawingBuffer();
			video.blitVideoBufferFully(this.scaleBuffer, BlitFlags.NONE);
		}
	}

	/**
	 * DrawBackground (View.cpp:204–235) for a window — the layer rebuild.
	 *
	 * Port deviation (owner directive 2026-12-15; rules 11/25). Upstream erases a
	 * repainting window only by re-blitting its background art (`View::DrawBackground`
	 * → `BlitSprite`, and `Video::BlitSprite` always ORs `BlitFlags::BLENDED`,
	 * Video.cpp:201). The shipped BG2:EE panes are *translucent* 32-bit
	 * art — the message pane's MOS (PVRZ V2) has alpha 202 in its text region — so
	 * the erase leaves `1 − a` of the previous frame behind: every scrolled or
	 * dialog line keeps a fading copy of the last four frames ("3–4 semi-transparent
	 * previous frames"). Nothing else clears a window: its back buffer is a
	 * persistent layer (Window.cpp:139–148) that only the background redraws.
	 *
	 * So the drawing target (`scaleBuffer` when WillDraw pushed one, else the back
	 * buffer, Window.cpp:170–179) is cleared before the art is blitted, and a
	 * repaint rebuilds the layer exactly like a fresh one. `VideoBuffer::Clear` is
	 * upstream's own API (Video.h:42–43); the buffer is transparent afterwards, which
	 * is what a `DISPLAY_ALPHA` window (Window.h:61, :139) needs to stay see-through
	 * instead of accumulating. Pinned by gui-window-erase.test.js.
	 */
	drawBackground(video, frame = this.drawingFrame()) {
		(this.scaleBuffer ?? this.backBuffer)?.clear?.();
		super.drawBackground(video, frame);
	}

	/** DrawWithoutComposition (Window.cpp:150–156) — draw, then hand the window's
	 * buffer back for the manager's explicit composite (the modal path). */
	drawWithoutComposition(video) {
		// View.cpp:240–245 can skip the draw before WillDraw pushes anything.
		// An offscreen draw also owns its target when the presentation stack is empty.
		if (this.draw(video)) video.popDrawingBuffer(true);
		return this.backBuffer;
	}

	/** DrawAfterSubviews (Window.cpp:158–168) — a disabled window is darkened
	 * with a half-transparent black rect over the whole (buffer-local) window;
	 * with a scale buffer the rect covers the scaled size (:162–164). */
	drawAfterSubviews(video) {
		if (this.isDisabled()) {
			const winrgn = new Region(0, 0, this.frame.w, this.frame.h);
			if (this.scaleBuffer) winrgn.size = this.scaleBuffer.rect.size; // :163
			video.drawRect(winrgn, ColorBlack, true, BlitFlags.HALFTRANS | BlitFlags.BLENDED);
		}
	}

	/** DropScaleBuffer (Window.cpp:709–713). */
	dropScaleBuffer() {
		this.scale = 100;
		this.releaseBuffer(this.scaleBuffer); // the scaleBuffer VideoBufferPtr reset
		this.scaleBuffer = null;
	}

	/**
	 * The VideoBufferPtr deleter (Video.cpp:71–82 → DestroyBuffer :84–97) for a buffer
	 * this window owned. Upstream frees a buffer when its last shared_ptr goes; the
	 * window is the only owner of its back and scale buffers, so the points where it
	 * drops one (reassignment, ~Window) destroy it here explicitly.
	 */
	releaseBuffer(buf) {
		if (buf) this.video?.destroyBuffer(buf);
	}

	/** ~Window (Window.h: the backBuffer/scaleBuffer members die with it): release both,
	 * then run the ~View pass (View.cpp:35–47) so every control's own destructor fires — for
	 * a Button that is its global hotkey leaving the EventMgr table (found-issues
	 * KEYS-FOCUS-2). */
	dispose() {
		this.releaseBuffer(this.scaleBuffer);
		this.releaseBuffer(this.backBuffer);
		this.scaleBuffer = null;
		this.backBuffer = null;
		super.dispose();
	}

	/** UseScaleBuffer(percent, force) (Window.cpp:715–732): recreate a scaled
	 * buffer when the percent changes (or is forced), matching the window's
	 * AlphaChannel format. */
	useScaleBuffer(percent, force = false) {
		if (!((force && percent !== 100) || this.scale !== percent)) return; // :717–719
		this.dropScaleBuffer();
		this.scale = percent;
		if (percent === 100) return; // :723–725
		const r = new Region(this.frame.x, this.frame.y, this.frame.w, this.frame.h); // :730
		r.scale(percent);
		const fmt =
			this.flags & WindowFlags.AlphaChannel ? BufferFormat.DISPLAY_ALPHA : BufferFormat.DISPLAY;
		this.scaleBuffer = this.video?.createBuffer(r, fmt) ?? null; // :734
		if (!this.scaleBuffer)
			Log(LogLevel.ERROR, "GUI", "Window {}: scale buffer allocation failed", this.windowId);
	}

	/**
	 * IsOpaque (Window.h:139) — a window overrides the View law: it is opaque exactly
	 * when its AlphaChannel flag is clear, independent of backgroundColor/background
	 * (View.cpp:491–498). Without the override the dirty-region culling and HitTest
	 * transparency tests disagreed with upstream in both directions (w11-UICORE-2).
	 */
	isOpaque() {
		return (this.flags & WindowFlags.AlphaChannel) === 0;
	}

	/** SetFocused / TrySetFocus (Window.cpp:221–224, :293–317) — SetFocused is the
	 * one-line forward to TrySetFocus; FocusedView is the getter below. The guard is
	 * upstream's three exits: same target, the new one cannot lock, the old one
	 * cannot unlock. */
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
		// TrySetFocus (Window.cpp:293–317) — only the views see the transition;
		// the window-level GainedFocus/LostFocus handlers belong to Window::Focus
		// (Window.cpp:212–219), not to the control-focus change.
		old?.didUnFocus?.();
		view?.didFocus?.();
		return this.focused;
	}
	/** Responder::operator() (ViewInterfaces.h:57–64) — response callbacks keep a
	 * stack entry for their duration, which suppresses reentrant Focus callbacks. */
	#runEventHandler(action) {
		const handler = this.eventHandlers.get(action);
		if (!handler) return;
		this.#responderStack.push(handler);
		try {
			handler(this);
		} finally {
			this.#responderStack.pop();
		}
	}

	/** FocusLost (Window.cpp:54–59) — run the window-level LostFocus handler. */
	focusLost() {
		this.#runEventHandler(WindowAction.LostFocus);
	}
	/** FocusGained (Window.cpp:61–66) — the GainedFocus twin. */
	focusGained() {
		this.#runEventHandler(WindowAction.GainedFocus);
	}

	/** InActionHandler (Window.cpp:621–630): any control's response handler is
	 * live, or this window's own responder stack is non-empty. */
	inActionHandler() {
		for (const ctrl of this.controls) {
			if (ctrl.isExecutingResponseHandler?.()) return true; // :623–626
		}
		return this.#responderStack.length > 0; // :629
	}

	/** HasFocus (Window.cpp:68–71) — the window manager's focus target. */

	hasFocus() {
		return this.manager?.getFocusWindow?.() === this;
	}

	/** Focus (Window.cpp:212–219) — an already focused window fires again only
	 * outside a response handler, matching the upstream responderStack guard. */
	focus() {
		if (!this.hasFocus()) this.manager?.focusWindow?.(this);
		else if (this.#responderStack.length === 0) this.focusGained();
	}
	focusedView() {
		return this.focused;
	}

	/** Window::SetAction (Window.cpp:344–347), with PerformAction (:349–357) and
	 * SupportsAction (:359–362) folded in: the C++ API keys `eventHandlers` by the
	 * packed ActionKey and runs the handler under a responder-stack entry
	 * (`Responder::operator()`), which is what `setEventHandler` + `#runEventHandler`
	 * do here. Upstream's argument order is (handler, key); this port keeps its own
	 * (key, handler) for parity with Control.setAction. The script binding
	 * (`GUIScript.js` Window_SetAction) calls this name. */
	setEventHandler(action, handler) {
		this.eventHandlers.set(action, handler);
	}

	/** SubviewAdded and SubviewRemoved (Window.cpp:80–91 + 93–119). */
	subviewAdded(view) {
		// ScrollView attaches its private content view during base construction.
		if (view === this.contentView) return;
		this.#trackControls(view, true);
		// Window.cpp:88–89 — `if (focusView == NULL) TrySetFocus(view);` — no
		// visibility gate (TrySetFocus checks CanLockFocus itself)
		if (!this.focused) this.setFocused(view);
	}

	subviewRemoved(view, parent = null) {
		this.#trackControls(view, false);
		if (view.containsView(this.trackingView)) this.cancelPointerTracking();
		// Window.cpp:104–108 — a removed subtree hands the hover to its former parent.
		if (view.containsView(this.hoverView)) this.hoverView = parent;
		if (this.focused && view.containsView(this.focused)) {
			this.#changeFocus(null);
			for (const control of this.controls) {
				// Window.cpp:113–115 — unconditional TrySetFocus per control
				if (this.setFocused(control) === control) break;
			}
		}
	}

	#trackControls(view, added) {
		// Window.cpp:80–84/:93–96 — only the single added/removed view is
		// inserted/erased, and only if it is itself a Control.
		if (view instanceof Control) {
			if (added) this.controls.add(view);
			else this.controls.delete(view);
		}
	}

	/** RedrawControls (Window.cpp:284–291) — a variable changed: every control
	 * bound to that name refreshes from the dictionary's current value. */
	redrawControls(varname) {
		const val = getGuiDictionary().get(varname) ?? INVALID_VALUE;
		for (const control of this.controls) control.updateStateForVar(varname, val);
	}

	/** Python's window.GetControl (GUIScript.cpp:1150 → GUIScriptInterface.cpp:38–42)
	 * resolves through the window's scripting aliases. The ScrollView's default
	 * SBGLOB clone (ScrollView.cpp:111–146) has no alias, so it must never shadow
	 * an authored control that carries the same id. Port seam: hand-built or
	 * alias-less windows (headless hosts, GUI tests, a duplicate pack alias) fall
	 * back to the window's own tracked controls — still skipping the margin bars. */
	getControl(id) {
		if (id == null) return null;
		if (this.firstScriptingRef()) {
			const aliased = getControlRef(id, this)?.getObject?.();
			if (aliased) return aliased;
		}
		for (const control of this.controls) {
			if (control === this.vscroll || control === this.hscroll) continue;
			if (control.controlId === id) return control;
		}
		return null;
	}

	/** HitTest (Window.cpp:329–342) lets visible controls cover transparent window art.
	 * Takes a window-local point, exactly like upstream: WindowManager converts once
	 * (HIT_TEST, WindowManager.cpp:360–361), then the control chain yields
	 * control-local points through ConvertPointFromWindow. */
	hitTest(point) {
		if (super.hitTest(point)) return true;
		for (const control of this.controls) {
			if (
				control.isVisible() &&
				View.prototype.hitTest.call(control, control.convertPointFromWindow(point))
			)
				return true;
		}
		return false;
	}

	/** RegisterHotKeyCallback (Window.cpp:632–643). Upstream's `find` + `erase` before the
	 * insert is what a Map.set already does; a key below `' '` is refused (:634–636), which is
	 * the SHALLOW flag's whole story. */
	registerHotKeyCallback(callback, key) {
		if (key < 0x20) return false;
		this.hotKeys.set(key, callback);
		return true;
	}
	/** UnRegisterHotKeyCallback (Window.cpp:643–651) — erase only when the stored callback is
	 * the same target (FunctionTargetsEqual), else answer false. */
	unRegisterHotKeyCallback(callback, key) {
		if (this.hotKeys.get(key) !== callback) return false;
		return this.hotKeys.delete(key);
	}

	/** DispatchKey (Window.cpp:466–486) checks window hotkeys, focus and the window. */
	dispatchKey(event) {
		if (this.hotKeys.has(event.keycode)) return this.hotKeys.get(event.keycode)(event);
		const focus = this.focused;
		const down = event.type === EventType.KeyDown;
		if (focus && focus !== this) {
			// Window.cpp:466–486 — the key goes to keyView unconditionally; focus
			// is cleared only via SubviewRemoved/SetFlags upstream.
			if (down ? focus.keyPress(event, event.mod) : focus.keyRelease(event, event.mod)) {
				return true;
			}
		}
		return down
			? this.onKeyPress(event, event.mod)
			: (this.onKeyRelease?.(event, event.mod) ?? false);
	}

	/** OnKeyPress (Window.cpp:670–692) handles IgnoreEvents, Escape, root scrolling and the proxy. */
	onKeyPress(key, mod = 0) {
		if (this.flags & ViewFlags.IgnoreEvents) {
			Log(
				LogLevel.DEBUG,
				"GUI",
				"Window {}: ignored key {} because IgnoreEvents is set",
				this.windowId,
				key.keycode,
			);
			return false;
		}
		if (key.keycode === GEM_KEY.ESCAPE && mod === 0) {
			this.close();
			return true;
		}
		if (super.onKeyPress(key, mod)) return true;
		return this.eventProxy ? this.keyPress(key, mod) : false;
	}

	/** TooltipText (Window.cpp:226–232) — the hovered control's text, else the
	 * window's own tooltip (ScrollView forwards to View). */
	tooltipText() {
		if (this.hoverView) return this.hoverView.tooltipText();
		return super.tooltipText();
	}

	/** Window::OnMouseLeave (Window.cpp:665–668) — DispatchMouseMotion(NULL, me):
	 * the hover leave fires, and a tracked drag beyond the radius still receives
	 * its MouseDrag before hoverView is cleared. */
	onMouseLeave(event) {
		if (this.hoverView) this.hoverView.mouseLeave(event, this.drag);
		const tracking = this.trackingView;
		// Window.cpp:375 — the drag-radius test is screen-space (dragOrigin is
		// raw screen pos); :665–668 delivers DispatchMouseMotion(NULL, me).
		const pos = event.pos ?? new Point(0, 0);
		if (tracking && distance(this.dragOrigin, pos) > MOUSE_DRAG_RADIUS) {
			if (!event.buttonStates) {
				// Window.cpp:382–384 — a motion with no button held drops tracking
				this.cancelPointerTracking();
			} else {
				this.#dispatchMouse(tracking, "onMouseDrag", pos, event);
			}
		}
		this.hoverView = null;
	}

	/** Window::DispatchEvent (Window.cpp:488–619): text, keys, touch gestures,
	 * controller buttons, then the screen-event path (positions are screen
	 * coordinates; ConvertPointFromWindow converts once per hop).
	 */
	dispatchEvent(event) {
		const { pos, type } = event;
		// DispatchEvent (Window.cpp:492–494) — typed text goes to the focused view.
		if (type === EventType.TextInput) {
			if (this.focused) this.focused.textInput(event);
			return true;
		}
		// Window::DispatchEvent (Window.cpp:492–614) carries no flags guard: an
		// IgnoreEvents window (the HUD panes, MessageWindow.py:23) still dispatches
		// screen events to its controls — IgnoreEvents only matters for GetFocusWindow
		// (WindowManager.cpp:341) and for the window itself becoming a target. A
		// disabled window is absorbed by the manager loop (WindowManager.cpp:458–467),
		// not here. The earlier own-flags guard silenced the whole pane subtree, so
		// dialogue options never received clicks.
		const isControllerButton =
			type === EventType.ControllerButtonDown || type === EventType.ControllerButtonUp;
		if (!isControllerButton && (type === EventType.KeyDown || type === EventType.KeyUp))
			return this.dispatchKey(event);

		// TouchGesture goes straight to the tracking view (Window.cpp:503–506).
		if (type === EventType.TouchGesture) {
			if (this.trackingView) this.dispatchTouchGesture(this.trackingView, event);
			return true;
		}

		// Controller buttons act at the cursor position (Window.cpp:539–576).
		if (isControllerButton) {
			const mp = eventMgrMousePos();
			const screenPos = new Point(mp.x, mp.y);
			if (!this.frame.pointInside(screenPos) && !this.trackingView) return true;
			const target = this.subviewAt(this.convertPointFromScreen(screenPos), false, true) ?? this;
			if (target !== this && target.isDisabled()) return true; // absorb the event
			if (type === EventType.ControllerButtonDown) {
				this.setFocused(target);
				target.controllerButtonDown(event);
				this.trackingView = target;
				this.dragOrigin = new Point(screenPos.x, screenPos.y);
			} else {
				if (this.trackingView) this.trackingView.controllerButtonUp(event);
				else target.controllerButtonUp(event);
				this.trackingView = null;
				this.dragOrigin = new Point(0, 0);
			}
			return true;
		}

		if (!pos) return false;
		if (this.trackingView && !this.containsView(this.trackingView)) this.cancelPointerTracking();
		const inside = this.frame.pointInside(pos);
		const tracking = this.trackingView;
		// Window.cpp:544–548 — an outside-frame screen event with no tracking view is
		// ABSORBED (return true), for every mouse/touch type ("this can happen if the
		// window is modal since it will absorb all events")
		if (!inside && !tracking) return true;
		const target = inside ? this.subviewAt(this.convertPointFromScreen(pos), false, true) : null;
		switch (type) {
			case EventType.TouchDown:
			case EventType.TouchUp: {
				// Window.cpp:587–612 — outside without tracking is absorbed; a
				// disabled target absorbs the press.
				if (!inside && !tracking) return true;
				const touchTarget = target ?? this;
				if (touchTarget !== this && touchTarget.isDisabled()) return true;
				if (type === EventType.TouchDown)
					this.dispatchTouchDown(touchTarget, event, event.mod ?? 0);
				else this.dispatchTouchUp(touchTarget, event, event.mod ?? 0);
				return true;
			}
			case EventType.MouseDown: {
				// DispatchEvent (Window.cpp:583–595): a press with the MENU (right)
				// button resets the action bar wherever it lands that is not a live
				// control — on empty window space (the press retargets to the window
				// itself, Window.cpp:588–590) and on a disabled control (the press is
				// absorbed, Window.cpp:591–594). Interface::ResetActionBar
				// (Interface.h:730) zeroes ActionLevel and raises EF_ACTION, which is
				// how BG2's action row falls back to the standard buttons when you
				// right-click away from a Cast prompt.
				const reset = event.button === GEM_MB.MENU;
				if (target === null) {
					if (reset) this.manager?.services?.resetActionBar?.();
				} else if (target.isDisabled()) {
					if (reset) this.manager?.services?.resetActionBar?.();
					return true;
				}
				// Window.cpp:588–589 — the window itself absorbs a target-less press.
				const hit = target ?? this;
				this.cancelPointerTracking();
				// DispatchMouseDown (Window.cpp:394–396): only a window that takes
				// events raises itself; the HUD panes stay behind (IgnoreEvents).
				// Focus() (Window.cpp:212–219) is guarded by HasFocus(): a window the
				// manager already reports as the focus target (GetFocusWindow falls
				// back to the root game window, WindowManager.cpp:344–347) only re-fires
				// FocusGained instead of ordering itself. OrderFront on the root window
				// cannot reorder anything — it is not in the window list — so calling
				// FocusWindow() directly turned every viewport press into a refusal.
				if (event.button === GEM_MB.ACTION && (this.flags & ViewFlags.IgnoreEvents) === 0)
					this.focus();
				// DispatchMouseDown (Window.cpp:398–401): focus the target, pass it the
				// press, and track it — tracking the window itself is what makes the
				// following moves a window drag (IsDraggable, Window.cpp:319–328).
				this.setFocused(hit);
				this.#dispatchMouse(hit, "onMouseDown", pos, event);
				this.trackingView = hit;
				this.dragOrigin = new Point(pos.x, pos.y);
				return true;
			}
			case EventType.MouseMove:
				// Window.cpp:554–556: a draggable window retargets a point that hits
				// no subview to itself, and :574–580 then runs the drag instead of
				// DispatchMouseMotion — that is how windows which ignore events can
				// still be moved. Hover bookkeeping is skipped exactly like upstream.
				if (!target && this.isDraggable()) {
					this.onMouseDrag(event);
					return true;
				}
				// DispatchMouseMotion (Window.cpp:364–389): leave/enter fire around
				// the move, carrying the live drag; hoverView follows the target.
				if (this.hoverView && target !== this.hoverView)
					this.hoverView.mouseLeave(event, this.drag);
				if (target && target !== this.hoverView) target.mouseEnter(event, this.drag);
				if (tracking && distance(this.dragOrigin, pos) > MOUSE_DRAG_RADIUS) {
					if (!event.buttonStates) {
						// Window.cpp:382–384: a motion with no button held drops tracking.
						this.cancelPointerTracking();
					} else {
						this.#dispatchMouse(tracking, "onMouseDrag", pos, event);
						// Window.cpp:376–379: the drag operation starts only when the
						// tracked view is also the hovered one, and only while nothing is
						// being dragged yet. Control::DragOperation (Control.cpp:234–252)
						// refuses (returns null) for a control that is repeating.
						if (tracking === target && !this.drag) {
							this.drag = tracking.dragOperation?.() ?? null;
						}
					}
				} else {
					this.#dispatchMouse(target, "onMouseOver", pos);
				}
				this.hoverView = target;
				return inside || Boolean(tracking);
			case EventType.MouseUp: {
				// Window.cpp:585–587 — a null hit is retargeted to the window BEFORE
				// DispatchMouseUp, which is load-bearing twice: the release still reaches
				// the window (and its eventProxy), and `trackingView == target` succeeds
				// when the press tracked the window itself (a panel click). Comparing the
				// raw null instead skipped both (found-issues GUI-1: the Container
				// window's proxy never closed it on a panel click).
				const upTarget = target ?? this;
				// DispatchEvent's first switch (Window.cpp:588–591) absorbs a disabled
				// target BEFORE DispatchMouseUp's drag test (:407–410) — the release
				// over a disabled target can complete no drop. A tracked control that
				// became disabled is still reset (port-side cancel unwind).
				if (upTarget !== this && upTarget.isDisabled()) {
					if (tracking?.isDisabled()) this.cancelPointerTracking();
					return true;
				}
				// DispatchMouseUp (Window.cpp:407–422): an accepted drop comes first and
				// swallows the release — the mouse-up reaches nobody, not even the source.
				// `target` is the window itself when the release is outside every control
				// (DispatchEvent, Window.cpp:585–587), so nothing here assumes a control.
				if (
					this.drag &&
					this.drag.dragView !== upTarget &&
					upTarget.acceptsDragOperation?.(this.drag)
				) {
					this.drag.dropView = upTarget;
					upTarget.completeDragOperation?.(this.drag);
				} else if (tracking) {
					// Window.cpp:413–415 — `if (trackingView == target ||
					// trackingView->TracksMouseDown()) trackingView->MouseUp(...)`.
					// The release goes to the TRACKED view, and the only test is identity
					// or TracksMouseDown. An earlier port added an isReceivingEvents()/
					// disabled test here, which silently swallowed every release whose
					// tracked control sits under an events-ignoring ancestor (the HUD's
					// panes, a scrollview): the control never got its MouseUp, so its
					// dictionary value was never written and its Click action never ran
					// (found-issues 13: the spellbook level tabs did nothing).
					if (!tracking.isDisabled() && (tracking === upTarget || tracking.tracksMouseDown()))
						this.#dispatchMouse(tracking, "onMouseUp", pos, event);
					// Port addition (kept from the earlier port, now that it no longer
					// swallows the dispatch): several cases fire nothing upstream — a
					// release away from a non-tracking control, or one whose tracked
					// control became disabled — which would leave that control visually
					// pressed until the next hover. Unwind the press; no action fires.
					else this.cancelPointerTracking();
				} else {
					// Window.cpp:416–417 — no tracking view: the (retargeted) hit takes it.
					this.#dispatchMouse(upTarget, "onMouseUp", pos, event);
				}
				// Window.cpp:420–421 — `drag = NULL` runs the operation's "destructor"
				// (the DragDropSource/DragDropDest actions, then the source's
				// CompleteDragOperation) before the tracking is dropped.
				this.#endDrag();
				this.trackingView = null;
				this.dragOrigin = new Point(0, 0);
				return inside || Boolean(tracking);
			}
			case EventType.MouseScroll:
				// Window.cpp:560–570 retargets a missing or disabled target to the window.
				// `Point delta = event.mouse.Delta()` = Point(deltaX, deltaY) (EventMgr.h:103)
				this.wheelSpot = this.convertPointFromScreen(pos);
				(target && !target.isDisabled() ? target : this).mouseWheelScroll(
					new Point(event.deltaX ?? 0, event.deltaY ?? 0),
				);
				return true;
			default:
				// Window.cpp:611–618 — logged unless gamepad support is on, then
				// break → return true: "absorb other screen events i guess".
				if (!this.manager?.services?.config?.GamepadSupport)
					Log(LogLevel.ERROR, "Window", "Unhandled event type generated: {}", event?.type);
				return true;
		}
	}

	/** DispatchTouchDown (Window.cpp:424–435) — one finger raises the window (via
	 * the HasFocus-guarded Focus(), Window.cpp:431) and starts pointer tracking on
	 * the target; no drag origin upstream. */
	dispatchTouchDown(target, te, mod = 0) {
		if ((te.numFingers ?? 0) === 1 && (this.flags & ViewFlags.IgnoreEvents) === 0) this.focus();
		this.setFocused(target);
		target.touchDown(te, mod);
		this.trackingView = target;
	}

	/** DispatchTouchUp (Window.cpp:437–454) — an accepted one-finger drop first,
	 * then the tracking view (or the target when none tracked). Note the order of
	 * the two accept tests, and that a multi-finger release ignores the drag. */
	dispatchTouchUp(target, te, mod = 0) {
		if (this.drag && (te.numFingers ?? 0) === 1) {
			if (target?.acceptsDragOperation?.(this.drag) && this.drag.dragView !== target) {
				this.drag.dropView = target;
				target.completeDragOperation?.(this.drag);
			}
		} else if (this.trackingView) {
			if (this.trackingView === target || this.trackingView.tracksMouseDown?.()) {
				this.trackingView.touchUp(te, mod);
			}
		} else if (target) {
			target.touchUp(te, mod);
		}
		// Window.cpp:451–452.
		this.#endDrag();
		this.trackingView = null;
	}

	/** DispatchTouchGesture (Window.cpp:456–464) — straight to the target; the
	 * drag/drop slice is upstream-incomplete for gestures too. */
	dispatchTouchGesture(target, gesture) {
		target.touchGesture(gesture);
	}

	/** `drag = NULL` (Window.cpp:420, 448, 102): releasing the operation runs its
	 * "destructor", which fires the drop protocol and tells the source view that
	 * its drag is over. The reference is dropped first so a handler running inside
	 * the release can never see — or end — the same operation twice. */
	#endDrag() {
		const drag = this.drag;
		if (!drag) return;
		this.drag = null;
		drag.dispose?.();
	}

	/** A host may lose pointer capture or hide this window before a release.
	 * Upstream has no such API; the closest law is `SubviewRemoved` (Window.cpp:97–102),
	 * which clears both the tracking view and the drag when the tracked subtree
	 * goes away, so a cancelled pointer ends the drag the same way. */
	cancelPointerTracking() {
		const tracking = this.trackingView;
		this.#endDrag();
		this.trackingView = null;
		this.dragOrigin = new Point(0, 0);
		// Reset a pressed control even if it became hidden or disabled after mouse down.
		// No synthetic release: `onMouseUp(point)` reads the event's button
		// (Button.cpp:501–505), so calling it with no event toggles the button and can even run
		// a DragDropDest action — turning a lost pointer into a click or a drop. Upstream has no
		// lost-capture path at all; unwinding the visual state is this addition's whole job
		// (r1705). Both controls that track a press (Button, Slider) implement onMouseCancel.
		if (tracking?.onMouseCancel) tracking.onMouseCancel();
		else if (tracking) {
			Log(
				LogLevel.DEBUG,
				"GUI",
				"cancelled pointer on {} — it has no onMouseCancel, leaving its state alone",
				tracking.controlID ?? tracking.constructor?.name ?? "control",
			);
		}
	}

	/** HandleEvent (View.cpp:673–684): a proxied view forwards to its eventProxy and
	 * never bubbles; otherwise the Disabled|IgnoreEvents gate applies and an
	 * unhandled event propagates to the superView. (Invisible is NOT part of the
	 * upstream gate here.) */
	#dispatchMouse(target, handler, point, event) {
		// One conversion, at the Window (Window.cpp:518/548 SubviewAt(ConvertPointFromScreen)).
		const winLocal = this.convertPointFromScreen(point);
		for (let view = target; view; view = view.superView) {
			if (view.eventProxy) {
				view.eventProxy[handler]?.(view.eventProxy.convertPointFromWindow(winLocal), event);
				return;
			}
			if ((view.flags & (ViewFlags.Disabled | ViewFlags.IgnoreEvents)) !== 0) return;
			if (view[handler]?.(view.convertPointFromWindow(winLocal), event)) return;
		}
	}

	/** Cursor (Window.cpp:234–245) — the drag operation's cursor wins, else the
	 * window's own override (`View::cursor`, where Interface::DragItem installs the
	 * dragged item, Interface.cpp:3157), else the hovered view's override. */
	cursor() {
		if (this.drag?.cursor) return this.drag.cursor;
		const own = super.cursor();
		if (own) return own;
		return this.hoverView?.cursor?.() ?? null;
	}

	/** IsDisabledCursor (Window.cpp:247–255) — the window or the hovered view. */
	isDisabledCursor() {
		return super.isDisabledCursor() || (this.hoverView?.isDisabledCursor?.() ?? false);
	}

	/**
	 * IsDraggable (Window.cpp:319–327): only a press that tracked the **window
	 * itself** (not a control) drags it — and then either the CHU `Draggable`
	 * flag or Ctrl held with the action button down, which is how the originals
	 * let you reposition any window. The old port stand-in ("not modal ⇒
	 * draggable") had the wrong gate in both directions.
	 */
	isDraggable() {
		if (this.trackingView !== this) return false;
		return Boolean(
			this.flags & WindowFlags.Draggable ||
				(modState(GEM_MOD.CTRL) && mouseButtonState(GEM_MB.ACTION)),
		);
	}

	/**
	 * OnMouseDrag (Window.cpp:653–663): dragging the window to a new position —
	 * "only happens with left mouse" — otherwise the base ScrollView scroll.
	 *
	 * Upstream hands this the `MouseEvent` and reads `me.Delta()` (:659–661). The
	 * port's dispatch convention passes `(viewLocalPoint, event)`
	 * (`#dispatchMouse`, the signature `Slider`/`GameControl` use), while the
	 * direct calls that build the event themselves — `View::OnTouchGesture`
	 * (View.js:334) and the `!target && IsDraggable()` arm below (:689 ↔
	 * Window.cpp:554–580) — pass the event alone. Reading `event ?? point` makes
	 * both shapes see the event's delta and button states, which is what fixed
	 * the frozen window drag once a motion landed on one of the window's own
	 * controls (INPT-3) and let `ScrollView::OnMouseDrag`'s drag-scroll run.
	 */
	onMouseDrag(point, event) {
		const me = event ?? point;
		if (this.isDraggable()) {
			// frame.origin - me.Delta() (:659–661)
			this.setFrameOrigin(
				new Point(this.frame.x - (me.deltaX ?? 0), this.frame.y - (me.deltaY ?? 0)),
			);
		} else {
			super.onMouseDrag(point, event);
		}
		return true;
	}

	/** DisplayModal (Window.cpp:73–77). */
	displayModal(shadow = ModalShadow.None) {
		this.modalShadow = shadow;
		return this.manager?.presentModalWindow(this) ?? false;
	}

	/** OnControllerButtonDown (Window.cpp:694–702) — controller BACK closes the
	 * window, everything else is the View behaviour (A/B/LEFTSTICK as the mouse
	 * button, START pause, GUIDE text input, right stick ALT, DPad as keys).
	 * r1680 W10-UIC-5: this override was missing, so BACK did nothing. */
	onControllerButtonDown(ce) {
		if (ce.button === ControllerButton.BACK) {
			this.close();
			return true;
		}
		return super.onControllerButtonDown(ce);
	}

	/** Close (Window.cpp:31–52) — fire onclose only while the window still has a
	 * scripting ref, then destroy (clearing every alias) or order it back hidden
	 * so the caller can show it later. The trailing reset drops input capture. */
	close() {
		if (this.firstScriptingRef()) this.#runEventHandler(WindowAction.Closed);
		if (this.flags & WindowFlags.DestroyOnClose) {
			this.clearScriptingRefs();
			this.manager?.closeWindow?.(this);
		} else {
			this.manager?.orderBack?.(this);
			this.setVisible(false);
		}
		this.trackingView = null;
		this.hoverView = null;
		// A closed window must not keep an operation that points into it; ending it
		// tells the source control (Window.cpp:97–102 does the same for a removed
		// subtree, and the port-side Close reset below already drops the tracking).
		this.#endDrag();
	}
}
