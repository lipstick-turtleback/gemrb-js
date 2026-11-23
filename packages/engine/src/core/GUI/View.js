// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/View.cpp core/GUI/View.h
// Purpose: View implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { BitOp, setBits } from "../globals.js";
import { LogLevel } from "../Logging/Logger.js";
import { log as Log } from "../Logging/Logging.js";
import { Point, Region, Size } from "../Region.js";
import { Color } from "../RGBAColor.js";
import { ScriptEngine } from "../ScriptEngine.js";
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

/** ViewFlags (View.h:56–60). */
export const ViewFlags = Object.freeze({
	Invisible: 1 << 30,
	Disabled: 1 << 29,
	IgnoreEvents: 1 << 28,
});

/** Counter backing RemoveScriptingRef's unique "__DEL__" tombstone ids
 * (View.cpp:914–918 — `static ScriptingId id = 0`). */
let removeScriptingId = 0;

/** View (View.cpp) — the base GUI element. */
export class View {
	constructor(frame = new Region()) {
		this.frame = new Region(frame);
		this.flags = 0;
		this.autoResizeFlags = AutoresizeFlags.ResizeNone;
		this.subViews = [];
		this.superView = null;
		this.window = null;
		this.eventProxy = null;
		this.background = null;
		this.backgroundColor = null;
		this.tooltip = ""; // View.h:250–251
		this.dirty = true;
		/** scriptingRefs (View.h:71) — aliases registered with the ScriptEngine. */
		this.scriptingRefs = [];
	}

