// SPDX-License-Identifier: GPL-2.0-or-later
// Pins SnapPortraitWindow (PortraitWindow.py:400–443) and its GUICommonWindows gate
// (GUICommonWindows.py:275–286).

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "../src/core/Region.js";
import { snapPortraitWindow } from "../src/GUIScripts/GUICommonWindows.js";

function views() {
	const port = {
		frame: new Region(1000, 100, 80, 500),
		getFrame() {
			return this.frame;
		},
		setFrame(r) {
			this.frame = r;
		},
		getControl: () => ({ getFrame: () => ({ h: 50 }) }),
	};
	const top = { getFrame: () => new Region(200, 60, 600, 400) };
	return { port, top, getView: (alias) => ({ PORTWIN: port, WIN_TOP: top })[alias] ?? null };
}

const svc = (v, enhancements) => ({
	getView: v.getView,
	getVar: (name) => (name === "GUIEnhancements" ? enhancements : 0),
	getSystemVariable: (id) => (id === 1 ? 1280 : 720),
	getPartySize: () => 6,
});

test("SnapPortraitWindow: gated off by the default GUIEnhancements (63)", () => {
	const v = views();
	snapPortraitWindow(true, svc(v, 63));
	assert.deepEqual(v.port.frame, new Region(1000, 100, 80, 500));
});

test("SnapPortraitWindow: snaps beside WIN_TOP, then restores to the right border", () => {
	const v = views();
	snapPortraitWindow(true, svc(v, 63 | 64));
	// space = 500 - 10 - 55*6 = 160 > (100 - 60) → lifted to the top window's y
	assert.deepEqual(v.port.frame, new Region(800, 60, 80, 500));
	snapPortraitWindow(false, svc(v, 63));
	assert.deepEqual(v.port.frame, new Region(1280 - 80, Math.trunc((720 - 500) / 2), 80, 500));
});
