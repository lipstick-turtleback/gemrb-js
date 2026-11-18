// Synthetic pins for Map::SetBackground (image-mgr sprite + duration) +
// DrawOverheadText (host delegation), Map.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AreaMap } from "../src/core/Map.js";

test("SetBackground: sprite + duration; missing -> null", () => {
	const ctx = { services: { getImageMgr: () => ({ getSprite2D: () => "BG" }) } };
	AreaMap.prototype.setBackground.call(ctx, "x", 10);
	assert.equal(ctx.Background, "BG");
	assert.equal(ctx.BgDuration, 10);
	const none = { services: { getImageMgr: () => null } };
	AreaMap.prototype.setBackground.call(none, "x", 5);
	assert.equal(none.Background, null);
});

test("DrawOverheadText: delegates to host", () => {
	let called = false;
	const ctx = {
		services: {
			drawOverheadText: () => {
				called = true;
			},
		},
	};
	AreaMap.prototype.drawOverheadText.call(ctx);
	assert.equal(called, true);
});
