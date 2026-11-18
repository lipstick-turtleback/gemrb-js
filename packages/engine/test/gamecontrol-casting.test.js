// Synthetic pins for GameControl::SetupCasting/SetupItemUse (cast targeting fields) +
// UpdateCursor (no area -> blocked), GameControl.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { GameControl } from "../src/core/GUI/GameControl.js";
import { IE_CURSOR } from "../src/includes/ie_cursors.js";

test("SetupCasting/SetupItemUse: store spell fields + Cast mode", () => {
	let mode = null;
	const ctx = {
		setTargetMode: (m) => {
			mode = m;
		},
	};
	GameControl.prototype.setupCasting.call(ctx, "SPWI103", 1, 0, 0, 8, 2);
	assert.equal(ctx.spellName, "SPWI103");
	assert.equal(ctx.spellCount, 2);
	assert.equal(ctx.spellOrItem, 1);
	GameControl.prototype.setupItemUse.call(ctx, 3, 0, 8, 1);
	assert.equal(ctx.spellOrItem, -1);
	assert.equal(ctx.spellName, "");
	assert.equal(ctx.spellSlot, 3);
});

test("UpdateCursor: no area -> blocked cursor", () => {
	const ctx = { currentArea: () => null };
	GameControl.prototype.updateCursor.call(ctx);
	assert.equal(ctx.lastCursor, IE_CURSOR.IE_CURSOR_BLOCKED);
});
