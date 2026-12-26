// Pins for GUI View (View.cpp): hit-test flags/frame, topmost subview, autoresize,
// coordinate conversion, visibility flags.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { BlitFlags, Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { PixelFormat } from "@gemrb-js/formats/core/Video/Pixels.js";
import { AutoresizeFlags, View, ViewFlags } from "../src/core/GUI/View.js";
import { Window } from "../src/core/GUI/Window.js";

test("View: hit-test respects frame + Invisible/IgnoreEvents", () => {
	const v = new View(new Region(0, 0, 10, 10));
	assert.equal(v.hitTest({ x: 5, y: 5 }), true);
	assert.equal(v.hitTest({ x: 15, y: 5 }), false);
	v.setFlags(ViewFlags.Invisible, BitOp.OR);
	assert.equal(v.hitTest({ x: 5, y: 5 }), false);
	assert.equal(v.isVisible(), false);
});

test("View: subviewAt returns topmost; coordinate conversion", () => {
	const root = new View(new Region(0, 0, 100, 100));
	const a = new View(new Region(0, 0, 50, 50));
	const b = new View(new Region(0, 0, 50, 50));
	root.addSubview(a);
	root.addSubview(b);
	// no sibling → inserted at the back (View.cpp:398–404): a stays in front
	assert.deepEqual(root.subViews, [b, a]);
	assert.equal(root.subviewAt({ x: 10, y: 10 }), a, "topmost");
	const ps = a.convertPointToSuper({ x: 5, y: 5 });
	assert.equal(ps.x, 5);
	assert.equal(ps.y, 5);
	const c = new View(new Region(10, 10, 20, 20));
	root.addSubview(c);
	const pf = c.convertPointFromSuper({ x: 15, y: 15 });
	assert.equal(pf.x, 5);
	assert.equal(pf.y, 5);
	const nested = new View(new Region(3, 4, 5, 6));
	c.addSubview(nested);
	const local = new Point(1, 2);
	const absolute = nested.convertPointToWindow(local);
	assert.deepEqual(absolute, new Point(14, 16));
	assert.deepEqual(nested.convertPointFromWindow(absolute), local);
});

test("View: autoresize right keeps left, grows width", () => {
	const root = new View(new Region(0, 0, 100, 100));
	const s = new View(new Region(0, 0, 100, 10));
	s.setAutoResizeFlags(AutoresizeFlags.ResizeLeft | AutoresizeFlags.ResizeRight, BitOp.OR);
	root.addSubview(s);
	root.setFrameSize({ w: 150, h: 100 });
	assert.equal(s.frame.w, 150, "width grows with parent");
	assert.equal(s.frame.x, 0);
});

test("View: transparent sprite pixels let a hit reach the underlying view (View.cpp:491–530)", () => {
	const root = new View(new Region(0, 0, 10, 10));
	const back = new View(new Region(2, 3, 2, 1));
	const front = new View(new Region(2, 3, 2, 1));
	root.addSubview(front);
	root.addSubview(back); // goes behind front (View.cpp:398–404)
	const sprite = new Sprite2D(
		new Region(0, 0, 2, 1),
		Uint8Array.of(10, 20, 30, 0, 10, 20, 30, 128),
		PixelFormat.rgba32Bit(),
	);
	front.dirty = false;
	front.setBackground(sprite);
	assert.equal(front.needsDraw(), true);
	assert.equal(front.isOpaque(), false);
	assert.equal(root.subviewAt({ x: 2, y: 3 }), back);
	assert.equal(root.subviewAt({ x: 2, y: 3 }, true), front);
	assert.equal(root.subviewAt({ x: 3, y: 3 }), front);

	front.setBackground(sprite, new Color(50, 60, 70, 255));
	assert.equal(front.isOpaque(), true);
	assert.equal(root.subviewAt({ x: 2, y: 3 }), front);
});

test("View draws its fill before the background sprite and offsets the sprite origin", () => {
	const view = new View(new Region(0, 0, 9, 7));
	const sprite = new Sprite2D(new Region(2, -3, 8, 6));
	const color = new Color(40, 50, 60, 127);
	view.setBackground(sprite, color);
	const frame = new Region(11, 12, 9, 7);
	const calls = [];
	view.drawBackground(
		{
			drawRect: (...args) => calls.push(args),
			blitSprite: (...args) => calls.push(args),
		},
		frame,
	);
	assert.deepEqual(calls, [
		[frame, color, true],
		[sprite, new Point(13, 9), frame, BlitFlags.NONE],
	]);
});

test("View: AddedToView/RemovedFromView rebind the window; GetWindow walks the chain (View.cpp:475–489,555–563)", () => {
	const win = new Window(new Region(0, 0, 100, 100));
	const mid = new View(new Region(5, 5, 50, 50));
	const leaf = new View(new Region(1, 1, 10, 10));
	win.addSubview(mid);
	mid.addSubview(leaf);
	assert.equal(leaf.window, win);
	assert.equal(leaf.getWindow(), win);
	assert.equal(win.getWindow(), win); // a window root is its own window
	assert.equal(new View().getWindow(), null);

	mid.removeSubview(leaf);
	assert.equal(leaf.window, null);
	assert.equal(leaf.getWindow(), null);

	// re-adding to another window rebinds the whole subtree
	const other = new Window(new Region(0, 0, 100, 100));
	other.addSubview(leaf);
	assert.equal(leaf.getWindow(), other);
});

