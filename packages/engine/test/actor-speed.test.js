// Synthetic pin for Actor::CalculateSpeedFromRate (Actor.cpp:5387+) + GetSizeCategory:
// BG2 speed = 1500 / movementRate (encumbrance-divided), size category = circleSize.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Actor } from "../src/core/Scriptable/Actor.js";

test("CalculateSpeedFromRate: 1500/movementRate", () => {
	const ctx = {
		getStat: () => 9,
		getEncumbranceFactor: () => 1,
		BaseStats: { [IE.IE_EA]: 2 },
		third: false,
	};
	assert.equal(Actor.prototype.calculateSpeedFromRate.call(ctx, false), 166);
});

test("CalculateSpeedFromRate: encumbrance halves rate", () => {
	const ctx = {
		getStat: () => 9,
		getEncumbranceFactor: () => 2,
		BaseStats: { [IE.IE_EA]: 2 },
		third: false,
	};
	assert.equal(Actor.prototype.calculateSpeedFromRate.call(ctx, false), 375); // 1500/4
});

test("CalculateSpeedFromRate: zero rate -> 0", () => {
	const ctx = {
		getStat: () => 0,
		getEncumbranceFactor: () => 1,
		BaseStats: { [IE.IE_EA]: 2 },
		third: false,
	};
	assert.equal(Actor.prototype.calculateSpeedFromRate.call(ctx, false), 0);
});

test("GetSizeCategory returns circleSize", () => {
	assert.equal(Actor.prototype.getSizeCategory.call({ circleSize: 3 }), 3);
});
