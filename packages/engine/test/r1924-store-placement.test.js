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
import { positionStoreWinRelativeTo } from "../src/GUIScripts/GUISTORE.js";
import { Button, Region, WindowFlags, WindowManager } from "../src/index.js";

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