test("View: ConvertRegionToScreen/FromScreen apply the window origin (View.cpp:382–390)", () => {
	const win = new Window(new Region(30, 40, 100, 100));
	const nested = new View(new Region(5, 6, 10, 10));
	win.addSubview(nested);
	assert.deepEqual(nested.convertRegionToScreen(new Region(1, 2, 3, 4)), new Region(36, 48, 3, 4));
	assert.deepEqual(
		nested.convertRegionFromScreen(new Region(36, 48, 3, 4)),
		new Region(1, 2, 3, 4),
	);
});

test("View: SetEventProxy resolves the chain; GetEventProxy returns the target", () => {
	const a = new View();
	const b = new View();
	const c = new View();
	b.setEventProxy(c); // resolves b → c
	a.setEventProxy(b); // the chain is resolved at set time: a → c
	assert.equal(a.getEventProxy(), c);
	assert.equal(b.getEventProxy(), c);
});

test("View::MouseWheelScroll scales step receivers and passes per-pixel deltas raw (View.cpp:749–770)", () => {
	const win = new Window(new Region(0, 0, 100, 100), {
		services: { getMouseScrollSpeed: () => 14 },
	});

	// per-pixel receiver: every delta arrives untouched
	const pixel = new View(new Region(0, 0, 50, 50));
	win.addSubview(pixel);
	const seen = [];
	pixel.onMouseWheelScroll = (d) => {
		seen.push([d.x, d.y]);
		return true;
	};
	pixel.mouseWheelScroll(new Point(3, 28));
	assert.deepEqual(seen, [[3, 28]]);

	// step receiver: 28/14 = 2 steps; a partial click is one step, never zero
	class StepView extends View {
		isPerPixelScrollable() {
			return false;
		}
	}
	const step = new StepView(new Region(0, 0, 50, 50));
	win.addSubview(step);
	const steps = [];
	step.onMouseWheelScroll = (d) => {
		steps.push([d.x, d.y]);
		return true;
	};
	step.mouseWheelScroll(new Point(0, 28));
	step.mouseWheelScroll(new Point(0, -3));
	step.mouseWheelScroll(new Point(1, 0));
	assert.deepEqual(steps, [
		[0, 2],
		[0, -1],
		[1, 0],
	]);
});

test("View::MouseWheelScroll gives the scaled delta to a proxy and bubbles unhandled deltas (View.cpp:673–684,751)", () => {
	const win = new Window(new Region(0, 0, 100, 100), {
		services: { getMouseScrollSpeed: () => 10 },
	});
	class StepView extends View {
		isPerPixelScrollable() {
			return false;
		}
	}
	const outer = new StepView(new Region(0, 0, 80, 80));
	win.addSubview(outer);
	const inner = new View(new Region(0, 0, 40, 40));
	outer.addSubview(inner);

	const outerSeen = [];
	outer.onMouseWheelScroll = (d) => {
		outerSeen.push(d.y);
		return true;
	};
	const innerSeen = [];
	inner.onMouseWheelScroll = (d) => {
		innerSeen.push(d.y);
		return false; // decline → bubble to the outer step view
	};
	inner.mouseWheelScroll(new Point(0, 30));
	assert.deepEqual(innerSeen, [30]); // per-pixel inner keeps the raw delta
	assert.deepEqual(outerSeen, [3]); // the step outer scales on its own entry

	// a proxy receives the delta already scaled by the receiver's step size
	const proxySeen = [];
	inner.setEventProxy(outer);
	outer.onMouseWheelScroll = (d) => {
		proxySeen.push(d.y);
		return false;
	};
	inner.mouseWheelScroll(new Point(0, 25));
	assert.deepEqual(proxySeen, [2]); // 25/10 → 2, the proxy path does not bubble
	assert.deepEqual(innerSeen, [30]); // a proxy replaces the view's own handler
});

test("Window::Cursor prefers the window override, then the hovered view (Window.cpp:231–253)", () => {
	const win = new Window(new Region(0, 0, 50, 50), { services: {} });
	assert.equal(win.cursor(), null);

	const hoverSprite = { id: "hover" };
	const hover = new View(new Region(0, 0, 10, 10));
	hover.setCursor(hoverSprite);
	win.addSubview(hover);
	win.hoverView = hover;
	assert.equal(win.cursor(), hoverSprite);
	assert.equal(hover.getEventProxy?.(), null);

	const own = { id: "own" };
	win.setCursor(own);
	assert.equal(win.cursor(), own);

	// The dragged item is not a Window::Cursor source: Interface::DragItem installs it
	// with GetGameWindow()->SetCursor (Interface.cpp:3155), i.e. through the window's
	// own View::cursor above (round 1461 — the host stand-in is gone).
	win.manager.services.getDraggedItem = () => ({ cursor: { id: "drag" } });
	assert.equal(win.cursor(), own);

	// the port has no debug VIEWS mode, so the base never flags a disabled cursor
	assert.equal(win.isDisabledCursor(), false);
});
