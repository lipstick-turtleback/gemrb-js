// SPDX-License-Identifier: GPL-2.0-or-later
// Pins SnapPortraitWindow (PortraitWindow.py:400–443) and its GUICommonWindows gate
// (GUICommonWindows.py:275–286) on real Window/View objects (lessons-learned 21).

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button } from "../src/core/GUI/Button.js";
import { View } from "../src/core/GUI/View.js";
import { Window } from "../src/core/GUI/Window.js";
import { snapPortraitWindow } from "../src/GUIScripts/GUICommonWindows.js";

function views() {
	const port = new Window(new Region(1000, 100, 80, 500));
	const portrait = new Button(new Region(0, 0, 80, 50));
	portrait.controlId = 0;
	port.addSubview(portrait);
	const top = new View(new Region(200, 60, 600, 400));
	return { port, getView: (alias) => ({ PORTWIN: port, WIN_TOP: top })[alias] ?? null };
}

const svc = (v, enhancements) => ({
	getView: v.getView,
	getVar: (name) => (name === "GUIEnhancements" ? enhancements : 0),
	getSystemVariable: (id) => (id === 1 ? 1280 : 720),
	getPartySize: () => 6,
});

const frameOf = (view) => [view.frame.x, view.frame.y, view.frame.w, view.frame.h];

test("SnapPortraitWindow: gated off by the default GUIEnhancements (63)", () => {
	const v = views();
	snapPortraitWindow(true, svc(v, 63));
	assert.deepEqual(frameOf(v.port), [1000, 100, 80, 500]);
});

test("SnapPortraitWindow: snaps beside WIN_TOP, then restores to the right border", () => {
	const v = views();
	assert.equal(v.port.getControl(0)?.frame.h, 50, "real Window control lookup");
	snapPortraitWindow(true, svc(v, 63 | 64));
	// space = 500 - 10 - 55*6 = 160 > (100 - 60) → lifted to the top window's y
	assert.deepEqual(frameOf(v.port), [800, 60, 80, 500]);
	snapPortraitWindow(false, svc(v, 63));
	assert.deepEqual(frameOf(v.port), [1280 - 80, Math.trunc((720 - 500) / 2), 80, 500]);
});

test("SNAPLOW-1: a bar as high as the screen does not go down with the top window", () => {
	const v = views();
	v.port.setFrame(new Region(1200, 0, 80, 720));
	snapPortraitWindow(true, svc(v, 63 | 64));
	assert.deepEqual(frameOf(v.port), [800, 0, 80, 720]);
	snapPortraitWindow(false, svc(v, 63));
});
