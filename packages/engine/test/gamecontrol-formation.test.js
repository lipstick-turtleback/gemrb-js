// Synthetic pin for GameControl::GetFormationOffset (GameControl.cpp:130–135):
// pos clamped to formation size-1; empty formation -> origin point.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { GameControl } from "../src/core/GUI/GameControl.js";

test("GetFormationOffset: index + clamp + default", () => {
	const ctx = {
		services: {
			getFormation: () => [
				{ x: 1, y: 2 },
				{ x: 3, y: 4 },
			],
		},
	};
	assert.deepEqual(GameControl.prototype.getFormationOffset.call(ctx, 0, 0), { x: 1, y: 2 });
	assert.deepEqual(GameControl.prototype.getFormationOffset.call(ctx, 0, 99), { x: 3, y: 4 });
	const empty = { services: { getFormation: () => [] } };
	const d = GameControl.prototype.getFormationOffset.call(empty, 0, 0);
	assert.equal(d.x, 0);
	assert.equal(d.y, 0);
});
