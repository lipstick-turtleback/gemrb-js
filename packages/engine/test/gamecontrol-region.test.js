// Synthetic pins for GameControl::CurrentArea (delegation) + HandleActiveRegion
// (illusion guard), GameControl.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { GameControl } from "../src/core/GUI/GameControl.js";

test("CurrentArea: delegates; absent -> null", () => {
	assert.equal(
		GameControl.prototype.currentArea.call({ services: { game: { getCurrentArea: () => "A" } } }),
		"A",
	);
	assert.equal(GameControl.prototype.currentArea.call({ services: {} }), null);
});

test("HandleActiveRegion: illusion -> false", () => {
	const ctx = { targetMode: 0, services: {} };
	assert.equal(
		GameControl.prototype.handleActiveRegion.call(ctx, {}, { getStat: () => 7 }, {}),
		false,
	);
});
