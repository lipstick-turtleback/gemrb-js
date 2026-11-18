// Synthetic pins for GameControl::FlagsChanged (IgnoreEvents clears mouse state) +
// TooltipText (no area -> view tooltip), GameControl.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { GameControl } from "../src/core/GUI/GameControl.js";

test("FlagsChanged: IgnoreEvents clears mouse/scroll state", () => {
	let cleared = false;
	const ctx = {
		controlFlags: 1,
		clearMouseState: () => {
			cleared = true;
		},
		scrollKeysDown: 5,
		scrollKeysActive: 5,
	};
	GameControl.prototype.flagsChanged.call(ctx, 0);
	assert.equal(cleared, true);
	assert.equal(ctx.scrollKeysDown, 0);
	assert.equal(ctx.scrollKeysActive, 0);
});

test("TooltipText: no area -> view tooltip", () => {
	const ctx = { currentArea: () => null, services: { viewTooltipText: () => "T" } };
	assert.equal(GameControl.prototype.tooltipText.call(ctx), "T");
});
