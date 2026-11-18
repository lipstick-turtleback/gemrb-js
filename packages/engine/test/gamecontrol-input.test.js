// Synthetic pin for GameControl input handlers (host delegation, default false),
// GameControl.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { GameControl } from "../src/core/GUI/GameControl.js";

test("OnMouseDown/OnKeyPress: delegate; absent -> false", () => {
	assert.equal(GameControl.prototype.onMouseDown.call({ services: {} }, {}, 0), false);
	assert.equal(GameControl.prototype.onKeyPress.call({ services: {} }, 1, 0), false);
	const ctx = { services: { onMouseDown: () => true, onKeyPress: () => true } };
	assert.equal(GameControl.prototype.onMouseDown.call(ctx, {}, 0), true);
	assert.equal(GameControl.prototype.onKeyPress.call(ctx, 1, 0), true);
});
