// Synthetic pins for GameControl::FlagsChanged (IgnoreEvents clears mouse state) +
// TooltipText (no area -> view tooltip), GameControl.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { GameControl } from "../src/core/GUI/GameControl.js";
import { ViewFlags } from "../src/core/GUI/View.js";

test("FlagsChanged: IgnoreEvents clears mouse/scroll state", () => {
	const gc = new GameControl();
	gc.isSelectionRect = true;
	gc.vpVector = { x: 3, y: 4 };
	gc.scrollKeysDown = 5;
	gc.scrollKeysActive = 5;
	gc.setFlags(ViewFlags.IgnoreEvents, BitOp.OR);
	assert.equal(gc.isSelectionRect, false);
	assert.equal(gc.vpVector.x, 0);
	assert.equal(gc.vpVector.y, 0);
	assert.equal(gc.scrollKeysDown, 0);
	assert.equal(gc.scrollKeysActive, 0);
});

test("TooltipText: no area -> View::TooltipText (GameControl.cpp:1193)", () => {
	const ctx = { currentArea: () => null, tooltip: "T", services: {} };
	assert.equal(GameControl.prototype.tooltipText.call(ctx), "T");
});
