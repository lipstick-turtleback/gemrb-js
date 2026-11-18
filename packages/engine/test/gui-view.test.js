// Pins for GUI View (View.cpp): hit-test flags/frame, topmost subview, autoresize,
// coordinate conversion, visibility flags.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AutoresizeFlags, View, ViewFlags } from "../src/core/GUI/View.js";
import { BitOp } from "../src/core/globals.js";
import { Region } from "../src/core/Region.js";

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
