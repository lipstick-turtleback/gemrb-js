// Synthetic pin for Actor::GetFavoredPenalties (IWD2 multiclass favored-class penalty):
// non-IWD2 -> 0; single class -> 0.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Actor } from "../src/core/Scriptable/Actor.js";

test("GetFavoredPenalties: non-IWD2 / single class -> 0", () => {
	assert.equal(Actor.prototype.getFavoredPenalties.call({ third: false }), 0);
	assert.equal(Actor.prototype.getFavoredPenalties.call({ third: true, listLevels: () => [5] }), 0);
});
