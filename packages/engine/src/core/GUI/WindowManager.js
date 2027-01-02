// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/WindowManager.cpp core/GUI/WindowManager.h
// Purpose: WindowManager implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { SFXChannel } from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import { DebugMode, inDebugMode } from "@gemrb-js/formats/core/Debug.js";
import { BitOp, GFFlags } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import {
	Color,
	ColorBlack,
	ColorGray,
	ColorRed,
	ColorWhite,
} from "@gemrb-js/formats/core/RGBAColor.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { DS } from "../../includes/defsounds.js";
import { EventFlags, getAudioPlayback, getDictionary } from "../Interface.js";
import { BufferFormat } from "../Video/Video.js";
import { ControlAction } from "./Control.js";
import {
	AllMouseMask,
	ControllerButtonDownMask,
	ControllerButtonUpMask,
	EventMgr,
	EventType,
	eventMaskFromType,
	fingerDown,
	GEM_KEY,
	GEM_MOD,
	mouseDown,
	mousePos,
} from "./EventMgr.js";
import { getWindow } from "./GUIScriptInterface.js";
import { View, ViewFlags } from "./View.js";
import { ModalShadow, Window, WindowFlags, WindowPosition } from "./Window.js";

/** View::~View (View.cpp:35–47) — destroying a view clears its scripting refs,
 * detaches it and recursively deletes its subviews, each clearing its own refs.
 * The port frees objects by GC, so CloseWindow runs this purge for the whole
 * closed window subtree. */
function destroyViewTree(view) {
	view.clearScriptingRefs?.();
	for (const sub of view.subViews) destroyViewTree(sub);
}

/** WindowManager::CursorFeedback (WindowManager.h:38–43). */
export const CursorFeedback = Object.freeze({
	MOUSE_ALL: 0,
	MOUSE_NO_CURSOR: 1,
	MOUSE_NO_TOOLTIPS: 2,
	MOUSE_NONE: 3,
});

/** WindowManager (WindowManager.cpp) — the window stack (front = topmost). */
export class WindowManager {
	/** static tick_t ToolTipDelay = 500 (WindowManager.cpp:25, :31–34). */
	static ToolTipDelay = 500;
	/** static tick_t TooltipTime = 0 (WindowManager.cpp:26). */
	static TooltipTime = 0;
	/** static Holder<Sprite2D> CursorMouseUp/CursorMouseDown (WindowManager.h:45–46),
	 * the standard arrow pair assigned from the engine cursor table by
	 * Interface::LoadSprites (Interface.cpp:1223–1224) and cleared again when the
	 * interface tears down (Interface.cpp:679–680). */
	static CursorMouseUp = null;
	static CursorMouseDown = null;

	/** @param {{ getMouseScrollSpeed?: () => number, getScreenSize?: () => {w:number,h:number}, createTooltip?: () => any, getMilliseconds?: () => number }} [services] */
	constructor(services = {}) {
		this.services = services;
		this.windows = [];
		this.trackingWin = null;
		// guifact (WindowManager.h) — the GUI factory that owns the window pack
		// (WindowManager::LoadWindow / CreateWindow go through it).
		this.guifact = null;
		// closedWindows (WindowManager.h:69) — windows closed but kept around
		// until DestroyClosedWindows runs (WindowManager.cpp:111–124).
		this.closedWindows = [];
		// hoverWin (WindowManager.h:82) — the window under the pointer; owns the tooltip.
		this.hoverWin = null;
		// ToolTipData (WindowManager.h:32–41): the tooltip instance, its deadline,
		// sound handle and reset flag. The tooltip itself comes from the DI seam
		// that stands in for core->CreateTooltip() (WindowManager.cpp:37).
		this.tooltip = {
			tt: services.createTooltip?.() ?? null,
			time: 0,
			tooltipSound: null,
			reset: false,
		};
		this.cursorFeedback = CursorFeedback.MOUSE_ALL;
		// HUDBuf (WindowManager.h) — the screen-sized overlay buffer for the modal
		// and the tooltip; upstream allocates it in the ctor, this port on the
		// first DrawWindows (the Video arrives with the draw call).
		this.hudBuf = null;
		this.hudDrawnEarly = false; // see drawHUD
		// winframes (WindowManager.h:83) — the STON* window-frame edge sprites live in the
		// #winFrames field declared below (upstream keeps them non-static so they are
		// released before the video driver is unloaded).
		// screen (WindowManager.cpp:53) — the upstream ctor seeds it from the
		// video device; this port's DI seam is services.getScreenSize, refreshed
		// from the draw video each frame (WindowManager.h:141 ScreenSize()).
		const seed = services.getScreenSize?.() ?? { w: 0, h: 0 };
		this.screen = new Region(0, 0, seed.w ?? 0, seed.h ?? 0);
		// WindowManager.cpp:57–59 — the real game window exists before any CHU
		// window, starts hidden and is not part of the ordered windows collection.
		// Nothing scrolls in it, so it asks for no scroll bars (upstream logs that there are none yet, ScrollView.cpp:117).
		this.gameWin = new Window(this.screen, this, false);
		this.gameWin.setFlags(WindowFlags.Borderless | ViewFlags.Invisible, BitOp.SET);
		this.gameWin.setFrame(this.screen);
		// FadeColor (WindowManager.h) — a default-constructed Color is transparent;
		// GlobalTimer mutates this instance while drawing reads its alpha.
		this.fadeColor = new Color(0, 0, 0, 0);
		// EventMgr eventMgr (WindowManager.h:76). Upstream the manager owns the
		// EventMgr it registers its own tap on; this port's host constructs the
		// EventMgr (it also wires the GameControl taps) and attaches it here so
		// Button::SetHotKey's global branch can reach it.
		this.events = null;
	}

	/** Port seam for the WindowManager-owned `EventMgr eventMgr` member
	 * (WindowManager.h:76): the host attaches the instance it dispatches through. */
	setEventMgr(events) {
		this.events = events;
		// WindowManager.cpp:49–51: Ctrl-F and the grab pseudo-key reach HotKey.
		// Port deviation: upstream registers in the ctor (it owns the EventMgr);
		// this host-supplied manager registers on attach.
		if (events?.registerHotKeyCallback) {
			events.registerHotKeyCallback((ev) => this.hotKey(ev), 0x66 /* 'f' */, GEM_MOD.CTRL);
			events.registerHotKeyCallback((ev) => this.hotKey(ev), GEM_KEY.GRAB, 0);
		}
	}

