// Synthetic pin for Map::SetDrawingStencilForScriptable (host delegation, default 0),
// Map.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AreaMap } from "../src/core/Map.js";

test("SetDrawingStencilForScriptable: delegates; absent -> 0", () => {
	assert.equal(AreaMap.prototype.setDrawingStencilForScriptable.call({ services: {} }, {}, {}), 0);
	const ctx = { services: { setDrawingStencilForScriptable: () => 7 } };
	assert.equal(AreaMap.prototype.setDrawingStencilForScriptable.call(ctx, {}, {}), 7);
});