	Frame() {
		return this.frame;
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
		}
		return this.flags !== old;
	}

	setAutoResizeFlags(argFlags, opcode) {
		this.autoResizeFlags = setBits(this.autoResizeFlags, argFlags, opcode);
	}

	setVisible(vis) {
		this.setFlags(ViewFlags.Invisible, vis ? BitOp.NAND : BitOp.OR);
	}
	isVisible() {
		return !(this.flags & ViewFlags.Invisible);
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

	/** SetEventProxy (View.cpp:67–74) resolves to the last proxy. */
	setEventProxy(proxy) {
		let target = proxy;
		while (target?.eventProxy) target = target.eventProxy;
		if (target !== this) this.eventProxy = target;
	}

	/** KeyPress and KeyRelease (View.cpp:686–699) dispatch straight to the proxy or view. */
	keyPress(key, mod) {
		return (this.eventProxy ?? this).onKeyPress?.(key, mod) ?? false;
	}
	keyRelease(key, mod) {
		return (this.eventProxy ?? this).onKeyRelease?.(key, mod) ?? false;
	}

	/** TextInput (View.cpp:702–708) — typed characters reach the proxy or view. */
	textInput(te) {
		(this.eventProxy ?? this).onTextInput?.(te);
	}

	/** DidFocus / DidUnFocus (View.h:220–221) — focus-change hooks. */
	didFocus() {}
	didUnFocus() {}
	/** TracksMouseDown (View.h:223). A tracking view receives mouse up outside its frame. */
	tracksMouseDown() {
		return false;
	}

	/** SetTooltip (View.cpp:658–662) — TrimString for proper vertical alignment. */
	setTooltip(string) {
		this.tooltip = String(string ?? "").trim();
	}

	/** TooltipText (View.h:251) — the string WindowManager shows after its delay. */
	tooltipText() {
		return this.tooltip;
	}

	/** MouseEnter / MouseLeave (View.cpp:710–727) fire the OnMouse* hooks. */
	mouseEnter(event) {
		this.onMouseEnter?.(event);
	}
	mouseLeave(event) {
		this.onMouseLeave?.(event);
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
		video.blitSprite(sprite, new Point(frame.x + sprite.Frame.x, frame.y + sprite.Frame.y), frame);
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

	/** SubviewAt (View.cpp) — topmost (reverse order) hit, optionally recursive. */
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

	/** AddSubviewInFrontOfView (View.cpp) — insert front after back (or at end). */
	addSubviewInFrontOfView(front, back = null) {
		if (!front) return;
		if (front.superView && front.superView !== this) front.superView.removeSubview(front);
		let idx = this.subViews.length;
		if (back) {
			const bi = this.subViews.indexOf(back);
			if (bi >= 0) idx = bi + 1;
		}
		const existing = this.subViews.indexOf(front);
		if (existing >= 0) this.subViews.splice(existing, 1);
		this.subViews.splice(Math.min(idx, this.subViews.length), 0, front);
		front.superView = this;
		front.addedToWindow(this.window);
		front.markDirty();
		this.markDirty();
		// View.cpp:419–428 notifies every ancestor about a newly attached view.
		for (let ancestor = this; ancestor; ancestor = ancestor.superView) {
			ancestor.subviewAdded(front, this);
		}
	}

	addSubview(v) {
		this.addSubviewInFrontOfView(v, null);
	}

	/** RemoveSubview (View.cpp). */
	removeSubview(v) {
		const i = this.subViews.indexOf(v);
		if (i < 0) return null;
		this.subViews.splice(i, 1);
		v.superView = null;
		v.addedToWindow(null);
		this.markDirty();
		// View.cpp:446–455 delivers removals after unlinking the subtree.
		for (let ancestor = this; ancestor; ancestor = ancestor.superView) {
			ancestor.subviewRemoved(v, this);
		}
		return v;
	}

	removeFromSuperview() {
		return this.superView ? this.superView.removeSubview(this) : null;
	}

	/** ContainsView (View.cpp) — recursive membership. */
	containsView(view) {
		if (this === view) return true;
		for (const s of this.subViews) {
			if (s.containsView(view)) return true;
		}
		return false;
	}

	/** AddedToWindow (View.cpp:467–488), including descendants when reparented. */
	addedToWindow(window) {
		this.window = window;
		for (const child of this.subViews) child.addedToWindow(window);
	}

	subviewAdded(_view, _parent) {}
	subviewRemoved(_view, _parent) {}

	/** ConvertPointToSuper/FromSuper (View.cpp). */
	convertPointToSuper(p) {
		return new Point(p.x + this.frame.x, p.y + this.frame.y);
	}
	convertPointFromSuper(p) {
		return new Point(p.x - this.frame.x, p.y - this.frame.y);
	}

	/** ToWindow/FromWindow (View.cpp:310–338): the chain ends at the null
	 * superView, so a Window root's coordinates stay window-local; upstream
	 * applies the window position at composition through the window's back
	 * buffer (Window::WillDraw → backBuffer->SetOrigin, Window.cpp:170–179). */
	convertPointToWindow(p) {
		if (this.superView) return this.superView.convertPointToWindow(this.convertPointToSuper(p));
		return new Point(p.x, p.y); // NULL superView is the window/screen origin
	}
	convertPointFromWindow(p) {
		if (this.superView) return this.convertPointFromSuper(this.superView.convertPointFromWindow(p));
		return this.convertPointFromSuper(p); // NULL superView is the window/screen origin
	}
	/** ConvertRegionToWindow/FromWindow (View.cpp:379–390). */
	convertRegionToWindow(r) {
		const origin = this.convertPointToWindow(r.origin);
		return new Region(origin.x, origin.y, r.w, r.h);
	}
	convertRegionFromWindow(r) {
		const origin = this.convertPointFromWindow(r.origin);
		return new Region(origin.x, origin.y, r.w, r.h);
	}
	/** ConvertPointToScreen/FromScreen (View.cpp:338–356). Upstream walks the
	 * same superView chain as ToWindow/FromWindow (the difference is only
	 * virtuality — GameControl overrides FromScreen for zoom), so they alias the
	 * same window-terminus chain. */
	convertPointToScreen(p) {
		return this.convertPointToWindow(p);
	}
	convertPointFromScreen(p) {
		return this.convertPointFromWindow(p);
	}

	/** SetFrame (View.cpp) — resize subviews per autoresize flags. */
	setFrame(r) {
		const oldSize = new Size(this.frame.w, this.frame.h);
		this.frame = new Region(r);
		if (!oldSize.equals(this.frame.size)) this.resizeSubviews(oldSize);
		this.markDirty();
	}
	setFrameOrigin(p) {
		this.setFrame(new Region(p.x, p.y, this.frame.w, this.frame.h));
	}
	setFrameSize(s) {
		this.setFrame(new Region(this.frame.x, this.frame.y, s.w, s.h));
	}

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
	}

	markDirty() {
		this.dirty = true;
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

	/** DrawingFrame (View.cpp:190–193) — the frame in window/screen coordinates. */
	drawingFrame() {
		const p = this.convertPointToWindow(new Point());
		return new Region(p.x, p.y, this.frame.w, this.frame.h);
	}

	/** HasBackground (View.cpp:198–201). */
	hasBackground() {
		return (this.backgroundColor?.a ?? 0) > 0 || Boolean(this.background);
	}

	/** DrawSubviews (View.cpp:187–191). */
	drawSubviews(video) {
		for (const subview of this.subViews) {
			subview.draw(video);
		}
	}

	/** WillDraw / DidDraw (View.h:97–98) — subclass notification hooks.
	 * ScrollView::ContentView clips here (ScrollView.cpp:72–91). */
	willDraw(video, drawFrame, clip) {}
	didDraw(video, drawFrame, clip) {}

	/** DrawSelf / DrawAfterSubviews (View.h:103–104) — subclass raster hooks. */
	drawSelf(video, drawFrame, clip) {}
	drawAfterSubviews(video, drawFrame, clip) {}

	/** Draw (View.cpp:237–273) — clip to the frame, draw if needed, recurse.
	 * Deviations (both documented in gui-fonts.md "Draw chain" + decisions.md):
	 * boolean dirty flag replaces the upstream DirtyAreas rectangle list, so
	 * InvalidateSubviews / InvalidateDirtySubviewRegions are inert; the debug
	 * VIEWS outline is omitted; video is threaded through as a parameter
	 * because the port has no global VideoDriver. */
	draw(video) {
		if (this.flags & ViewFlags.Invisible) return;

		const clip = video.screenClip;
		const drawFrame = this.drawingFrame();
		const intersect = clip.intersect(drawFrame);
		if (intersect.size.isInvalid()) return; // outside the window/screen

		// clip drawing to the view bounds, then restore after drawing
		video.setScreenClip(intersect);

		const needsDraw = this.needsDraw(); // before willDraw, else an animation update gets missed (View.cpp:252 comment)
		// notify subclasses that drawing is about to happen
		this.willDraw(video, drawFrame, intersect);

		if (needsDraw) {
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

		// restore the screen clip (View.cpp:306–308)
		video.setScreenClip(clip);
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

	/** GetScriptingRef (View.cpp:962–967) no-arg overload — the first alias. */
	firstScriptingRef() {
		return this.scriptingRefs[0] ?? null;
	}

	/** GetScriptingRef (View.cpp:948–960) — find our alias by id + group. */
	getScriptingRef(id, group) {
		return this.scriptingRefs.find((r) => r.Id === id && r.scriptingGroup() === group) ?? null;
	}

	/** FlagsChanged — subclass override hook. */
	flagsChanged(_oldFlags) {}
}