	/** SetGUIFactory (WindowManager.h) — bind the CHU importer (GUIFactory). */
	setGUIFactory(guifact) {
		this.guifact = guifact;
		guifact?.setWindowManager?.(this);
		return guifact;
	}

	/** LoadWindow (WindowManager.cpp:87–100) — switch the pack, then reuse the
	 * already-aliased window (GetWindow) or instantiate it from the pack, anchor
	 * it at the requested screen position and focus it. A missing position is
	 * GemRB.LoadWindow's default, Window::PosCentered (GUIScript.cpp:521). */
	loadWindow(windowId, ref, pos = WindowPosition.Centered) {
		const loaded = this.guifact?.loadWindowPack?.(ref) ?? false;
		if (!loaded) {
			Log(LogLevel.ERROR, "GUI", "LoadWindow {}: window pack {} is unavailable", windowId, ref);
			return null;
		}
		let win = getWindow(windowId, ref, this);
		if (win && !this.isOpenWindow(win)) win = null;
		if (!win) win = this.guifact?.getWindow?.(windowId) ?? null;
		if (!win) {
			// GUIScript.cpp:526 ABORT_IF_NULL — the script aborts on a missing window;
			// rule 12 turns that into a logged refusal instead of a silent null.
			Log(LogLevel.ERROR, "GUI", "LoadWindow {}: window {} not found in the pack", windowId, ref);
			return null;
		}
		if (win) {
			// upstream assert(win->GetScriptingRef()): a pack window is always aliased
			if (!win.firstScriptingRef?.()) {
				Log(
					LogLevel.WARNING,
					"GUI",
					"LoadWindow {}: window {} has no scripting alias",
					windowId,
					ref,
				);
			}
			// GUIScript.cpp:525–527: the GemRB.LoadWindow binding turns the RGBA
			// buffer on for every loaded window (top-window loaders clear it again);
			// that binding is folded into this seam.
			win.setFlags(WindowFlags.AlphaChannel, BitOp.OR);
			win.setPosition(pos);
			this.focusWindow(win);
		}
		return win;
	}

	/** CreateWindow (WindowManager.cpp:103–109) — create under the current pack. */
	createPackWindow(windowId, frame) {
		return this.guifact?.createWindow(windowId, frame) ?? null;
	}

	/** SetTooltipDelay (WindowManager.cpp:31–34). */
	static setTooltipDelay(delay) {
		WindowManager.ToolTipDelay = delay;
	}

	/** SetCursorFeedback (WindowManager.cpp:154–158) — std::swap: returns the previous mode
	 * and keeps the new one. */
	setCursorFeedback(feedback) {
		const old = this.cursorFeedback;
		this.cursorFeedback = feedback;
		return old;
	}

	/** winframes (WindowManager.h:83) — STON* window-frame edge sprites, cached per manager. */
	#winFrames = new Map();

