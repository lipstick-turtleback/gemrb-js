// SPDX-License-Identifier: GPL-2.0-or-later
// r1616 — ScrollView laws pinned (ScrollView.cpp:294–402, ported but untested):
//   - CanScroll (ScrollView.cpp:294–299): content bigger than the content
//     region (which shrinks by visible scrollbars) plus the delta, both axes.
//   - ToggleScrollbar (:154–176): no-op when already in state; hide zeroes the
//     frame dimension (saving it in savedSBSize), show restores it.
//   - UpdateScrollbars (:178–202): vscroll shown when content taller than the
//     viewport (unless IgnoreEvents), range set to the overflow, value set to
//     -origin.y.

import assert from "node:assert/strict";
import test from "node:test";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY, GEM_MB } from "../src/core/GUI/EventMgr.js";
import { ScrollBar } from "../src/core/GUI/ScrollBar.js";
import { ScrollView } from "../src/core/GUI/ScrollView.js";
import { ViewFlags } from "../src/core/GUI/View.js";

const mk = () => {
	const sv = new ScrollView(new Region(0, 0, 100, 100));
	sv.contentView.frame = new Region(0, 0, 120, 150); // content bigger than viewport
	return sv;
};

const mkBar = () => {
	const bar = {
		frame: { x: 0, y: 0, w: 12, h: 100 },
		_visible: true,
		isVisible() {
			return this._visible;
		},
		setVisible(v) {
			this._visible = v;
		},
		setFrameSize(d) {
			this.frame.w = d.w;
			this.frame.h = d.h;
		},
		setValueRange(a, b) {
			this.range = [a, b];
		},
		setValue(v) {
			this.value = v;
		},
		value: 0,
	};
	return bar;
};

test("r1616 CanScroll: both axes must exceed viewport + delta (ScrollView.cpp:294–299)", () => {
	const sv = mk();
	assert.equal(sv.canScroll(new Point(0, 0)), true, "120>100 && 150>100");
	assert.equal(sv.canScroll(new Point(0, 50)), false, "150 > 100+50 is false");
	assert.equal(sv.canScroll(new Point(20, 0)), false, "120 > 100+20 is false");
	assert.equal(sv.canScroll(new Point(19, 49)), true);
});

test("r1616 ToggleScrollbar: no-op if already in state; hide saves+zeroes, show restores (ScrollView.cpp:154–176)", () => {
	const sv = mk();
	const bar = mkBar();
	sv.vscroll = bar;
	sv.toggleScrollbar(bar, true); // already visible → no-op
	assert.equal(bar.frame.w, 12);
	sv.toggleScrollbar(bar, false); // hide: save width, zero it
	assert.equal(bar._visible, false);
	assert.equal(sv.savedSBSize.w, 12);
	assert.equal(bar.frame.w, 0);
	sv.toggleScrollbar(bar, true); // show: restore saved width
	assert.equal(bar._visible, true);
	assert.equal(bar.frame.w, 12);
});

test("r1616 UpdateScrollbars: taller content shows vscroll with overflow range (ScrollView.cpp:178–202)", () => {
	const sv = mk();
	const bar = mkBar();
	sv.vscroll = bar;
	sv.contentView.frame = new Region(0, -30, 120, 150); // scrolled down 30
	sv.updateScrollbars();
	assert.equal(bar._visible, true, "content 150 > viewport 100");
	assert.deepEqual(bar.range, [0, 50], "range = content.h - viewport.h");
	assert.equal(bar.value, 30, "value = -origin.y");

	const sv2 = mk();
	const bar2 = mkBar();
	sv2.vscroll = bar2;
	sv2.flags = ViewFlags.IgnoreEvents;
	sv2.updateScrollbars();
	assert.equal(bar2._visible, false, "IgnoreEvents suppresses the scrollbar");
});
