// r1924 — PositionStoreWinRelativeTo (GUISTORE.py:146–162), the ST-5 half.
//
// The store's sub-windows join the service bar: the bar snaps directly below the
// top window, except on IWD2, where the two overlap and the top window gains
// `WF_ALPHA_CHANNEL` so the pair blends. The port also lacked upstream's zero-size
// Escape button (`CreateButton(99, 0, 0, 0, 0)` + `MakeEscape`, :151–153), which is
// what makes Esc close the joined pane; both halves are pinned here.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { positionStoreWinRelativeTo, storeWindowPlacement } from "../src/GUIScripts/GUISTORE.js";
import { Button, Region, WindowFlags, WindowManager, WindowPosition } from "../src/index.js";

function mkWindows() {
	const manager = new WindowManager();
	const bar = manager.createWindow(3, new Region(0, 0, 320, 60));
	const top = manager.createWindow(8, new Region(100, 300, 400, 200));
	// GetView("WIN_STORE") reaches the alias registry first, then the svc seam; the
	// harness supplies the window through the seam so no global alias leaks between tests.
	const storeView = (name) => (name === "WIN_STORE" ? bar : null);
	return { bar, top, storeView };
}

test("r1924: the service bar snaps directly below the top window (GUISTORE.py:159–161)", () => {
	const { bar, top, storeView } = mkWindows();
	positionStoreWinRelativeTo(top, { isIWD2: false, getView: storeView });
	assert.equal(bar.frame.x, 100, "the bar takes the top window's x");
	assert.equal(bar.frame.y, 500, "and sits at its bottom edge");
	assert.equal(bar.frame.w, 320, "the bar keeps its own size");
	assert.equal((top.flags & WindowFlags.AlphaChannel) !== 0, false, "no blending outside IWD2");
});

test("r1924: on IWD2 the two windows overlap and blend (ST-5, GUISTORE.py:156–158)", () => {
	const { bar, top, storeView } = mkWindows();
	positionStoreWinRelativeTo(top, { isIWD2: true, getView: storeView });
	assert.equal(bar.frame.y, 300, "IWD2 overlaps instead of stacking");
	assert.equal((top.flags & WindowFlags.AlphaChannel) !== 0, true, "WF_ALPHA_CHANNEL is raised");
});

test("r1924: every joined pane gets the zero-size Escape button (:151–153)", () => {
	const { top, storeView } = mkWindows();
	positionStoreWinRelativeTo(top, { isIWD2: false, getView: storeView });
	const esc = top.getControl(99);
	assert.ok(esc instanceof Button, "control 99 is created");
	assert.equal(esc.frame.w, 0, "and it is zero-size");
	assert.equal(esc.frame.h, 0);
	assert.equal(
		esc.hotKey?.key,
		GEM_KEY.ESCAPE,
		"MakeEscape binds GEM_ESCAPE (GUIClasses.py:349–350)",
	);
});

test("r1924: without a WIN_STORE view the placement is a no-op (:147–149)", () => {
	const manager = new WindowManager();
	const top = manager.createWindow(8, new Region(100, 300, 400, 200));
	positionStoreWinRelativeTo(top, { isIWD2: false, getView: () => null });
	assert.equal(top.getControl(99), null, "no Escape button is created");
});

test("STORE-FIT-1: the EE page is top-aligned until page and bar fit when centred", () => {
	const { Hmid, Vmid, Top } = WindowPosition;
	const at = (gameType, h, extra = {}) =>
		storeWindowPlacement({ gameType, getSystemVariable: () => h, ...extra });
	// 598 px page + 112 px bar: centred at 821 the bar would end one row off the screen
	assert.equal(at("bg2ee", 768), Hmid | Top);
	assert.equal(at("bgee", 821), Hmid | Top);
	assert.equal(at("bg2ee", 822), Hmid | Vmid);
	assert.equal((822 - 598) / 2 + 598 + 112, 822, "the limit is the first height that fits");
	// the oracle's own cases are unchanged (GUISTORE.py:97–102)
	assert.equal(at("bg2", 768), Hmid | Vmid);
	assert.equal(at("bg2", 599), Hmid | Top);
	assert.equal(at("pstee", 768), Hmid | Vmid);
	assert.equal(at("iwd2", 933, { isIWD2: true }), Hmid | Top);
	assert.equal(at("iwd2", 934, { isIWD2: true }), Hmid | Vmid);
});

test("STORE-BAR-1: the backpack button is cut to the page and raises no scrollbar", () => {
	// 44 on the buy page, 37 on the steal page
	for (const id of [44, 37]) {
		const { top, storeView } = mkWindows();
		const backpack = new Button(new Region(14, 101, 68, 100));
		backpack.controlId = id;
		top.addSubview(backpack);
		positionStoreWinRelativeTo(top, { isIWD2: false, getView: storeView });
		assert.equal(backpack.frame.y + backpack.frame.h, top.frame.h, "nothing hangs below the page");
		assert.equal(backpack.frame.y, 101, "only the overhang is cut");
		assert.equal(top.contentView.frame.h, top.frame.h, "so the content needs no scrollbar");
	}
});

test("STORE-CENTRE-1: the EE page and its bar are centred as one window", () => {
	const place = (gameType, screenH) => {
		const { bar, top, storeView } = mkWindows();
		positionStoreWinRelativeTo(top, {
			gameType,
			isIWD2: false,
			getView: storeView,
			getSystemVariable: () => screenH,
		});
		return [top.frame.y, bar.frame.y];
	};
	// 200 px page + 60 px bar on 768 px: 254 px above and below
	assert.deepEqual(place("bg2ee", 768), [254, 454]);
	assert.deepEqual(place("bg2ee", 200), [0, 200], "never above the top of the screen");
	assert.deepEqual(place("bg2", 768), [300, 500], "classic games keep the oracle's place");
});
