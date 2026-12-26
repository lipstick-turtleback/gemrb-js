// Synthetic pins for Actor::InvalidSpellTarget (dead/sanctuary) + SeeAnyOne (no area /
// neutral has no enemy), Actor.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Actor } from "../src/core/Scriptable/Actor.js";

test("InvalidSpellTarget: dead -> true; alive no sanctuary -> false", () => {
	const dead = { getSafeStat: () => IE.STATE_DEAD, hasSpellState: () => false };
	assert.equal(Actor.prototype.invalidSpellTarget.call(dead), true);
	const alive = { getSafeStat: () => 0, hasSpellState: () => false };
	assert.equal(Actor.prototype.invalidSpellTarget.call(alive), false);
	const sanct = { getSafeStat: () => 0, hasSpellState: () => true };
	assert.equal(Actor.prototype.invalidSpellTarget.call(sanct), true);
});

test("SeeAnyOne: no area -> false; neutral has no enemy", () => {
	assert.equal(Actor.prototype.seeAnyOne.call({ area: null }, true, false), false);
	const neutral = { area: {}, getSafeStat: () => 128 };
	assert.equal(Actor.prototype.seeAnyOne.call(neutral, true, false), false);
});
