// Pins for GUI View (View.cpp): hit-test flags/frame, topmost subview, autoresize,
// coordinate conversion, visibility flags.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AutoresizeFlags, View, ViewFlags } from "../src/core/GUI/View.js";
import { BitOp } from "../src/core/globals.js";
import { Point, Region } from "../src/core/Region.js";
import { Color } from "../src/core/RGBAColor.js";
import { Sprite2D } from "../src/core/Sprite2D.js";
import { PixelFormat } from "../src/core/Video/Pixels.js";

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
	assert.equal(root.subviewAt({ x: 10, y: 10 }), b, "topmost");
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
	root.addSubview(back);
	root.addSubview(front);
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
		[sprite, new Point(13, 9), frame],
	]);
});
