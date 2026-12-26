// Synthetic pins for Actor::ShouldDrawReticle (circle + EA + moving) +
// SetAnimatedTalking (talk timer), Actor.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { IF } from "../src/core/Scriptable/Scriptable.js";

test("ShouldDrawReticle: controllable + moving -> true; NORETICLE -> false", () => {
	const base = {
		shouldDrawCircle: () => true,
		InternalFlags: 0,
		Modified: { [IE.IE_EA]: 2 },
		Destination: { x: 5, y: 0 },
		Pos: { x: 0, y: 0 },
	};
	assert.equal(Actor.prototype.shouldDrawReticle.call(base), true);
	assert.equal(
		Actor.prototype.shouldDrawReticle.call({ ...base, InternalFlags: IF.NORETICLE }),
		false,
	);
	assert.equal(
		Actor.prototype.shouldDrawReticle.call({ ...base, Destination: { x: 0, y: 0 } }),
		false,
	);
});

test("SetAnimatedTalking: keeps max talk time + timestamp", () => {
	const ctx = { Timers: { remainingTalkSoundTime: 80 }, services: { getMilliseconds: () => 100 } };
	Actor.prototype.setAnimatedTalking.call(ctx, 50);
	assert.equal(ctx.Timers.remainingTalkSoundTime, 80);
	assert.equal(ctx.Timers.lastTalkTimeCheckAt, 100);
});
