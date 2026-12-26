// Synthetic pins for Actor::SetGradient (replicate gradient across 7 color stats) +
// ShouldDrawCircle (NOCIRCLE/dead -> false), Actor.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Actor } from "../src/core/Scriptable/Actor.js";

test("SetGradient: all 7 color stats equal the expanded gradient", () => {
	const ctx = { Modified: {} };
	Actor.prototype.setGradient.call(ctx, 0x010203);
	const v = ctx.Modified[IE.IE_COLORS];
	for (let i = 0; i < 7; i++) assert.equal(ctx.Modified[IE.IE_COLORS + i], v);
});

test("ShouldDrawCircle: NOCIRCLE / dead -> false", () => {
	assert.equal(Actor.prototype.shouldDrawCircle.call({ Modified: { [IE.IE_NOCIRCLE]: 1 } }), false);
	assert.equal(
		Actor.prototype.shouldDrawCircle.call({
			Modified: { [IE.IE_NOCIRCLE]: 0, [IE.IE_STATE_ID]: IE.STATE_DEAD },
			InternalFlags: 0,
		}),
		false,
	);
});