	#milliseconds() {
		return this.services.getMilliseconds?.() ?? Date.now();
	}

	/** ScreenSize (WindowManager.h:141) — Window::SetPosition anchors to this. */
	screenSize() {
		return { w: this.screen.w, h: this.screen.h };
	}

	/** MakeWindow (WindowManager.cpp:244–251) — flush the closed queue, then a new window
	 * at the back of the stack (the queue flush is why closing is lazy there). */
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

	/** GetGameWindow (WindowManager.h:145) — the borderless root window. Its
	 * `View::Cursor` trumps every other cursor (WindowManager.cpp:503–510) and is
	 * where Interface::DragItem installs the dragged item (Interface.cpp:3157). */
	getGameWindow() {
		return this.gameWin ?? null;
	}

	/** IsOpenWindow (WindowManager.cpp:126–130) — WIN_IT is a find over `windows`. */
	isOpenWindow(win) {
		return this.windows.includes(win);
	}

	/** ModalWindow (WindowManager.cpp:132–136) — front window if modal.
	 * Port addition: `fwin &&` — upstream dereferences `windows.front()` unconditionally,
	 * which is undefined on an empty list (no window is ever modal then). */
	modalWindow() {
		const fwin = this.windows[0];
		return fwin && fwin.flags & WindowFlags.Modal ? fwin : null;
	}

	/** GetFocusWindow (WindowManager.cpp:334–349) — modal, then the first window
	 * whose flags are free of IgnoreEvents/Invisible; gameWin is the fallback. */
	getFocusWindow() {
		const modal = this.modalWindow();
		if (modal) return modal;
		for (const win of this.windows) {
			if ((win.flags & (ViewFlags.IgnoreEvents | ViewFlags.Invisible)) === 0) return win;
		}
		return this.gameWin;
	}

	/** NextEventWindow (WindowManager.cpp:363–398). Mouse points are screen-relative at this layer. */
	*nextEventWindows(event) {
		const modal = this.modalWindow();
		if (modal) {
			yield modal;
			return;
		}
		// WindowManager.cpp:368–394 — key on event.isScreen; controller-mask events
		// hit-test at EventMgr::MousePos() (ScreenPosFromEvent :352–360), other screen
		// events at their own pos; non-screen events go to the focus window
		const eventMask = eventMaskFromType(event.type);
		const isScreen = event.isScreen ?? Boolean(event.pos);
		if (!isScreen) {
			const focus = this.getFocusWindow();
			if (focus) yield focus;
			return;
		}
		const pos =
			eventMask &
			(ControllerButtonDownMask | ControllerButtonUpMask | (1 << EventType.ControllerAxis))
				? mousePos()
				: event.pos;
		let hitGameWindow = false;
		for (const win of this.windows) {
			// HIT_TEST (WindowManager.cpp:360–361) — the manager converts once.
			if (win.isVisible() && win.hitTest(win.convertPointFromScreen(pos))) {
				if (win === this.gameWin) hitGameWindow = true;
				yield win;
			}
		}
		if (this.gameWin && !hitGameWindow) yield this.gameWin;
	}

	/**
	 * DrawHUD (WindowManager.cpp:619–621) + HUDLock (WindowManager.h:59–72): push
	 * HUDBuf as the drawing target for the scoped HUD draw and pop it on dispose.
	 * Deviation: C++ RAII becomes a JS disposable (`using`); the video driver is
	 * passed per call (this engine injects video instead of holding a member).
	 */
	drawHUD(video) {
		if (!this.hudBuf) {
			Log(LogLevel.ERROR, "GUI", "DrawHUD: HUD buffer is not allocated");
			return { [Symbol.dispose]: () => {} };
		}
		// A host that draws the world itself does so before DrawWindows, which starts by clearing this
		// buffer: the arrows of the "Tracking" ability were wiped before anybody saw them (HUDLOST-1).
		if (this.services.gameWindowDrawnExternally && !this.hudDrawnEarly) {
			this.hudBuf.clear();
			this.hudDrawnEarly = true;
		}
		video?.pushDrawingBuffer?.(this.hudBuf);
		let popped = false;
		return {
			[Symbol.dispose]: () => {
				if (!popped) {
					popped = true;
					video?.popDrawingBuffer?.();
				}
			},
		};
	}

	/** DrawWindows (WindowManager.cpp:624–727). Faithful composition law: every
	 * visible window draws into its persistent back buffer (Window::WillDraw
	 * pushes it with the window's screen origin), then the HUD buffer (screen
	 * sized, cleared every frame) takes the modal window and the mouse tooltip.
	 * The pushed buffers stay on the Video stack; the driver's SwapBuffers
	 * composites them in push order (SDL20Video.cpp:295–315). The drawFrame flag drives
	 * DrawWindowFrame (the STON* ornate border sprites, :709–711, 588–617), which lands
	 * on the HUD buffer above every window. */
	drawWindows(video) {
		if (this.hudVideo !== video) {
			if (this.hudBuf) this.hudVideo?.destroyBuffer?.(this.hudBuf);
			this.hudBuf = null;
			this.hudVideo = video;
		}
		// Keep the ScreenSize() seam aligned with the actual video device
		// (upstream screen is the video's size; our hosts resize freely).
		this.screen = new Region(0, 0, video.screenSize?.w ?? 0, video.screenSize?.h ?? 0);
		const screen = this.screen;
		if (this.gameWin && (this.gameWin.frame.w !== screen.w || this.gameWin.frame.h !== screen.h)) {
			this.gameWin.setFrame(screen);
		}

		// HUDBuf (WindowManager.h; created in the upstream ctor) — the screen-sized
		// overlay buffer for the modal window and the tooltip.
		if (!this.hudBuf || this.hudBuf.rect.w !== screen.w || this.hudBuf.rect.h !== screen.h) {
			if (this.hudBuf) video.destroyBuffer?.(this.hudBuf);
			// WindowManager.cpp:61 — DISPLAY_ALPHA forces an alpha channel so the modal
			// HALFTRANS shadow, tooltip and cursor composite translucently (Video.h:63).
			this.hudBuf = video.createBuffer(
				new Region(0, 0, screen.w, screen.h),
				BufferFormat.DISPLAY_ALPHA,
			);
		}
		if (!this.hudBuf) {
			Log(LogLevel.ERROR, "GUI", "HUD buffer allocation failed ({}x{})", screen.w, screen.h);
			return;
		}
		if (!this.hudDrawnEarly) this.hudBuf.clear();
		this.hudDrawnEarly = false;

		// WindowManager.cpp:629–631 — upstream bails before anything (game window
		// included) when the window stack is empty. The interim host composites its
		// own world raster and still needs the HUD/cursor pass, so the bail applies
		// only to the engine-drawn path (gameWindowDrawnExternally seam).
		if (this.windows.length === 0 && !this.services.gameWindowDrawnExternally) return;

		// Draw the game window beneath everything else; it is not in the windows collection.
		// A host that already pushed its world raster keeps this as an input/cursor View
		// without compositing a second, empty game-window buffer over that raster.
		if (!this.services.gameWindowDrawnExternally) {
			if (this.gameWin?.isVisible()) {
				// WindowManager.cpp:635–643 — zoom scale buffer around the game draw
				const gc = this.services.getGameControl?.() ?? null;
				const scale = gc?.getScalePercent?.() ?? 100;
				if (scale !== 100) this.gameWin.useScaleBuffer(scale);
				else this.gameWin.dropScaleBuffer();
				this.gameWin.draw(video);
			} else if (this.gameWin) {
				// something must get drawn or else we get smearing (:649–655)
				const buffer = this.gameWin.drawWithoutComposition(video);
				if (buffer) {
					buffer.clear();
					video.pushDrawingBuffer(buffer);
				}
			}
		}
		// FADE-LOAD-1: Interface::LoadProgress draws in the middle of an area load (Interface.cpp
		// LoadProgress). A host that draws the world itself has pushed none then: there is nothing to
		// fade and no buffer to draw on, and the throw aborted the load.
		const worldDrawn = !this.services.gameWindowDrawnExternally || video.drawingBuffer !== null;
		if (worldDrawn && this.gameWin?.isVisible() && (this.fadeColor?.a ?? 0) > 0) {
			// fade in the screen (WindowManager.cpp:647–649), including an externally drawn world
			video.drawRect(screen, this.fadeColor, true, BlitFlags.BLENDED);
		}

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

		video.pushDrawingBuffer(this.hudBuf);

		let frameFlags = BlitFlags.NONE;
		if (modalWin) {
			if (modalWin.modalShadow !== ModalShadow.None) {
				if (modalWin.modalShadow === ModalShadow.Gray) frameFlags = BlitFlags.HALFTRANS;
				video.drawRect(screen, ColorBlack, true, frameFlags);
			}
			const modalBuffer = modalWin.drawWithoutComposition(video);
			if (modalBuffer) video.blitVideoBuffer(modalBuffer, new Point(), BlitFlags.BLENDED);
		}
		if (drawFrame) {
			this.drawWindowFrame(video, frameFlags);
		}

		// WindowManager.cpp:712–725 — InDebugMode(DebugMode::WINDOWS) draws the
		// tracking window outset +5 in red and the hover window outset +10 in white
		// (Region::ExpandAllSides grows the region, so it is drawn *around* the frame).
		// r1680 W10-UIC-4: the rects were inset by those amounts, i.e. drawn inside.
		if (inDebugMode(DebugMode.WINDOWS)) {
			if (this.trackingWin) {
				const r = new Region(this.trackingWin.frame);
				r.expandAllSides(5); // :716
				video.drawRect(r, ColorRed, false);
			}
			if (this.hoverWin) {
				const r = new Region(this.hoverWin.frame);
				r.expandAllSides(10); // :722
				video.drawRect(r, ColorWhite, false);
			}
		}

		this.drawMouse(video);

		// upstream clears the screen clip at the end of DrawWindows (:727)
		video.setScreenClip?.(null);
	}

	/**
	 * DrawMouse (WindowManager.cpp:478–497). The hint and the cursor are one decision:
	 * the arrow is drawn only while the tooltip has no text (or the game shows text
	 * on-screen, PST), so a hint is never overdrawn by the pointer it sits on
	 * (:493–495 — the only `DrawCursor(cursorPos)` call site, inside DrawMouse :478–497;
	 * on BG2 the unrolling scroll `TooltipBackground` is the pointer visual while the
	 * hint is up). The PST overhead lift needs
	 * GameControl::IsOverLastActor/GetOverheadOffset, both ported.
	 */
	drawMouse(video) {
		if (this.cursorFeedback === CursorFeedback.MOUSE_NONE) return;

		const { x, y } = mousePos(); // WindowManager.cpp:483
		const cursorPos = new Point(x, y);
		const tooltipPos = new Point(cursorPos.x, cursorPos.y);

		// pst displays actor name tooltips overhead, not at the mouse position
		// to disambiguate for portrait buttons, we unfortunately can't just check for
		// gameWin/gc focus (:483–490; core->GetGameControl is the getGameControl seam)
		const gc = this.services.getGameControl?.() ?? null;
		if (this.services.hasFeature?.(GFFlags.ONSCREEN_TEXT) && gc?.isOverLastActor(tooltipPos)) {
			tooltipPos.y -= gc.getOverheadOffset();
		}

		const tt = this.tooltip?.tt;
		// beside a plate the arrow stays (STATWHY-1)
		if (
			!tt ||
			tt.plate ||
			tt.textSize.isZero() ||
			this.services.hasFeature?.(GFFlags.ONSCREEN_TEXT)
		) {
			this.drawCursor(video, cursorPos);
		}
		this.drawTooltip(video, tooltipPos);
	}

	/**
	 * DrawCursor (WindowManager.cpp:499–529, MOUSE_NO_CURSOR guard :501–503) — the
	 * cursor draw priority is gamewin
	 * (its View::cursor, what Interface installs for drag items), then hoverwin
	 * (Window::Cursor, which falls through to the hovered view), then the pressed or
	 * released default pair. `assert(cur)` (:520) becomes a logged refusal: a host may
	 * boot without cursor art (Interface::LoadSprites is what fills the pair).
	 */
	drawCursor(video, pos) {
		if (this.cursorFeedback & CursorFeedback.MOUSE_NO_CURSOR) return;

		// Cursor draw priority (:503–507):
		// 1. gamewin cursor trumps all (we use this for drag items and some others)
		// 2. hoverwin cursor
		// 3. hoverview cursor
		// 4. WindowManager cursors
		let cur = this.gameWin ? (View.prototype.cursor.call(this.gameWin) ?? null) : null;
		if (!cur && this.hoverWin) cur = this.hoverWin.cursor();
		if (!cur) {
			// no cursor override (:516)
			cur = mouseDown() ? WindowManager.CursorMouseDown : WindowManager.CursorMouseUp;
		}
		if (!cur) {
			Log(
				LogLevel.WARNING,
				"GUI",
				"No cursor sprite to draw at ({}, {}): no cursor art is loaded",
				pos.x,
				pos.y,
			);
			return;
		}

		if (this.hoverWin?.isDisabledCursor()) {
			// draw greyed cursor (:521–522)
			video.blitGameSprite(cur, pos, BlitFlags.GREY | BlitFlags.BLENDED, ColorGray);
		} else {
			// draw normal cursor (:525)
			video.blitSprite(cur, pos);
		}
	}

	/** GetScreenshot (WindowManager.cpp:734–756): a shot of one window's buffer, or
	 * the whole screen redrawn without mouse elements, scaled down by ratio. The
	 * video driver's GetScreenshot is the injected seam (Video.js, Video.h:171). */
	getScreenshot(video, win = null, scaleDownRatio = 0) {
		let screenshot;
		if (win) {
			// "we don't really care if we are managing the window" (:737)
			const winBuf = win.drawWithoutComposition(video);
			screenshot = video.getScreenshot(new Region(new Point(0, 0), win.frame.size), winBuf);
		} else {
			const mouseState = this.setCursorFeedback(CursorFeedback.MOUSE_NONE);
			this.drawWindows(video);
			video.swapBuffers?.(0);
			screenshot = video.getScreenshot(this.screen);
			this.setCursorFeedback(mouseState);
		}
		if (scaleDownRatio) screenshot = video.spriteScaleDown(screenshot, scaleDownRatio);
		return screenshot;
	}

	/** GetScreenshotPreview (WindowManager.cpp:757–762) — the save-preview shot. */
	getScreenshotPreview(video) {
		return this.getScreenshot(video, this.gameWin, 5);
	}

	/**
	 * WinFrameEdge (WindowManager.cpp:764–802) — the ornate frame's edge image for the
	 * current screen width: `STON` + `08` (800 ≤ w < 1024) or `10` (w ≥ 1024), plus
	 * `L`/`R`/`T`/`B` per edge (0–3). Loaded as an image resource
	 * (`gamedata->GetResourceHolder<ImageMgr>(refstr)->GetSprite2D()`, :796–799, the
	 * `getImageMgr` seam) and cached — including a miss, so a screen without frame art
	 * asks once (winframes, WindowManager.h:83). Upstream's note about probing
	 * `CSTON<width><height>` custom art stands.
	 */
	winFrameEdge(edge) {
		const screen = this.screen;
		let ref = "STON";
		if (screen.w >= 800 && screen.w < 1024) ref += "08";
		else if (screen.w >= 1024) ref += "10";
		switch (edge) {
			case 0:
				ref += "L";
				break;
			case 1:
				ref += "R";
				break;
			case 2:
				ref += "T";
				break;
			case 3:
				ref += "B";
				break;
			default:
				break;
		}
		if (this.#winFrames.has(ref)) return this.#winFrames.get(ref);
		let frame = null;
		const im = this.services.getImageMgr?.(ref) ?? null;
		if (im) frame = im.getSprite2D?.() ?? null;
		if (!frame) {
			// Port addition (rule 12): upstream is silent. Most games have frames for some sizes of the screen only.
			Log(LogLevel.MESSAGE, "GUI", "Window frame edge '{}' unavailable", ref);
		}
		this.#winFrames.set(ref, frame);
		return frame;
	}

	/**
	 * DrawWindowFrame (WindowManager.cpp:588–617). The window buffers have no room for
	 * the frame and it applies once per frame no matter how many windows ask for it, so
	 * it is drawn on the current (HUD) buffer above everything else: the four edges
	 * centered against the screen — left/right vertically centered with the pair
	 * horizontally centered as a block, top/bottom filling between them.
	 */
	drawWindowFrame(video, flags) {
		// the frame is screen-space, so drop any window clip (:594)
		video.setScreenClip?.(null);
		const screen = this.screen;
		const leftEdge = this.winFrameEdge(0);
		if (!leftEdge) return; // "we assume if one fails, they all do" (:600–601)
		const rightEdge = this.winFrameEdge(1);
		const topEdge = this.winFrameEdge(2);
		const botEdge = this.winFrameEdge(3);

		const leftW = leftEdge.Frame.w;
		const rightW = rightEdge.Frame.w;
		const vMargin = Math.trunc((screen.h - leftEdge.Frame.h) / 2);
		// Also assume top and bottom are the same width. (:607)
		const hMargin = Math.trunc((screen.w - leftW - rightW - topEdge.Frame.w) / 2);
		// upstream's `const static Color dummy` is the all-zero tint; Video.blitGameSprite
		// only reads it under COLOR_TINT/GREY, which the frame never sets.
		const dummy = new Color();
		video.blitGameSprite(leftEdge, new Point(hMargin, vMargin), flags, dummy);
		video.blitGameSprite(rightEdge, new Point(screen.w - rightW - hMargin, vMargin), flags, dummy);
		video.blitGameSprite(topEdge, new Point(hMargin + leftW, vMargin), flags, dummy);
		video.blitGameSprite(
			botEdge,
			new Point(hMargin + leftW, screen.h - botEdge.Frame.h - vMargin),
			flags,
			dummy,
		);
	}

	/** DrawTooltip (WindowManager.cpp:531–586) — delayed, clamped, hover-driven. */
	drawTooltip(video, pos) {
		if (this.cursorFeedback & CursorFeedback.MOUSE_NO_TOOLTIPS) return;
		const tt = this.tooltip?.tt;
		if (!tt) return; // headless/no-tooltip seam (core->CreateTooltip returned nothing)

		if (this.trackingWin) {
			// if the mouse is held down we don't want tooltips
			WindowManager.TooltipTime = this.#milliseconds();
		}

		const currentText = tt.getText();
		// only use the delay the first time, otherwise drawing can flicker
		const delay = currentText.length === 0 ? WindowManager.ToolTipDelay : 0;
		if (this.tooltip.time !== WindowManager.TooltipTime + delay) {
			this.tooltip.time = WindowManager.TooltipTime + delay;
			if (this.hoverWin) {
				const text = this.hoverWin.tooltipText();
				// avoid a cacophony when long-pressing tab
				if (text !== currentText) this.tooltip.reset = true;
			} else {
				this.tooltip.reset = true;
			}
		}

		if (this.hoverWin && WindowManager.TooltipTime && this.#milliseconds() >= this.tooltip.time) {
			if (this.tooltip.reset) {
				// reset the tooltip and restart the sound
				const text = this.hoverWin.tooltipText();
				tt.setText(text);
				// core->GetAudioPlayback().PlayDefaultSound(DS_TOOLTIP, SFXChannel::GUI)
				// (WindowManager.cpp:562–568): the previous handle is stopped and
				// reset first. r1486: the port asked two services nothing ever
				// supplied, so no tooltip sound played at all.
				if (this.tooltip.tooltipSound) {
					this.tooltip.tooltipSound.stop?.();
					this.tooltip.tooltipSound = null;
				}
				if (text.length) {
					const playback = getAudioPlayback();
					if (playback) {
						this.tooltip.tooltipSound =
							playback.playDefaultSound(DS.DS_TOOLTIP, SFXChannel.GUI) ?? null;
					} else {
						// sounds skipped on this host (boot plan): upstream would play
						Log(LogLevel.DEBUG, "WindowManager", "DrawTooltip: no audio playback for DS_TOOLTIP");
					}
				}
				this.tooltip.reset = false;
			} else if (currentText.length) {
				// Port deviation (rule 25; TIPLIVE-1): upstream keeps the first text until the mouse moves, so a dead orc
				// was still "Uninjured". Who walks away or dies takes the hint along; no sound plays for it.
				const now = this.hoverWin.tooltipText();
				if (now !== currentText) tt.setText(now);
			}
			if (tt.getText().length === 0) {
				// nothing to draw
				return;
			}

			if (tt.plate) {
				tt.drawPlate(video, pos, this.screen); // port addition (STATWHY-1)
				return;
			}

			// clamp pos so that the TT is all visible (TT draws centered at pos)
			const halfW = Math.trunc(tt.textSize.w / 2) + 16;
			const halfH = Math.trunc(tt.textSize.h / 2) + 11;
			// Clamp(n, lo, hi) = max(lo, min(n, hi)) (globals.h:263) — the order matters
			// when hi < lo (halfW wider than half the screen): upstream yields lo, not hi.
			// The y lower bound is halfW, not halfH, exactly as WindowManager.cpp:580.
			// r1680 W10-UIC-11: both were written as min(max(n, lo), hi).
			const p = new Point(
				Math.max(halfW, Math.min(pos.x, this.screen.w - halfW)),
				Math.max(halfW, Math.min(pos.y, this.screen.h - halfH)),
			);

			tt.draw(video, p);
		} else if (this.tooltip.reset && currentText.length !== 0) {
			tt.setText("");
		}
	}

	/** DispatchEvent (WindowManager.cpp:399–474), for mouse, key and redraw events.
	 * The press/release routing keys off the EventMgr's live button state
	 * (EventMgr::MouseDown/FingerDown), exactly like upstream. */
	dispatchEvent(event) {
		if (event.type === EventType.RedrawRequest) {
			this.markAllDirty();
			return true;
		}
		const eventMask = eventMaskFromType(event.type);
		const isControllerButton = eventMask & (ControllerButtonUpMask | ControllerButtonDownMask);

		if (!mouseDown() && !fingerDown() && !isControllerButton) {
			if (event.type === EventType.MouseUp || event.type === EventType.TouchUp) {
				// we don't deliver mouse up events if there isn't a corresponding
				// mouse down (no trackingWin) (WindowManager.cpp:408–418)
				if (!this.trackingWin) return false;
				// WindowManager.cpp:413–417 — dispatch first, then clear, so
				// reentrant handlers still see the tracking window.
				const tracking = this.trackingWin;
				const drag = tracking.drag;
				if (!tracking.isDisabled() && tracking.isVisible()) tracking.dispatchEvent(event);
				this.trackingWin = null;
				if (drag) this.#dropInOtherWindow(drag, tracking, event);
				return false; // the final release stays unconsumed
			}
			if (event.type !== EventType.TouchGesture) this.trackingWin = null;
		} else if (event.pos && this.trackingWin && !isControllerButton) {
			const tracking = this.trackingWin;
			if (!tracking.isDisabled()) tracking.dispatchEvent(event);
			return true;
		}

		// WindowManager.cpp:430–436 — deliver to trackingWin before clearing it.
		if (event.type === EventType.ControllerButtonUp && this.trackingWin) {
			const tracking = this.trackingWin;
			if (!tracking.isDisabled() && tracking.isVisible()) tracking.dispatchEvent(event);
			this.trackingWin = null;
			return true;
		}

		// WindowManager.cpp:439 bails on windows.empty() alone (gameWin is
		// standalone upstream). Recorded deviation: the port also requires a
		// gameWin, because the headless host dispatches to gameWin with an empty
		// CHU stack (upstream always has the message window open in-game).
		if (this.windows.length === 0 && !this.gameWin) return false;

		// Mouse events restart the tooltip clock and re-evaluate hoverWin
		// (WindowManager.cpp:440–449); TAB drops the remaining tooltip delay.
		if (eventMask & AllMouseMask) {
			WindowManager.TooltipTime = this.#milliseconds();
			// handle when mouse leaves the window
			if (
				event.pos &&
				this.hoverWin &&
				!this.hoverWin.hitTest(this.hoverWin.convertPointFromScreen(event.pos))
			) {
				this.hoverWin.mouseLeave(event);
				this.hoverWin = null;
			}
		} else if (event.type === EventType.KeyDown && event.keycode === GEM_KEY.TAB) {
			if (WindowManager.TooltipTime + WindowManager.ToolTipDelay > this.#milliseconds()) {
				WindowManager.TooltipTime -= WindowManager.ToolTipDelay;
			}
		}

		// Upstream checks event.isScreen (WindowManager.cpp:458–467); hosts build
		// mouse/touch events directly, so a missing flag with a position counts as
		// screen — controller button events are flagged screen and carry no pos.
		const isScreenEvent = event.isScreen ?? Boolean(event.pos);
		for (const target of this.nextEventWindows(event)) {
			const disabled = target.isDisabled();
			const handled = disabled || this.#dispatchTo(target, event);
			// WindowManager.cpp:458–467 — no modal exception: an unhandled event on any
			// target ends the loop (falls through to `return false`)
			if (!handled) continue;
			// WindowManager.cpp:458–467 — a visible screen-event target becomes the
			// hover window and, on a press, the tracking window.
			if (isScreenEvent && target.isVisible()) {
				this.hoverWin = target;
				if (
					event.type === EventType.MouseDown ||
					event.type === EventType.TouchDown ||
					event.type === EventType.ControllerButtonDown
				) {
					this.trackingWin = target;
				}
			} else if (
				event.type === EventType.KeyDown &&
				event.keycode === GEM_KEY.ESCAPE &&
				disabled && // before the key: a window that closes itself on Escape is disabled by now
				(target.flags & (ViewFlags.Disabled | ViewFlags.IgnoreEvents)) === ViewFlags.Disabled
			) {
				target.close();
			}
			return true;
		}
		return false;
	}

	/**
	 * Port deviation (rule 25; DROPACROSS-1): upstream gives the release to the window of the press alone
	 * (WindowManager.cpp:408–418), so an item dragged from the inventory to a portrait stayed in the hand until a
	 * second click. The original gives it in one movement.
	 */
	#dropInOtherWindow(drag, from, event) {
		if (!event.pos) return;
		const over = this.nextEventWindows(event).next().value;
		if (!over || over === from || over.isDisabled()) return;
		let target = over.subviewAt(over.convertPointFromScreen(event.pos), false, true);
		while (target && !target.supportsAction?.(ControlAction.DragDropDest))
			target = target.superView;
		if (!target || target.isDisabled()) return;
		drag.source()?.pendingDrag?.(); // DRAGTWICE-1: the pick-up may still wait for the timers
		if (this.services?.getDraggedItem?.()) target.performAction(ControlAction.DragDropDest);
	}

	#dispatchTo(window, event) {
		// Screen-space event pos; Window::DispatchEvent converts once (Window.cpp:518).
		return window.dispatchEvent(event);
	}

	/** PORT ADDITION (r1705): the host lost pointer capture or hid the window. Upstream has no
	 * such path — a window close only nulls `trackingWin` (WindowManager.cpp:281–283), which is
	 * what `closeWindow` does — so a cancelled drag ends here rather than as a drop. */
	cancelPointerTracking() {
		const tracking = this.trackingWin;
		this.trackingWin = null;
		tracking?.cancelPointerTracking();
	}

	/** CloseWindow (WindowManager.cpp:260–318) — drop from stack, clear modal,
	 * hover and tracking; the window beneath the closed front window is redrawn
	 * and focused (the manual FocusGained is upstream's, because Focus() would
	 * think the closed window is still in front). Borderless modal closes play
	 * DS_WINDOW_CLOSE through the audio seam. */
	closeWindow(win) {
		// Port addition (rule 12): upstream is silent on these refusals.
		if (!win || win === this.gameWin) {
			Log(LogLevel.WARNING, "GUI", "CloseWindow refused: {}", !win ? "null window" : "game window");
			return;
		}
		const idx = this.windows.indexOf(win);
		if (idx < 0) {
			Log(LogLevel.WARNING, "GUI", "CloseWindow refused: window {} is not open", win.windowId);
			return;
		}
		// WindowManager.cpp:281–283 — upstream only forgets the tracking window here; it never
		// delivers a release, so a drag in flight is abandoned (its DragOp dies with the window),
		// never completed as a drop. `cancelPointerTracking` is the host lost-capture addition.
		if (win === this.trackingWin) this.trackingWin = null;
		if (win === this.modalWindow()) {
			if (win.flags & WindowFlags.Borderless && (win.flags & WindowFlags.NoSounds) === 0) {
				this.services.playDefaultSound?.(DS.DS_WINDOW_CLOSE, SFXChannel.GUI); // WindowManager.cpp:148
			}
			win.setFlags(WindowFlags.Modal, BitOp.NAND);
		}
		if (win === this.hoverWin) this.hoverWin = null;
		const isFront = idx === 0;
		this.windows.splice(idx, 1);
		// WindowManager.cpp:286–290 — the window that shifted into the erased slot,
		// not always the new front
		const newFrontWin = this.windows[idx] ?? null;
		if (newFrontWin) {
			newFrontWin.markDirty();
			if (isFront && newFrontWin.isVisible()) {
				newFrontWin.focus();
				newFrontWin.focusGained();
			}
		}
		win.setVisible(false);
		win.setDisabled(true);
		// WindowManager.cpp:298 — the window object is queued, not deleted: a
		// control callback may still be running inside it. Port deviation: the
		// scripting refs are dropped right away (upstream keeps the controls'
		// refs until DestroyClosedWindows deletes the object) because several
		// engines may live in one JS process and the alias registry is process
		// wide; the closed window is already script-inaccessible by contract
		// ("regardless, the closed window is inaccessible for gui scripts").
		this.closedWindows.push(win);
		destroyViewTree(win);
	}

	/** OrderRelativeTo (WindowManager.cpp:196–246) — move win next to win2;
	 * when the front window changes the tracking window drops (when it was the
	 * moved window in that direction), hoverWin is recomputed at the current
	 * pointer position, and the old/new front windows see FocusLost/FocusGained. */
	orderRelativeTo(win, win2, front) {
		// WindowManager.cpp:198–200 — win == nullptr || win == win2 → false
		if (win == null || win === win2) return false;
		// WindowManager.cpp:206 — oldFront is captured BEFORE the reorder
		const oldFront = this.windows[0];
		// WindowManager.cpp:209–216 — membership is checked only inside the
		// `size() > 1 && win != win2` branch; a single window (or win === win2)
		// is an automatic success and falls through to `return true`.
		if (this.windows.length > 1 && win !== win2) {
			const idx = this.windows.indexOf(win);
			if (idx < 0 || !this.isOpenWindow(win2)) {
				// Port addition (rule 12): upstream returns false silently. The game window is behind all others and never in
				// the list, so giving it the focus while one is open changes no order: a note (QUIETLOG-1).
				Log(
					win === this.gameWin ? LogLevel.MESSAGE : LogLevel.WARNING,
					"GUI",
					"OrderRelativeTo refused: {} or {} not an open window",
					win?.windowId,
					win2?.windowId,
				);
				return false;
			}
			this.windows.splice(idx, 1);
			const targetIndex = this.windows.indexOf(win2) + (front ? 0 : 1);
			this.windows.splice(targetIndex, 0, win);
		}
		// WindowManager.cpp:218–219 — frontWin is taken AFTER the reorder; the
		// tooltip clock resets on a front change even for a single window.
		const frontWin = this.windows[0];
		if ((front && frontWin === win2) || win === frontWin) WindowManager.TooltipTime = 0;
		// WindowManager.cpp:222–240 — only reachable when the reorder actually
		// changed the front window (w7 V2: frontWin must be read after the splice).
		if (oldFront !== frontWin) {
			if (front) {
				if (this.trackingWin === win2) this.trackingWin = null;
			} else if (this.trackingWin === win) {
				this.trackingWin = null;
			}
			const motion = EventMgr.createMouseMotionEvent(mousePos(), 0); // WindowManager.cpp:230
			for (const target of this.nextEventWindows(motion)) {
				this.hoverWin = target;
				break;
			}
			oldFront?.focusLost();
			frontWin?.focusGained();
		}
		return true;
	}

	/** OrderFront / OrderBack (WindowManager.cpp:190–201).
	 * Both start with `assert(!windows.empty()); // win should be contained in windows`. An
	 * empty list means the caller passed a window that was never opened, which a JS build
	 * cannot abort on: it is reported and refused (rule 12, r1705) instead of being handed to
	 * orderRelativeTo(win, undefined), which would only report "not an open window". */
	orderFront(win) {
		if (!this.windows.length) return this.#emptyOrderRefusal("OrderFront", win);
		win.setVisible(true);
		return this.orderRelativeTo(win, this.windows[0], true);
	}
	orderBack(win) {
		if (!this.windows.length) return this.#emptyOrderRefusal("OrderBack", win);
		return this.orderRelativeTo(win, this.windows[this.windows.length - 1], false);
	}
	#emptyOrderRefusal(caller, win) {
		Log(
			LogLevel.WARNING,
			"GUI",
			"{} refused: no window is open (`assert(!windows.empty())`, WindowManager.cpp:185,192), asked for {}",
			caller,
			win?.windowId ?? "null",
		);
		return false;
	}

	/** FocusWindow (WindowManager.cpp:161–181) — focus is only possible above the
	 * topmost modal; ordering the game window to the front raises EF_CONTROL so
	 * the GUI follows the game layer. A disabled window can be raised but not
	 * focused (the return reports that). */
	focusWindow(win) {
		const modal = this.modalWindow();
		if (modal && win !== modal) {
			const mi = this.windows.indexOf(modal);
			const wi = this.windows.indexOf(win);
			if (wi === -1 || wi < mi) {
				// Port addition (rule 12): upstream returns false silently. ModalWindow() is
				// always windows.front() (WindowManager.cpp:132–136), so the search from it
				// (:166–170) misses only a window that is not open at all (r2301: the old text
				// said "behind the modal window", which cannot happen).
				// The game window is never in that list and waits behind the loading screen (QUIETLOG-1).
				Log(
					win === this.gameWin ? LogLevel.MESSAGE : LogLevel.WARNING,
					"GUI",
					"FocusWindow refused: window {} is not open (modal window {} is up)",
					win?.windowId,
					modal.windowId,
				);
				return false;
			}
		}
		if (this.orderFront(win)) {
			if (win === this.gameWin) this.services.setEventFlag?.(EventFlags.CONTROL);
			return !win.isDisabled();
		}
		return false;
	}

	/** PresentModalWindow (WindowManager.cpp:139–155). */
	presentModalWindow(win) {
		if (!this.isOpenWindow(win)) {
			// Port addition (rule 12): upstream returns false silently
			Log(
				LogLevel.WARNING,
				"GUI",
				"PresentModalWindow refused: window {} is not open",
				win?.windowId,
			);
			return false;
		}
		this.orderFront(win);
		win.setDisabled(false);
		win.setFlags(WindowFlags.Modal, BitOp.OR);
		if (win.flags & WindowFlags.Borderless && (win.flags & WindowFlags.NoSounds) === 0) {
			this.services.playDefaultSound?.(DS.DS_WINDOW_OPEN, SFXChannel.GUI); // WindowManager.cpp:271
		}
		return true;
	}

	/** DestroyClosedWindows (WindowManager.cpp:111–124) — drop the queued
	 * windows once no callback is running inside them. `delete win` here is
	 * ~Window: its back/scale VideoBufferPtrs are released (Window.dispose — the
	 * video buffers are not garbage-collected, Video::DestroyBuffer frees them); the
	 * object itself is freed by GC and the scripting-ref purge (View.cpp:35–47)
	 * already happened in CloseWindow. Called from MakeWindow (WindowManager.cpp:246)
	 * like upstream. */
	destroyClosedWindows() {
		// WindowManager.cpp:117 — a window still running a control callback
		// (InActionHandler) stays queued; the rest are disposed
		const kept = [];
		for (const win of this.closedWindows) {
			if (win.inActionHandler?.() === true) kept.push(win);
			else {
				win.dispose?.();
				win.manager = null;
			}
		}
		this.closedWindows = kept;
	}

	/** CloseAllWindows (WindowManager.cpp:304–310): force every window to close
	 * and delete itself. The upstream assert(windows.empty()) becomes a logged
	 * refusal (rule 12) — a surviving window means a Close callback kept it. */
	closeAllWindows() {
		for (const win of [...this.windows]) {
			win.setFlags(WindowFlags.DestroyOnClose, BitOp.OR); // :306 force delete
			win.close(); // :307
		}
		if (this.windows.length) {
			Log(
				LogLevel.ERROR,
				"WindowManager",
				`CloseAllWindows: ${this.windows.length} window(s) survived (:309)`,
			);
		}
	}

	/** ~WindowManager (WindowManager.cpp:78–86) — teardown: CloseAllWindows, then
	 * DestroyClosedWindows so queued closed windows release their video buffers
	 * (rule 21: a re-boot path must not leak them — w8 V7; previously
	 * destroyClosedWindows was reachable only from makeWindow). The upstream
	 * assert(closedWindows.empty()) becomes a logged refusal (rule 12). */
	dispose() {
		this.closeAllWindows();
		this.destroyClosedWindows();
		if (this.closedWindows.length) {
			Log(
				LogLevel.ERROR,
				"WindowManager",
				`~WindowManager: ${this.closedWindows.length} closed window(s) still in a callback (:82)`,
			);
		}
		if (this.gameWin) {
			destroyViewTree(this.gameWin);
			this.gameWin.dispose();
			this.gameWin.manager = null;
			this.gameWin = null; // delete gameWin (:84)
		}
		if (this.hudBuf) this.hudVideo?.destroyBuffer?.(this.hudBuf);
		this.hudBuf = null;
		this.hudVideo = null;
	}

	/** HotKey (WindowManager.cpp:313–329): Ctrl-F toggles fullscreen (the
	 * dictionary mirrors the mode), the grab pseudo-key toggles input grab.
	 * Only a fresh key-down counts (:314). video seam: toggleFullscreenMode /
	 * toggleGrabInput on services. */
	hotKey(event) {
		if (event.type !== EventType.KeyDown || event.repeats !== 1) return false; // :314
		const vars = getDictionary();
		switch (event.keycode) {
			case 0x66 /* 'f' */:
				{
					this.services.toggleFullscreenMode?.(); // :318
					const fullscreen = vars?.get?.("Full Screen", 0) ?? 0; // :319
					vars?.set?.("Full Screen", fullscreen ? 0 : 1); // :320
					return true; // :321
				}
			case GEM_KEY.GRAB:
				this.services.toggleGrabInput?.(); // :323
				return true; // :324
			default:
				return false; // :326
		}
	}

	/** MarkAllDirty (WindowManager.cpp:70–75) — every open window repaints. */
	markAllDirty() {
		for (const w of this.windows) w.markDirty();
	}
}
